import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import zlib from 'node:zlib';
import { APP_STAGE, APP_VERSION } from '@escaque/shared';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyInstance, type FastifyReply } from 'fastify';
import { bloodBridge } from './bridge/blood-bridge.js';
import { duckdb } from './db/duckdb.js';
import { getDb } from './db/sqlite.js';
import { maiaService } from './engines/maia-service.js';
import { stockfishWarmPool } from './engines/uci-session.js';
import { visionService } from './engines/vision-service.js';
import {
  ensureDirectories,
  findLc0Binary,
  findLc0Weights,
  findStockfishBinary,
  WEB_DIST_DIR,
} from './paths.js';
import { registerBloodRoutes } from './routes/blood.js';
import { registerBookRoutes } from './routes/books.js';
import { registerBroadcastRoutes } from './routes/broadcasts.js';
import { registerCalculationRoutes } from './routes/calculation.js';
import { registerCoachRoutes } from './routes/coach.js';
import { registerEndgameRoutes } from './routes/endgames.js';
import { registerEngineRoutes } from './routes/engines.js';
import { registerGameRoutes } from './routes/games.js';
import { registerOpeningRoutes } from './routes/openings.js';
import { registerProfileRoutes } from './routes/profile.js';
import { registerPuzzleRoutes } from './routes/puzzles.js';
import { registerSparringRoutes } from './routes/sparring.js';
import { registerStudyRoutes } from './routes/studies.js';
import { registerVisionRoutes } from './routes/vision.js';
import { computeWeakEtag, isIfNoneMatchHit } from './utils/http.js';
import { registerEngineWebSocket } from './ws/engine-ws.js';

const MIN_COMPRESS_BYTES = 1024;
const HEALTH_PROBE_TTL_MS = 5_000;
const HEALTH_PROBE_FALLBACK_TTL_MS = 1_500;
const WEB_DIST_NORMALIZED = WEB_DIST_DIR.replace(/\\/g, '/').replace(/\/?$/, '/');
const RUNTIME_TAG =
  typeof (globalThis as Record<string, unknown>).Bun !== 'undefined'
    ? `bun-${((globalThis as Record<string, unknown>).Bun as { version?: string }).version ?? '1'}`
    : `node-${process.version}`;

const HEALTH_RESPONSE_SCHEMA = {
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      properties: {
        status: { type: 'string' },
        app: { type: 'string' },
        brand: { type: 'string' },
        version: { type: 'string' },
        stage: { type: 'string' },
        runtime: { type: 'string' },
        sqliteDriver: { type: 'string' },
        uptimeSec: { type: 'integer' },
        bloodMode: { type: 'string' },
        duckdbReady: { type: 'boolean' },
        stockfishWarm: { type: 'boolean' },
        engines: {
          type: 'object',
          additionalProperties: false,
          properties: {
            stockfish: { type: 'boolean' },
            lc0: { type: 'boolean' },
            maia3: { type: 'boolean' },
            vision: { type: 'boolean' },
          },
        },
      },
    },
  },
} as const;

const BROTLI_OPTIONS = {
  params: {
    [zlib.constants.BROTLI_PARAM_QUALITY]: 4,
  },
};
const GZIP_OPTIONS = { level: 6 };

function isCompressibleContentType(rawHeader: unknown): boolean {
  if (typeof rawHeader !== 'string' || !rawHeader) return false;
  if (
    rawHeader === 'application/json; charset=utf-8' ||
    rawHeader === 'application/json' ||
    rawHeader === 'text/html; charset=utf-8' ||
    rawHeader === 'image/svg+xml' ||
    rawHeader === 'text/css; charset=utf-8' ||
    rawHeader === 'application/javascript; charset=utf-8' ||
    rawHeader === 'text/javascript; charset=utf-8'
  ) {
    return true;
  }
  const semiIdx = rawHeader.indexOf(';');
  const mime = (semiIdx === -1 ? rawHeader : rawHeader.slice(0, semiIdx)).trim().toLowerCase();
  if (mime.startsWith('text/')) return true;
  if (mime === 'application/json' || mime.endsWith('+json')) return true;
  if (
    mime === 'application/javascript' ||
    mime === 'application/ecmascript' ||
    mime === 'application/x-javascript'
  ) {
    return true;
  }
  if (mime === 'image/svg+xml') return true;
  if (mime === 'application/xml' || mime.endsWith('+xml')) return true;
  if (mime === 'application/x-ndjson' || mime === 'application/x-chess-pgn') return true;
  return false;
}

function parseEncodingQuality(acceptHeader: string, token: 'br' | 'gzip'): number {
  const parts = acceptHeader.toLowerCase().split(',');
  for (const part of parts) {
    const segments = part.trim().split(';');
    if (segments[0]?.trim() !== token) continue;
    for (let i = 1; i < segments.length; i++) {
      const param = segments[i]?.trim();
      if (param?.startsWith('q=')) {
        const q = Number.parseFloat(param.slice(2));
        return Number.isFinite(q) ? q : 1;
      }
    }
    return 1;
  }
  return 0;
}

function selectResponseEncoding(acceptEncoding: unknown): 'br' | 'gzip' | null {
  if (typeof acceptEncoding !== 'string' || !acceptEncoding) return null;
  if (acceptEncoding === 'identity') return null;
  // Fast path for standard browser Accept-Encoding headers without quality weights
  if (!acceptEncoding.includes(';')) {
    const lower = acceptEncoding.toLowerCase();
    if (lower === 'br' || lower === 'br, gzip' || lower.includes('br')) {
      if (/(?:^|[\s,])br(?:$|[\s,])/.test(lower)) return 'br';
    }
    if (lower === 'gzip' || /(?:^|[\s,])gzip(?:$|[\s,])/.test(lower)) {
      return 'gzip';
    }
    return null;
  }
  const brQ = parseEncodingQuality(acceptEncoding, 'br');
  const gzipQ = parseEncodingQuality(acceptEncoding, 'gzip');
  if (brQ <= 0 && gzipQ <= 0) return null;
  if (brQ >= gzipQ && brQ > 0) return 'br';
  return gzipQ > 0 ? 'gzip' : null;
}

function appendVaryAcceptEncoding(reply: FastifyReply): void {
  const existing = reply.getHeader('vary');
  if (!existing) {
    reply.header('vary', 'Accept-Encoding');
    return;
  }
  const current = Array.isArray(existing) ? existing.join(', ') : String(existing);
  if (current.toLowerCase().includes('accept-encoding')) return;
  reply.header('vary', `${current}, Accept-Encoding`);
}

function weakenEtag(reply: FastifyReply): void {
  const etag = reply.getHeader('etag');
  if (typeof etag === 'string' && etag.length > 0 && !etag.startsWith('W/')) {
    reply.header('etag', `W/${etag}`);
  }
}

function resolveStaticCacheControl(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/');
  const rel = normalized.startsWith(WEB_DIST_NORMALIZED)
    ? normalized.slice(WEB_DIST_NORMALIZED.length)
    : path.relative(WEB_DIST_DIR, filePath).replace(/\\/g, '/');
  if (rel.startsWith('assets/') || rel.startsWith('pieces/')) {
    return 'public, max-age=31536000, immutable';
  }
  if (rel.startsWith('brand/')) {
    return 'public, max-age=86400';
  }
  if (rel === 'index.html' || rel.endsWith('.html')) {
    return 'no-cache';
  }
  return 'public, max-age=3600';
}

interface HealthProbeSnapshot {
  bloodMode: 'blood-native' | 'ts-fallback';
  engines: {
    stockfish: boolean;
    lc0: boolean;
    maia3: boolean;
    vision: boolean;
  };
  expiresAt: number;
}

export async function createEscaqueApp(opts: { logger?: boolean } = {}): Promise<FastifyInstance> {
  ensureDirectories();
  const db = getDb();
  await Promise.all([duckdb.ensureReady(), bloodBridge.ensureConnected()]);
  void duckdb.prewarm();

  const startedAt = Date.now();
  const app = Fastify({
    logger: opts.logger ?? false,
    bodyLimit: 10 * 1024 * 1024, // 10 MB for Vision Base64 & PGN payloads
  });

  await app.register(cors, {
    origin: true,
    credentials: true,
  });

  await app.register(multipart, {
    limits: {
      fileSize: 120 * 1024 * 1024, // 120 MB PDF books
    },
  });

  await app.register(websocket);

  // Zero-dependency Brotli / Gzip response compression for compressible payloads > 1 KB
  app.addHook('onSend', async (request, reply, payload) => {
    if (payload === null || payload === undefined) return payload;
    if (request.method === 'HEAD') return payload;
    if (
      reply.statusCode < 200 ||
      reply.statusCode === 204 ||
      reply.statusCode === 206 ||
      reply.statusCode === 304
    ) {
      return payload;
    }
    if (reply.getHeader('content-encoding')) return payload;
    if (!isCompressibleContentType(reply.getHeader('content-type'))) return payload;

    appendVaryAcceptEncoding(reply);
    const encoding = selectResponseEncoding(request.headers['accept-encoding']);
    if (!encoding) return payload;

    if (typeof payload === 'string') {
      if (Buffer.byteLength(payload, 'utf8') <= MIN_COMPRESS_BYTES) return payload;
      const rawBuf = Buffer.from(payload, 'utf8');
      const compressed =
        encoding === 'br'
          ? zlib.brotliCompressSync(rawBuf, BROTLI_OPTIONS)
          : zlib.gzipSync(rawBuf, GZIP_OPTIONS);

      if (compressed.byteLength >= rawBuf.byteLength) return payload;

      weakenEtag(reply);
      reply.header('content-encoding', encoding);
      reply.header('content-length', compressed.byteLength);
      return compressed;
    }

    if (Buffer.isBuffer(payload) || payload instanceof Uint8Array) {
      if (payload.byteLength <= MIN_COMPRESS_BYTES) return payload;
      const rawBuf = Buffer.isBuffer(payload)
        ? payload
        : Buffer.from(payload.buffer, payload.byteOffset, payload.byteLength);

      const compressed =
        encoding === 'br'
          ? zlib.brotliCompressSync(rawBuf, BROTLI_OPTIONS)
          : zlib.gzipSync(rawBuf, GZIP_OPTIONS);

      if (compressed.byteLength >= rawBuf.byteLength) return payload;

      weakenEtag(reply);
      reply.header('content-encoding', encoding);
      reply.header('content-length', compressed.byteLength);
      return compressed;
    }

    if (payload instanceof Readable) {
      const clHeader = reply.getHeader('content-length');
      const contentLength = clHeader !== undefined ? Number(clHeader) : Number.NaN;
      if (Number.isFinite(contentLength) && contentLength <= MIN_COMPRESS_BYTES) {
        return payload;
      }

      const compressor =
        encoding === 'br' ? zlib.createBrotliCompress(BROTLI_OPTIONS) : zlib.createGzip(GZIP_OPTIONS);
      payload.on('error', (err) => compressor.destroy(err));
      weakenEtag(reply);
      reply.removeHeader('content-length');
      reply.header('content-encoding', encoding);
      return payload.pipe(compressor);
    }

    return payload;
  });

  // Coalesced short-TTL probe cache so repeated /api/health polls avoid disk walks & IPC chatter
  let healthProbeCache: HealthProbeSnapshot | null = null;
  let healthProbeInFlight: Promise<HealthProbeSnapshot> | null = null;

  const readHealthProbe = async (forceRefresh: boolean): Promise<HealthProbeSnapshot> => {
    const now = Date.now();
    if (!forceRefresh && healthProbeCache && healthProbeCache.expiresAt > now) {
      return healthProbeCache;
    }
    if (healthProbeInFlight) return healthProbeInFlight;

    healthProbeInFlight = (async (): Promise<HealthProbeSnapshot> => {
      const blood = await bloodBridge.getStatus();
      const vision = visionService.getStatus();
      const ttl = blood.mode === 'blood-native' ? HEALTH_PROBE_TTL_MS : HEALTH_PROBE_FALLBACK_TTL_MS;
      const snapshot: HealthProbeSnapshot = {
        bloodMode: blood.mode,
        engines: {
          stockfish: Boolean(findStockfishBinary()),
          lc0: Boolean(findLc0Binary() && findLc0Weights()),
          maia3: true,
          vision: vision.available,
        },
        expiresAt: Date.now() + ttl,
      };
      healthProbeCache = snapshot;
      return snapshot;
    })().finally(() => {
      healthProbeInFlight = null;
    });

    return healthProbeInFlight;
  };

  // Unified API Health Check with compiled fast-json-stringify response schema
  app.get('/api/health', { schema: HEALTH_RESPONSE_SCHEMA }, async (req) => {
    const q = (req.query ?? {}) as { refresh?: string };
    const probe = await readHealthProbe(q.refresh === '1');

    return {
      status: 'ok',
      app: 'devandchess',
      brand: 'DevandChess',
      version: APP_VERSION,
      stage: APP_STAGE,
      runtime: RUNTIME_TAG,
      sqliteDriver: db.driver,
      uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      bloodMode: probe.bloodMode,
      duckdbReady: duckdb.isReady(),
      stockfishWarm: stockfishWarmPool.getStatus().ready,
      engines: probe.engines,
    };
  });

  // Register all domain routes & 3-lane WebSocket
  await registerBloodRoutes(app);
  await registerProfileRoutes(app);
  await registerEngineRoutes(app);
  await registerCoachRoutes(app);
  await registerPuzzleRoutes(app);
  await registerOpeningRoutes(app);
  await registerBroadcastRoutes(app);
  await registerEndgameRoutes(app);
  await registerSparringRoutes(app);
  await registerCalculationRoutes(app);
  await registerBookRoutes(app);
  await registerVisionRoutes(app);
  await registerGameRoutes(app);
  await registerStudyRoutes(app);
  await registerEngineWebSocket(app);

  // Serve built SolidJS SPA (apps/web/dist) in production with aggressive static caching
  if (fs.existsSync(WEB_DIST_DIR)) {
    const indexFile = path.join(WEB_DIST_DIR, 'index.html');
    let cachedIndexHtml: { body: Buffer; etag: string } | null = null;
    if (fs.existsSync(indexFile)) {
      const htmlBuf = fs.readFileSync(indexFile);
      cachedIndexHtml = { body: htmlBuf, etag: computeWeakEtag(htmlBuf) };
    }

    await app.register(fastifyStatic, {
      root: WEB_DIST_DIR,
      prefix: '/',
      wildcard: false,
      cacheControl: false,
      etag: true,
      lastModified: true,
      setHeaders: (res, filePath) => {
        res.setHeader('Cache-Control', resolveStaticCacheControl(filePath));
      },
    });

    app.setNotFoundHandler(async (req, reply) => {
      if (req.url.startsWith('/api/') || req.url.startsWith('/ws/')) {
        return reply.code(404).send({
          error: {
            code: 'NOT_FOUND',
            message: `Ruta no encontrada: ${req.method} ${req.url}`,
          },
        });
      }
      if (!cachedIndexHtml && fs.existsSync(indexFile)) {
        const htmlBuf = await fs.promises.readFile(indexFile);
        cachedIndexHtml = { body: htmlBuf, etag: computeWeakEtag(htmlBuf) };
      }
      if (cachedIndexHtml) {
        reply.header('Cache-Control', 'no-cache');
        reply.header('ETag', cachedIndexHtml.etag);
        if (isIfNoneMatchHit(req.headers['if-none-match'], cachedIndexHtml.etag)) {
          return reply.code(304).send();
        }
        return reply.type('text/html; charset=utf-8').send(cachedIndexHtml.body);
      }
      return reply
        .code(404)
        .send({ error: { code: 'SPA_NOT_BUILT', message: 'Frontend no compilado aún.' } });
    });
  } else {
    app.setNotFoundHandler((req, reply) => {
      return reply.code(404).send({
        error: {
          code: 'NOT_FOUND',
          message: `Ruta no encontrada: ${req.method} ${req.url}`,
        },
      });
    });
  }

  app.addHook('onClose', async () => {
    await stockfishWarmPool.shutdown();
  });

  return app;
}

export async function shutdownEscaqueServices(): Promise<void> {
  await Promise.allSettled([
    bloodBridge.shutdown(),
    maiaService.shutdown(),
    stockfishWarmPool.shutdown(),
    duckdb.close(),
  ]);
}

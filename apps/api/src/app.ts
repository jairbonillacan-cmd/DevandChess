import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import { APP_STAGE, APP_VERSION } from '@escaque/shared';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { bloodBridge } from './bridge/blood-bridge.js';
import { duckdb } from './db/duckdb.js';
import { getDb } from './db/sqlite.js';
import { maiaService } from './engines/maia-service.js';
import { stockfishWarmPool } from './engines/uci-session.js';
import { visionService } from './engines/vision-service.js';
import { findLc0Binary, findLc0Weights, findStockfishBinary, WEB_DIST_DIR } from './paths.js';
import { registerBloodRoutes } from './routes/blood.js';
import { registerBookRoutes } from './routes/books.js';
import { registerBroadcastRoutes } from './routes/broadcasts.js';
import { registerCalculationRoutes } from './routes/calculation.js';
import { registerCoachRoutes } from './routes/coach.js';
import { registerEndgameRoutes } from './routes/endgames.js';
import { registerEngineRoutes } from './routes/engines.js';
import { registerGameRoutes } from './routes/games.js';
import { registerOpeningRoutes } from './routes/openings.js';
import { registerProfileRoutes, warmProfileCache } from './routes/profile.js';
import { registerPuzzleRoutes } from './routes/puzzles.js';
import { registerSparringRoutes } from './routes/sparring.js';
import { registerStudyRoutes } from './routes/studies.js';
import { registerVisionRoutes } from './routes/vision.js';
import { InFlightCoalescer } from './utils/cache.js';
import { computeWeakEtag, isIfNoneMatchHit } from './utils/http.js';
import { registerEngineWebSocket } from './ws/engine-ws.js';

const brotliCompressAsync = promisify(zlib.brotliCompress);
const gzipAsync = promisify(zlib.gzip);

const MIN_COMPRESS_BYTES = 1024;
const ASYNC_COMPRESS_THRESHOLD_BYTES = 16 * 1024;
const STATIC_CACHE_MAX_ENTRIES = 256;
const STATIC_CACHE_MAX_BYTES = 15 * 1024 * 1024;
const STATIC_CACHE_MAX_FILE_BYTES = 4 * 1024 * 1024;
const HEALTH_PROBE_TTL_MS = 5_000;
const HEALTH_PROBE_FALLBACK_TTL_MS = 1_500;
const WEB_DIST_ROOT = path.resolve(WEB_DIST_DIR);
const WEB_DIST_NORMALIZED = WEB_DIST_ROOT.replace(/\\/g, '/').replace(/\/?$/, '/');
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
const STATIC_BROTLI_OPTIONS = {
  params: {
    [zlib.constants.BROTLI_PARAM_QUALITY]: 5,
  },
};
const GZIP_OPTIONS = { level: 6 };

const MIME_BY_EXT: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
};

function resolveMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_BY_EXT[ext] ?? 'application/octet-stream';
}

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

function resolveStaticCacheControl(relPath: string): string {
  const normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const rel = normalized.startsWith(WEB_DIST_NORMALIZED)
    ? normalized.slice(WEB_DIST_NORMALIZED.length)
    : normalized;
  if (rel.startsWith('assets/') || rel.startsWith('pieces/') || rel.startsWith('sounds/')) {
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

function isSafePreloadAssetHref(href: string): boolean {
  return (
    href.startsWith('/assets/') && href.length <= 200 && !/[\s<>,;"'\\]/.test(href) && !href.includes('..')
  );
}

function extractTagAttr(tag: string, attrName: string): string | null {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const match = re.exec(tag);
  return match ? (match[1] ?? match[2] ?? match[3] ?? null) : null;
}

/**
 * Extracts main hashed CSS stylesheet & ES module script links from built `index.html`
 * so Chromium initiates critical asset fetches the exact millisecond HTTP headers arrive.
 */
function extractIndexPreloadSpec(html: string): { linkHeader: string; assetRelPaths: string[] } {
  const styleEntries: Array<{ href: string; headerPart: string }> = [];
  const mainScriptEntries: Array<{ href: string; headerPart: string }> = [];
  const modulePreloadEntries: Array<{ href: string; headerPart: string }> = [];

  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = match[0];
    const rel = extractTagAttr(tag, 'rel')?.trim().toLowerCase();
    const href = extractTagAttr(tag, 'href')?.trim();
    if (!rel || !href || !isSafePreloadAssetHref(href)) continue;
    const crossorigin = /\bcrossorigin\b/i.test(tag) ? '; crossorigin' : '';
    if (rel === 'stylesheet') {
      styleEntries.push({ href, headerPart: `<${href}>; rel=preload; as=style${crossorigin}` });
    } else if (rel === 'modulepreload') {
      modulePreloadEntries.push({ href, headerPart: `<${href}>; rel=modulepreload${crossorigin}` });
    }
  }

  for (const match of html.matchAll(/<script\b[^>]*>/gi)) {
    const tag = match[0];
    const type = extractTagAttr(tag, 'type')?.trim().toLowerCase();
    const src = extractTagAttr(tag, 'src')?.trim();
    if (type !== 'module' || !src || !isSafePreloadAssetHref(src)) continue;
    const crossorigin = /\bcrossorigin\b/i.test(tag) ? '; crossorigin' : '';
    mainScriptEntries.push({ href: src, headerPart: `<${src}>; rel=modulepreload${crossorigin}` });
  }

  const seen = new Set<string>();
  const headerParts: string[] = [];
  const assetRelPaths: string[] = [];

  for (const item of [...styleEntries, ...mainScriptEntries, ...modulePreloadEntries]) {
    if (seen.has(item.href)) continue;
    seen.add(item.href);
    headerParts.push(item.headerPart);
    assetRelPaths.push(item.href.slice(1));
    if (headerParts.length >= 6) break;
  }

  return {
    linkHeader: headerParts.join(', '),
    assetRelPaths,
  };
}

interface StaticCacheEntry {
  cacheKey: string;
  relPath: string;
  raw: Buffer;
  /** `undefined` = not yet computed, `null` = incompressible / larger than raw, `Buffer` = cached compressed bytes. */
  br?: Buffer | null;
  gzip?: Buffer | null;
  etag: string;
  contentType: string;
  cacheControl: string;
  compressible: boolean;
  lastModified: string;
  byteWeight: number;
  preloadLinkHeader?: string;
  preloadAssetRelPaths?: string[];
}

/**
 * Bounded LRU in-memory cache for static SPA files + pre-compressed Brotli/Gzip buffers.
 * Entries are keyed by `relPath|mtimeMs|size`, so Vite rebuilds invalidate immediately.
 */
class StaticAssetCache {
  private readonly maxEntries: number;
  private readonly maxBytes: number;
  private readonly map = new Map<string, StaticCacheEntry>();
  private readonly latestKeyByPath = new Map<string, string>();
  private readonly inFlight = new InFlightCoalescer();
  private totalBytes = 0;

  constructor(maxEntries = STATIC_CACHE_MAX_ENTRIES, maxBytes = STATIC_CACHE_MAX_BYTES) {
    this.maxEntries = maxEntries;
    this.maxBytes = maxBytes;
  }

  private evictKey(key: string): void {
    const existing = this.map.get(key);
    if (!existing) return;
    this.map.delete(key);
    this.totalBytes = Math.max(0, this.totalBytes - existing.byteWeight);
    if (this.latestKeyByPath.get(existing.relPath) === key) {
      this.latestKeyByPath.delete(existing.relPath);
    }
  }

  private evictIfNeeded(protectedKey?: string): void {
    if (this.map.size <= this.maxEntries && this.totalBytes <= this.maxBytes) return;
    for (const key of this.map.keys()) {
      if (this.map.size <= this.maxEntries && this.totalBytes <= this.maxBytes) break;
      if (key === protectedKey && this.map.size === 1) break;
      if (key === protectedKey) continue;
      this.evictKey(key);
    }
  }

  async getOrLoad(relPath: string, absPath: string, stat: fs.Stats): Promise<StaticCacheEntry> {
    const cacheKey = `${relPath}|${Math.trunc(stat.mtimeMs)}|${stat.size}`;
    const hit = this.map.get(cacheKey);
    if (hit) {
      this.map.delete(cacheKey);
      this.map.set(cacheKey, hit);
      return hit;
    }

    return this.inFlight.run(`load:${cacheKey}`, async () => {
      const recheck = this.map.get(cacheKey);
      if (recheck) return recheck;

      const staleKey = this.latestKeyByPath.get(relPath);
      if (staleKey && staleKey !== cacheKey) {
        this.evictKey(staleKey);
      }

      const raw = await fs.promises.readFile(absPath);
      const contentType = resolveMimeType(relPath);
      const cacheControl = resolveStaticCacheControl(relPath);
      const compressible = isCompressibleContentType(contentType) && raw.byteLength > MIN_COMPRESS_BYTES;

      const entry: StaticCacheEntry = {
        cacheKey,
        relPath,
        raw,
        etag: computeWeakEtag(raw),
        contentType,
        cacheControl,
        compressible,
        lastModified: stat.mtime.toUTCString(),
        byteWeight: raw.byteLength,
      };

      if (relPath === 'index.html') {
        const spec = extractIndexPreloadSpec(raw.toString('utf8'));
        entry.preloadLinkHeader = spec.linkHeader;
        entry.preloadAssetRelPaths = spec.assetRelPaths;
      }

      this.map.set(cacheKey, entry);
      this.latestKeyByPath.set(relPath, cacheKey);
      this.totalBytes += entry.byteWeight;
      this.evictIfNeeded(cacheKey);
      return entry;
    });
  }

  async getCompressed(entry: StaticCacheEntry, encoding: 'br' | 'gzip'): Promise<Buffer | null> {
    if (!entry.compressible) return null;
    const cached = encoding === 'br' ? entry.br : entry.gzip;
    if (cached !== undefined) return cached;

    return this.inFlight.run(`enc:${encoding}:${entry.cacheKey}`, async () => {
      const recheck = encoding === 'br' ? entry.br : entry.gzip;
      if (recheck !== undefined) return recheck;

      let compressed: Buffer;
      if (entry.raw.byteLength <= ASYNC_COMPRESS_THRESHOLD_BYTES) {
        compressed =
          encoding === 'br'
            ? zlib.brotliCompressSync(entry.raw, STATIC_BROTLI_OPTIONS)
            : zlib.gzipSync(entry.raw, GZIP_OPTIONS);
      } else {
        const result =
          encoding === 'br'
            ? await brotliCompressAsync(entry.raw, STATIC_BROTLI_OPTIONS)
            : await gzipAsync(entry.raw, GZIP_OPTIONS);
        compressed = Buffer.isBuffer(result) ? result : Buffer.from(result);
      }

      if (compressed.byteLength >= entry.raw.byteLength) {
        if (encoding === 'br') entry.br = null;
        else entry.gzip = null;
        return null;
      }

      if (encoding === 'br') entry.br = compressed;
      else entry.gzip = compressed;

      if (this.map.has(entry.cacheKey)) {
        entry.byteWeight += compressed.byteLength;
        this.totalBytes += compressed.byteLength;
        this.evictIfNeeded(entry.cacheKey);
      }
      return compressed;
    });
  }

  async prewarmIndexAndAssets(webDistDir: string): Promise<void> {
    const indexPath = path.join(webDistDir, 'index.html');
    const indexStat = fs.statSync(indexPath, { throwIfNoEntry: false });
    if (!indexStat?.isFile()) return;

    const indexEntry = await this.getOrLoad('index.html', indexPath, indexStat);
    await Promise.allSettled([this.getCompressed(indexEntry, 'br'), this.getCompressed(indexEntry, 'gzip')]);

    const preloadRelPaths = indexEntry.preloadAssetRelPaths ?? [];
    if (preloadRelPaths.length === 0) return;

    await Promise.allSettled(
      preloadRelPaths.map(async (relPath) => {
        const absPath = path.resolve(webDistDir, relPath);
        const relCheck = path.relative(webDistDir, absPath);
        if (!relCheck || relCheck.startsWith('..') || path.isAbsolute(relCheck)) return;
        const st = fs.statSync(absPath, { throwIfNoEntry: false });
        if (!st?.isFile() || st.size > STATIC_CACHE_MAX_FILE_BYTES) return;
        const entry = await this.getOrLoad(relPath, absPath, st);
        await this.getCompressed(entry, 'br');
      })
    );
  }

  clear(): void {
    this.map.clear();
    this.latestKeyByPath.clear();
    this.inFlight.clear();
    this.totalBytes = 0;
  }
}

function resolveSafeStaticTarget(rawUrl: string): { relPath: string; absPath: string } | null {
  const qIdx = rawUrl.indexOf('?');
  const rawPathname = qIdx === -1 ? rawUrl : rawUrl.slice(0, qIdx);
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawPathname);
  } catch {
    return null;
  }
  if (!decoded || decoded.includes('\0') || decoded.includes('\\')) return null;

  const trimmed = decoded.replace(/^\/+/, '');
  if (!trimmed) return null;

  const segments = trimmed.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..' || seg.startsWith('.')) return null;
  }

  const relPath = segments.join('/');
  const absPath = path.resolve(WEB_DIST_ROOT, relPath);
  const relCheck = path.relative(WEB_DIST_ROOT, absPath);
  if (!relCheck || relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
    return null;
  }
  return { relPath, absPath };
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

const staticAssetCache = new StaticAssetCache();
const staticHandledReplies = new WeakSet<FastifyReply>();

let backgroundBloodWarmPromise: Promise<boolean> | null = null;
let backgroundBloodWarmSettled = false;
let shuttingDown = false;

function triggerBackgroundBloodConnect(): Promise<boolean> {
  if (backgroundBloodWarmSettled) {
    return Promise.resolve(true);
  }
  if (!backgroundBloodWarmPromise) {
    backgroundBloodWarmPromise = bloodBridge
      .ensureConnected()
      .catch(() => false)
      .finally(() => {
        backgroundBloodWarmSettled = true;
        backgroundBloodWarmPromise = null;
      });
  }
  return backgroundBloodWarmPromise;
}

/**
 * Post-listen non-blocking warmer invoked via `setImmediate` after `app.listen()`.
 * Warms Blood native daemon, profile ETag cache, and compressed `index.html` + main bundles.
 */
export async function warmEscaqueBackgroundServices(): Promise<void> {
  if (shuttingDown) return;
  warmProfileCache();
  await Promise.allSettled([
    triggerBackgroundBloodConnect(),
    fs.existsSync(WEB_DIST_ROOT) ? staticAssetCache.prewarmIndexAndAssets(WEB_DIST_ROOT) : Promise.resolve(),
  ]);
}

export interface CreateEscaqueAppOptions {
  logger?: boolean;
  /**
   * When `true` (used by `src/index.ts` server boot), binds HTTP immediately without blocking
   * on DuckDB table materialization or Blood daemon spawning; warm-up runs post-listen.
   */
  deferWarmup?: boolean;
}

export async function createEscaqueApp(opts: CreateEscaqueAppOptions = {}): Promise<FastifyInstance> {
  shuttingDown = false;
  const db = getDb();

  if (!opts.deferWarmup) {
    await Promise.all([duckdb.ensureReady(), bloodBridge.ensureConnected()]);
    backgroundBloodWarmSettled = true;
    void duckdb.prewarm();
  }

  const startedAt = Date.now();
  const app = Fastify({
    logger: opts.logger ?? false,
    bodyLimit: 10 * 1024 * 1024, // 10 MB for Vision Base64 & PGN payloads
  });

  app.register(cors, {
    origin: true,
    credentials: true,
  });

  app.register(multipart, {
    limits: {
      fileSize: 120 * 1024 * 1024, // 120 MB PDF books
    },
  });

  await app.register(websocket);

  // Zero-dependency Brotli / Gzip response compression for dynamic compressible payloads > 1 KB
  app.addHook('onSend', async (request, reply, payload) => {
    if (staticHandledReplies.has(reply)) return payload;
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
  let cachedEngineAvailability: HealthProbeSnapshot['engines'] | null = null;
  let cachedEngineAvailabilityExpiresAt = 0;

  const probeEnginesAvailability = (forceRefresh: boolean): HealthProbeSnapshot['engines'] => {
    const now = Date.now();
    if (!forceRefresh && cachedEngineAvailability && cachedEngineAvailabilityExpiresAt > now) {
      return cachedEngineAvailability;
    }
    const vision = visionService.getStatus();
    const engines = {
      stockfish: Boolean(findStockfishBinary()),
      lc0: Boolean(findLc0Binary() && findLc0Weights()),
      maia3: true,
      vision: vision.available,
    };
    cachedEngineAvailability = engines;
    cachedEngineAvailabilityExpiresAt = now + HEALTH_PROBE_TTL_MS;
    return engines;
  };

  const readHealthProbe = async (forceRefresh: boolean): Promise<HealthProbeSnapshot> => {
    const now = Date.now();
    if (!forceRefresh && healthProbeCache && healthProbeCache.expiresAt > now) {
      return healthProbeCache;
    }

    // During deferred cold boot (first ~100ms), never block /api/health on Blood daemon spawn:
    // kick off background connect and answer immediately with live engine availability.
    if (opts.deferWarmup && !forceRefresh && !backgroundBloodWarmSettled) {
      void triggerBackgroundBloodConnect().then(() => {
        healthProbeCache = null;
      });
      return {
        bloodMode: 'ts-fallback',
        engines: probeEnginesAvailability(false),
        expiresAt: 0,
      };
    }

    if (healthProbeInFlight) return healthProbeInFlight;

    healthProbeInFlight = (async (): Promise<HealthProbeSnapshot> => {
      const blood = await bloodBridge.getStatus(forceRefresh);
      const engines = probeEnginesAvailability(forceRefresh);
      const ttl = blood.mode === 'blood-native' ? HEALTH_PROBE_TTL_MS : HEALTH_PROBE_FALLBACK_TTL_MS;
      const snapshot: HealthProbeSnapshot = {
        bloodMode: blood.mode,
        engines,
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

  // Serve built SolidJS SPA (apps/web/dist) with bounded in-memory Brotli/Gzip cache & Link preloads
  if (fs.existsSync(WEB_DIST_ROOT)) {
    const serveStaticFile = async (
      req: FastifyRequest,
      reply: FastifyReply,
      relPath: string,
      absPath: string
    ): Promise<boolean> => {
      const stat = fs.statSync(absPath, { throwIfNoEntry: false });
      if (!stat?.isFile()) return false;

      staticHandledReplies.add(reply);

      // Large uncacheable static files (> 4 MB) fall back to streaming safely without bloating RAM
      if (stat.size > STATIC_CACHE_MAX_FILE_BYTES) {
        const contentType = resolveMimeType(relPath);
        const etag = `W/"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}"`;
        reply.header('Cache-Control', resolveStaticCacheControl(relPath));
        reply.header('ETag', etag);
        reply.header('Last-Modified', stat.mtime.toUTCString());
        reply.header('X-Content-Type-Options', 'nosniff');
        if (isIfNoneMatchHit(req.headers['if-none-match'], etag)) {
          reply.code(304).send();
          return true;
        }
        reply.type(contentType);
        if (req.method === 'HEAD') {
          reply.header('Content-Length', stat.size);
          reply.code(200).send();
          return true;
        }
        reply.header('Content-Length', stat.size);
        reply.code(200).send(fs.createReadStream(absPath));
        return true;
      }

      const entry = await staticAssetCache.getOrLoad(relPath, absPath, stat);

      reply.header('Cache-Control', entry.cacheControl);
      reply.header('ETag', entry.etag);
      reply.header('Last-Modified', entry.lastModified);
      reply.header('X-Content-Type-Options', 'nosniff');
      if (entry.compressible) {
        appendVaryAcceptEncoding(reply);
      }
      if (entry.preloadLinkHeader) {
        reply.header('Link', entry.preloadLinkHeader);
      }

      if (isIfNoneMatchHit(req.headers['if-none-match'], entry.etag)) {
        reply.code(304).send();
        return true;
      }

      const encoding = entry.compressible ? selectResponseEncoding(req.headers['accept-encoding']) : null;
      const compressed = encoding ? await staticAssetCache.getCompressed(entry, encoding) : null;
      const body = compressed ?? entry.raw;

      reply.type(entry.contentType);
      if (compressed && encoding) {
        reply.header('Content-Encoding', encoding);
      }
      reply.header('Content-Length', body.byteLength);

      if (req.method === 'HEAD') {
        reply.code(200).send();
        return true;
      }

      reply.code(200).send(body);
      return true;
    };

    const indexAbsPath = path.join(WEB_DIST_ROOT, 'index.html');
    const serveIndex = async (req: FastifyRequest, reply: FastifyReply) => {
      const served = await serveStaticFile(req, reply, 'index.html', indexAbsPath);
      if (!served) {
        return reply
          .code(404)
          .send({ error: { code: 'SPA_NOT_BUILT', message: 'Frontend no compilado aún.' } });
      }
      return reply;
    };

    const serveWildcardStatic = async (req: FastifyRequest, reply: FastifyReply) => {
      const target = resolveSafeStaticTarget(req.url);
      if (target) {
        const served = await serveStaticFile(req, reply, target.relPath, target.absPath);
        if (served) return reply;
      }
      return reply.code(404).send({
        error: {
          code: 'NOT_FOUND',
          message: `Recurso estático no encontrado: ${req.url}`,
        },
      });
    };

    // Fastify 5 exposes matching HEAD routes automatically for every GET route (exposeHeadRoutes: true)
    app.get('/', serveIndex);
    app.get('/assets/*', serveWildcardStatic);
    app.get('/pieces/*', serveWildcardStatic);
    app.get('/brand/*', serveWildcardStatic);
    app.get('/sounds/*', serveWildcardStatic);

    app.setNotFoundHandler(async (req, reply) => {
      if (req.url.startsWith('/api/') || req.url.startsWith('/ws/')) {
        return reply.code(404).send({
          error: {
            code: 'NOT_FOUND',
            message: `Ruta no encontrada: ${req.method} ${req.url}`,
          },
        });
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return reply.code(404).send({
          error: {
            code: 'NOT_FOUND',
            message: `Ruta no encontrada: ${req.method} ${req.url}`,
          },
        });
      }
      const target = resolveSafeStaticTarget(req.url);
      if (target) {
        const served = await serveStaticFile(req, reply, target.relPath, target.absPath);
        if (served) return reply;
      }
      return serveIndex(req, reply);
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
  shuttingDown = true;
  backgroundBloodWarmSettled = false;
  backgroundBloodWarmPromise = null;
  staticAssetCache.clear();
  await Promise.allSettled([
    bloodBridge.shutdown(),
    maiaService.shutdown(),
    stockfishWarmPool.shutdown(),
    duckdb.close(),
  ]);
}

import fs from 'node:fs';
import path from 'node:path';
import { APP_STAGE, APP_VERSION } from '@escaque/shared';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyInstance } from 'fastify';
import { bloodBridge } from './bridge/blood-bridge.js';
import { duckdb } from './db/duckdb.js';
import { getDb } from './db/sqlite.js';
import { maiaService } from './engines/maia-service.js';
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
import { registerEngineWebSocket } from './ws/engine-ws.js';

export async function createEscaqueApp(opts: { logger?: boolean } = {}): Promise<FastifyInstance> {
  ensureDirectories();
  const db = getDb();
  await duckdb.ensureReady();
  await bloodBridge.ensureConnected();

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

  // Unified API Health Check
  app.get('/api/health', async () => {
    const blood = await bloodBridge.getStatus();
    const vision = visionService.getStatus();
    const runtime =
      typeof (globalThis as Record<string, unknown>).Bun !== 'undefined'
        ? `bun-${((globalThis as Record<string, unknown>).Bun as { version?: string }).version ?? '1'}`
        : `node-${process.version}`;

    return {
      status: 'ok',
      app: 'devandchess',
      brand: 'DevandChess',
      version: APP_VERSION,
      stage: APP_STAGE,
      runtime,
      sqliteDriver: db.driver,
      uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      bloodMode: blood.mode,
      duckdbReady: duckdb.isReady(),
      engines: {
        stockfish: Boolean(findStockfishBinary()),
        lc0: Boolean(findLc0Binary() && findLc0Weights()),
        maia3: true,
        vision: vision.available,
      },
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

  // Serve built SolidJS SPA (apps/web/dist) in production
  if (fs.existsSync(WEB_DIST_DIR)) {
    await app.register(fastifyStatic, {
      root: WEB_DIST_DIR,
      prefix: '/',
      wildcard: false,
    });

    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/') || req.url.startsWith('/ws/')) {
        return reply.code(404).send({
          error: {
            code: 'NOT_FOUND',
            message: `Ruta no encontrada: ${req.method} ${req.url}`,
          },
        });
      }
      const indexFile = path.join(WEB_DIST_DIR, 'index.html');
      if (fs.existsSync(indexFile)) {
        return reply.type('text/html; charset=utf-8').send(fs.createReadStream(indexFile));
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

  return app;
}

export async function shutdownEscaqueServices(): Promise<void> {
  await Promise.allSettled([bloodBridge.shutdown(), maiaService.shutdown(), duckdb.close()]);
}

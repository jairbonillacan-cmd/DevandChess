import { createEscaqueApp, shutdownEscaqueServices, warmEscaqueBackgroundServices } from './app.js';
import { analyticsDb } from './db/duckdb.js';
import { closeDb, getDb } from './db/sqlite.js';
import { stockfishWarmPool } from './engines/uci-session.js';
import { resolveDefaultStockfishConfig } from './ws/engine-ws.js';

const HOST = process.env.DEVANDCHESS_HOST || process.env.ESCAQUE_HOST || '127.0.0.1';
const PORT = Number(process.env.DEVANDCHESS_PORT || process.env.ESCAQUE_PORT || 3141);
const DUCKDB_WARMUP_DELAY_MS = 100;

async function main() {
  // Fast SQLite WAL open (PRAGMA user_version skips redundant DDL & schema inspections)
  getDb();

  // Build Fastify & bind HTTP port FIRST without blocking on DuckDB, Blood, or Stockfish
  const app = await createEscaqueApp({ logger: false, deferWarmup: true });

  let duckWarmTimer: ReturnType<typeof setTimeout> | null = null;
  const gracefulStop = async () => {
    if (duckWarmTimer) {
      clearTimeout(duckWarmTimer);
      duckWarmTimer = null;
    }
    try {
      await app.close();
      await shutdownEscaqueServices();
      closeDb();
    } finally {
      process.exit(0);
    }
  };

  process.once('SIGINT', () => void gracefulStop());
  process.once('SIGTERM', () => void gracefulStop());

  await app.listen({ host: HOST, port: PORT });
  console.log(`[devandchess-api] DevandChess escuchando en http://${HOST}:${PORT}`);

  // Immediately after port binding, start zero-block background warmers (Blood, static assets,
  // profile cache, Stockfish 19 standby), then yield briefly so initial /api/health & index.html
  // requests fly out before @duckdb/node-api's native DLL loads.
  setImmediate(() => {
    void warmEscaqueBackgroundServices().catch(() => {});
    void stockfishWarmPool.warmUp(resolveDefaultStockfishConfig()).catch(() => {});
    duckWarmTimer = setTimeout(() => {
      duckWarmTimer = null;
      void analyticsDb
        .ensureReady()
        .then(() => analyticsDb.prewarm())
        .catch(() => {});
    }, DUCKDB_WARMUP_DELAY_MS);
    duckWarmTimer.unref?.();
  });
}

main().catch((err) => {
  console.error('[devandchess-api] Error fatal al iniciar:', err);
  process.exit(1);
});

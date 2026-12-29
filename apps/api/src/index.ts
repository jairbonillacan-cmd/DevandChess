import { createEscaqueApp, shutdownEscaqueServices } from './app.js';
import { closeDb } from './db/sqlite.js';

const HOST = process.env.DEVANDCHESS_HOST || process.env.ESCAQUE_HOST || '127.0.0.1';
const PORT = Number(process.env.DEVANDCHESS_PORT || process.env.ESCAQUE_PORT || 3141);

async function main() {
  const app = await createEscaqueApp({ logger: false });

  const gracefulStop = async () => {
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
}

main().catch((err) => {
  console.error('[devandchess-api] Error fatal al iniciar:', err);
  process.exit(1);
});

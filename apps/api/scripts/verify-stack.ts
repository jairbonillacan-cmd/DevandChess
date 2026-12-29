import { createEscaqueApp, shutdownEscaqueServices } from '../src/app.js';
import { closeDb } from '../src/db/sqlite.js';

async function main() {
  const app = await createEscaqueApp({ logger: false });
  try {
    const health = JSON.parse((await app.inject({ method: 'GET', url: '/api/health' })).body);
    const blood = JSON.parse((await app.inject({ method: 'GET', url: '/api/blood/status?refresh=1' })).body);
    const puzzles = JSON.parse((await app.inject({ method: 'GET', url: '/api/puzzles/stats' })).body);
    const eco = JSON.parse(
      (await app.inject({ method: 'GET', url: '/api/openings/eco/search?limit=1' })).body
    );
    const vision = JSON.parse((await app.inject({ method: 'GET', url: '/api/vision/status' })).body);
    const sfBench = JSON.parse(
      (await app.inject({ method: 'POST', url: '/api/engines/stockfish-19/benchmark', payload: {} })).body
    );
    const lc0Bench = JSON.parse(
      (
        await app.inject({
          method: 'POST',
          url: '/api/engines/lc0-directml/benchmark',
          payload: { nodesLimit: 200 },
        })
      ).body
    );
    const maiaBench = JSON.parse(
      (await app.inject({ method: 'POST', url: '/api/engines/maia3-local/benchmark', payload: {} })).body
    );

    console.log(
      JSON.stringify(
        {
          health,
          blood,
          puzzlesTotal: puzzles.totalInParquet,
          ecoTotal: eco.totalCount,
          vision,
          benchmarks: { stockfish: sfBench, lc0: lc0Bench, maia3: maiaBench },
        },
        null,
        2
      )
    );
  } finally {
    await app.close();
    await shutdownEscaqueServices();
    closeDb();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

import { Chess } from 'chess.js';
import type { FastifyInstance } from 'fastify';
import { bloodBridge } from '../bridge/blood-bridge.js';
import { duckdb } from '../db/duckdb.js';
import { getDb, touchDailyActivity } from '../db/sqlite.js';
import { sendApiError } from '../utils/http.js';

const FALLBACK_HANGING_FENS = [
  'r1bqk2r/pppp1ppp/2n2n2/4p3/1bB1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 4 5',
  'r1bqkbnr/pppp1ppp/8/4n3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 4',
  'r2q1rk1/ppp2ppp/2np1n2/2b1p3/2B1P1b1/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 2 7',
];

export async function registerCalculationRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/calculation/hanging-position', async (req) => {
    const q = (req.query ?? {}) as { minRating?: string; maxRating?: string };
    const minRating = Number(q.minRating ?? 1000);
    const maxRating = Number(q.maxRating ?? 1700);

    // Sample candidate positions from DuckDB puzzles.parquet and inspect via Blood Core
    const { puzzles } = await duckdb.queryNextPuzzles({
      mode: 'adaptive',
      minRating,
      maxRating,
      limit: 12,
    });

    for (const p of puzzles) {
      // Apply the opponent setup move (movesUci[0]) so the board reflects the live tactical state
      let candidateFen = p.fen;
      if (p.movesUci[0] && p.movesUci[0].length >= 4) {
        try {
          const chess = new Chess(p.fen);
          const uci = p.movesUci[0];
          const mv = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
          if (mv) candidateFen = chess.fen();
        } catch {
          // keep original fen
        }
      }

      try {
        const inspection = await bloodBridge.inspectFen({ fen: candidateFen });
        const undefendedSquares = inspection.hangingPieces
          .filter((h) => h.status === 'undefended')
          .map((h) => h.square);
        if (undefendedSquares.length > 0) {
          return {
            fen: candidateFen,
            puzzleId: p.id,
            rating: p.rating,
            inspection,
            undefendedSquares,
          };
        }
      } catch {
        // skip invalid candidate
      }
    }

    const fallbackFen = FALLBACK_HANGING_FENS[Math.floor(Math.random() * FALLBACK_HANGING_FENS.length)];
    const inspection = await bloodBridge.inspectFen({ fen: fallbackFen });
    const undefendedSquares = inspection.hangingPieces
      .filter((h) => h.status === 'undefended')
      .map((h) => h.square);

    return {
      fen: fallbackFen,
      inspection,
      undefendedSquares,
    };
  });

  app.post('/api/calculation/log', async (req, reply) => {
    const db = getDb();
    const body = (req.body ?? {}) as {
      drillType?: string;
      score?: number;
      total?: number;
      durationSec?: number;
    };
    if (!body.drillType || body.total === undefined) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'drillType y total son obligatorios.');
    }

    const score = Math.max(0, Number(body.score ?? 0));
    const total = Math.max(1, Number(body.total));
    const durationSec = Math.max(0, Math.round(Number(body.durationSec ?? 0)));

    db.prepare(`
      INSERT INTO calculation_stats (drill_type, score, total, duration_sec)
      VALUES (?, ?, ?, ?)
    `).run(body.drillType, score, total, durationSec);

    touchDailyActivity(db, {
      calculation_drills: 1,
      study_minutes: Math.max(1, Math.round(durationSec / 60)),
    });

    return { recorded: true };
  });

  app.get('/api/calculation/stats', async () => {
    const db = getDb();
    const rows = db
      .prepare(
        'SELECT drill_type, score, total, duration_sec, created_at FROM calculation_stats ORDER BY created_at DESC LIMIT 200'
      )
      .all();

    const byDrill: Record<
      string,
      {
        sessions: number;
        bestScore: number;
        avgAccuracy: number;
        recent: Array<{ score: number; total: number; durationSec: number; createdAt: string }>;
      }
    > = {};

    for (const r of rows) {
      const drill = String(r.drill_type);
      const score = Number(r.score);
      const total = Math.max(1, Number(r.total));
      const entry = byDrill[drill] ?? {
        sessions: 0,
        bestScore: 0,
        avgAccuracy: 0,
        recent: [],
      };
      const prevSum = entry.avgAccuracy * entry.sessions;
      entry.sessions++;
      entry.bestScore = Math.max(entry.bestScore, score);
      entry.avgAccuracy = Number(((prevSum + (score / total) * 100) / entry.sessions).toFixed(1));
      if (entry.recent.length < 10) {
        entry.recent.push({
          score,
          total,
          durationSec: Number(r.duration_sec),
          createdAt: String(r.created_at),
        });
      }
      byDrill[drill] = entry;
    }

    return { byDrill };
  });
}

import { countPiecesOnBoard } from '@escaque/shared';
import type { FastifyInstance } from 'fastify';
import { ENDGAME_LESSONS } from '../db/seeds/endgames.js';
import { getDb, touchDailyActivity } from '../db/sqlite.js';

export async function registerEndgameRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/endgames', async () => {
    const db = getDb();
    const progressRows = db.prepare('SELECT * FROM endgame_progress').all();
    const map = new Map(progressRows.map((r) => [String(r.lesson_id), r]));

    return {
      lessons: ENDGAME_LESSONS.map((lesson) => {
        const p = map.get(lesson.id);
        return {
          ...lesson,
          completed: Boolean(p?.completed),
          attempts: Number(p?.attempts ?? 0),
          bestMoves: p?.best_moves !== null && p?.best_moves !== undefined ? Number(p.best_moves) : null,
        };
      }),
    };
  });

  app.post('/api/endgames/:id/progress', async (req) => {
    const db = getDb();
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as {
      completed?: boolean;
      movesCount?: number;
      movesUsed?: number;
    };
    const moves = body.movesCount ?? body.movesUsed ?? null;

    db.prepare(`
      INSERT INTO endgame_progress (lesson_id, completed, attempts, best_moves, last_practiced)
      VALUES (?, ?, 1, ?, datetime('now'))
      ON CONFLICT(lesson_id) DO UPDATE SET
        completed = MAX(completed, excluded.completed),
        attempts = attempts + 1,
        best_moves = CASE
          WHEN excluded.completed = 1 AND excluded.best_moves IS NOT NULL
               AND (best_moves IS NULL OR excluded.best_moves < best_moves)
          THEN excluded.best_moves
          ELSE best_moves
        END,
        last_practiced = datetime('now')
    `).run(id, body.completed ? 1 : 0, moves);

    touchDailyActivity(db, { endgames_practiced: 1, study_minutes: 5 });

    const row = db.prepare('SELECT * FROM endgame_progress WHERE lesson_id = ?').get(id);
    return {
      lessonId: id,
      completed: Boolean(row?.completed),
      attempts: Number(row?.attempts ?? 1),
      bestMoves: row?.best_moves !== null && row?.best_moves !== undefined ? Number(row.best_moves) : null,
    };
  });

  app.get('/api/endgames/syzygy', async (req) => {
    const db = getDb();
    const { fen } = (req.query ?? {}) as { fen?: string };
    if (!fen) {
      return { cached: false, available: false, data: null, reason: 'FEN requerido' };
    }

    const pieceCount = countPiecesOnBoard(fen);
    if (pieceCount > 7) {
      return {
        cached: false,
        available: false,
        pieceCount,
        data: null,
        reason:
          'Syzygy Tablebase cubre exactamente hasta 7 piezas en el tablero. Usa Stockfish local para esta posición.',
      };
    }

    const cached = db.prepare('SELECT response_json FROM syzygy_cache WHERE fen = ?').get(fen) as
      | { response_json: string }
      | undefined;
    if (cached) {
      return {
        cached: true,
        available: true,
        pieceCount,
        data: JSON.parse(cached.response_json),
      };
    }

    try {
      const url = `https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'DevandChess/1.0' },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) {
        return {
          cached: false,
          available: false,
          pieceCount,
          data: null,
          offline: true,
          reason: `Tablebase HTTP ${res.status}`,
        };
      }
      const data = await res.json();
      db.prepare('INSERT OR REPLACE INTO syzygy_cache (fen, response_json) VALUES (?, ?)').run(
        fen,
        JSON.stringify(data)
      );
      return { cached: false, available: true, pieceCount, data };
    } catch {
      return {
        cached: false,
        available: false,
        pieceCount,
        data: null,
        offline: true,
        reason: 'Sin conexión a Lichess Tablebase (Stockfish local sigue activo offline).',
      };
    }
  });
}

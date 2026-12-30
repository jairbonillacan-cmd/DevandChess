import {
  createInitialFsrsState,
  describeIntervalEs,
  type FsrsCardRecord,
  type FsrsCardType,
  type FsrsGrade,
  reviewFsrsCard,
  type WoodpeckerCycle,
  type WoodpeckerSet,
} from '@escaque/shared';
import type { FastifyInstance } from 'fastify';
import { duckdb } from '../db/duckdb.js';
import { getDb, touchDailyActivity } from '../db/sqlite.js';
import {
  getCachedPuzzleStats,
  invalidateProfileCache,
  invalidatePuzzleStatsCache,
  setCachedPuzzleStats,
} from '../utils/cache.js';
import { sendApiError } from '../utils/http.js';

function mapFsrsCard(row: Record<string, unknown>): FsrsCardRecord {
  return {
    id: String(row.id),
    cardType: String(row.card_type) as FsrsCardType,
    refId: String(row.ref_id),
    title: String(row.title),
    fen: String(row.fen),
    solutionUci: JSON.parse(String(row.solution_uci || '[]')) as string[],
    promptNote: String(row.prompt_note ?? ''),
    due: String(row.due),
    stability: Number(row.stability),
    difficulty: Number(row.difficulty),
    elapsedDays: Number(row.elapsed_days),
    scheduledDays: Number(row.scheduled_days),
    reps: Number(row.reps),
    lapses: Number(row.lapses),
    state: Number(row.state),
    lastReview: row.last_review ? String(row.last_review) : null,
  };
}

function mapCycle(row: Record<string, unknown>): WoodpeckerCycle {
  return {
    id: String(row.id),
    setId: String(row.set_id),
    cycleNumber: Number(row.cycle_number),
    solvedCount: Number(row.solved_count),
    correctCount: Number(row.correct_count),
    totalPuzzles: Number(row.total_puzzles),
    elapsedSeconds: Number(row.elapsed_seconds),
    status: String(row.status) as 'active' | 'completed',
    currentIndex: Number(row.current_index),
    startedAt: String(row.started_at),
    completedAt: row.completed_at ? String(row.completed_at) : null,
  };
}

export async function registerPuzzleRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/puzzles/stats', async () => {
    const db = getDb();
    const today = new Date().toISOString().slice(0, 10);
    const cached = getCachedPuzzleStats(db.dbPath, today);
    if (cached) return cached;

    const meta = await duckdb.getPuzzleMetadata();
    const todayRow = db.prepare('SELECT puzzles_solved FROM daily_logs WHERE date = ?').get(today) as
      | { puzzles_solved: number }
      | undefined;
    const sevenDaysAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const accRow = db
      .prepare(
        'SELECT COUNT(*) AS total, COALESCE(SUM(solved), 0) AS ok FROM puzzle_attempts WHERE created_at >= ?'
      )
      .get(sevenDaysAgo) as { total: number; ok: number };
    const profile = db.prepare('SELECT tactical_rating FROM user_profile WHERE id = 1').get() as {
      tactical_rating: number;
    };

    const accuracy7d =
      Number(accRow.total) > 0 ? Math.round((Number(accRow.ok) / Number(accRow.total)) * 100) : 0;

    const snapshot = {
      totalInParquet: meta.totalInParquet,
      minRating: meta.minRating,
      maxRating: meta.maxRating,
      solvedToday: Number(todayRow?.puzzles_solved ?? 0),
      accuracy7d,
      tacticalRating: Number(profile?.tactical_rating ?? 1000),
      ratingBuckets: meta.ratingBuckets,
    };
    setCachedPuzzleStats(db.dbPath, today, snapshot);
    return snapshot;
  });

  app.get('/api/puzzles/themes', async (_req, reply) => {
    reply.header('Cache-Control', 'public, max-age=3600');
    const themes = await duckdb.getPuzzleThemes();
    return { themes };
  });

  app.get('/api/puzzles/next', async (req) => {
    const db = getDb();
    const q = (req.query ?? {}) as {
      mode?: string;
      minRating?: string;
      maxRating?: string;
      theme?: string;
      excludeIds?: string;
      limit?: string;
    };

    const profile = db.prepare('SELECT tactical_rating FROM user_profile WHERE id = 1').get() as {
      tactical_rating: number;
    };
    const baseRating = Number(profile?.tactical_rating ?? 1000);
    const mode = q.mode || 'adaptive';

    let minRating = q.minRating ? Number(q.minRating) : baseRating - 140;
    let maxRating = q.maxRating ? Number(q.maxRating) : baseRating + 140;

    if (mode === 'storm' && !q.minRating && !q.maxRating) {
      minRating = 500;
      maxRating = 1600;
    } else if (mode === 'blindfold' && !q.minRating && !q.maxRating) {
      minRating = Math.max(500, baseRating - 300);
      maxRating = Math.max(950, baseRating - 50);
    }

    const excludeIds = (q.excludeIds ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const limit = Math.max(1, Math.min(50, Number(q.limit ?? (mode === 'storm' ? 20 : 1))));

    const result = await duckdb.queryNextPuzzles({
      mode,
      minRating,
      maxRating,
      theme: q.theme,
      excludeIds,
      limit,
    });

    return {
      puzzles: result.puzzles,
      puzzle: result.puzzles[0] ?? null,
      queryMs: result.queryMs,
    };
  });

  app.post('/api/puzzles/attempt', async (req, reply) => {
    const db = getDb();
    const body = (req.body ?? {}) as {
      puzzleId?: string;
      mode?: string;
      solved?: boolean;
      timeMs?: number;
      puzzleRating?: number;
    };
    if (!body.puzzleId) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'puzzleId es obligatorio.');
    }

    const profile = db.prepare('SELECT tactical_rating FROM user_profile WHERE id = 1').get() as {
      tactical_rating: number;
    };
    const ratingBefore = Number(profile?.tactical_rating ?? 1000);
    const puzzleRating = Number(body.puzzleRating ?? ratingBefore);
    const expected = 1 / (1 + 10 ** ((puzzleRating - ratingBefore) / 400));
    const score = body.solved ? 1 : 0;
    const kFactor = 28;
    const delta = Math.round(kFactor * (score - expected));
    const ratingAfter = Math.max(400, Math.min(2800, ratingBefore + delta));

    db.prepare(`
      INSERT INTO puzzle_attempts (puzzle_id, mode, solved, time_ms, rating_before, rating_after)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      body.puzzleId,
      body.mode || 'adaptive',
      score,
      Math.round(body.timeMs ?? 0),
      ratingBefore,
      ratingAfter
    );

    db.prepare('UPDATE user_profile SET tactical_rating = ? WHERE id = 1').run(ratingAfter);
    invalidateProfileCache();
    invalidatePuzzleStatsCache();
    touchDailyActivity(db, {
      puzzles_solved: 1,
      puzzles_correct: score,
      study_minutes: 1,
    });

    let addedToFsrs = false;
    if (!body.solved) {
      const [puzzle] = await duckdb.getPuzzlesByIds([body.puzzleId]);
      if (puzzle) {
        const init = createInitialFsrsState();
        const res = db
          .prepare(`
          INSERT OR IGNORE INTO fsrs_cards
            (id, card_type, ref_id, title, fen, solution_uci, prompt_note, due, stability, difficulty, elapsed_days, scheduled_days, reps, lapses, state, last_review)
          VALUES (?, 'puzzle', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
          .run(
            `fsrs-puz-${puzzle.id}`,
            puzzle.id,
            `Táctica fallada (${puzzle.rating} ELO)`,
            puzzle.fen,
            JSON.stringify(puzzle.movesUci),
            `Temas: ${puzzle.themes.slice(0, 4).join(', ')}`,
            init.due,
            init.stability,
            init.difficulty,
            init.elapsedDays,
            init.scheduledDays,
            init.reps,
            init.lapses,
            init.state,
            init.lastReview
          );
        addedToFsrs = res.changes > 0;
      }
    }

    return {
      ratingBefore,
      ratingAfter,
      delta,
      addedToFsrs,
    };
  });

  // ==================== MÉTODO WOODPECKER ====================

  app.get('/api/puzzles/woodpecker', async () => {
    const db = getDb();
    const setsRows = db.prepare('SELECT * FROM woodpecker_sets ORDER BY created_at DESC').all();
    const cyclesStmt = db.prepare(
      'SELECT * FROM woodpecker_cycles WHERE set_id = ? ORDER BY cycle_number ASC'
    );

    const sets: WoodpeckerSet[] = setsRows.map((s) => {
      const cycles = cyclesStmt.all(String(s.id)).map(mapCycle);
      return {
        id: String(s.id),
        name: String(s.name),
        description: String(s.description ?? ''),
        minRating: Number(s.min_rating),
        maxRating: Number(s.max_rating),
        themes: JSON.parse(String(s.themes || '[]')) as string[],
        puzzleIds: JSON.parse(String(s.puzzle_ids || '[]')) as string[],
        createdAt: String(s.created_at),
        cycles,
      };
    });

    return { sets };
  });

  app.post('/api/puzzles/woodpecker', async (req, reply) => {
    const db = getDb();
    const body = (req.body ?? {}) as {
      name?: string;
      description?: string;
      count?: number;
      minRating?: number;
      maxRating?: number;
      themes?: string[];
    };

    const count = Math.max(5, Math.min(250, Number(body.count ?? 50)));
    const minRating = Number(body.minRating ?? 900);
    const maxRating = Number(body.maxRating ?? 1400);
    const themes = Array.isArray(body.themes) ? body.themes : [];

    const sampled = await duckdb.sampleWoodpeckerPuzzles({ count, minRating, maxRating, themes });
    if (sampled.length === 0) {
      return sendApiError(
        reply,
        404,
        'NO_PUZZLES',
        'No se encontraron puzzles en ese rango para el set Woodpecker.'
      );
    }

    const setId = `wp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const cycleId = `wpc-${Date.now()}-1`;
    const puzzleIds = sampled.map((p) => p.id);
    const name = body.name?.trim() || `Set Woodpecker ${minRating}-${maxRating} (${puzzleIds.length})`;

    db.prepare(`
      INSERT INTO woodpecker_sets (id, name, description, min_rating, max_rating, themes, puzzle_ids)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      setId,
      name,
      body.description?.trim() ?? '',
      minRating,
      maxRating,
      JSON.stringify(themes),
      JSON.stringify(puzzleIds)
    );

    db.prepare(`
      INSERT INTO woodpecker_cycles (id, set_id, cycle_number, solved_count, correct_count, total_puzzles, elapsed_seconds, status, current_index)
      VALUES (?, ?, 1, 0, 0, ?, 0, 'active', 0)
    `).run(cycleId, setId, puzzleIds.length);

    const setRow = db.prepare('SELECT * FROM woodpecker_sets WHERE id = ?').get(setId)!;
    const cycleRow = db.prepare('SELECT * FROM woodpecker_cycles WHERE id = ?').get(cycleId)!;

    const result: WoodpeckerSet = {
      id: String(setRow.id),
      name: String(setRow.name),
      description: String(setRow.description ?? ''),
      minRating: Number(setRow.min_rating),
      maxRating: Number(setRow.max_rating),
      themes: JSON.parse(String(setRow.themes || '[]')) as string[],
      puzzleIds,
      createdAt: String(setRow.created_at),
      cycles: [mapCycle(cycleRow)],
    };
    return result;
  });

  app.get('/api/puzzles/woodpecker/:setId/puzzles', async (req, reply) => {
    const db = getDb();
    const { setId } = req.params as { setId: string };
    const row = db.prepare('SELECT * FROM woodpecker_sets WHERE id = ?').get(setId);
    if (!row) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Set Woodpecker no encontrado.');
    }

    const puzzleIds = JSON.parse(String(row.puzzle_ids || '[]')) as string[];
    const puzzles = await duckdb.getPuzzlesByIds(puzzleIds);
    const cycles = db
      .prepare('SELECT * FROM woodpecker_cycles WHERE set_id = ? ORDER BY cycle_number ASC')
      .all(setId)
      .map(mapCycle);

    return {
      set: {
        id: String(row.id),
        name: String(row.name),
        description: String(row.description ?? ''),
        minRating: Number(row.min_rating),
        maxRating: Number(row.max_rating),
        themes: JSON.parse(String(row.themes || '[]')) as string[],
        puzzleIds,
        createdAt: String(row.created_at),
        cycles,
      },
      puzzles,
    };
  });

  app.post('/api/puzzles/woodpecker/:setId/cycles', async (req, reply) => {
    const db = getDb();
    const { setId } = req.params as { setId: string };
    const row = db.prepare('SELECT * FROM woodpecker_sets WHERE id = ?').get(setId);
    if (!row) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Set Woodpecker no encontrado.');
    }

    const puzzleIds = JSON.parse(String(row.puzzle_ids || '[]')) as string[];
    const maxCycle = db
      .prepare('SELECT COALESCE(MAX(cycle_number), 0) AS n FROM woodpecker_cycles WHERE set_id = ?')
      .get(setId) as { n: number };
    const nextNum = Number(maxCycle.n) + 1;
    const cycleId = `wpc-${Date.now()}-${nextNum}`;

    db.prepare(`
      INSERT INTO woodpecker_cycles (id, set_id, cycle_number, solved_count, correct_count, total_puzzles, elapsed_seconds, status, current_index)
      VALUES (?, ?, ?, 0, 0, ?, 0, 'active', 0)
    `).run(cycleId, setId, nextNum, puzzleIds.length);

    const created = db.prepare('SELECT * FROM woodpecker_cycles WHERE id = ?').get(cycleId)!;
    return mapCycle(created);
  });

  app.post('/api/puzzles/woodpecker/cycles/:cycleId/progress', async (req, reply) => {
    const db = getDb();
    const { cycleId } = req.params as { cycleId: string };
    const existing = db.prepare('SELECT * FROM woodpecker_cycles WHERE id = ?').get(cycleId);
    if (!existing) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Ciclo Woodpecker no encontrado.');
    }

    const body = (req.body ?? {}) as {
      solvedDelta?: number;
      correctDelta?: number;
      elapsedSeconds?: number;
      currentIndex?: number;
      completed?: boolean;
    };

    const nextSolved = Number(existing.solved_count) + Number(body.solvedDelta ?? 0);
    const nextCorrect = Number(existing.correct_count) + Number(body.correctDelta ?? 0);
    const total = Number(existing.total_puzzles);
    const nextIndex = body.currentIndex !== undefined ? body.currentIndex : Number(existing.current_index);
    const isCompleted = Boolean(body.completed || nextSolved >= total);

    db.prepare(`
      UPDATE woodpecker_cycles
      SET solved_count = ?, correct_count = ?, elapsed_seconds = ?, current_index = ?,
          status = ?, completed_at = CASE WHEN ? = 1 THEN COALESCE(completed_at, datetime('now')) ELSE completed_at END
      WHERE id = ?
    `).run(
      nextSolved,
      nextCorrect,
      body.elapsedSeconds !== undefined ? Number(body.elapsedSeconds) : Number(existing.elapsed_seconds),
      nextIndex,
      isCompleted ? 'completed' : 'active',
      isCompleted ? 1 : 0,
      cycleId
    );

    if ((body.solvedDelta ?? 0) > 0) {
      touchDailyActivity(db, {
        puzzles_solved: body.solvedDelta ?? 0,
        puzzles_correct: body.correctDelta ?? 0,
        study_minutes: 1,
      });
    }

    const updated = db.prepare('SELECT * FROM woodpecker_cycles WHERE id = ?').get(cycleId)!;
    return mapCycle(updated);
  });

  app.delete('/api/puzzles/woodpecker/:setId', async (req) => {
    const db = getDb();
    const { setId } = req.params as { setId: string };
    db.prepare('DELETE FROM woodpecker_sets WHERE id = ?').run(setId);
    return { deleted: true };
  });

  // ==================== MAZO FSRS v6 ====================

  app.get('/api/fsrs/due', async (req) => {
    const db = getDb();
    const q = (req.query ?? {}) as { type?: string; limit?: string; all?: string };
    const limit = Math.max(1, Math.min(200, Number(q.limit ?? 50)));
    const nowIso = new Date().toISOString();

    const where: string[] = [];
    const params: Array<string | number> = [];

    if (q.all !== '1') {
      where.push('due <= ?');
      params.push(nowIso);
    }
    if (q.type && q.type !== 'all') {
      where.push('card_type = ?');
      params.push(q.type);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM fsrs_cards ${whereSql}`).get(...params) as {
      cnt: number;
    };
    const rows = db
      .prepare(`SELECT * FROM fsrs_cards ${whereSql} ORDER BY due ASC LIMIT ?`)
      .all(...params, limit);

    return {
      cards: rows.map(mapFsrsCard),
      totalDue: Number(countRow.cnt),
    };
  });

  app.post('/api/fsrs/card', async (req, reply) => {
    const db = getDb();
    const body = (req.body ?? {}) as {
      cardType?: FsrsCardType;
      refId?: string;
      title?: string;
      fen?: string;
      solutionUci?: string[] | string;
      promptNote?: string;
    };
    if (!body.fen || !body.title) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'fen y title son obligatorios para la tarjeta FSRS.');
    }

    const cardType: FsrsCardType =
      body.cardType && ['puzzle', 'repertoire', 'endgame', 'blunder'].includes(body.cardType)
        ? body.cardType
        : 'blunder';
    const solutionList = Array.isArray(body.solutionUci)
      ? body.solutionUci
      : typeof body.solutionUci === 'string'
        ? body.solutionUci.trim().split(/\s+/).filter(Boolean)
        : [];
    const id = `fsrs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const init = createInitialFsrsState();

    db.prepare(`
      INSERT INTO fsrs_cards
        (id, card_type, ref_id, title, fen, solution_uci, prompt_note, due, stability, difficulty, elapsed_days, scheduled_days, reps, lapses, state, last_review)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      cardType,
      body.refId || id,
      body.title.trim(),
      body.fen.trim(),
      JSON.stringify(solutionList),
      body.promptNote ?? '',
      init.due,
      init.stability,
      init.difficulty,
      init.elapsedDays,
      init.scheduledDays,
      init.reps,
      init.lapses,
      init.state,
      init.lastReview
    );

    const row = db.prepare('SELECT * FROM fsrs_cards WHERE id = ?').get(id)!;
    return mapFsrsCard(row);
  });

  app.post('/api/fsrs/:cardId/review', async (req, reply) => {
    const db = getDb();
    const { cardId } = req.params as { cardId: string };
    const body = (req.body ?? {}) as { grade?: number };
    const grade = Number(body.grade ?? 3) as FsrsGrade;
    if (![1, 2, 3, 4].includes(grade)) {
      return sendApiError(
        reply,
        400,
        'INVALID_ARGS',
        'grade debe ser 1 (Otra vez), 2 (Difícil), 3 (Bien) o 4 (Fácil).'
      );
    }

    const row = db.prepare('SELECT * FROM fsrs_cards WHERE id = ?').get(cardId);
    if (!row) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Tarjeta FSRS no encontrada.');
    }

    const current = mapFsrsCard(row);
    const next = reviewFsrsCard(current, grade);

    db.prepare(`
      UPDATE fsrs_cards
      SET due = ?, stability = ?, difficulty = ?, elapsed_days = ?, scheduled_days = ?, reps = ?, lapses = ?, state = ?, last_review = ?
      WHERE id = ?
    `).run(
      next.due,
      next.stability,
      next.difficulty,
      next.elapsedDays,
      next.scheduledDays,
      next.reps,
      next.lapses,
      next.state,
      next.lastReview,
      cardId
    );

    touchDailyActivity(db, { fsrs_reviews: 1, study_minutes: 1 });

    const updated = mapFsrsCard(db.prepare('SELECT * FROM fsrs_cards WHERE id = ?').get(cardId)!);
    return {
      card: updated,
      nextIntervalEs: describeIntervalEs(updated.scheduledDays),
    };
  });
}

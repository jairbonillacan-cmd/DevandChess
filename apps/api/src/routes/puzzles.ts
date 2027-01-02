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
  getCachedProfile,
  getCachedPuzzleStats,
  invalidateProfileCache,
  invalidatePuzzleStatsCache,
  setCachedPuzzleStats,
} from '../utils/cache.js';
import { computeWeakEtag, isIfNoneMatchHit, sendApiError } from '../utils/http.js';

const PUZZLE_MODES = new Set(['adaptive', 'theme', 'storm', 'blindfold']);
const FSRS_CARD_TYPES = new Set<FsrsCardType>(['puzzle', 'repertoire', 'endgame', 'blunder']);
const FSRS_COLUMNS =
  'id, card_type, ref_id, title, fen, solution_uci, prompt_note, due, stability, difficulty, elapsed_days, scheduled_days, reps, lapses, state, last_review';
const WOODPECKER_CYCLE_COLUMNS =
  'id, set_id, cycle_number, solved_count, correct_count, total_puzzles, elapsed_seconds, status, current_index, started_at, completed_at';

function clampInt(raw: unknown, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(n)));
}

let cachedThemesPayload: { serialized: string; etag: string } | null = null;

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
    const cachedProfile = getCachedProfile(db.dbPath);
    const tacticalRating =
      cachedProfile?.tacticalRating ??
      Number(
        (
          db.prepare('SELECT tactical_rating FROM user_profile WHERE id = 1').get() as
            | { tactical_rating: number }
            | undefined
        )?.tactical_rating ?? 1000
      );

    const accuracy7d =
      Number(accRow.total) > 0 ? Math.round((Number(accRow.ok) / Number(accRow.total)) * 100) : 0;

    const snapshot = {
      totalInParquet: meta.totalInParquet,
      minRating: meta.minRating,
      maxRating: meta.maxRating,
      solvedToday: Number(todayRow?.puzzles_solved ?? 0),
      accuracy7d,
      tacticalRating,
      ratingBuckets: meta.ratingBuckets,
    };
    setCachedPuzzleStats(db.dbPath, today, snapshot);
    return snapshot;
  });

  app.get('/api/puzzles/themes', async (req, reply) => {
    reply.header('Cache-Control', 'public, max-age=3600');
    if (!cachedThemesPayload) {
      const themes = await duckdb.getPuzzleThemes();
      const serialized = JSON.stringify({ themes });
      const etag = computeWeakEtag(serialized);
      if (themes.length > 0) {
        cachedThemesPayload = { serialized, etag };
      } else {
        reply.header('ETag', etag);
        return reply.type('application/json; charset=utf-8').send(serialized);
      }
    }
    reply.header('ETag', cachedThemesPayload.etag);
    if (isIfNoneMatchHit(req.headers['if-none-match'], cachedThemesPayload.etag)) {
      return reply.code(304).send();
    }
    return reply.type('application/json; charset=utf-8').send(cachedThemesPayload.serialized);
  });

  app.get('/api/puzzles/next', async (req) => {
    const db = getDb();
    const q = (req.query ?? {}) as {
      mode?: string;
      minRating?: string;
      maxRating?: string;
      theme?: string;
      excludeIds?: string;
      exclude?: string;
      limit?: string;
    };

    const cachedProfile = getCachedProfile(db.dbPath);
    const baseRating =
      cachedProfile?.tacticalRating ??
      Number(
        (
          db.prepare('SELECT tactical_rating FROM user_profile WHERE id = 1').get() as
            | { tactical_rating: number }
            | undefined
        )?.tactical_rating ?? 1000
      );
    const mode = q.mode && PUZZLE_MODES.has(q.mode) ? q.mode : 'adaptive';

    let minRating =
      q.minRating !== undefined ? clampInt(q.minRating, baseRating - 140, 400, 3000) : baseRating - 140;
    let maxRating =
      q.maxRating !== undefined ? clampInt(q.maxRating, baseRating + 140, 400, 3000) : baseRating + 140;

    if (mode === 'storm' && q.minRating === undefined && q.maxRating === undefined) {
      minRating = 500;
      maxRating = 1600;
    } else if (mode === 'blindfold' && q.minRating === undefined && q.maxRating === undefined) {
      minRating = Math.max(500, baseRating - 300);
      maxRating = Math.max(950, baseRating - 50);
    }

    if (minRating > maxRating) {
      const tmp = minRating;
      minRating = maxRating;
      maxRating = tmp;
    }

    const rawExclude = q.excludeIds ?? q.exclude ?? '';
    const excludeIds = rawExclude
      ? [
          ...new Set(
            rawExclude
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          ),
        ].slice(0, 100)
      : [];

    const limit = clampInt(q.limit, mode === 'storm' ? 20 : 1, 1, 50);
    const theme = typeof q.theme === 'string' && q.theme.trim() ? q.theme.trim().slice(0, 48) : undefined;

    const result = await duckdb.queryNextPuzzles({
      mode,
      minRating,
      maxRating,
      theme,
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
    const puzzleId = typeof body.puzzleId === 'string' ? body.puzzleId.trim() : '';
    if (!puzzleId || puzzleId.length > 64) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'puzzleId es obligatorio.');
    }

    const profile = db.prepare('SELECT tactical_rating FROM user_profile WHERE id = 1').get() as {
      tactical_rating: number;
    };
    const ratingBefore = Number(profile?.tactical_rating ?? 1000);
    const puzzleRating = clampInt(body.puzzleRating, ratingBefore, 400, 3000);
    const timeMs = clampInt(body.timeMs, 0, 0, 3_600_000);
    const mode = body.mode && PUZZLE_MODES.has(body.mode) ? body.mode : 'adaptive';
    const expected = 1 / (1 + 10 ** ((puzzleRating - ratingBefore) / 400));
    const score = body.solved ? 1 : 0;
    const kFactor = 28;
    const delta = Math.round(kFactor * (score - expected));
    const ratingAfter = Math.max(400, Math.min(2800, ratingBefore + delta));

    db.prepare(`
      INSERT INTO puzzle_attempts (puzzle_id, mode, solved, time_ms, rating_before, rating_after)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(puzzleId, mode, score, timeMs, ratingBefore, ratingAfter);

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
      const [puzzle] = await duckdb.getPuzzlesByIds([puzzleId]);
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
    const setsRows = db
      .prepare(
        'SELECT id, name, description, min_rating, max_rating, themes, puzzle_ids, created_at FROM woodpecker_sets ORDER BY created_at DESC'
      )
      .all();
    // Single bulk query eliminates N+1 cycle fetches across Woodpecker sets
    const allCycles = db
      .prepare(`SELECT ${WOODPECKER_CYCLE_COLUMNS} FROM woodpecker_cycles ORDER BY cycle_number ASC`)
      .all();
    const cyclesBySet = new Map<string, WoodpeckerCycle[]>();
    for (const row of allCycles) {
      const mapped = mapCycle(row);
      const bucket = cyclesBySet.get(mapped.setId);
      if (bucket) bucket.push(mapped);
      else cyclesBySet.set(mapped.setId, [mapped]);
    }

    const sets: WoodpeckerSet[] = setsRows.map((s) => {
      const setId = String(s.id);
      return {
        id: setId,
        name: String(s.name),
        description: String(s.description ?? ''),
        minRating: Number(s.min_rating),
        maxRating: Number(s.max_rating),
        themes: JSON.parse(String(s.themes || '[]')) as string[],
        puzzleIds: JSON.parse(String(s.puzzle_ids || '[]')) as string[],
        createdAt: String(s.created_at),
        cycles: cyclesBySet.get(setId) ?? [],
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

    const count = clampInt(body.count, 50, 5, 250);
    let minRating = clampInt(body.minRating, 900, 400, 3000);
    let maxRating = clampInt(body.maxRating, 1400, 400, 3000);
    if (minRating > maxRating) {
      const tmp = minRating;
      minRating = maxRating;
      maxRating = tmp;
    }
    const themes = Array.isArray(body.themes)
      ? body.themes
          .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
          .map((t) => t.trim().slice(0, 48))
          .slice(0, 12)
      : [];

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
    const name =
      (typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '') ||
      `Set Woodpecker ${minRating}-${maxRating} (${puzzleIds.length})`;
    const description = typeof body.description === 'string' ? body.description.trim().slice(0, 500) : '';

    db.prepare(`
      INSERT INTO woodpecker_sets (id, name, description, min_rating, max_rating, themes, puzzle_ids)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(setId, name, description, minRating, maxRating, JSON.stringify(themes), JSON.stringify(puzzleIds));

    db.prepare(`
      INSERT INTO woodpecker_cycles (id, set_id, cycle_number, solved_count, correct_count, total_puzzles, elapsed_seconds, status, current_index)
      VALUES (?, ?, 1, 0, 0, ?, 0, 'active', 0)
    `).run(cycleId, setId, puzzleIds.length);

    const setRow = db
      .prepare(
        'SELECT id, name, description, min_rating, max_rating, themes, created_at FROM woodpecker_sets WHERE id = ?'
      )
      .get(setId)!;
    const cycleRow = db
      .prepare(`SELECT ${WOODPECKER_CYCLE_COLUMNS} FROM woodpecker_cycles WHERE id = ?`)
      .get(cycleId)!;

    const result: WoodpeckerSet = {
      id: String(setRow.id),
      name: String(setRow.name),
      description: String(setRow.description ?? ''),
      minRating: Number(setRow.min_rating),
      maxRating: Number(setRow.max_rating),
      themes,
      puzzleIds,
      createdAt: String(setRow.created_at),
      cycles: [mapCycle(cycleRow)],
    };
    return result;
  });

  app.get('/api/puzzles/woodpecker/:setId/puzzles', async (req, reply) => {
    const db = getDb();
    const { setId } = req.params as { setId: string };
    const row = db
      .prepare(
        'SELECT id, name, description, min_rating, max_rating, themes, puzzle_ids, created_at FROM woodpecker_sets WHERE id = ?'
      )
      .get(setId);
    if (!row) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Set Woodpecker no encontrado.');
    }

    const puzzleIds = JSON.parse(String(row.puzzle_ids || '[]')) as string[];
    const puzzles = await duckdb.getPuzzlesByIds(puzzleIds);
    const cycles = db
      .prepare(
        `SELECT ${WOODPECKER_CYCLE_COLUMNS} FROM woodpecker_cycles WHERE set_id = ? ORDER BY cycle_number ASC`
      )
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
    const row = db.prepare('SELECT puzzle_ids FROM woodpecker_sets WHERE id = ?').get(setId);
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

    const created = db
      .prepare(`SELECT ${WOODPECKER_CYCLE_COLUMNS} FROM woodpecker_cycles WHERE id = ?`)
      .get(cycleId)!;
    return mapCycle(created);
  });

  app.post('/api/puzzles/woodpecker/cycles/:cycleId/progress', async (req, reply) => {
    const db = getDb();
    const { cycleId } = req.params as { cycleId: string };
    const existing = db
      .prepare(`SELECT ${WOODPECKER_CYCLE_COLUMNS} FROM woodpecker_cycles WHERE id = ?`)
      .get(cycleId);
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

    const solvedDelta = clampInt(body.solvedDelta, 0, 0, 250);
    const correctDelta = clampInt(body.correctDelta, 0, 0, 250);
    const nextSolved = Number(existing.solved_count) + solvedDelta;
    const nextCorrect = Number(existing.correct_count) + correctDelta;
    const total = Number(existing.total_puzzles);
    const nextIndex =
      body.currentIndex !== undefined
        ? clampInt(body.currentIndex, Number(existing.current_index), 0, Math.max(0, total))
        : Number(existing.current_index);
    const elapsedSeconds =
      body.elapsedSeconds !== undefined
        ? clampInt(body.elapsedSeconds, Number(existing.elapsed_seconds), 0, 86_400 * 30)
        : Number(existing.elapsed_seconds);
    const isCompleted = Boolean(body.completed || nextSolved >= total);

    db.prepare(`
      UPDATE woodpecker_cycles
      SET solved_count = ?, correct_count = ?, elapsed_seconds = ?, current_index = ?,
          status = ?, completed_at = CASE WHEN ? = 1 THEN COALESCE(completed_at, datetime('now')) ELSE completed_at END
      WHERE id = ?
    `).run(
      nextSolved,
      nextCorrect,
      elapsedSeconds,
      nextIndex,
      isCompleted ? 'completed' : 'active',
      isCompleted ? 1 : 0,
      cycleId
    );

    if (solvedDelta > 0) {
      touchDailyActivity(db, {
        puzzles_solved: solvedDelta,
        puzzles_correct: correctDelta,
        study_minutes: 1,
      });
    }

    const updated = db
      .prepare(`SELECT ${WOODPECKER_CYCLE_COLUMNS} FROM woodpecker_cycles WHERE id = ?`)
      .get(cycleId)!;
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
    const limit = clampInt(q.limit, 50, 1, 200);
    const nowIso = new Date().toISOString();

    const where: string[] = [];
    const params: Array<string | number> = [];

    if (q.all !== '1') {
      where.push('due <= ?');
      params.push(nowIso);
    }
    if (q.type && q.type !== 'all' && FSRS_CARD_TYPES.has(q.type as FsrsCardType)) {
      where.push('card_type = ?');
      params.push(q.type);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const rows = db
      .prepare(`SELECT ${FSRS_COLUMNS} FROM fsrs_cards ${whereSql} ORDER BY due ASC LIMIT ?`)
      .all(...params, limit);

    // Skip COUNT(*) scan when the page already contains every matching row
    const totalDue =
      rows.length < limit
        ? rows.length
        : Number(
            (
              db.prepare(`SELECT COUNT(*) AS cnt FROM fsrs_cards ${whereSql}`).get(...params) as {
                cnt: number;
              }
            ).cnt
          );

    return {
      cards: rows.map(mapFsrsCard),
      totalDue,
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
    const fen = typeof body.fen === 'string' ? body.fen.trim() : '';
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!fen || fen.length > 128 || !title || title.length > 200) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'fen y title son obligatorios para la tarjeta FSRS.');
    }

    const cardType: FsrsCardType =
      body.cardType && FSRS_CARD_TYPES.has(body.cardType) ? body.cardType : 'blunder';
    const solutionList = Array.isArray(body.solutionUci)
      ? body.solutionUci
          .filter((m): m is string => typeof m === 'string' && m.trim().length >= 4)
          .map((m) => m.trim())
          .slice(0, 32)
      : typeof body.solutionUci === 'string'
        ? body.solutionUci.trim().split(/\s+/).filter(Boolean).slice(0, 32)
        : [];
    const id = `fsrs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const init = createInitialFsrsState();
    const promptNote = typeof body.promptNote === 'string' ? body.promptNote.slice(0, 500) : '';

    db.prepare(`
      INSERT INTO fsrs_cards
        (id, card_type, ref_id, title, fen, solution_uci, prompt_note, due, stability, difficulty, elapsed_days, scheduled_days, reps, lapses, state, last_review)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      cardType,
      body.refId?.trim() || id,
      title,
      fen,
      JSON.stringify(solutionList),
      promptNote,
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

    const row = db.prepare(`SELECT ${FSRS_COLUMNS} FROM fsrs_cards WHERE id = ?`).get(id)!;
    return mapFsrsCard(row);
  });

  app.post('/api/fsrs/:cardId/review', async (req, reply) => {
    const db = getDb();
    const { cardId } = req.params as { cardId: string };
    const body = (req.body ?? {}) as { grade?: number };
    const grade = Number(body.grade ?? 3) as FsrsGrade;
    if (!Number.isInteger(grade) || grade < 1 || grade > 4) {
      return sendApiError(
        reply,
        400,
        'INVALID_ARGS',
        'grade debe ser 1 (Otra vez), 2 (Difícil), 3 (Bien) o 4 (Fácil).'
      );
    }

    const row = db.prepare(`SELECT ${FSRS_COLUMNS} FROM fsrs_cards WHERE id = ?`).get(cardId);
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

    const updated = mapFsrsCard(
      db.prepare(`SELECT ${FSRS_COLUMNS} FROM fsrs_cards WHERE id = ?`).get(cardId)!
    );
    return {
      card: updated,
      nextIntervalEs: describeIntervalEs(updated.scheduledDays),
    };
  });
}

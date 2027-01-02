import {
  countPiecesInFen,
  countPiecesOnBoard,
  type SyzygyMoveEntry,
  type SyzygyTablebaseResponse,
} from '@escaque/shared';
import type { FastifyInstance } from 'fastify';
import { ENDGAME_LESSONS, localizeEndgameLesson } from '../db/seeds/endgames.js';
import { getDb, touchDailyActivity } from '../db/sqlite.js';
import { BoundedLruCache, InFlightCoalescer } from '../utils/cache.js';

const TABLEBASE_CACHE_MAX = 512;
const TABLEBASE_TIMEOUT_MS = 2500;
const TABLEBASE_OFFLINE_TTL_MS = 15_000;
const TABLEBASE_MAX_MOVES = 8;

type SyzygyCategory = SyzygyTablebaseResponse['category'];

const tablebaseCache = new BoundedLruCache<string, SyzygyTablebaseResponse>({
  maxEntries: TABLEBASE_CACHE_MAX,
});
const tablebaseInFlight = new InFlightCoalescer();
let tablebaseGeneration = 0;

export function clearTablebaseCache(): void {
  tablebaseGeneration++;
  tablebaseCache.clear();
  tablebaseInFlight.clear();
}

function unavailableTablebase(pieceCount: number): SyzygyTablebaseResponse {
  return {
    available: false,
    pieceCount,
    category: 'unknown',
    dtz: null,
    dtm: null,
    moves: [],
  };
}

function normalizePositionCategory(raw: unknown): SyzygyCategory {
  switch (raw) {
    case 'win':
    case 'maybe-win':
      return 'win';
    case 'cursed-win':
      return 'cursed-win';
    case 'draw':
      return 'draw';
    case 'blessed-loss':
      return 'blessed-loss';
    case 'loss':
    case 'maybe-loss':
      return 'loss';
    default:
      return 'unknown';
  }
}

/**
 * Lichess tablebase `moves[]` report each resulting position's category from the opponent's perspective.
 * Invert to the side-to-move's perspective so winning moves normalize to `'win'` with positive DTZ/DTM.
 */
function invertMoveCategory(raw: unknown): SyzygyCategory {
  switch (raw) {
    case 'loss':
    case 'maybe-loss':
      return 'win';
    case 'blessed-loss':
      return 'cursed-win';
    case 'draw':
      return 'draw';
    case 'cursed-win':
      return 'blessed-loss';
    case 'win':
    case 'maybe-win':
      return 'loss';
    default:
      return 'unknown';
  }
}

function parseNullableInt(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function invertNullableMetric(raw: unknown): number | null {
  const n = parseNullableInt(raw);
  if (n === null) return null;
  return n === 0 ? 0 : -n;
}

function normalizeTablebasePayload(rawData: unknown, pieceCount: number): SyzygyTablebaseResponse {
  if (!rawData || typeof rawData !== 'object') {
    return unavailableTablebase(pieceCount);
  }
  const raw = rawData as Record<string, unknown>;
  const moves: SyzygyMoveEntry[] = [];

  if (Array.isArray(raw.moves)) {
    for (let i = 0; i < raw.moves.length && moves.length < TABLEBASE_MAX_MOVES; i++) {
      const item = raw.moves[i];
      if (!item || typeof item !== 'object') continue;
      const m = item as Record<string, unknown>;
      if (typeof m.uci !== 'string' || typeof m.san !== 'string') continue;
      moves.push({
        uci: m.uci,
        san: m.san,
        category: invertMoveCategory(m.category),
        dtz: invertNullableMetric(m.dtz),
        dtm: invertNullableMetric(m.dtm),
        ...(typeof m.zeroing === 'boolean' ? { zeroing: m.zeroing } : {}),
      });
    }
  }

  return {
    available: true,
    pieceCount,
    category: normalizePositionCategory(raw.category),
    dtz: parseNullableInt(raw.dtz),
    dtm: parseNullableInt(raw.dtm),
    ...(typeof raw.checkmate === 'boolean' ? { checkmate: raw.checkmate } : {}),
    ...(typeof raw.stalemate === 'boolean' ? { stalemate: raw.stalemate } : {}),
    moves,
  };
}

function resolveRequestLang(rawLang?: string): 'en' | 'es' {
  if (rawLang === 'en' || rawLang === 'es') return rawLang;
  try {
    const row = getDb().prepare('SELECT board_prefs_json FROM user_profile WHERE id = 1').get() as
      | { board_prefs_json?: string }
      | undefined;
    if (row?.board_prefs_json) {
      const parsed = JSON.parse(row.board_prefs_json) as { language?: string };
      if (parsed.language === 'es' || parsed.language === 'en') return parsed.language;
    }
  } catch {
    // fallback to default English
  }
  return 'en';
}

export async function registerEndgameRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/endgames', async (req) => {
    const db = getDb();
    const { lang: rawLang } = (req.query ?? {}) as { lang?: string };
    const lang = resolveRequestLang(rawLang);
    const progressRows = db.prepare('SELECT * FROM endgame_progress').all();
    const map = new Map(progressRows.map((r) => [String(r.lesson_id), r]));

    return {
      lessons: ENDGAME_LESSONS.map((rawLesson) => {
        const lesson = localizeEndgameLesson(rawLesson, lang);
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

  app.get('/api/endgames/tablebase', async (req, reply) => {
    const { fen: rawFenParam } = (req.query ?? {}) as { fen?: string };
    const fen = typeof rawFenParam === 'string' ? rawFenParam.trim() : '';
    if (!fen || fen.length > 160) {
      reply.header('Cache-Control', 'no-cache');
      return unavailableTablebase(0);
    }

    const pieceCount = countPiecesInFen(fen);
    if (pieceCount === 0 || pieceCount > 7) {
      reply.header('Cache-Control', 'public, max-age=3600');
      return unavailableTablebase(pieceCount);
    }

    const cached = tablebaseCache.get(fen);
    if (cached) {
      reply.header('Cache-Control', cached.available ? 'public, max-age=86400' : 'no-cache');
      return cached;
    }

    const gen = tablebaseGeneration;
    const result = await tablebaseInFlight.run(fen, async (): Promise<SyzygyTablebaseResponse> => {
      // Check persistent SQLite syzygy_cache before touching the network
      try {
        const db = getDb();
        const dbCached = db.prepare('SELECT response_json FROM syzygy_cache WHERE fen = ?').get(fen) as
          | { response_json?: string }
          | undefined;
        if (dbCached?.response_json) {
          const normalized = normalizeTablebasePayload(JSON.parse(dbCached.response_json), pieceCount);
          if (normalized.available) {
            if (gen === tablebaseGeneration) {
              tablebaseCache.set(fen, normalized);
            }
            return normalized;
          }
        }
      } catch {
        // Ignore cache read issues and fall through to remote fetch
      }

      try {
        const url = `https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`;
        const res = await fetch(url, {
          headers: { 'User-Agent': 'DevandChess/1.0' },
          signal: AbortSignal.timeout(TABLEBASE_TIMEOUT_MS),
        });
        if (!res.ok) {
          const fallback = unavailableTablebase(pieceCount);
          if (gen === tablebaseGeneration) {
            tablebaseCache.set(fen, fallback, TABLEBASE_OFFLINE_TTL_MS);
          }
          return fallback;
        }
        const rawData = await res.json();
        const normalized = normalizeTablebasePayload(rawData, pieceCount);
        if (normalized.available) {
          try {
            getDb()
              .prepare('INSERT OR REPLACE INTO syzygy_cache (fen, response_json) VALUES (?, ?)')
              .run(fen, JSON.stringify(rawData));
          } catch {
            // Best-effort persistent cache write
          }
          if (gen === tablebaseGeneration) {
            tablebaseCache.set(fen, normalized);
          }
        } else if (gen === tablebaseGeneration) {
          tablebaseCache.set(fen, normalized, TABLEBASE_OFFLINE_TTL_MS);
        }
        return normalized;
      } catch {
        const fallback = unavailableTablebase(pieceCount);
        if (gen === tablebaseGeneration) {
          tablebaseCache.set(fen, fallback, TABLEBASE_OFFLINE_TTL_MS);
        }
        return fallback;
      }
    });

    reply.header('Cache-Control', result.available ? 'public, max-age=86400' : 'no-cache');
    return result;
  });

  app.get('/api/endgames/syzygy', async (req) => {
    const db = getDb();
    const { fen, lang: rawLang } = (req.query ?? {}) as { fen?: string; lang?: string };
    const lang = resolveRequestLang(rawLang);
    if (!fen) {
      return {
        cached: false,
        available: false,
        data: null,
        reason: lang === 'es' ? 'FEN requerido' : 'FEN is required.',
      };
    }

    const pieceCount = countPiecesOnBoard(fen);
    if (pieceCount > 7) {
      return {
        cached: false,
        available: false,
        pieceCount,
        data: null,
        reason:
          lang === 'es'
            ? 'Syzygy Tablebase cubre exactamente hasta 7 piezas en el tablero. Usa Stockfish local para esta posición.'
            : 'Syzygy Tablebase covers positions with up to 7 pieces. Use local Stockfish for this position.',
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
        reason:
          lang === 'es'
            ? 'Sin conexión a Lichess Tablebase (Stockfish local sigue activo offline).'
            : 'Offline — Lichess Tablebase unreachable (local Stockfish remains active offline).',
      };
    }
  });
}

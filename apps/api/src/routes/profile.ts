import {
  APP_LANGUAGES,
  BOARD_ANIM_MS_OPTIONS,
  BOARD_COORDS_OPTIONS,
  BOARD_FRAME_OPTIONS,
  BOARD_HIGHLIGHT_OPTIONS,
  BOARD_RADIUS_OPTIONS,
  BOARD_TEXTURE_OPTIONS,
  BOARD_THEMES,
  type BoardPreferences,
  isBoardAnimMs,
  isBoardCoords,
  isBoardFrame,
  isBoardHighlightStyle,
  isBoardRadius,
  isBoardTexture,
  isHexColor,
  isLanguage,
  isPieceSet,
  isPieceShadow,
  isPieceTint,
  isSoundPack,
  type LlmProvider,
  type NotationStyle,
  normalizeBoardPreferences,
  normalizeBoardTheme,
  normalizePieceOverrides,
  normalizePieceScale,
  normalizeSoundVolume,
  PIECE_SCALE_MAX,
  PIECE_SCALE_MIN,
  PIECE_SETS,
  PIECE_SHADOW_OPTIONS,
  PIECE_TINT_OPTIONS,
  resolveBoardTheme,
  SOUND_PACK_OPTIONS,
  SOUND_VOLUME_MAX,
  SOUND_VOLUME_MIN,
  type UiTheme,
  type UserProfile,
} from '@escaque/shared';
import type { FastifyInstance } from 'fastify';
import { bloodBridge } from '../bridge/blood-bridge.js';
import { duckdb } from '../db/duckdb.js';
import {
  CURRICULUM_LESSONS,
  CURRICULUM_STAGES,
  DIAGNOSTIC_QUESTIONS,
  MEXICAN_ADULT_GUIDE,
} from '../db/seeds/curriculum.js';
import { getDb, touchDailyActivity } from '../db/sqlite.js';
import {
  getCachedProfile,
  invalidateProfileCache,
  invalidatePuzzleStatsCache,
  setCachedProfile,
} from '../utils/cache.js';
import {
  applySafeCacheHeaders,
  CACHE_CONTROL,
  computeWeakEtag,
  isIfNoneMatchHit,
  sendApiError,
} from '../utils/http.js';

function parseBoardPrefsJson(raw: unknown): Record<string, unknown> {
  if (typeof raw !== 'string' || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function mapProfile(row: Record<string, unknown>): UserProfile {
  const rawPrefs = parseBoardPrefsJson(row.board_prefs_json);
  const soundEnabled = Boolean(row.sound_enabled);
  const boardTheme = normalizeBoardTheme(rawPrefs.boardTheme ?? row.board_theme, 'hielo');
  const prefs = normalizeBoardPreferences(
    {
      ...rawPrefs,
      boardTheme,
      soundEnabled,
    },
    { boardTheme, soundEnabled }
  );

  return {
    id: Number(row.id),
    displayName: String(row.display_name),
    age: Number(row.age),
    country: String(row.country),
    estimatedElo: Number(row.estimated_elo),
    tacticalRating: Number(row.tactical_rating),
    stage: Number(row.stage) as 1 | 2 | 3 | 4,
    dailyGoalMinutes: Number(row.daily_goal_minutes) as 30 | 45 | 60,
    notation: String(row.notation) as NotationStyle,
    language: prefs.language,
    pieceSet: prefs.pieceSet,
    boardTheme: prefs.boardTheme,
    boardCoords: prefs.boardCoords,
    boardAnimMs: prefs.boardAnimMs,
    boardRadius: prefs.boardRadius,
    showDestinations: prefs.showDestinations,
    showLastMove: prefs.showLastMove,
    customLightSquare: prefs.customLightSquare,
    customDarkSquare: prefs.customDarkSquare,
    boardTexture: prefs.boardTexture,
    boardFrame: prefs.boardFrame,
    highlightStyle: prefs.highlightStyle,
    whitePieceSet: prefs.whitePieceSet,
    blackPieceSet: prefs.blackPieceSet,
    pieceScale: prefs.pieceScale,
    pieceShadow: prefs.pieceShadow,
    whitePieceTint: prefs.whitePieceTint,
    blackPieceTint: prefs.blackPieceTint,
    pieceOverrides: prefs.pieceOverrides,
    uiTheme: String(row.ui_theme) as UiTheme,
    soundEnabled: prefs.soundEnabled,
    soundPack: prefs.soundPack,
    voiceAnnouncer: prefs.voiceAnnouncer,
    soundVolume: prefs.soundVolume,
    lichessUsername: String(row.lichess_username ?? ''),
    chesscomUsername: String(row.chesscom_username ?? ''),
    llmProvider: String(row.llm_provider ?? 'none') as LlmProvider,
    llmBaseUrl: String(row.llm_base_url ?? 'http://127.0.0.1:11434'),
    llmModel: String(row.llm_model ?? ''),
    diagnosticCompleted: Boolean(row.diagnostic_completed),
    streakDays: Number(row.streak_days),
    lastActiveDate: row.last_active_date ? String(row.last_active_date) : null,
    createdAt: String(row.created_at),
  };
}

let cachedProfileRef: UserProfile | null = null;
let cachedProfileSerialized = '';
let cachedProfileEtag = '';

function readProfileCached(): UserProfile {
  const db = getDb();
  const cached = getCachedProfile(db.dbPath);
  if (cached) return cached;
  const row = db.prepare('SELECT * FROM user_profile WHERE id = 1').get()!;
  const mapped = mapProfile(row);
  setCachedProfile(db.dbPath, mapped);
  return mapped;
}

function readProfilePayloadCached(): { profile: UserProfile; serialized: string; etag: string } {
  const profile = readProfileCached();
  if (cachedProfileRef === profile) {
    return {
      profile,
      serialized: cachedProfileSerialized,
      etag: cachedProfileEtag,
    };
  }
  const serialized = JSON.stringify(profile);
  const etag = computeWeakEtag(serialized);
  cachedProfileRef = profile;
  cachedProfileSerialized = serialized;
  cachedProfileEtag = etag;
  return { profile, serialized, etag };
}

/** Pre-warms the in-memory profile JSON + weak ETag cache after server boot. */
export function warmProfileCache(): void {
  try {
    readProfilePayloadCached();
  } catch {
    // Safe if invoked during teardown
  }
}

export async function registerProfileRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/profile', async (req, reply) => {
    const { serialized, etag } = readProfilePayloadCached();
    applySafeCacheHeaders(reply, CACHE_CONTROL.privateRevalidate, { etag });
    if (isIfNoneMatchHit(req.headers['if-none-match'], etag)) {
      return reply.code(304).send();
    }
    return reply.type('application/json; charset=utf-8').send(serialized);
  });

  app.patch('/api/profile', async (req, reply) => {
    const db = getDb();
    const body = (req.body ?? {}) as Record<string, unknown>;
    const current = readProfileCached();

    const nextPrefs: BoardPreferences = {
      pieceSet: current.pieceSet,
      boardTheme: current.boardTheme,
      boardCoords: current.boardCoords,
      boardAnimMs: current.boardAnimMs,
      boardRadius: current.boardRadius,
      showDestinations: current.showDestinations,
      showLastMove: current.showLastMove,
      soundEnabled: current.soundEnabled,
      soundPack: current.soundPack,
      voiceAnnouncer: current.voiceAnnouncer,
      soundVolume: current.soundVolume,
      language: current.language,
      customLightSquare: current.customLightSquare,
      customDarkSquare: current.customDarkSquare,
      boardTexture: current.boardTexture,
      boardFrame: current.boardFrame,
      highlightStyle: current.highlightStyle,
      whitePieceSet: current.whitePieceSet,
      blackPieceSet: current.blackPieceSet,
      pieceScale: current.pieceScale,
      pieceShadow: current.pieceShadow,
      whitePieceTint: current.whitePieceTint,
      blackPieceTint: current.blackPieceTint,
      pieceOverrides: { ...current.pieceOverrides },
    };
    let prefsDirty = false;

    if (body.language !== undefined) {
      const normalized =
        typeof body.language === 'string' ? body.language.trim().toLowerCase() : body.language;
      if (!isLanguage(normalized)) {
        return sendApiError(
          reply,
          400,
          'INVALID_ARGS',
          `Invalid language. Allowed values: ${APP_LANGUAGES.join(', ')}.`
        );
      }
      nextPrefs.language = normalized;
      prefsDirty = true;
    }

    if (body.pieceSet !== undefined) {
      const normalized =
        typeof body.pieceSet === 'string' ? body.pieceSet.trim().toLowerCase() : body.pieceSet;
      if (!isPieceSet(normalized)) {
        return sendApiError(
          reply,
          400,
          'INVALID_ARGS',
          `pieceSet inválido. Valores permitidos: ${PIECE_SETS.join(', ')}.`
        );
      }
      nextPrefs.pieceSet = normalized;
      prefsDirty = true;
    }

    let resolvedBoardTheme: BoardPreferences['boardTheme'] | undefined;
    if (body.boardTheme !== undefined) {
      const resolved = resolveBoardTheme(body.boardTheme);
      if (!resolved) {
        return sendApiError(
          reply,
          400,
          'INVALID_ARGS',
          `boardTheme inválido. Valores permitidos: ${BOARD_THEMES.join(', ')}.`
        );
      }
      resolvedBoardTheme = resolved;
      nextPrefs.boardTheme = resolved;
      prefsDirty = true;
    }

    if (body.boardCoords !== undefined) {
      const normalized =
        typeof body.boardCoords === 'string' ? body.boardCoords.trim().toLowerCase() : body.boardCoords;
      if (!isBoardCoords(normalized)) {
        return sendApiError(
          reply,
          400,
          'INVALID_ARGS',
          `boardCoords inválido. Valores permitidos: ${BOARD_COORDS_OPTIONS.join(', ')}.`
        );
      }
      nextPrefs.boardCoords = normalized;
      prefsDirty = true;
    }

    if (body.boardAnimMs !== undefined) {
      const parsedNum =
        typeof body.boardAnimMs === 'number'
          ? body.boardAnimMs
          : typeof body.boardAnimMs === 'string' && body.boardAnimMs.trim() !== ''
            ? Number(body.boardAnimMs)
            : Number.NaN;
      if (!isBoardAnimMs(parsedNum)) {
        return sendApiError(
          reply,
          400,
          'INVALID_ARGS',
          `boardAnimMs inválido. Valores permitidos: ${BOARD_ANIM_MS_OPTIONS.join(', ')}.`
        );
      }
      nextPrefs.boardAnimMs = parsedNum;
      prefsDirty = true;
    }

    if (body.boardRadius !== undefined) {
      const normalized =
        typeof body.boardRadius === 'string' ? body.boardRadius.trim().toLowerCase() : body.boardRadius;
      if (!isBoardRadius(normalized)) {
        return sendApiError(
          reply,
          400,
          'INVALID_ARGS',
          `boardRadius inválido. Valores permitidos: ${BOARD_RADIUS_OPTIONS.join(', ')}.`
        );
      }
      nextPrefs.boardRadius = normalized;
      prefsDirty = true;
    }

    if (body.showDestinations !== undefined) {
      if (typeof body.showDestinations !== 'boolean') {
        return sendApiError(reply, 400, 'INVALID_ARGS', 'showDestinations debe ser booleano.');
      }
      nextPrefs.showDestinations = body.showDestinations;
      prefsDirty = true;
    }

    if (body.showLastMove !== undefined) {
      if (typeof body.showLastMove !== 'boolean') {
        return sendApiError(reply, 400, 'INVALID_ARGS', 'showLastMove debe ser booleano.');
      }
      nextPrefs.showLastMove = body.showLastMove;
      prefsDirty = true;
    }

    if (body.soundEnabled !== undefined) {
      if (typeof body.soundEnabled !== 'boolean') {
        return sendApiError(reply, 400, 'INVALID_ARGS', 'soundEnabled debe ser booleano.');
      }
      nextPrefs.soundEnabled = body.soundEnabled;
      prefsDirty = true;
    }

    if (body.soundPack !== undefined) {
      const normalized =
        typeof body.soundPack === 'string' ? body.soundPack.trim().toLowerCase() : body.soundPack;
      if (!isSoundPack(normalized)) {
        return sendApiError(
          reply,
          400,
          'INVALID_ARGS',
          `Invalid soundPack. Allowed values: ${SOUND_PACK_OPTIONS.join(', ')}.`
        );
      }
      nextPrefs.soundPack = normalized;
      prefsDirty = true;
    }

    if (body.voiceAnnouncer !== undefined) {
      if (typeof body.voiceAnnouncer !== 'boolean') {
        return sendApiError(reply, 400, 'INVALID_ARGS', 'voiceAnnouncer must be a boolean.');
      }
      nextPrefs.voiceAnnouncer = body.voiceAnnouncer;
      prefsDirty = true;
    }

    if (body.soundVolume !== undefined) {
      const num = typeof body.soundVolume === 'number' ? body.soundVolume : Number(body.soundVolume);
      if (!Number.isFinite(num) || num < SOUND_VOLUME_MIN || num > SOUND_VOLUME_MAX) {
        return sendApiError(
          reply,
          400,
          'INVALID_ARGS',
          `soundVolume must be between ${SOUND_VOLUME_MIN} and ${SOUND_VOLUME_MAX}.`
        );
      }
      nextPrefs.soundVolume = normalizeSoundVolume(num, nextPrefs.soundVolume);
      prefsDirty = true;
    }

    if (body.customLightSquare !== undefined) {
      if (body.customLightSquare === null || body.customLightSquare === '') {
        nextPrefs.customLightSquare = null;
      } else if (isHexColor(body.customLightSquare)) {
        nextPrefs.customLightSquare = body.customLightSquare.trim().toLowerCase();
      } else {
        return sendApiError(reply, 400, 'INVALID_ARGS', 'customLightSquare must be #rrggbb or null.');
      }
      prefsDirty = true;
    }

    if (body.customDarkSquare !== undefined) {
      if (body.customDarkSquare === null || body.customDarkSquare === '') {
        nextPrefs.customDarkSquare = null;
      } else if (isHexColor(body.customDarkSquare)) {
        nextPrefs.customDarkSquare = body.customDarkSquare.trim().toLowerCase();
      } else {
        return sendApiError(reply, 400, 'INVALID_ARGS', 'customDarkSquare must be #rrggbb or null.');
      }
      prefsDirty = true;
    }

    if (body.boardTexture !== undefined) {
      const normalized =
        typeof body.boardTexture === 'string' ? body.boardTexture.trim().toLowerCase() : body.boardTexture;
      if (!isBoardTexture(normalized)) {
        return sendApiError(
          reply,
          400,
          'INVALID_ARGS',
          `Invalid boardTexture. Allowed: ${BOARD_TEXTURE_OPTIONS.join(', ')}.`
        );
      }
      nextPrefs.boardTexture = normalized;
      prefsDirty = true;
    }

    if (body.boardFrame !== undefined) {
      const normalized =
        typeof body.boardFrame === 'string' ? body.boardFrame.trim().toLowerCase() : body.boardFrame;
      if (!isBoardFrame(normalized)) {
        return sendApiError(
          reply,
          400,
          'INVALID_ARGS',
          `Invalid boardFrame. Allowed: ${BOARD_FRAME_OPTIONS.join(', ')}.`
        );
      }
      nextPrefs.boardFrame = normalized;
      prefsDirty = true;
    }

    if (body.highlightStyle !== undefined) {
      const normalized =
        typeof body.highlightStyle === 'string'
          ? body.highlightStyle.trim().toLowerCase()
          : body.highlightStyle;
      if (!isBoardHighlightStyle(normalized)) {
        return sendApiError(
          reply,
          400,
          'INVALID_ARGS',
          `Invalid highlightStyle. Allowed: ${BOARD_HIGHLIGHT_OPTIONS.join(', ')}.`
        );
      }
      nextPrefs.highlightStyle = normalized;
      prefsDirty = true;
    }

    if (body.whitePieceSet !== undefined) {
      if (body.whitePieceSet === null || body.whitePieceSet === '') {
        nextPrefs.whitePieceSet = null;
      } else {
        const normalized =
          typeof body.whitePieceSet === 'string'
            ? body.whitePieceSet.trim().toLowerCase()
            : body.whitePieceSet;
        if (!isPieceSet(normalized)) {
          return sendApiError(reply, 400, 'INVALID_ARGS', 'Invalid whitePieceSet.');
        }
        nextPrefs.whitePieceSet = normalized;
      }
      prefsDirty = true;
    }

    if (body.blackPieceSet !== undefined) {
      if (body.blackPieceSet === null || body.blackPieceSet === '') {
        nextPrefs.blackPieceSet = null;
      } else {
        const normalized =
          typeof body.blackPieceSet === 'string'
            ? body.blackPieceSet.trim().toLowerCase()
            : body.blackPieceSet;
        if (!isPieceSet(normalized)) {
          return sendApiError(reply, 400, 'INVALID_ARGS', 'Invalid blackPieceSet.');
        }
        nextPrefs.blackPieceSet = normalized;
      }
      prefsDirty = true;
    }

    if (body.pieceScale !== undefined) {
      const num = Number(body.pieceScale);
      if (!Number.isFinite(num) || num < PIECE_SCALE_MIN || num > PIECE_SCALE_MAX) {
        return sendApiError(
          reply,
          400,
          'INVALID_ARGS',
          `pieceScale must be between ${PIECE_SCALE_MIN} and ${PIECE_SCALE_MAX}.`
        );
      }
      nextPrefs.pieceScale = normalizePieceScale(num, 100);
      prefsDirty = true;
    }

    if (body.pieceShadow !== undefined) {
      const normalized =
        typeof body.pieceShadow === 'string' ? body.pieceShadow.trim().toLowerCase() : body.pieceShadow;
      if (!isPieceShadow(normalized)) {
        return sendApiError(
          reply,
          400,
          'INVALID_ARGS',
          `Invalid pieceShadow. Allowed: ${PIECE_SHADOW_OPTIONS.join(', ')}.`
        );
      }
      nextPrefs.pieceShadow = normalized;
      prefsDirty = true;
    }

    if (body.whitePieceTint !== undefined) {
      const normalized =
        typeof body.whitePieceTint === 'string'
          ? body.whitePieceTint.trim().toLowerCase()
          : body.whitePieceTint;
      if (!isPieceTint(normalized)) {
        return sendApiError(
          reply,
          400,
          'INVALID_ARGS',
          `Invalid whitePieceTint. Allowed: ${PIECE_TINT_OPTIONS.join(', ')}.`
        );
      }
      nextPrefs.whitePieceTint = normalized;
      prefsDirty = true;
    }

    if (body.blackPieceTint !== undefined) {
      const normalized =
        typeof body.blackPieceTint === 'string'
          ? body.blackPieceTint.trim().toLowerCase()
          : body.blackPieceTint;
      if (!isPieceTint(normalized)) {
        return sendApiError(
          reply,
          400,
          'INVALID_ARGS',
          `Invalid blackPieceTint. Allowed: ${PIECE_TINT_OPTIONS.join(', ')}.`
        );
      }
      nextPrefs.blackPieceTint = normalized;
      prefsDirty = true;
    }

    if (body.pieceOverrides !== undefined) {
      if (
        body.pieceOverrides !== null &&
        (typeof body.pieceOverrides !== 'object' || Array.isArray(body.pieceOverrides))
      ) {
        return sendApiError(reply, 400, 'INVALID_ARGS', 'pieceOverrides must be an object.');
      }
      nextPrefs.pieceOverrides = normalizePieceOverrides(body.pieceOverrides ?? {});
      prefsDirty = true;
    }

    const allowed: Record<string, string> = {
      displayName: 'display_name',
      age: 'age',
      country: 'country',
      estimatedElo: 'estimated_elo',
      tacticalRating: 'tactical_rating',
      stage: 'stage',
      dailyGoalMinutes: 'daily_goal_minutes',
      notation: 'notation',
      uiTheme: 'ui_theme',
      soundEnabled: 'sound_enabled',
      lichessUsername: 'lichess_username',
      chesscomUsername: 'chesscom_username',
      llmProvider: 'llm_provider',
      llmBaseUrl: 'llm_base_url',
      llmModel: 'llm_model',
      diagnosticCompleted: 'diagnostic_completed',
    };

    const sets: string[] = [];
    const vals: Array<string | number | null> = [];
    for (const [k, col] of Object.entries(allowed)) {
      if (body[k] !== undefined) {
        sets.push(`${col} = ?`);
        const v = body[k];
        vals.push(typeof v === 'boolean' ? (v ? 1 : 0) : (v as string | number | null));
      }
    }

    if (resolvedBoardTheme !== undefined) {
      sets.push('board_theme = ?');
      vals.push(resolvedBoardTheme);
    }

    if (prefsDirty) {
      sets.push('board_prefs_json = ?');
      vals.push(JSON.stringify(nextPrefs));
    }

    if (sets.length > 0) {
      db.prepare(`UPDATE user_profile SET ${sets.join(', ')} WHERE id = 1`).run(...vals);
      invalidateProfileCache();
      invalidatePuzzleStatsCache();
    }
    const row = db.prepare('SELECT * FROM user_profile WHERE id = 1').get()!;
    const updated = mapProfile(row);
    setCachedProfile(db.dbPath, updated);
    const serialized = JSON.stringify(updated);
    const etag = computeWeakEtag(serialized);
    cachedProfileRef = updated;
    cachedProfileSerialized = serialized;
    cachedProfileEtag = etag;
    applySafeCacheHeaders(reply, CACHE_CONTROL.privateRevalidate, { etag });
    return reply.type('application/json; charset=utf-8').send(serialized);
  });

  app.get('/api/dashboard', async () => {
    const db = getDb();
    const profile = readProfileCached();

    const today = new Date().toISOString().slice(0, 10);
    const todayLog = (db.prepare('SELECT * FROM daily_logs WHERE date = ?').get(today) as
      | Record<string, number>
      | undefined) ?? {
      date: today,
      puzzles_solved: 0,
      puzzles_correct: 0,
      fsrs_reviews: 0,
      endgames_practiced: 0,
      sparring_games: 0,
      games_reviewed: 0,
      calculation_drills: 0,
      study_minutes: 0,
    };

    const weeklyLogs = db.prepare('SELECT * FROM daily_logs ORDER BY date DESC LIMIT 14').all().reverse();

    const nowIso = new Date().toISOString();
    const dueFsrsCount = Number(
      (db.prepare('SELECT COUNT(*) AS cnt FROM fsrs_cards WHERE due <= ?').get(nowIso) as { cnt: number }).cnt
    );
    const dueRepertoire = Number(
      (
        db
          .prepare("SELECT COUNT(*) AS cnt FROM fsrs_cards WHERE card_type = 'repertoire' AND due <= ?")
          .get(nowIso) as { cnt: number }
      ).cnt
    );
    const dueBlunders = Number(
      (
        db
          .prepare(
            "SELECT COUNT(*) AS cnt FROM fsrs_cards WHERE card_type IN ('blunder','puzzle') AND due <= ?"
          )
          .get(nowIso) as { cnt: number }
      ).cnt
    );

    const [puzzleMeta, totalEcoDb, bloodStatus] = await Promise.all([
      duckdb.getPuzzleMetadata(),
      duckdb.getEcoCount(),
      bloodBridge.getStatus(),
    ]);

    const totalGamesDb = Number(
      (db.prepare('SELECT COUNT(*) AS cnt FROM games').get() as { cnt: number }).cnt
    );
    const completedEndgames = Number(
      (
        db.prepare('SELECT COUNT(*) AS cnt FROM endgame_progress WHERE completed = 1').get() as {
          cnt: number;
        }
      ).cnt
    );
    const completedCurriculum = Number(
      (
        db.prepare('SELECT COUNT(*) AS cnt FROM curriculum_progress WHERE completed = 1').get() as {
          cnt: number;
        }
      ).cnt
    );
    const woodpeckerActive = Number(
      (
        db.prepare("SELECT COUNT(*) AS cnt FROM woodpecker_cycles WHERE status = 'active'").get() as {
          cnt: number;
        }
      ).cnt
    );

    const totalAttempts = db
      .prepare('SELECT COUNT(*) AS total, COALESCE(SUM(solved), 0) AS ok FROM puzzle_attempts')
      .get() as { total: number; ok: number };
    const calcDrills = db
      .prepare(
        'SELECT COUNT(*) AS total, COALESCE(AVG(CAST(score AS REAL) / NULLIF(total,0) * 100), 0) AS avgPct FROM calculation_stats'
      )
      .get() as { total: number; avgPct: number };
    const fsrsMastered = Number(
      (db.prepare('SELECT COUNT(*) AS cnt FROM fsrs_cards WHERE stability >= 7').get() as { cnt: number }).cnt
    );
    const fsrsAll = Number(
      (db.prepare('SELECT COUNT(*) AS cnt FROM fsrs_cards').get() as { cnt: number }).cnt
    );

    const targetPuzzles = profile.dailyGoalMinutes === 30 ? 10 : profile.dailyGoalMinutes === 45 ? 15 : 25;
    const targetFsrs = Math.min(dueFsrsCount, profile.dailyGoalMinutes === 30 ? 8 : 15);
    const dailyRoutine = [
      {
        id: 'daily-fsrs',
        title: `Repaso FSRS (${targetFsrs > 0 ? `${targetFsrs} tarjetas pendientes` : 'al día'})`,
        description: 'Refuerza tu repertorio y tus errores previos justo antes de olvidarlos.',
        minutes: profile.dailyGoalMinutes === 30 ? 8 : 10,
        done: Number(todayLog.fsrs_reviews) >= Math.max(1, Math.min(5, targetFsrs)),
        progress: Number(todayLog.fsrs_reviews),
        target: Math.max(1, targetFsrs),
        module: dueBlunders > 0 ? 'tactics' : 'openings',
      },
      {
        id: 'daily-tactics',
        title: `Táctica / Woodpecker (${targetPuzzles} ejercicios)`,
        description:
          'Entrena reconocimiento de patrones sin adivinar: calcula hasta el final antes de mover.',
        minutes: profile.dailyGoalMinutes === 30 ? 10 : 15,
        done: Number(todayLog.puzzles_solved) >= targetPuzzles,
        progress: Number(todayLog.puzzles_solved),
        target: targetPuzzles,
        module: 'tactics',
      },
      {
        id: 'daily-endgame',
        title: 'Cápsula práctica de finales (1 posición)',
        description: 'Convierte o defiende un final teórico clave contra Stockfish/Syzygy.',
        minutes: 8,
        done: Number(todayLog.endgames_practiced) >= 1,
        progress: Number(todayLog.endgames_practiced),
        target: 1,
        module: 'endgames',
      },
      {
        id: 'daily-sparring',
        title: '1 partida seria vs Maia-3 + revisión post-mortem',
        description: `Juega a ritmo lento (10+5 o 15+10) contra Maia-3 (${profile.estimatedElo} ELO) y revisa momentos críticos.`,
        minutes: profile.dailyGoalMinutes === 60 ? 25 : 15,
        done: Number(todayLog.sparring_games) >= 1 || Number(todayLog.games_reviewed) >= 1,
        progress: Number(todayLog.sparring_games) + Number(todayLog.games_reviewed),
        target: 1,
        module: 'play',
      },
    ];

    const skillRadar = {
      tactica: Math.min(100, Math.max(20, Math.round(((profile.tacticalRating - 600) / 1600) * 100))),
      aperturas:
        fsrsAll > 0 ? Math.min(100, Math.max(15, Math.round((fsrsMastered / fsrsAll) * 100) + 15)) : 20,
      finales: Math.min(100, Math.max(15, Math.round((completedEndgames / 32) * 100) + 10)),
      calculo: Number(calcDrills.total) > 0 ? Math.min(100, Math.round(Number(calcDrills.avgPct))) : 25,
      precision:
        Number(totalAttempts.total) > 0
          ? Math.min(100, Math.round((Number(totalAttempts.ok) / Number(totalAttempts.total)) * 100))
          : 50,
      constancia: Math.min(100, Math.max(15, profile.streakDays * 14)),
    };

    const stageSummary = CURRICULUM_STAGES.find((s) => s.stage === profile.stage) ?? CURRICULUM_STAGES[0];

    return {
      profile,
      stageSummary,
      stageMeta: stageSummary,
      todayLog,
      weeklyLogs,
      recentLogs: weeklyLogs,
      streakDays: profile.streakDays,
      dueFsrsCount,
      dailyRoutine,
      routine: dailyRoutine,
      skillRadar,
      blood: bloodStatus,
      counts: {
        dueFsrsTotal: dueFsrsCount,
        dueRepertoire,
        dueBlunders,
        totalPuzzlesDb: puzzleMeta.totalInParquet,
        totalEcoDb,
        totalGamesDb,
        completedEndgames,
        totalEndgames: 32,
        completedCurriculum,
        totalCurriculum: CURRICULUM_LESSONS.length,
        woodpeckerActive,
      },
      mexicoGuide: MEXICAN_ADULT_GUIDE,
      mexicanGuide: MEXICAN_ADULT_GUIDE,
    };
  });

  app.get('/api/curriculum', async () => {
    const db = getDb();
    const rows = db
      .prepare('SELECT lesson_id, completed, completed_at FROM curriculum_progress')
      .all() as Array<{
      lesson_id: string;
      completed: number;
      completed_at: string | null;
    }>;
    const map = new Map(rows.map((r) => [String(r.lesson_id), r]));
    const completedLessonIds = rows.filter((r) => Boolean(r.completed)).map((r) => String(r.lesson_id));

    return {
      stages: CURRICULUM_STAGES,
      lessons: CURRICULUM_LESSONS.map((l) => ({
        ...l,
        completed: Boolean(map.get(l.id)?.completed),
        completedAt: map.get(l.id)?.completed_at ?? null,
      })),
      completedLessonIds,
      mexicoGuide: MEXICAN_ADULT_GUIDE,
      mexicanGuide: MEXICAN_ADULT_GUIDE,
    };
  });

  app.post('/api/curriculum/:lessonId/toggle', async (req) => {
    const db = getDb();
    const { lessonId } = req.params as { lessonId: string };
    const existing = db
      .prepare('SELECT completed FROM curriculum_progress WHERE lesson_id = ?')
      .get(lessonId) as { completed: number } | undefined;
    const next = existing?.completed ? 0 : 1;

    db.prepare(`
      INSERT INTO curriculum_progress (lesson_id, completed, completed_at)
      VALUES (?, ?, CASE WHEN ? = 1 THEN datetime('now') ELSE NULL END)
      ON CONFLICT(lesson_id) DO UPDATE SET completed = excluded.completed, completed_at = excluded.completed_at
    `).run(lessonId, next, next);

    if (next === 1) {
      touchDailyActivity(db, { study_minutes: 15 });
    }
    return { lessonId, completed: Boolean(next) };
  });

  app.get('/api/diagnostic', async () => {
    return { questions: DIAGNOSTIC_QUESTIONS };
  });

  app.post('/api/diagnostic/submit', async (req) => {
    const db = getDb();
    const body = (req.body ?? {}) as { answers?: Array<{ id: string; moveUci: string; timeMs?: number }> };
    const answers = body.answers ?? [];
    let score = 0;
    let weightedSum = 0;
    let maxWeight = 0;

    const breakdown = DIAGNOSTIC_QUESTIONS.map((q) => {
      const ans = answers.find((a) => a.id === q.id);
      const isOk = Boolean(ans && q.acceptedUci.includes(ans.moveUci));
      if (isOk) {
        score++;
        weightedSum += q.difficultyElo;
      }
      maxWeight += q.difficultyElo;
      return {
        id: q.id,
        title: q.title,
        category: q.category,
        difficultyElo: q.difficultyElo,
        correct: isOk,
        yourMove: ans?.moveUci ?? null,
        acceptedUci: q.acceptedUci,
        explanation: q.explanation,
      };
    });

    const ratio = maxWeight > 0 ? weightedSum / maxWeight : 0;
    const estimatedElo = Math.round(600 + ratio * 1450);
    const assignedStage: 1 | 2 | 3 | 4 =
      estimatedElo < 900 ? 1 : estimatedElo < 1300 ? 2 : estimatedElo < 1700 ? 3 : 4;

    db.prepare(`
      UPDATE user_profile
      SET estimated_elo = ?, tactical_rating = ?, stage = ?, diagnostic_completed = 1
      WHERE id = 1
    `).run(estimatedElo, estimatedElo, assignedStage);
    invalidateProfileCache();
    invalidatePuzzleStatsCache();

    touchDailyActivity(db, { study_minutes: 10 });

    const stageMeta = CURRICULUM_STAGES.find((s) => s.stage === assignedStage);
    return {
      score,
      correct: score,
      total: DIAGNOSTIC_QUESTIONS.length,
      estimatedElo,
      assignedStage,
      stage: assignedStage,
      stageMeta,
      breakdown,
      details: breakdown,
    };
  });
}

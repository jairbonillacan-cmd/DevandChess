import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BOARD_THEMES,
  createInitialFsrsState,
  DEFAULT_BOARD_PREFERENCES,
  fenToEpd,
  normalizeBoardPreferences,
  normalizeBoardTheme,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import { DB_PATH, ensureDirectories, findLc0Binary, findLc0Weights, findStockfishBinary } from '../paths.js';
import {
  BoundedLruCache,
  invalidateAllApiCaches,
  invalidateProfileCache,
  invalidatePuzzleStatsCache,
} from '../utils/cache.js';
import { INITIAL_REPERTOIRES } from './seeds/repertoires.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

const PREPARED_STATEMENT_CACHE_MAX = 128;

export type SqlValue = string | number | bigint | Uint8Array | null;

export interface SqlRunResult {
  changes: number;
  lastInsertRowid: number | bigint;
}

export interface SqlStatement {
  get(...params: Array<SqlValue | undefined>): Record<string, unknown> | undefined;
  all(...params: Array<SqlValue | undefined>): Array<Record<string, unknown>>;
  run(...params: Array<SqlValue | undefined>): SqlRunResult;
}

export interface SqliteAdapter {
  readonly driver: 'bun:sqlite' | 'node:sqlite';
  readonly dbPath: string;
  exec(sql: string): void;
  prepare(sql: string): SqlStatement;
  close(): void;
}

function normalizeParams(params: Array<SqlValue | undefined>): SqlValue[] {
  return params.map((p) => (p === undefined ? null : p));
}

function isCacheableSql(sql: string): boolean {
  const trimmed = sql.trimStart();
  if (trimmed.length === 0) return false;
  const prefix = trimmed.slice(0, 6).toUpperCase();
  return prefix !== 'PRAGMA';
}

function isSchemaMutatingSql(sql: string): boolean {
  return /\b(CREATE|DROP|ALTER|ATTACH|DETACH|VACUUM)\b/i.test(sql);
}

interface CachedStatementEntry {
  wrapped: SqlStatement;
  finalize?: () => void;
}

function openNativeSqlite(dbPath: string): SqliteAdapter {
  const isBun = typeof (globalThis as Record<string, unknown>).Bun !== 'undefined';
  const stmtCache = new BoundedLruCache<string, CachedStatementEntry>({
    maxEntries: PREPARED_STATEMENT_CACHE_MAX,
  });

  const clearStmtCache = (finalizeHandles: boolean): void => {
    if (stmtCache.size === 0) return;
    if (finalizeHandles) {
      for (const entry of stmtCache.values()) {
        try {
          entry.finalize?.();
        } catch {
          // ignore already-finalized statement
        }
      }
    }
    stmtCache.clear();
  };

  if (isBun) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
    const bunSqlite = require('bun:sqlite') as {
      Database: new (
        filename: string
      ) => {
        exec(sql: string): void;
        prepare(sql: string): {
          get(...args: SqlValue[]): unknown;
          all(...args: SqlValue[]): unknown[];
          run(...args: SqlValue[]): { changes: number; lastInsertRowid: number | bigint };
          finalize?: () => void;
        };
        close(): void;
      };
    };
    const raw = new bunSqlite.Database(dbPath);
    return {
      driver: 'bun:sqlite',
      dbPath,
      exec: (sql: string) => {
        if (isSchemaMutatingSql(sql)) {
          clearStmtCache(true);
        }
        raw.exec(sql);
      },
      prepare: (sql: string) => {
        const cacheable = isCacheableSql(sql);
        if (cacheable) {
          const cached = stmtCache.get(sql);
          if (cached) return cached.wrapped;
        }
        const stmt = raw.prepare(sql);
        const wrapped: SqlStatement = {
          get: (...params) => {
            const res = stmt.get(...normalizeParams(params));
            return (res ?? undefined) as Record<string, unknown> | undefined;
          },
          all: (...params) => stmt.all(...normalizeParams(params)) as Array<Record<string, unknown>>,
          run: (...params) => {
            const res = stmt.run(...normalizeParams(params));
            return {
              changes: Number(res?.changes ?? 0),
              lastInsertRowid: res?.lastInsertRowid ?? 0,
            };
          },
        };
        if (cacheable) {
          stmtCache.set(sql, {
            wrapped,
            finalize: typeof stmt.finalize === 'function' ? () => stmt.finalize?.() : undefined,
          });
        }
        return wrapped;
      },
      close: () => {
        clearStmtCache(true);
        try {
          raw.exec('PRAGMA optimize;');
        } catch {
          // ignore on already-closed or read-only handles
        }
        raw.close();
      },
    };
  }

  // Node.js v22.5+ / v26 built-in node:sqlite
  const nodeSqlite = require('node:sqlite') as {
    DatabaseSync: new (
      filename: string
    ) => {
      exec(sql: string): void;
      prepare(sql: string): {
        get(...args: SqlValue[]): unknown;
        all(...args: SqlValue[]): unknown[];
        run(...args: SqlValue[]): { changes: number | bigint; lastInsertRowid: number | bigint };
      };
      close(): void;
    };
  };
  const raw = new nodeSqlite.DatabaseSync(dbPath);
  return {
    driver: 'node:sqlite',
    dbPath,
    exec: (sql: string) => {
      if (isSchemaMutatingSql(sql)) {
        clearStmtCache(false);
      }
      raw.exec(sql);
    },
    prepare: (sql: string) => {
      const cacheable = isCacheableSql(sql);
      if (cacheable) {
        const cached = stmtCache.get(sql);
        if (cached) return cached.wrapped;
      }
      const stmt = raw.prepare(sql);
      const wrapped: SqlStatement = {
        get: (...params) => stmt.get(...normalizeParams(params)) as Record<string, unknown> | undefined,
        all: (...params) => stmt.all(...normalizeParams(params)) as Array<Record<string, unknown>>,
        run: (...params) => {
          const res = stmt.run(...normalizeParams(params));
          return {
            changes: Number(res?.changes ?? 0),
            lastInsertRowid: res?.lastInsertRowid ?? 0,
          };
        },
      };
      if (cacheable) stmtCache.set(sql, { wrapped });
      return wrapped;
    },
    close: () => {
      clearStmtCache(false);
      try {
        raw.exec('PRAGMA optimize;');
      } catch {
        // ignore on already-closed or read-only handles
      }
      raw.close();
    },
  };
}

let dbInstance: SqliteAdapter | null = null;
let currentDbPath = DB_PATH;
let cachedSchemaSql: string | null = null;
let directoriesEnsured = false;

// Bump base version whenever schema.sql tables/indexes or migrations change.
// Encoding BOARD_THEMES.length guarantees automatic CHECK constraint migration if themes grow.
const CURRENT_SCHEMA_VERSION = 300 + BOARD_THEMES.length;

function loadSchemaSql(): string {
  if (cachedSchemaSql !== null) {
    return cachedSchemaSql;
  }
  const sameDir = path.join(__dirname, 'schema.sql');
  if (fs.existsSync(sameDir)) {
    cachedSchemaSql = fs.readFileSync(sameDir, 'utf8');
    return cachedSchemaSql;
  }
  const srcFallback = path.resolve(__dirname, '..', '..', 'src', 'db', 'schema.sql');
  cachedSchemaSql = fs.readFileSync(srcFallback, 'utf8');
  return cachedSchemaSql;
}

function migrateUserProfileSchema(db: SqliteAdapter): void {
  const tableMeta = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'user_profile'")
    .get() as { sql?: string } | undefined;
  const tableSql = String(tableMeta?.sql ?? '');
  if (!tableSql) return;

  const columns = db.prepare('PRAGMA table_info(user_profile)').all() as Array<{ name: string }>;
  const hasBoardPrefsJson = columns.some((c) => String(c.name) === 'board_prefs_json');
  const missingThemeInCheck = BOARD_THEMES.some((theme) => !tableSql.includes(`'${theme}'`));
  const needsThemeCheckUpgrade = tableSql.includes('board_theme') && missingThemeInCheck;

  if (needsThemeCheckUpgrade) {
    const existingRows = db.prepare('SELECT * FROM user_profile').all();
    const boardThemeSqlList = BOARD_THEMES.map((theme) => `'${theme}'`).join(', ');
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec('DROP TABLE IF EXISTS user_profile_v2');
      db.exec(`
        CREATE TABLE user_profile_v2 (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          display_name TEXT NOT NULL DEFAULT 'Player',
          age INTEGER NOT NULL DEFAULT 26,
          country TEXT NOT NULL DEFAULT 'México',
          estimated_elo INTEGER NOT NULL DEFAULT 1000,
          tactical_rating INTEGER NOT NULL DEFAULT 1000,
          stage INTEGER NOT NULL DEFAULT 1 CHECK (stage BETWEEN 1 AND 4),
          daily_goal_minutes INTEGER NOT NULL DEFAULT 45 CHECK (daily_goal_minutes IN (30, 45, 60)),
          notation TEXT NOT NULL DEFAULT 'en' CHECK (notation IN ('es', 'en')),
          board_theme TEXT NOT NULL DEFAULT 'hielo' CHECK (board_theme IN (${boardThemeSqlList})),
          board_prefs_json TEXT NOT NULL DEFAULT '{}',
          ui_theme TEXT NOT NULL DEFAULT 'dark' CHECK (ui_theme IN ('dark', 'light')),
          sound_enabled INTEGER NOT NULL DEFAULT 1,
          lichess_username TEXT NOT NULL DEFAULT '',
          chesscom_username TEXT NOT NULL DEFAULT '',
          llm_provider TEXT NOT NULL DEFAULT 'none' CHECK (llm_provider IN ('none', 'ollama', 'llamacpp', 'custom')),
          llm_base_url TEXT NOT NULL DEFAULT 'http://127.0.0.1:11434',
          llm_model TEXT NOT NULL DEFAULT '',
          diagnostic_completed INTEGER NOT NULL DEFAULT 0,
          streak_days INTEGER NOT NULL DEFAULT 0,
          last_active_date TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )
      `);

      const insertRow = db.prepare(`
        INSERT INTO user_profile_v2 (
          id, display_name, age, country, estimated_elo, tactical_rating, stage, daily_goal_minutes,
          notation, board_theme, board_prefs_json, ui_theme, sound_enabled, lichess_username,
          chesscom_username, llm_provider, llm_base_url, llm_model, diagnostic_completed,
          streak_days, last_active_date, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const row of existingRows) {
        let parsedPrefs: Record<string, unknown> = {};
        if (hasBoardPrefsJson && typeof row.board_prefs_json === 'string' && row.board_prefs_json.trim()) {
          try {
            const parsed = JSON.parse(row.board_prefs_json) as unknown;
            if (parsed && typeof parsed === 'object') {
              parsedPrefs = parsed as Record<string, unknown>;
            }
          } catch {
            parsedPrefs = {};
          }
        }

        const mappedTheme = normalizeBoardTheme(parsedPrefs.boardTheme ?? row.board_theme, 'hielo');
        const soundEnabled = row.sound_enabled !== undefined ? Boolean(row.sound_enabled) : true;
        const normalizedPrefs = normalizeBoardPreferences({
          ...parsedPrefs,
          boardTheme: mappedTheme,
          soundEnabled,
        });

        insertRow.run(
          Number(row.id ?? 1),
          String(row.display_name ?? 'Player'),
          Number(row.age ?? 26),
          String(row.country ?? 'México'),
          Number(row.estimated_elo ?? 1000),
          Number(row.tactical_rating ?? 1000),
          Number(row.stage ?? 1),
          Number(row.daily_goal_minutes ?? 45),
          String(row.notation ?? 'en'),
          mappedTheme,
          JSON.stringify(normalizedPrefs),
          String(row.ui_theme ?? 'dark'),
          soundEnabled ? 1 : 0,
          String(row.lichess_username ?? ''),
          String(row.chesscom_username ?? ''),
          String(row.llm_provider ?? 'none'),
          String(row.llm_base_url ?? 'http://127.0.0.1:11434'),
          String(row.llm_model ?? ''),
          Number(row.diagnostic_completed ?? 0),
          Number(row.streak_days ?? 0),
          row.last_active_date ? String(row.last_active_date) : null,
          String(row.created_at ?? new Date().toISOString().replace('T', ' ').slice(0, 19))
        );
      }

      db.exec('DROP TABLE user_profile');
      db.exec('ALTER TABLE user_profile_v2 RENAME TO user_profile');
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    return;
  }

  if (!hasBoardPrefsJson) {
    db.exec("ALTER TABLE user_profile ADD COLUMN board_prefs_json TEXT NOT NULL DEFAULT '{}'");
  }
}

function ensureGamePositionsSchema(db: SqliteAdapter): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS game_positions (
      game_id TEXT NOT NULL,
      epd TEXT NOT NULL,
      ply INTEGER NOT NULL,
      move_san TEXT NOT NULL,
      PRIMARY KEY (game_id, ply)
    );
    CREATE INDEX IF NOT EXISTS idx_game_positions_epd ON game_positions(epd);
  `);
}

const MAX_INDEXED_POSITION_PLIES = 80;
const LAZY_BACKFILL_BATCH_LIMIT = 200;
const positionIndexWatermarks = new Map<string, { count: number; maxRowid: number }>();

export function resetPositionIndexWatermark(dbPath?: string): void {
  if (dbPath) {
    positionIndexWatermarks.delete(dbPath);
  } else {
    positionIndexWatermarks.clear();
  }
}

export function getGamesTableWatermark(db: SqliteAdapter): { count: number; maxRowid: number } {
  const row = db.prepare('SELECT COUNT(*) AS cnt, COALESCE(MAX(rowid), 0) AS max_rowid FROM games').get() as
    | { cnt?: number; max_rowid?: number }
    | undefined;
  return {
    count: Number(row?.cnt ?? 0),
    maxRowid: Number(row?.max_rowid ?? 0),
  };
}

/**
 * Indexes up to 80 half-moves of a game's PGN into `game_positions` keyed by normalized EPD.
 * Pass `inTransaction: true` when calling inside an already-open SQLite transaction.
 */
export function indexGamePositions(
  db: SqliteAdapter,
  gameId: string,
  pgn: string,
  options?: { inTransaction?: boolean }
): number {
  if (!gameId || !pgn?.trim()) return 0;

  const loader = new Chess();
  try {
    loader.loadPgn(pgn);
  } catch {
    return 0;
  }

  const history = loader.history();
  if (history.length === 0) return 0;

  const customStartFen = loader.header().FEN;
  let replay: Chess;
  try {
    replay = customStartFen ? new Chess(customStartFen) : new Chess();
  } catch {
    return 0;
  }

  const cap = Math.min(history.length, MAX_INDEXED_POSITION_PLIES);
  const entries: Array<{ epd: string; ply: number; moveSan: string }> = [];
  for (let i = 0; i < cap; i++) {
    const epd = fenToEpd(replay.fen());
    const moved = replay.move(history[i]);
    if (!moved) break;
    entries.push({ epd, ply: i + 1, moveSan: moved.san });
  }

  if (entries.length === 0) return 0;

  const deleteStmt = db.prepare('DELETE FROM game_positions WHERE game_id = ?');
  const insertStmt = db.prepare(
    'INSERT OR REPLACE INTO game_positions (game_id, epd, ply, move_san) VALUES (?, ?, ?, ?)'
  );

  const runInserts = () => {
    deleteStmt.run(gameId);
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      insertStmt.run(gameId, e.epd, e.ply, e.moveSan);
    }
  };

  if (options?.inTransaction) {
    runInserts();
  } else {
    db.exec('BEGIN IMMEDIATE');
    try {
      runInserts();
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  return entries.length;
}

export function deleteGamePositions(db: SqliteAdapter, gameId: string): void {
  if (!gameId) return;
  db.prepare('DELETE FROM game_positions WHERE game_id = ?').run(gameId);
}

/**
 * Lazily backfills unindexed rows in `games` into `game_positions` in a capped batch so startup stays fast.
 * Uses an O(1) `(COUNT(*), MAX(rowid))` watermark so subsequent warm queries incur near-zero overhead.
 */
export function backfillUnindexedGamePositions(
  db: SqliteAdapter,
  limit = LAZY_BACKFILL_BATCH_LIMIT
): { backfilled: number; watermark: { count: number; maxRowid: number }; watermarkChanged: boolean } {
  const currentWatermark = getGamesTableWatermark(db);
  const previous = positionIndexWatermarks.get(db.dbPath);

  if (
    previous &&
    previous.count === currentWatermark.count &&
    previous.maxRowid === currentWatermark.maxRowid
  ) {
    return { backfilled: 0, watermark: currentWatermark, watermarkChanged: false };
  }

  if (currentWatermark.count === 0) {
    positionIndexWatermarks.set(db.dbPath, currentWatermark);
    return { backfilled: 0, watermark: currentWatermark, watermarkChanged: true };
  }

  const unindexed = db
    .prepare(`
      SELECT g.id, g.pgn
      FROM games g
      WHERE NOT EXISTS (
        SELECT 1 FROM game_positions gp WHERE gp.game_id = g.id
      )
      ORDER BY g.date DESC, g.created_at DESC
      LIMIT ?
    `)
    .all(limit) as Array<{ id: string; pgn: string }>;

  if (unindexed.length === 0) {
    positionIndexWatermarks.set(db.dbPath, currentWatermark);
    return { backfilled: 0, watermark: currentWatermark, watermarkChanged: true };
  }

  let backfilled = 0;
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const row of unindexed) {
      const inserted = indexGamePositions(db, String(row.id), String(row.pgn ?? ''), {
        inTransaction: true,
      });
      if (inserted > 0) backfilled++;
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  if (unindexed.length < limit || backfilled === 0) {
    positionIndexWatermarks.set(db.dbPath, currentWatermark);
  }
  return { backfilled, watermark: currentWatermark, watermarkChanged: true };
}

function seedInitialData(db: SqliteAdapter): void {
  // 1. Default user profile (id=1)
  db.prepare(`
    INSERT OR IGNORE INTO user_profile (id, display_name, age, country, estimated_elo, tactical_rating, stage, daily_goal_minutes, notation, board_theme, board_prefs_json, ui_theme)
    VALUES (1, 'Player', 26, 'México', 1000, 1000, 1, 45, 'en', 'hielo', ?, 'dark')
  `).run(JSON.stringify(DEFAULT_BOARD_PREFERENCES));

  // 2. Built-in triple engine registry (Stockfish 19, Lc0 DirectML, Maia-3)
  const sfPath = findStockfishBinary() ?? '';
  const lc0Path = findLc0Binary() ?? '';
  const lc0Weights = findLc0Weights() ?? '';

  db.prepare(`
    INSERT INTO engines (id, name, kind, binary_path, weights_path, backend, threads, hash_mb, multi_pv, nodes_limit, is_default, version)
    VALUES ('stockfish-19', 'Stockfish 19 NNUE', 'stockfish', ?, '', 'cpu-avx2', 4, 512, 3, 0, 1, '19')
    ON CONFLICT(id) DO UPDATE SET
      binary_path = CASE WHEN excluded.binary_path <> '' THEN excluded.binary_path ELSE engines.binary_path END
  `).run(sfPath);

  db.prepare(`
    INSERT INTO engines (id, name, kind, binary_path, weights_path, backend, threads, hash_mb, multi_pv, nodes_limit, is_default, version)
    VALUES ('lc0-directml', 'Leela Chess Zero (DirectML GPU)', 'lc0', ?, ?, 'onnx-dml', 2, 0, 2, 800, 0, 'v0.32.1')
    ON CONFLICT(id) DO UPDATE SET
      binary_path = CASE WHEN excluded.binary_path <> '' THEN excluded.binary_path ELSE engines.binary_path END,
      weights_path = CASE WHEN excluded.weights_path <> '' THEN excluded.weights_path ELSE engines.weights_path END
  `).run(lc0Path, lc0Weights);

  db.prepare(`
    INSERT OR IGNORE INTO engines (id, name, kind, binary_path, weights_path, backend, threads, hash_mb, multi_pv, nodes_limit, is_default, version)
    VALUES ('maia3-local', 'Maia-3 Human Neural Radar', 'maia3', '', '', 'onnx-cpu', 2, 0, 5, 0, 0, '5m')
  `).run();

  // 3. Seed 4 curated repertoires + nodes + FSRS cards atomically inside one transaction if empty
  const repCount = db.prepare('SELECT COUNT(*) AS cnt FROM repertoires').get() as { cnt: number };
  if (Number(repCount?.cnt ?? 0) === 0) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const insertRep = db.prepare(
        'INSERT INTO repertoires (id, name, color, description, stage_min) VALUES (?, ?, ?, ?, ?)'
      );
      const insertNode = db.prepare(`
        INSERT OR IGNORE INTO repertoire_nodes
          (id, repertoire_id, parent_id, fen, move_uci, move_san, ply, comment, plan_tags, is_mainline)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const insertFsrs = db.prepare(`
        INSERT OR IGNORE INTO fsrs_cards
          (id, card_type, ref_id, title, fen, solution_uci, prompt_note, due, stability, difficulty, elapsed_days, scheduled_days, reps, lapses, state, last_review)
        VALUES (?, 'repertoire', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const initFsrs = createInitialFsrsState();

      for (const rep of INITIAL_REPERTOIRES) {
        insertRep.run(rep.id, rep.name, rep.color, rep.description, rep.stageMin);

        const startFen = new Chess().fen();
        const rootId = `${rep.id}:root`;
        insertNode.run(rootId, rep.id, null, startFen, null, null, 0, rep.description, '[]', 1);

        const nodeMap = new Map<string, string>();
        nodeMap.set('root', rootId);

        for (const line of rep.lines) {
          const chess = new Chess();
          let parentKey = 'root';
          let parentId = rootId;

          for (let i = 0; i < line.movesSan.length; i++) {
            const san = line.movesSan[i];
            const fenBefore = chess.fen();
            const move = chess.move(san);
            if (!move) break;

            const uci = `${move.from}${move.to}${move.promotion ?? ''}`;
            const ply = i + 1;
            const nodeKey = `${parentKey}>${uci}`;
            const existingId = nodeMap.get(nodeKey);
            const comment = line.comments?.[ply] ?? '';
            const tagsJson = JSON.stringify(line.planTags ?? []);

            if (existingId) {
              parentKey = nodeKey;
              parentId = existingId;
              continue;
            }

            const nodeId = `${rep.id}:p${ply}:${nodeMap.size}`;
            insertNode.run(
              nodeId,
              rep.id,
              parentId,
              chess.fen(),
              uci,
              move.san,
              ply,
              comment,
              tagsJson,
              line.isMainline ? 1 : 0
            );
            nodeMap.set(nodeKey, nodeId);

            const isPlayerMove =
              (rep.color === 'white' && move.color === 'w') || (rep.color === 'black' && move.color === 'b');
            if (isPlayerMove && ply <= 10) {
              insertFsrs.run(
                `fsrs-rep-${nodeId}`,
                rep.id,
                `${rep.name} · Jugada ${Math.ceil(ply / 2)}`,
                fenBefore,
                JSON.stringify([uci]),
                comment || `Recuerda la respuesta principal en ${rep.name}`,
                initFsrs.due,
                initFsrs.stability,
                initFsrs.difficulty,
                initFsrs.elapsedDays,
                initFsrs.scheduledDays,
                initFsrs.reps,
                initFsrs.lapses,
                initFsrs.state,
                initFsrs.lastReview
              );
            }

            parentKey = nodeKey;
            parentId = nodeId;
          }
        }
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
}

function refreshBuiltinEnginePathsIfNeeded(db: SqliteAdapter): void {
  const rows = db
    .prepare("SELECT id, binary_path, weights_path FROM engines WHERE id IN ('stockfish-19', 'lc0-directml')")
    .all() as Array<{ id: string; binary_path: string; weights_path: string }>;

  const sfRow = rows.find((r) => String(r.id) === 'stockfish-19');
  const lc0Row = rows.find((r) => String(r.id) === 'lc0-directml');

  const sfMissing = !sfRow?.binary_path || !fs.existsSync(String(sfRow.binary_path));
  const lc0BinMissing = !lc0Row?.binary_path || !fs.existsSync(String(lc0Row.binary_path));
  const lc0WeightsMissing = !lc0Row?.weights_path || !fs.existsSync(String(lc0Row.weights_path));

  if (sfMissing) {
    const sfPath = findStockfishBinary() ?? '';
    if (sfPath && sfRow) {
      db.prepare("UPDATE engines SET binary_path = ? WHERE id = 'stockfish-19'").run(sfPath);
    } else if (!sfRow) {
      db.prepare(`
        INSERT OR IGNORE INTO engines (id, name, kind, binary_path, weights_path, backend, threads, hash_mb, multi_pv, nodes_limit, is_default, version)
        VALUES ('stockfish-19', 'Stockfish 19 NNUE', 'stockfish', ?, '', 'cpu-avx2', 4, 512, 3, 0, 1, '19')
      `).run(sfPath);
    }
  }

  if (lc0BinMissing || lc0WeightsMissing) {
    const lc0Path = lc0BinMissing ? (findLc0Binary() ?? '') : String(lc0Row?.binary_path ?? '');
    const lc0Weights = lc0WeightsMissing ? (findLc0Weights() ?? '') : String(lc0Row?.weights_path ?? '');
    if (lc0Row) {
      if (
        (lc0Path && lc0Path !== String(lc0Row.binary_path)) ||
        (lc0Weights && lc0Weights !== String(lc0Row.weights_path))
      ) {
        db.prepare("UPDATE engines SET binary_path = ?, weights_path = ? WHERE id = 'lc0-directml'").run(
          lc0Path || String(lc0Row.binary_path),
          lc0Weights || String(lc0Row.weights_path)
        );
      }
    } else {
      db.prepare(`
        INSERT OR IGNORE INTO engines (id, name, kind, binary_path, weights_path, backend, threads, hash_mb, multi_pv, nodes_limit, is_default, version)
        VALUES ('lc0-directml', 'Leela Chess Zero (DirectML GPU)', 'lc0', ?, ?, 'onnx-dml', 2, 0, 2, 800, 0, 'v0.32.1')
      `).run(lc0Path, lc0Weights);
    }
  }
}

function applySqlitePragmas(db: SqliteAdapter): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    PRAGMA cache_size = -16000;
    PRAGMA temp_store = MEMORY;
    PRAGMA mmap_size = 67108864;
    PRAGMA wal_autocheckpoint = 1000;
  `);
}

export function getDb(overridePath?: string): SqliteAdapter {
  const targetPath = overridePath ?? currentDbPath;
  if (dbInstance && dbInstance.dbPath === targetPath) {
    return dbInstance;
  }
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
    invalidateAllApiCaches();
  }
  if (!directoriesEnsured) {
    ensureDirectories();
    directoriesEnsured = true;
  }
  const dir = path.dirname(targetPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  currentDbPath = targetPath;
  const db = openNativeSqlite(targetPath);
  applySqlitePragmas(db);

  const uvRow = db.prepare('PRAGMA user_version').get() as { user_version?: number } | undefined;
  const schemaVersion = Number(uvRow?.user_version ?? 0);

  if (schemaVersion !== CURRENT_SCHEMA_VERSION) {
    db.exec(loadSchemaSql());
    migrateUserProfileSchema(db);
    ensureGamePositionsSchema(db);
    seedInitialData(db);
    db.exec(`PRAGMA user_version = ${CURRENT_SCHEMA_VERSION};`);
  } else {
    refreshBuiltinEnginePathsIfNeeded(db);
  }

  dbInstance = db;
  return db;
}

export function closeDb(): void {
  invalidateAllApiCaches();
  positionIndexWatermarks.clear();
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

export function setDbPath(nextPath: string): void {
  invalidateAllApiCaches();
  positionIndexWatermarks.clear();
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
  currentDbPath = nextPath;
}

export interface DailyActivityDelta {
  puzzles_solved?: number;
  puzzles_correct?: number;
  fsrs_reviews?: number;
  endgames_practiced?: number;
  sparring_games?: number;
  games_reviewed?: number;
  calculation_drills?: number;
  study_minutes?: number;
}

export function touchDailyActivity(db: SqliteAdapter, delta: DailyActivityDelta): void {
  const today = new Date().toISOString().slice(0, 10);
  db.prepare(`
    INSERT INTO daily_logs
      (date, puzzles_solved, puzzles_correct, fsrs_reviews, endgames_practiced, sparring_games, games_reviewed, calculation_drills, study_minutes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(date) DO UPDATE SET
      puzzles_solved = puzzles_solved + excluded.puzzles_solved,
      puzzles_correct = puzzles_correct + excluded.puzzles_correct,
      fsrs_reviews = fsrs_reviews + excluded.fsrs_reviews,
      endgames_practiced = endgames_practiced + excluded.endgames_practiced,
      sparring_games = sparring_games + excluded.sparring_games,
      games_reviewed = games_reviewed + excluded.games_reviewed,
      calculation_drills = calculation_drills + excluded.calculation_drills,
      study_minutes = study_minutes + excluded.study_minutes
  `).run(
    today,
    delta.puzzles_solved ?? 0,
    delta.puzzles_correct ?? 0,
    delta.fsrs_reviews ?? 0,
    delta.endgames_practiced ?? 0,
    delta.sparring_games ?? 0,
    delta.games_reviewed ?? 0,
    delta.calculation_drills ?? 0,
    delta.study_minutes ?? 0
  );

  // Update streak days cleanly
  const profile = db.prepare('SELECT streak_days, last_active_date FROM user_profile WHERE id = 1').get() as
    | { streak_days: number; last_active_date: string | null }
    | undefined;

  if (profile) {
    const prev = profile.last_active_date;
    if (prev !== today) {
      const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
      const nextStreak = prev === yesterday ? Number(profile.streak_days) + 1 : 1;
      db.prepare('UPDATE user_profile SET streak_days = ?, last_active_date = ? WHERE id = 1').run(
        nextStreak,
        today
      );
      invalidateProfileCache();
    }
  }
  invalidatePuzzleStatsCache();
}

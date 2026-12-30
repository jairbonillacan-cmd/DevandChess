import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { BOARD_THEMES } from '@escaque/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { closeDb, getDb } from './db/sqlite.js';

const require = createRequire(import.meta.url);
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'devandchess-migration-test-'));
const LEGACY_DB_PATH = path.join(TMP_DIR, 'legacy-escaque.db');
const V2_TEN_THEME_DB_PATH = path.join(TMP_DIR, 'v2-ten-themes.db');

function execRawSql(filePath: string, sql: string): void {
  const isBun = typeof (globalThis as Record<string, unknown>).Bun !== 'undefined';
  if (isBun) {
    const bunSqlite = require('bun:sqlite') as {
      Database: new (p: string) => { exec(sql: string): void; close(): void };
    };
    const raw = new bunSqlite.Database(filePath);
    raw.exec(sql);
    raw.close();
  } else {
    const nodeSqlite = require('node:sqlite') as {
      DatabaseSync: new (p: string) => { exec(sql: string): void; close(): void };
    };
    const raw = new nodeSqlite.DatabaseSync(filePath);
    raw.exec(sql);
    raw.close();
  }
}

function createLegacyEscaqueDb(filePath: string): void {
  execRawSql(
    filePath,
    `
    CREATE TABLE user_profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      display_name TEXT NOT NULL DEFAULT 'Jugador',
      age INTEGER NOT NULL DEFAULT 26,
      country TEXT NOT NULL DEFAULT 'México',
      estimated_elo INTEGER NOT NULL DEFAULT 1000,
      tactical_rating INTEGER NOT NULL DEFAULT 1000,
      stage INTEGER NOT NULL DEFAULT 1 CHECK (stage BETWEEN 1 AND 4),
      daily_goal_minutes INTEGER NOT NULL DEFAULT 45 CHECK (daily_goal_minutes IN (30, 45, 60)),
      notation TEXT NOT NULL DEFAULT 'es' CHECK (notation IN ('es', 'en')),
      board_theme TEXT NOT NULL DEFAULT 'piedra' CHECK (board_theme IN ('piedra', 'nogal', 'olivo', 'esmeralda', 'pizarra')),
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
    );
    INSERT INTO user_profile (
      id, display_name, age, country, estimated_elo, tactical_rating, stage, daily_goal_minutes,
      notation, board_theme, ui_theme, sound_enabled, lichess_username, streak_days
    ) VALUES (
      1, 'Carlos Torre', 28, 'México', 1680, 1740, 3, 60,
      'es', 'olivo', 'dark', 0, 'torre_mx', 12
    );
  `
  );
}

function createV2TenThemeDb(filePath: string): void {
  execRawSql(
    filePath,
    `
    CREATE TABLE user_profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      display_name TEXT NOT NULL DEFAULT 'Jugador',
      age INTEGER NOT NULL DEFAULT 26,
      country TEXT NOT NULL DEFAULT 'México',
      estimated_elo INTEGER NOT NULL DEFAULT 1000,
      tactical_rating INTEGER NOT NULL DEFAULT 1000,
      stage INTEGER NOT NULL DEFAULT 1 CHECK (stage BETWEEN 1 AND 4),
      daily_goal_minutes INTEGER NOT NULL DEFAULT 45 CHECK (daily_goal_minutes IN (30, 45, 60)),
      notation TEXT NOT NULL DEFAULT 'es' CHECK (notation IN ('es', 'en')),
      board_theme TEXT NOT NULL DEFAULT 'hielo' CHECK (board_theme IN ('hielo', 'piedra', 'nogal', 'esmeralda', 'pizarra', 'obsidiana', 'marmol', 'cobre', 'bosque', 'arena')),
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
    );
    INSERT INTO user_profile (
      id, display_name, age, country, estimated_elo, tactical_rating, stage, daily_goal_minutes,
      notation, board_theme, board_prefs_json, ui_theme, sound_enabled, lichess_username, streak_days
    ) VALUES (
      1, 'Alpha Tester', 30, 'US', 1520, 1590, 2, 45,
      'en', 'obsidiana', '{"pieceSet":"staunty","boardTheme":"obsidiana","boardCoords":"outside","boardAnimMs":100,"boardRadius":"rounded","showDestinations":false,"showLastMove":true,"soundEnabled":true}',
      'dark', 1, 'alpha_tester', 7
    );
  `
  );
}

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  } catch {
    // ignore Windows file lock race
  }
});

describe('SQLite Legacy user_profile Migration (Escaque -> DevandChess 0.1.0-alpha)', () => {
  it('migra de forma segura una DB heredada (5 temas) preservando datos del usuario y habilitando los 18 temas + board_prefs_json + language', () => {
    createLegacyEscaqueDb(LEGACY_DB_PATH);

    const db = getDb(LEGACY_DB_PATH);
    const cols = db
      .prepare('PRAGMA table_info(user_profile)')
      .all()
      .map((r) => String(r.name));
    expect(cols).toContain('board_prefs_json');

    const row = db.prepare('SELECT * FROM user_profile WHERE id = 1').get()!;
    expect(row.display_name).toBe('Carlos Torre');
    expect(Number(row.estimated_elo)).toBe(1680);
    expect(Number(row.tactical_rating)).toBe(1740);
    expect(Number(row.stage)).toBe(3);
    expect(Number(row.streak_days)).toBe(12);
    expect(row.lichess_username).toBe('torre_mx');
    expect(Number(row.sound_enabled)).toBe(0);
    // Legacy 'olivo' migrates cleanly to the canonical 'oliva' theme
    expect(row.board_theme).toBe('oliva');

    const parsedPrefs = JSON.parse(String(row.board_prefs_json)) as Record<string, unknown>;
    expect(parsedPrefs.pieceSet).toBe('cburnett');
    expect(parsedPrefs.boardTheme).toBe('oliva');
    expect(parsedPrefs.soundEnabled).toBe(false);
    expect(parsedPrefs.language).toBe('en');

    // Confirm every single one of the 28 board themes passes the upgraded CHECK constraint
    for (const theme of BOARD_THEMES) {
      expect(() => {
        db.prepare('UPDATE user_profile SET board_theme = ? WHERE id = 1').run(theme);
      }).not.toThrow();
    }

    const updated = db.prepare('SELECT board_theme FROM user_profile WHERE id = 1').get()!;
    expect(updated.board_theme).toBe('tatami');
  });

  it('migra de forma idempotente una DB previa de 10 temas a 28 temas preservando board_prefs_json y añadiendo language', () => {
    createV2TenThemeDb(V2_TEN_THEME_DB_PATH);

    const db = getDb(V2_TEN_THEME_DB_PATH);
    const row = db.prepare('SELECT * FROM user_profile WHERE id = 1').get()!;
    expect(row.display_name).toBe('Alpha Tester');
    expect(row.board_theme).toBe('obsidiana');

    const parsedPrefs = JSON.parse(String(row.board_prefs_json)) as Record<string, unknown>;
    expect(parsedPrefs.pieceSet).toBe('staunty');
    expect(parsedPrefs.boardCoords).toBe('outside');
    expect(parsedPrefs.boardAnimMs).toBe(100);
    expect(parsedPrefs.boardRadius).toBe('rounded');
    expect(parsedPrefs.showDestinations).toBe(false);
    expect(parsedPrefs.language).toBe('en');

    // Newly introduced alpha & artisan themes pass the upgraded CHECK constraint
    for (const newTheme of [
      'oliva',
      'cerezo',
      'indigo',
      'caoba',
      'grafito',
      'lino',
      'oceano',
      'terracota',
      'onebit',
      'grain',
      'pocket',
      'rosedither',
      'engraving',
      'risograph',
      'blueprint',
      'phosphor',
      'bauhaus',
      'tatami',
    ]) {
      expect(() => {
        db.prepare('UPDATE user_profile SET board_theme = ? WHERE id = 1').run(newTheme);
      }).not.toThrow();
    }

    // Re-opening is completely idempotent and preserves the updated theme
    closeDb();
    const reopened = getDb(V2_TEN_THEME_DB_PATH);
    const afterReopen = reopened
      .prepare('SELECT board_theme, display_name FROM user_profile WHERE id = 1')
      .get()!;
    expect(afterReopen.display_name).toBe('Alpha Tester');
    expect(afterReopen.board_theme).toBe('tatami');
  });
});

PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
PRAGMA cache_size = -16000;
PRAGMA temp_store = MEMORY;
PRAGMA mmap_size = 67108864;
PRAGMA wal_autocheckpoint = 1000;

-- 1. Perfil y preferencias globales (fila única id=1)
CREATE TABLE IF NOT EXISTS user_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  display_name TEXT NOT NULL DEFAULT 'Player',
  age INTEGER NOT NULL DEFAULT 26,
  country TEXT NOT NULL DEFAULT 'México',
  estimated_elo INTEGER NOT NULL DEFAULT 1000,
  tactical_rating INTEGER NOT NULL DEFAULT 1000,
  stage INTEGER NOT NULL DEFAULT 1 CHECK (stage BETWEEN 1 AND 4),
  daily_goal_minutes INTEGER NOT NULL DEFAULT 45 CHECK (daily_goal_minutes IN (30, 45, 60)),
  notation TEXT NOT NULL DEFAULT 'en' CHECK (notation IN ('es', 'en')),
  board_theme TEXT NOT NULL DEFAULT 'hielo' CHECK (board_theme IN ('hielo', 'piedra', 'nogal', 'esmeralda', 'pizarra', 'obsidiana', 'marmol', 'cobre', 'bosque', 'arena', 'oliva', 'cerezo', 'indigo', 'caoba', 'grafito', 'lino', 'oceano', 'terracota', 'onebit', 'grain', 'pocket', 'rosedither', 'engraving', 'risograph', 'blueprint', 'phosphor', 'bauhaus', 'tatami')),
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

-- 2. Bitácora diaria de hábitos y racha
CREATE TABLE IF NOT EXISTS daily_logs (
  date TEXT PRIMARY KEY,
  puzzles_solved INTEGER NOT NULL DEFAULT 0,
  puzzles_correct INTEGER NOT NULL DEFAULT 0,
  fsrs_reviews INTEGER NOT NULL DEFAULT 0,
  endgames_practiced INTEGER NOT NULL DEFAULT 0,
  sparring_games INTEGER NOT NULL DEFAULT 0,
  games_reviewed INTEGER NOT NULL DEFAULT 0,
  calculation_drills INTEGER NOT NULL DEFAULT 0,
  study_minutes INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_daily_logs_date ON daily_logs(date DESC);

-- 3. Registro de motores IA locales (Stockfish 19, Lc0 DirectML, Maia-3, UCI externos)
CREATE TABLE IF NOT EXISTS engines (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('stockfish', 'lc0', 'maia3', 'uci')),
  binary_path TEXT NOT NULL DEFAULT '',
  weights_path TEXT NOT NULL DEFAULT '',
  backend TEXT NOT NULL DEFAULT 'cpu',
  threads INTEGER NOT NULL DEFAULT 4,
  hash_mb INTEGER NOT NULL DEFAULT 512,
  multi_pv INTEGER NOT NULL DEFAULT 3,
  nodes_limit INTEGER NOT NULL DEFAULT 800,
  is_default INTEGER NOT NULL DEFAULT 0,
  version TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_engines_kind_default ON engines(kind, is_default DESC, created_at ASC);

-- 4. Historial de intentos de táctica (ref a data/puzzles.parquet.id)
CREATE TABLE IF NOT EXISTS puzzle_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  puzzle_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  solved INTEGER NOT NULL,
  time_ms INTEGER NOT NULL DEFAULT 0,
  rating_before INTEGER NOT NULL,
  rating_after INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_puzzle_attempts_date ON puzzle_attempts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_puzzle_attempts_created_solved ON puzzle_attempts(created_at DESC, solved);

-- 5. Sets y ciclos del Método Woodpecker
CREATE TABLE IF NOT EXISTS woodpecker_sets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  min_rating INTEGER NOT NULL,
  max_rating INTEGER NOT NULL,
  themes TEXT NOT NULL DEFAULT '[]',
  puzzle_ids TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_woodpecker_sets_created ON woodpecker_sets(created_at DESC);

CREATE TABLE IF NOT EXISTS woodpecker_cycles (
  id TEXT PRIMARY KEY,
  set_id TEXT NOT NULL REFERENCES woodpecker_sets(id) ON DELETE CASCADE,
  cycle_number INTEGER NOT NULL,
  solved_count INTEGER NOT NULL DEFAULT 0,
  correct_count INTEGER NOT NULL DEFAULT 0,
  total_puzzles INTEGER NOT NULL,
  elapsed_seconds INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  current_index INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_woodpecker_cycles_set_num ON woodpecker_cycles(set_id, cycle_number ASC);
CREATE INDEX IF NOT EXISTS idx_woodpecker_cycles_status ON woodpecker_cycles(status);

-- 6. Tarjetas unificadas FSRS v6 (errores propios, aperturas, táctica, finales)
CREATE TABLE IF NOT EXISTS fsrs_cards (
  id TEXT PRIMARY KEY,
  card_type TEXT NOT NULL CHECK (card_type IN ('puzzle', 'repertoire', 'endgame', 'blunder')),
  ref_id TEXT NOT NULL,
  title TEXT NOT NULL,
  fen TEXT NOT NULL,
  solution_uci TEXT NOT NULL,
  prompt_note TEXT NOT NULL DEFAULT '',
  due TEXT NOT NULL,
  stability REAL NOT NULL DEFAULT 0,
  difficulty REAL NOT NULL DEFAULT 0,
  elapsed_days INTEGER NOT NULL DEFAULT 0,
  scheduled_days INTEGER NOT NULL DEFAULT 0,
  reps INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  state INTEGER NOT NULL DEFAULT 0,
  last_review TEXT
);
CREATE INDEX IF NOT EXISTS idx_fsrs_due ON fsrs_cards(due);
CREATE INDEX IF NOT EXISTS idx_fsrs_type ON fsrs_cards(card_type);
CREATE INDEX IF NOT EXISTS idx_fsrs_type_due ON fsrs_cards(card_type, due);
CREATE INDEX IF NOT EXISTS idx_fsrs_type_ref_due ON fsrs_cards(card_type, ref_id, due);
CREATE INDEX IF NOT EXISTS idx_fsrs_stability ON fsrs_cards(stability);

-- 7. Repertorios y árboles de aperturas
CREATE TABLE IF NOT EXISTS repertoires (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT NOT NULL CHECK (color IN ('white', 'black')),
  description TEXT NOT NULL DEFAULT '',
  stage_min INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_repertoires_color_created ON repertoires(color DESC, created_at ASC);

CREATE TABLE IF NOT EXISTS repertoire_nodes (
  id TEXT PRIMARY KEY,
  repertoire_id TEXT NOT NULL REFERENCES repertoires(id) ON DELETE CASCADE,
  parent_id TEXT,
  fen TEXT NOT NULL,
  move_uci TEXT,
  move_san TEXT,
  ply INTEGER NOT NULL DEFAULT 0,
  comment TEXT NOT NULL DEFAULT '',
  plan_tags TEXT NOT NULL DEFAULT '[]',
  is_mainline INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_rep_nodes_rep ON repertoire_nodes(repertoire_id);
CREATE INDEX IF NOT EXISTS idx_rep_nodes_rep_ply ON repertoire_nodes(repertoire_id, ply ASC, id ASC);
CREATE INDEX IF NOT EXISTS idx_rep_nodes_rep_parent_move ON repertoire_nodes(repertoire_id, parent_id, move_uci);
CREATE INDEX IF NOT EXISTS idx_rep_nodes_parent ON repertoire_nodes(parent_id);

-- 8. Progreso en 32 finales esenciales
CREATE TABLE IF NOT EXISTS endgame_progress (
  lesson_id TEXT PRIMARY KEY,
  completed INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  best_moves INTEGER,
  last_practiced TEXT
);
CREATE INDEX IF NOT EXISTS idx_endgame_progress_completed ON endgame_progress(completed);

-- 9. Base personal de partidas (Lichess, Chess.com, PGN, Sparring, Torneos)
CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  external_id TEXT UNIQUE,
  white TEXT NOT NULL,
  black TEXT NOT NULL,
  white_elo INTEGER,
  black_elo INTEGER,
  result TEXT NOT NULL DEFAULT '*',
  date TEXT NOT NULL,
  event TEXT NOT NULL DEFAULT '',
  time_control TEXT NOT NULL DEFAULT '',
  eco TEXT,
  opening_name TEXT,
  pgn TEXT NOT NULL,
  accuracy_white REAL,
  accuracy_black REAL,
  review_json TEXT,
  tags TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_games_date ON games(date DESC);
CREATE INDEX IF NOT EXISTS idx_games_source ON games(source);
CREATE INDEX IF NOT EXISTS idx_games_created_at ON games(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_games_date_created ON games(date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_games_source_date_created ON games(source, date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_games_eco ON games(eco COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS game_positions (
  game_id TEXT NOT NULL,
  epd TEXT NOT NULL,
  ply INTEGER NOT NULL,
  move_san TEXT NOT NULL,
  PRIMARY KEY (game_id, ply)
);
CREATE INDEX IF NOT EXISTS idx_game_positions_epd ON game_positions(epd);

-- 10. Estudios personales por capítulos
CREATE TABLE IF NOT EXISTS studies (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'personal',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_studies_created_at ON studies(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_studies_category_created ON studies(category, created_at DESC);

CREATE TABLE IF NOT EXISTS study_chapters (
  id TEXT PRIMARY KEY,
  study_id TEXT NOT NULL REFERENCES studies(id) ON DELETE CASCADE,
  chapter_order INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL,
  initial_fen TEXT NOT NULL,
  pgn TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  guess_mode INTEGER NOT NULL DEFAULT 0,
  player_color TEXT NOT NULL DEFAULT 'white'
);
CREATE INDEX IF NOT EXISTS idx_study_chapters_study_order ON study_chapters(study_id, chapter_order ASC, id ASC);

-- 11. Torneos locales contra bots
CREATE TABLE IF NOT EXISTS tournaments (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  format TEXT NOT NULL DEFAULT 'round_robin',
  time_control TEXT NOT NULL DEFAULT '15+10',
  status TEXT NOT NULL DEFAULT 'active',
  current_round INTEGER NOT NULL DEFAULT 1,
  total_rounds INTEGER NOT NULL DEFAULT 3,
  participants_json TEXT NOT NULL,
  matches_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tournaments_created_at ON tournaments(created_at DESC);

-- 12. Biblioteca de libros PDF y marcadores de diagramas
CREATE TABLE IF NOT EXISTS books (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  filename TEXT NOT NULL,
  file_size INTEGER NOT NULL DEFAULT 0,
  total_pages INTEGER NOT NULL DEFAULT 0,
  current_page INTEGER NOT NULL DEFAULT 1,
  diagram_scans_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_books_created_at ON books(created_at DESC);

CREATE TABLE IF NOT EXISTS book_bookmarks (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  page INTEGER NOT NULL,
  label TEXT NOT NULL,
  fen TEXT,
  pgn TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_book_bookmarks_book_page ON book_bookmarks(book_id, page ASC, created_at DESC);

-- 13. Currículo, Gimnasio de Cálculo y Caché Syzygy
CREATE TABLE IF NOT EXISTS curriculum_progress (
  lesson_id TEXT PRIMARY KEY,
  completed INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_curriculum_progress_completed ON curriculum_progress(completed);

CREATE TABLE IF NOT EXISTS calculation_stats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  drill_type TEXT NOT NULL,
  score INTEGER NOT NULL,
  total INTEGER NOT NULL,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_calculation_stats_created_at ON calculation_stats(created_at DESC);

CREATE TABLE IF NOT EXISTS syzygy_cache (
  fen TEXT PRIMARY KEY,
  response_json TEXT NOT NULL,
  cached_at TEXT NOT NULL DEFAULT (datetime('now'))
);

import {
  type AppLanguage,
  type BoardPreferences,
  DEFAULT_BOARD_PREFERENCES,
  type NotationStyle,
  normalizeBoardPreferences,
  normalizeLanguage,
  type UiTheme,
  type UserProfile,
} from '@escaque/shared';
import type { ColorScheme, NavStyleId, ResolvedScheme, ThemeId, ToastVariant } from 'devand-ui';
import { batch, createSignal } from 'solid-js';
import { api, prefetchBootEndpoints } from '../lib/api';
import {
  type CuratedPreset,
  preloadPieceSet,
  readStoredBoardPrefs,
  writeStoredBoardPrefs,
} from '../lib/boardPrefs';
import {
  cleanupToastHostLazy,
  createLightThemeController,
  getThemeSwatch,
  type LightThemeController,
  runSafeViewTransition,
  showToastLazy,
  THEME_META_LIST,
  THEME_SWATCH_MAP,
  VALID_NAV_STYLE_IDS,
} from '../lib/devandRuntime';
import {
  applyDocumentLanguage,
  formatPlayerDisplayName,
  hasStoredLanguagePreference,
  lang,
  setLangLocal,
  tr,
} from '../lib/i18n';
import { prefetchDestination } from '../lib/routeLoaders';

/** Calm 6-destination top-level navigation. */
export type NavDestination = 'home' | 'analyze' | 'play' | 'train' | 'library' | 'customize';
export type TrainSubTab = 'puzzles' | 'openings' | 'endgames' | 'vision';
export type LibrarySubTab = 'games' | 'broadcasts' | 'studies' | 'books';
export type CustomizeSubTab = 'board' | 'appearance' | 'engines';

/** Backward-compatible module target union (maps cleanly onto the 6 destinations + sub-tabs). */
export type NavModule =
  | NavDestination
  | 'dashboard'
  | 'analysis'
  | 'tactics'
  | 'openings'
  | 'endgames'
  | 'calculation'
  | 'books'
  | 'database'
  | 'broadcasts'
  | 'studies'
  | 'settings';

export interface AnalysisTransfer {
  fen?: string;
  pgn?: string;
  gameId?: string;
  title?: string;
  autoReview?: boolean;
  newTab?: boolean;
}

export interface PlayTransfer {
  fen: string;
  color?: 'white' | 'black';
  title?: string;
}

export interface BloodStatusSummary {
  mode: 'blood-native' | 'ts-fallback';
  binaryPath?: string;
  version?: string;
  bloodVersion?: string;
  pingMs?: number;
  requestsServed?: number;
  commands?: string[];
}

export interface ActiveAnalysisSnapshot {
  tabId: string | null;
  title: string;
  fen: string;
  eco: string | null;
  openingName: string | null;
  lastMove: [string, string] | null;
  lastMoveSan: string | null;
  orientation: 'white' | 'black';
  currentPly: number;
  moveCount: number;
  fromSavedTab: boolean;
  updatedAt: number | null;
  pgn?: string;
}

export interface FeaturedClassicGame {
  id: string;
  title: string;
  white: string;
  black: string;
  year: number;
  eco: string;
  openingEn: string;
  openingEs: string;
  result: string;
  pgn: string;
  previewFen: string;
  lastMove: [string, string];
  lastMoveSan: string;
  previewPly: number;
}

export const ANALYSIS_TABS_STORAGE_KEY = 'devandchess-analysis-tabs-v1';
const ANALYSIS_META_STORAGE_KEY = 'devandchess-analysis-meta-v1';
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const FEATURED_CLASSIC_GAMES: readonly FeaturedClassicGame[] = [
  {
    id: 'kasparov-topalov-1999',
    title: 'Kasparov vs Topalov · 1999',
    white: 'Garry Kasparov',
    black: 'Veselin Topalov',
    year: 1999,
    eco: 'B07',
    openingEn: "Pirc Defense · Kasparov's Immortal",
    openingEs: 'Defensa Pirc · Inmortal de Kasparov',
    result: '1-0',
    pgn: '[Event "Hoogovens Group A"]\n[Site "Wijk aan Zee"]\n[Date "1999.01.20"]\n[White "Kasparov, Garry"]\n[Black "Topalov, Veselin"]\n[Result "1-0"]\n[ECO "B07"]\n\n1. e4 d6 2. d4 Nf6 3. Nc3 g6 4. Be3 Bg7 5. Qd2 c6 6. f3 b5 7. Nge2 Nbd7 8. Bh6 Bxh6 9. Qxh6 Bb7 10. a3 e5 11. O-O-O Qe7 12. Kb1 a6 13. Nc1 O-O-O 14. Nb3 exd4 15. Rxd4 c5 16. Rd1 Nb6 17. g3 Kb8 18. Na5 Ba8 19. Bh3 d5 20. Qf4+ Ka7 21. Rhe1 d4 22. Nd5 Nbxd5 23. exd5 Qd6 24. Rxd4 cxd4 25. Re7+ Kb6 26. Qxd4+ Kxa5 27. b4+ Ka4 28. Qc3 Qxd5 29. Ra7 Bb7 30. Rxb7 Qc4 31. Qxf6 Kxa3 32. Qxa6+ Kxb4 33. c3+ Kxc3 34. Qa1+ Kd2 35. Qb2+ Kd1 36. Bf1 Rd2 37. Rd7 Rxd7 38. Bxc4 bxc4 39. Qxh8 Rd3 40. Qa8 c3 41. Qa4+ Ke1 42. f4 f5 43. Kc1 Rd2 44. Qa7 1-0',
    previewFen: 'b2r3r/k4p1p/p2q1np1/NppP4/3R1Q2/P4PPB/1PP4P/1K2R3 b - - 0 24',
    lastMove: ['d1', 'd4'],
    lastMoveSan: 'Rxd4',
    previewPly: 47,
  },
  {
    id: 'torre-lasker-1925',
    title: 'Torre Repetto vs Lasker · 1925',
    white: 'Carlos Torre Repetto',
    black: 'Emanuel Lasker',
    year: 1925,
    eco: 'A46',
    openingEn: 'Torre Attack · The Immortal Windmill',
    openingEs: 'Ataque Torre · El Molino Inmortal',
    result: '1-0',
    pgn: '[Event "Moscow International"]\n[Site "Moscow"]\n[Date "1925.11.21"]\n[White "Torre Repetto, Carlos"]\n[Black "Lasker, Emanuel"]\n[Result "1-0"]\n[ECO "A46"]\n\n1. d4 Nf6 2. Nf3 e6 3. Bg5 c5 4. e3 cxd4 5. exd4 Be7 6. Nbd2 d6 7. c3 Nbd7 8. Bd3 b6 9. Nc4 Bb7 10. Qe2 Qc7 11. O-O O-O 12. Rfe1 Rfe8 13. Rad1 Nf8 14. Bc1 Nd5 15. Ng5 b5 16. Na3 b4 17. cxb4 Nxb4 18. Qh5 Bxg5 19. Bxg5 Nxd3 20. Rxd3 Qa5 21. b4 Qf5 22. Rg3 h6 23. Nc4 Qd5 24. Ne3 Qb5 25. Bf6 Qxh5 26. Rxg7+ Kh8 27. Rxf7+ Kg8 28. Rg7+ Kh8 29. Rxb7+ Kg8 30. Rg7+ Kh8 31. Rg5+ Kh7 32. Rxh5 Kg6 33. Rh3 Kxf6 34. Rxh6+ 1-0',
    previewFen: 'r3rnk1/pb3pp1/3ppB1p/1q5Q/1P1P4/4N1R1/P4PPP/4R1K1 b - - 5 25',
    lastMove: ['g5', 'f6'],
    lastMoveSan: 'Bf6',
    previewPly: 49,
  },
  {
    id: 'fischer-spassky-1972-g6',
    title: 'Fischer vs Spassky · 1972 (G6)',
    white: 'Bobby Fischer',
    black: 'Boris Spassky',
    year: 1972,
    eco: 'D59',
    openingEn: "Queen's Gambit Declined · Tartakower",
    openingEs: 'Gambito de Dama Rehusado · Tartakower',
    result: '1-0',
    pgn: '[Event "World Championship Match"]\n[Site "Reykjavik"]\n[Date "1972.07.23"]\n[Round "6"]\n[White "Fischer, Robert James"]\n[Black "Spassky, Boris V"]\n[Result "1-0"]\n[ECO "D59"]\n\n1. c4 e6 2. Nf3 d5 3. d4 Nf6 4. Nc3 Be7 5. Bg5 O-O 6. e3 h6 7. Bh4 b6 8. cxd5 Nxd5 9. Bxe7 Qxe7 10. Nxd5 exd5 11. Rc1 Be6 12. Qa4 c5 13. Qa3 Rc8 14. Bb5 a6 15. dxc5 bxc5 16. O-O Ra7 17. Be2 Nd7 18. Nd4 Qf8 19. Nxe6 fxe6 20. e4 d4 21. f4 Qe7 22. e5 Rb8 23. Bc4 Kh8 24. Qh3 Nf8 25. b3 a5 26. f5 exf5 27. Rxf5 Nh7 28. Rcf1 Qd8 29. Qg3 Re7 30. h4 Rbb7 31. e6 Rbc7 32. Qe5 Qe8 33. a4 Qd8 34. R1f2 Qe8 35. R2f3 Qd8 36. Bd3 Qe8 37. Qe4 Nf6 38. Rxf6 gxf6 39. Rxf6 Kg8 40. Bc4 Kh8 41. Qf4 1-0',
    previewFen: '4q2k/2r1r1p1/4PR1p/p1p5/P2pQ2P/1P1B1R2/6P1/6K1 b - - 0 38',
    lastMove: ['f5', 'f6'],
    lastMoveSan: 'Rxf6',
    previewPly: 75,
  },
  {
    id: 'morphy-opera-1858',
    title: 'Morphy vs Allies · 1858',
    white: 'Paul Morphy',
    black: 'Duke Karl / Count Isouard',
    year: 1858,
    eco: 'C41',
    openingEn: 'Philidor Defense · The Opera Game',
    openingEs: 'Defensa Philidor · La Partida de la Ópera',
    result: '1-0',
    pgn: '[Event "Paris Opera Game"]\n[Site "Paris"]\n[Date "1858.11.02"]\n[White "Morphy, Paul"]\n[Black "Duke Karl / Count Isouard"]\n[Result "1-0"]\n[ECO "C41"]\n\n1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0',
    previewFen: '1Q2kb1r/p2n1ppp/4q3/4p1B1/4P3/8/PPP2PPP/2KR4 b k - 1 16',
    lastMove: ['b3', 'b8'],
    lastMoveSan: 'Qb8+',
    previewPly: 31,
  },
  {
    id: 'anderssen-kieseritzky-1851',
    title: 'Anderssen vs Kieseritzky · 1851',
    white: 'Adolf Anderssen',
    black: 'Lionel Kieseritzky',
    year: 1851,
    eco: 'C33',
    openingEn: "King's Gambit · The Immortal Game",
    openingEs: 'Gambito de Rey · La Partida Inmortal',
    result: '1-0',
    pgn: '[Event "London Casual"]\n[Site "London"]\n[Date "1851.06.21"]\n[White "Anderssen, Adolf"]\n[Black "Kieseritzky, Lionel"]\n[Result "1-0"]\n[ECO "C33"]\n\n1. e4 e5 2. f4 exf4 3. Bc4 Qh4+ 4. Kf1 b5 5. Bxb5 Nf6 6. Nf3 Qh6 7. d3 Nh5 8. Nh4 Qg5 9. Nf5 c6 10. g4 Nf6 11. Rg1 cxb5 12. h4 Qg6 13. h5 Qg5 14. Qf3 Ng8 15. Bxf4 Qf6 16. Nc3 Bc5 17. Nd5 Qxb2 18. Bd6 Bxg1 19. e5 Qxa1+ 20. Ke2 Na6 21. Nxg7+ Kd8 22. Qf6+ Nxf6 23. Be7# 1-0',
    previewFen: 'r1bk2nr/p2p1pNp/n2B1Q2/1p1NP2P/6P1/3P4/P1P1K3/q5b1 b - - 2 22',
    lastMove: ['f3', 'f6'],
    lastMoveSan: 'Qf6+',
    previewPly: 43,
  },
] as const;

interface StoredAnalysisTabLike {
  id?: string;
  title?: string;
  baseFen?: string;
  currentPly?: number;
  orientation?: 'white' | 'black';
  eco?: string | null;
  openingName?: string | null;
  createdAt?: number;
  moves?: Array<{ fen?: string; from?: string; to?: string; san?: string }>;
}

interface StoredAnalysisEcoMeta {
  tabId?: string;
  eco?: string | null;
  openingName?: string | null;
  updatedAt?: number;
}

function defaultAnalysisSnapshot(): ActiveAnalysisSnapshot {
  const kasparov = FEATURED_CLASSIC_GAMES[0];
  return {
    tabId: null,
    title: kasparov.title,
    fen: kasparov.previewFen,
    eco: kasparov.eco,
    openingName: lang() === 'es' ? kasparov.openingEs : kasparov.openingEn,
    lastMove: kasparov.lastMove,
    lastMoveSan: kasparov.lastMoveSan,
    orientation: 'white',
    currentPly: kasparov.previewPly,
    moveCount: 87,
    fromSavedTab: false,
    updatedAt: null,
    pgn: kasparov.pgn,
  };
}

/**
 * Reads the currently active (or most recent non-empty) persisted Analysis tab snapshot
 * cleanly from `localStorage`, falling back to Kasparov–Topalov 1999 (`24. Rxd4!!`) when
 * no saved tab has moves yet.
 */
export function readActiveAnalysisSnapshot(): ActiveAnalysisSnapshot {
  try {
    if (typeof localStorage === 'undefined') {
      return defaultAnalysisSnapshot();
    }
    const raw = localStorage.getItem(ANALYSIS_TABS_STORAGE_KEY);
    if (!raw) return defaultAnalysisSnapshot();

    const parsed = JSON.parse(raw) as {
      activeId?: string;
      tabs?: StoredAnalysisTabLike[];
    };
    const list = Array.isArray(parsed.tabs) ? parsed.tabs : [];
    const active = list.find((item) => item.id === parsed.activeId) ?? list[0];

    const hasRealPosition = (tab: StoredAnalysisTabLike | undefined): tab is StoredAnalysisTabLike => {
      if (!tab) return false;
      const moves = Array.isArray(tab.moves) ? tab.moves : [];
      return moves.length > 0 || (Boolean(tab.baseFen) && tab.baseFen !== START_FEN);
    };

    const chosen = hasRealPosition(active) ? active : list.find(hasRealPosition);
    if (!chosen) return defaultAnalysisSnapshot();

    const moves = Array.isArray(chosen.moves) ? chosen.moves : [];
    const ply = Math.max(0, Math.min(moves.length, Number(chosen.currentPly ?? moves.length)));
    const current = ply > 0 ? moves[ply - 1] : null;
    const fen = current?.fen || chosen.baseFen || START_FEN;

    let eco = chosen.eco ?? null;
    let openingName = chosen.openingName ?? null;
    let updatedAt = typeof chosen.createdAt === 'number' ? chosen.createdAt : null;

    if (!eco || !openingName) {
      try {
        const metaRaw = localStorage.getItem(ANALYSIS_META_STORAGE_KEY);
        if (metaRaw) {
          const meta = JSON.parse(metaRaw) as StoredAnalysisEcoMeta;
          if (!meta.tabId || meta.tabId === chosen.id) {
            eco = eco ?? meta.eco ?? null;
            openingName = openingName ?? meta.openingName ?? null;
            updatedAt = meta.updatedAt ?? updatedAt;
          }
        }
      } catch {
        // ignore meta parse error
      }
    }

    return {
      tabId: chosen.id ?? null,
      title: chosen.title?.trim() || tr('Analysis 1', 'Análisis 1'),
      fen,
      eco,
      openingName,
      lastMove: current?.from && current?.to ? [current.from, current.to] : null,
      lastMoveSan: current?.san ?? null,
      orientation: chosen.orientation === 'black' ? 'black' : 'white',
      currentPly: ply,
      moveCount: moves.length,
      fromSavedTab: true,
      updatedAt,
    };
  } catch {
    return defaultAnalysisSnapshot();
  }
}

const VALID_NAV_IDS = VALID_NAV_STYLE_IDS;
const THEME_STORAGE_KEY = 'escaque-devand-theme';
const NAV_STORAGE_KEY = 'escaque-devand-nav';
const MOTION_STORAGE_KEY = 'escaque-devand-motion-scale';
const NOTATION_EXPLICIT_STORAGE_KEY = 'devandchess-notation-explicit';
export const PROFILE_CACHE_STORAGE_KEY = 'devandchess-profile-cache-v1';

/** Tiny sanitized subset of `UserProfile` persisted for 0ms returning-boot hydration (no secrets/blobs). */
interface CachedProfileSnapshot {
  v: 1;
  displayName: string;
  estimatedElo: number;
  tacticalRating: number;
  stage: 1 | 2 | 3 | 4;
  dailyGoalMinutes: 30 | 45 | 60;
  notation: NotationStyle;
  language: AppLanguage;
  uiTheme: UiTheme;
  diagnosticCompleted: boolean;
  streakDays: number;
  lichessUsername: string;
  chesscomUsername: string;
}

let lastSerializedProfileCache = '';

function clampInt(raw: unknown, fallback: number, min: number, max: number): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function sanitizeShortString(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

function serializeProfileSnapshot(p: UserProfile): string {
  const stage: 1 | 2 | 3 | 4 = p.stage === 1 || p.stage === 2 || p.stage === 3 || p.stage === 4 ? p.stage : 1;
  const dailyGoalMinutes: 30 | 45 | 60 =
    p.dailyGoalMinutes === 30 || p.dailyGoalMinutes === 45 || p.dailyGoalMinutes === 60
      ? p.dailyGoalMinutes
      : 45;
  const snapshot: CachedProfileSnapshot = {
    v: 1,
    displayName: sanitizeShortString(p.displayName, 64),
    estimatedElo: clampInt(p.estimatedElo, 1000, 100, 3500),
    tacticalRating: clampInt(p.tacticalRating, 1000, 100, 3500),
    stage,
    dailyGoalMinutes,
    notation: p.notation === 'es' ? 'es' : 'en',
    language: normalizeLanguage(p.language),
    uiTheme: p.uiTheme === 'light' ? 'light' : 'dark',
    diagnosticCompleted: Boolean(p.diagnosticCompleted),
    streakDays: clampInt(p.streakDays, 0, 0, 10000),
    lichessUsername: sanitizeShortString(p.lichessUsername, 48),
    chesscomUsername: sanitizeShortString(p.chesscomUsername, 48),
  };
  return JSON.stringify(snapshot);
}

function readStoredProfileSnapshot(prefs: BoardPreferences): UserProfile | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(PROFILE_CACHE_STORAGE_KEY);
    if (!raw || raw.length > 2048) return null;
    const parsed = JSON.parse(raw) as Partial<CachedProfileSnapshot> | null;
    if (!parsed || typeof parsed !== 'object' || parsed.v !== 1) return null;

    lastSerializedProfileCache = raw;
    const stage: 1 | 2 | 3 | 4 =
      parsed.stage === 1 || parsed.stage === 2 || parsed.stage === 3 || parsed.stage === 4 ? parsed.stage : 1;
    const dailyGoalMinutes: 30 | 45 | 60 =
      parsed.dailyGoalMinutes === 30 || parsed.dailyGoalMinutes === 45 || parsed.dailyGoalMinutes === 60
        ? parsed.dailyGoalMinutes
        : 45;
    const language = normalizeLanguage(parsed.language, prefs.language);
    const notation: NotationStyle = parsed.notation === 'es' ? 'es' : 'en';
    const uiTheme: UiTheme = parsed.uiTheme === 'light' ? 'light' : 'dark';

    return {
      ...prefs,
      id: 1,
      displayName: sanitizeShortString(parsed.displayName, 64) || (language === 'es' ? 'Jugador' : 'Player'),
      age: 25,
      country: 'MX',
      estimatedElo: clampInt(parsed.estimatedElo, 1000, 100, 3500),
      tacticalRating: clampInt(parsed.tacticalRating, 1000, 100, 3500),
      stage,
      dailyGoalMinutes,
      notation,
      language,
      uiTheme,
      lichessUsername: sanitizeShortString(parsed.lichessUsername, 48),
      chesscomUsername: sanitizeShortString(parsed.chesscomUsername, 48),
      llmProvider: 'none',
      llmBaseUrl: '',
      llmModel: '',
      diagnosticCompleted: Boolean(parsed.diagnosticCompleted),
      streakDays: clampInt(parsed.streakDays, 0, 0, 10000),
      lastActiveDate: null,
      createdAt: '',
    };
  } catch {
    return null;
  }
}

function writeStoredProfileSnapshot(p: UserProfile): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const serialized = serializeProfileSnapshot(p);
    if (serialized === lastSerializedProfileCache) return;
    lastSerializedProfileCache = serialized;
    localStorage.setItem(PROFILE_CACHE_STORAGE_KEY, serialized);
  } catch {
    // ignore storage quota errors
  }
}

function hasExplicitNotationPreference(): boolean {
  try {
    return localStorage.getItem(NOTATION_EXPLICIT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function markExplicitNotationPreference(): void {
  try {
    localStorage.setItem(NOTATION_EXPLICIT_STORAGE_KEY, '1');
  } catch {
    // ignore storage restriction
  }
}

function readInitialNavStyle(): NavStyleId {
  try {
    const saved = localStorage.getItem(NAV_STORAGE_KEY);
    if (saved && VALID_NAV_IDS.has(saved)) return saved as NavStyleId;
  } catch {
    // ignore storage restriction
  }
  return 'style-4';
}

function readInitialMotionScale(): number {
  try {
    const raw = Number(localStorage.getItem(MOTION_STORAGE_KEY));
    if (Number.isFinite(raw) && raw > 0 && raw <= 4) return raw;
  } catch {
    // ignore
  }
  return 1;
}

const initialBoardPrefs = readStoredBoardPrefs();

const [activeDestination, setActiveDestinationSignal] = createSignal<NavDestination>('home');
const [trainTab, setTrainTab] = createSignal<TrainSubTab>('puzzles');
const [libraryTab, setLibraryTab] = createSignal<LibrarySubTab>('games');
const [customizeTab, setCustomizeTab] = createSignal<CustomizeSubTab>('board');

const [profile, setProfileSignal] = createSignal<UserProfile | null>(
  readStoredProfileSnapshot(initialBoardPrefs)
);
const [boardPrefs, setBoardPrefsSignal] = createSignal<BoardPreferences>(initialBoardPrefs);

function setProfile(
  next: UserProfile | null | ((prev: UserProfile | null) => UserProfile | null)
): UserProfile | null {
  const resolved = setProfileSignal(next);
  if (resolved) {
    writeStoredProfileSnapshot(resolved);
  }
  return resolved;
}

// Fire core boot read endpoints immediately on browser module evaluation so they overlap
// with lazy DashboardModule chunk download & route mount via shared in-flight coalescing.
if (
  typeof window !== 'undefined' &&
  typeof document !== 'undefined' &&
  (window.location?.protocol === 'http:' || window.location?.protocol === 'https:')
) {
  prefetchBootEndpoints();
}
const [bloodStatus, setBloodStatus] = createSignal<BloodStatusSummary | null>(null);
const [commandOpen, setCommandOpen] = createSignal(false);
const [focusMode, setFocusMode] = createSignal(false);
const [analysisTransfer, setAnalysisTransfer] = createSignal<AnalysisTransfer | null>(null);
const [playTransfer, setPlayTransfer] = createSignal<PlayTransfer | null>(null);
const [activeAnalysisSnapshot, setActiveAnalysisSnapshotSignal] = createSignal<ActiveAnalysisSnapshot>(
  readActiveAnalysisSnapshot()
);

// Native devand-ui runtime state (19 themes, light/dark/system, 7 nav styles, motion scale)
const [devandTheme, setDevandThemeSignal] = createSignal<ThemeId>('obsidian');
const [devandScheme, setDevandSchemeSignal] = createSignal<ColorScheme>('dark');
const [resolvedScheme, setResolvedSchemeSignal] = createSignal<ResolvedScheme>('dark');
const [devandNavStyle, setDevandNavStyleSignal] = createSignal<NavStyleId>(readInitialNavStyle());
const [motionScale, setMotionScaleSignal] = createSignal<number>(readInitialMotionScale());
const [reducedMotionOverride, setReducedMotionOverrideSignal] = createSignal<boolean>(false);

let themeController: LightThemeController | null = null;

function isSameAnalysisSnapshot(a: ActiveAnalysisSnapshot, b: ActiveAnalysisSnapshot): boolean {
  return (
    a.tabId === b.tabId &&
    a.title === b.title &&
    a.fen === b.fen &&
    a.eco === b.eco &&
    a.openingName === b.openingName &&
    a.lastMoveSan === b.lastMoveSan &&
    a.orientation === b.orientation &&
    a.currentPly === b.currentPly &&
    a.moveCount === b.moveCount &&
    a.fromSavedTab === b.fromSavedTab &&
    a.updatedAt === b.updatedAt &&
    a.pgn === b.pgn &&
    (a.lastMove === b.lastMove ||
      Boolean(a.lastMove && b.lastMove && a.lastMove[0] === b.lastMove[0] && a.lastMove[1] === b.lastMove[1]))
  );
}

/** Re-reads the latest Analysis tab state from `localStorage` into the reactive Home signal. */
export function refreshActiveAnalysisSnapshot(): ActiveAnalysisSnapshot {
  const next = readActiveAnalysisSnapshot();
  const prev = activeAnalysisSnapshot();
  if (isSameAnalysisSnapshot(prev, next)) {
    return prev;
  }
  setActiveAnalysisSnapshotSignal(next);
  return next;
}

/**
 * Allows `AnalysisModule` to publish live ECO / FEN / title metadata into the shared snapshot
 * so returning to `Home` renders the exact latest board and opening badge in 0ms.
 */
export function syncActiveAnalysisSnapshot(
  patch: Partial<ActiveAnalysisSnapshot> & { tabId?: string | null }
): void {
  setActiveAnalysisSnapshotSignal((prev) => {
    const merged: ActiveAnalysisSnapshot = { ...prev, ...patch };
    return isSameAnalysisSnapshot(prev, merged) ? prev : merged;
  });
  try {
    if (typeof localStorage !== 'undefined' && (patch.eco !== undefined || patch.openingName !== undefined)) {
      const meta: StoredAnalysisEcoMeta = {
        tabId: patch.tabId ?? undefined,
        eco: patch.eco ?? null,
        openingName: patch.openingName ?? null,
        updatedAt: Date.now(),
      };
      localStorage.setItem(ANALYSIS_META_STORAGE_KEY, JSON.stringify(meta));
    }
  } catch {
    // ignore storage quota
  }
}

function hasCustomAppearance(prefs: BoardPreferences): boolean {
  return Boolean(
    prefs.customLightSquare ||
      prefs.customDarkSquare ||
      prefs.boardTexture !== 'theme' ||
      prefs.boardFrame !== 'subtle' ||
      prefs.highlightStyle !== 'amber' ||
      prefs.whitePieceSet ||
      prefs.blackPieceSet ||
      prefs.pieceScale !== 100 ||
      prefs.pieceShadow !== 'theme' ||
      prefs.whitePieceTint !== 'none' ||
      prefs.blackPieceTint !== 'none' ||
      Object.keys(prefs.pieceOverrides).length > 0
  );
}

function syncBoardAppearanceLazy(prefs: BoardPreferences): void {
  if (typeof document === 'undefined') return;
  if (!hasCustomAppearance(prefs)) {
    const existing = document.getElementById('dc-board-appearance-style');
    if (existing) existing.textContent = '';
    return;
  }
  void import('../lib/boardAppearanceCss').then((m) => m.applyBoardAppearanceCss(prefs));
}

function preloadConfiguredPieceSets(prefs: BoardPreferences): void {
  void preloadPieceSet(prefs.pieceSet);
  if (prefs.whitePieceSet) void preloadPieceSet(prefs.whitePieceSet);
  if (prefs.blackPieceSet) void preloadPieceSet(prefs.blackPieceSet);
  for (const ov of Object.values(prefs.pieceOverrides)) {
    if (ov?.set) void preloadPieceSet(ov.set);
  }
}

export function initDevandRuntime(): () => void {
  if (typeof document === 'undefined') return () => {};

  applyDocumentLanguage(lang());
  syncBoardAppearanceLazy(boardPrefs());
  const initialScale = motionScale();
  document.documentElement.style.setProperty('--motion-scale', String(initialScale));
  document.documentElement.dataset.navStyle = devandNavStyle();

  themeController?.cleanup();
  const nextController = createLightThemeController({
    storageKey: THEME_STORAGE_KEY,
    defaultTheme: 'obsidian',
    defaultScheme: 'dark',
    onChange: ({ theme, scheme, resolvedScheme: resolved }) => {
      batch(() => {
        setDevandThemeSignal(theme);
        setDevandSchemeSignal(scheme);
        setResolvedSchemeSignal(resolved);
      });
    },
  });
  themeController = nextController;

  batch(() => {
    setDevandThemeSignal(nextController.getTheme());
    setDevandSchemeSignal(nextController.getScheme());
    setResolvedSchemeSignal(nextController.getResolvedScheme());
  });

  return () => {
    cleanupToastHostLazy();
    themeController?.cleanup();
    themeController = null;
  };
}

export function setDevandTheme(themeId: ThemeId, transition = true): void {
  if (themeController) {
    themeController.setTheme(themeId, { transition, persist: true });
  } else if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = themeId;
    setDevandThemeSignal(themeId);
  }
}

export function setDevandScheme(scheme: ColorScheme, transition = true): void {
  if (themeController) {
    themeController.setScheme(scheme, { transition, persist: true });
  } else if (typeof document !== 'undefined') {
    document.documentElement.dataset.scheme = scheme;
    batch(() => {
      setDevandSchemeSignal(scheme);
      if (scheme === 'light' || scheme === 'dark') {
        setResolvedSchemeSignal(scheme);
      }
    });
  }
  try {
    if (scheme === 'light' || scheme === 'dark') {
      localStorage.setItem('escaque-ui-theme', scheme);
    }
  } catch {
    // ignore
  }
}

export function setDevandNavStyle(styleId: NavStyleId): void {
  if (!VALID_NAV_IDS.has(styleId) || styleId === devandNavStyle()) return;
  const navEl = typeof document !== 'undefined' ? document.querySelector('.app-nav') : null;
  navEl?.classList.add('is-nav-transitioning');

  const commit = () => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.navStyle = styleId;
    }
    setDevandNavStyleSignal(styleId);
    try {
      localStorage.setItem(NAV_STORAGE_KEY, styleId);
    } catch {
      // ignore
    }
  };

  runSafeViewTransition(commit, {
    onFinished: () => {
      navEl?.classList.remove('is-nav-transitioning');
    },
  });
}

export function setMotionScaleValue(scale: number): void {
  const clamped = Math.max(0.5, Math.min(4, scale));
  setMotionScaleSignal(clamped);
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--motion-scale', String(clamped));
  }
  try {
    localStorage.setItem(MOTION_STORAGE_KEY, String(clamped));
  } catch {
    // ignore
  }
}

export function setReducedMotionOverride(enabled: boolean): void {
  setReducedMotionOverrideSignal(enabled);
  if (typeof document !== 'undefined') {
    if (enabled) {
      document.documentElement.dataset.reducedMotion = 'true';
    } else {
      delete document.documentElement.dataset.reducedMotion;
    }
  }
}

export function applyUiTheme(theme: UiTheme): void {
  setDevandScheme(theme, false);
}

export function showToast(
  message: string,
  kind: 'ok' | 'err' | 'warn' | 'info' = 'info',
  opts?: { action?: { label?: string; onClick?: () => void } | null; duration?: number }
): void {
  const variantMap: Record<typeof kind, ToastVariant> = {
    ok: 'success',
    err: 'error',
    warn: 'warning',
    info: 'info',
  };
  showToastLazy({
    message,
    variant: variantMap[kind],
    duration: opts?.duration ?? 3600,
    action: opts?.action ?? null,
  });
}

/** Navigate to any top-level destination or legacy module key (setting its sub-tab automatically). */
export function setModule(target: NavModule): void {
  switch (target) {
    case 'home':
    case 'dashboard':
      prefetchDestination('home');
      batch(() => {
        refreshActiveAnalysisSnapshot();
        setActiveDestinationSignal('home');
      });
      break;
    case 'analyze':
    case 'analysis':
      prefetchDestination('analyze');
      setActiveDestinationSignal('analyze');
      break;
    case 'play':
      prefetchDestination('play');
      setActiveDestinationSignal('play');
      break;
    case 'train':
      prefetchDestination('train');
      setActiveDestinationSignal('train');
      break;
    case 'tactics':
      prefetchDestination('train');
      batch(() => {
        setTrainTab('puzzles');
        setActiveDestinationSignal('train');
      });
      break;
    case 'openings':
      prefetchDestination('train');
      batch(() => {
        setTrainTab('openings');
        setActiveDestinationSignal('train');
      });
      break;
    case 'endgames':
      prefetchDestination('train');
      batch(() => {
        setTrainTab('endgames');
        setActiveDestinationSignal('train');
      });
      break;
    case 'calculation':
      prefetchDestination('train');
      batch(() => {
        setTrainTab('vision');
        setActiveDestinationSignal('train');
      });
      break;
    case 'library':
      prefetchDestination('library');
      setActiveDestinationSignal('library');
      break;
    case 'database':
      prefetchDestination('library');
      batch(() => {
        setLibraryTab('games');
        setActiveDestinationSignal('library');
      });
      break;
    case 'broadcasts':
      prefetchDestination('library');
      batch(() => {
        setLibraryTab('broadcasts');
        setActiveDestinationSignal('library');
      });
      break;
    case 'studies':
      prefetchDestination('library');
      batch(() => {
        setLibraryTab('studies');
        setActiveDestinationSignal('library');
      });
      break;
    case 'books':
      prefetchDestination('library');
      batch(() => {
        setLibraryTab('books');
        setActiveDestinationSignal('library');
      });
      break;
    case 'customize':
    case 'settings':
      prefetchDestination('customize');
      setActiveDestinationSignal('customize');
      break;
  }
}

export function openCustomizeTab(tab: CustomizeSubTab): void {
  prefetchDestination('customize');
  batch(() => {
    setCustomizeTab(tab);
    setActiveDestinationSignal('customize');
  });
}

export function openInAnalysis(transfer: AnalysisTransfer): void {
  prefetchDestination('analyze');
  batch(() => {
    setAnalysisTransfer({ newTab: true, ...transfer });
    setActiveDestinationSignal('analyze');
  });
}

export function consumeAnalysisTransfer(): AnalysisTransfer | null {
  const current = analysisTransfer();
  if (current) setAnalysisTransfer(null);
  return current;
}

export function openInPlay(transfer: PlayTransfer): void {
  prefetchDestination('play');
  batch(() => {
    setPlayTransfer(transfer);
    setFocusMode(false);
    setActiveDestinationSignal('play');
  });
}

export function consumePlayTransfer(): PlayTransfer | null {
  const current = playTransfer();
  if (current) setPlayTransfer(null);
  return current;
}

export function toggleFocusMode(): void {
  setFocusMode((v) => !v);
}

export async function loadProfile(): Promise<UserProfile | null> {
  try {
    const res = await api.get<UserProfile>('/api/profile');
    const normalized = normalizeBoardPreferences(res as unknown as Partial<Record<string, unknown>>);
    const shouldApplyLang = !hasStoredLanguagePreference() && Boolean(res.language);
    const currentLang = shouldApplyLang && res.language ? normalizeLanguage(res.language) : lang();
    const needsNotationAlign = !hasExplicitNotationPreference() && res.notation !== currentLang;
    const effectiveProfile: UserProfile = needsNotationAlign ? { ...res, notation: currentLang } : res;

    let shouldSyncScheme = false;
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      shouldSyncScheme = !stored && (res.uiTheme === 'light' || res.uiTheme === 'dark');
    } catch {
      // ignore
    }

    batch(() => {
      setProfile(effectiveProfile);
      setBoardPrefsSignal(normalized);
      if (shouldApplyLang) {
        setLangLocal(currentLang);
      }
      if (shouldSyncScheme && (res.uiTheme === 'light' || res.uiTheme === 'dark')) {
        setDevandScheme(res.uiTheme, false);
      }
    });

    writeStoredBoardPrefs(normalized);
    syncBoardAppearanceLazy(normalized);
    preloadConfiguredPieceSets(normalized);

    if (needsNotationAlign) {
      void api
        .patch<UserProfile>('/api/profile', { notation: currentLang })
        .then(setProfile)
        .catch(() => {});
    }

    return res;
  } catch {
    return null;
  }
}

export async function loadBloodStatus(): Promise<BloodStatusSummary | null> {
  try {
    const res = await api.get<BloodStatusSummary>('/api/blood/status');
    setBloodStatus(res);
    return res;
  } catch {
    return null;
  }
}

export async function updateProfile(patch: Partial<UserProfile>): Promise<UserProfile | null> {
  try {
    const updated = await api.patch<UserProfile>('/api/profile', patch);
    const normalized = normalizeBoardPreferences(updated as unknown as Partial<Record<string, unknown>>);
    batch(() => {
      setProfile(updated);
      setBoardPrefsSignal(normalized);
      if (patch.uiTheme) {
        setDevandScheme(updated.uiTheme === 'light' ? 'light' : 'dark', true);
      }
      if (patch.language) {
        setLangLocal(normalizeLanguage(updated.language));
      }
    });
    writeStoredBoardPrefs(normalized);
    syncBoardAppearanceLazy(normalized);
    return updated;
  } catch (err) {
    showToast(
      err instanceof Error
        ? err.message
        : tr('Could not update profile.', 'No se pudo actualizar el perfil.'),
      'err'
    );
    return null;
  }
}

export async function switchLanguage(next: AppLanguage): Promise<void> {
  const normalized = normalizeLanguage(next);
  if (normalized === lang()) return;
  const nextPrefs = normalizeBoardPreferences({ ...boardPrefs(), language: normalized });
  const alignNotation = !hasExplicitNotationPreference();

  batch(() => {
    setLangLocal(normalized);
    refreshActiveAnalysisSnapshot();
    setBoardPrefsSignal(nextPrefs);
    if (alignNotation) {
      setProfile((prev) => (prev ? { ...prev, language: normalized, notation: normalized } : prev));
    }
  });

  writeStoredBoardPrefs(nextPrefs);
  void preloadPieceSet(nextPrefs.pieceSet);
  const patch: Partial<UserProfile> = alignNotation
    ? { language: normalized, notation: normalized }
    : { language: normalized };
  try {
    const updated = await api.patch<UserProfile>('/api/profile', patch);
    setProfile(updated);
  } catch {
    // Applied locally even if backend is offline
  }
  showToast(normalized === 'es' ? 'Idioma cambiado a Español' : 'Language switched to English', 'info', {
    duration: 2000,
  });
}

export async function updateBoardPrefs(patch: Partial<BoardPreferences>): Promise<void> {
  const next = normalizeBoardPreferences({ ...boardPrefs(), ...patch });
  setBoardPrefsSignal(next);
  writeStoredBoardPrefs(next);
  syncBoardAppearanceLazy(next);
  preloadConfiguredPieceSets(next);
  try {
    const updated = await api.patch<UserProfile>('/api/profile', patch);
    setProfile(updated);
  } catch {
    // Applied locally and persisted in localStorage
  }
}

export async function applyCuratedPreset(preset: CuratedPreset): Promise<void> {
  const presetResetPatch: Partial<BoardPreferences> = {
    boardTheme: preset.boardTheme,
    pieceSet: preset.pieceSet,
    customLightSquare: null,
    customDarkSquare: null,
    boardTexture: 'theme',
    boardFrame: 'subtle',
    highlightStyle: 'amber',
    whitePieceSet: null,
    blackPieceSet: null,
    pieceScale: 100,
    pieceShadow: 'theme',
    whitePieceTint: 'none',
    blackPieceTint: 'none',
    pieceOverrides: {},
  };
  const nextPrefs = normalizeBoardPreferences({
    ...boardPrefs(),
    ...presetResetPatch,
  });
  const schemeChanges = preset.scheme !== devandScheme();
  batch(() => {
    setDevandTheme(preset.devandTheme, !schemeChanges);
    setDevandScheme(preset.scheme, schemeChanges);
    setBoardPrefsSignal(nextPrefs);
  });
  writeStoredBoardPrefs(nextPrefs);
  syncBoardAppearanceLazy(nextPrefs);
  void preloadPieceSet(nextPrefs.pieceSet);

  try {
    const updated = await api.patch<UserProfile>('/api/profile', {
      ...presetResetPatch,
      uiTheme: preset.scheme,
    });
    setProfile(updated);
  } catch {
    // Applied locally
  }

  const presetLabel = lang() === 'es' ? preset.labelEs : preset.labelEn;
  showToast(tr(`Preset applied: ${presetLabel}`, `Estilo aplicado: ${presetLabel}`), 'ok', {
    duration: 2200,
  });
}

export async function resetBoardPrefs(): Promise<void> {
  await updateBoardPrefs({
    pieceSet: DEFAULT_BOARD_PREFERENCES.pieceSet,
    boardTheme: DEFAULT_BOARD_PREFERENCES.boardTheme,
    boardCoords: DEFAULT_BOARD_PREFERENCES.boardCoords,
    boardAnimMs: DEFAULT_BOARD_PREFERENCES.boardAnimMs,
    boardRadius: DEFAULT_BOARD_PREFERENCES.boardRadius,
    showDestinations: DEFAULT_BOARD_PREFERENCES.showDestinations,
    showLastMove: DEFAULT_BOARD_PREFERENCES.showLastMove,
    soundEnabled: DEFAULT_BOARD_PREFERENCES.soundEnabled,
    customLightSquare: null,
    customDarkSquare: null,
    boardTexture: 'theme',
    boardFrame: 'subtle',
    highlightStyle: 'amber',
    whitePieceSet: null,
    blackPieceSet: null,
    pieceScale: 100,
    pieceShadow: 'theme',
    whitePieceTint: 'none',
    blackPieceTint: 'none',
    pieceOverrides: {},
  });
  showToast(
    tr('Board reset to Nordic Ice and Cburnett.', 'Tablero restablecido a Hielo Azul y Cburnett.'),
    'info'
  );
}

export async function setNotationPreference(next: 'en' | 'es'): Promise<void> {
  markExplicitNotationPreference();
  await updateProfile({ notation: next });
}

export async function toggleNotation(): Promise<void> {
  const cur = profile();
  const next = cur?.notation === 'es' ? 'en' : 'es';
  markExplicitNotationPreference();
  await updateProfile({ notation: next });
  showToast(
    next === 'es'
      ? tr('Notation: Spanish (R, D, T, A, C)', 'Notación en español (R, D, T, A, C)')
      : tr('Notation: International (K, Q, R, B, N)', 'Notación internacional (K, Q, R, B, N)'),
    'info'
  );
}

export async function toggleUiTheme(): Promise<void> {
  const next: UiTheme = resolvedScheme() === 'light' ? 'dark' : 'light';
  setDevandScheme(next, true);
  await updateProfile({ uiTheme: next });
}

export {
  activeAnalysisSnapshot,
  activeDestination,
  bloodStatus,
  boardPrefs,
  commandOpen,
  customizeTab,
  devandNavStyle,
  devandScheme,
  devandTheme,
  focusMode,
  formatPlayerDisplayName,
  getThemeSwatch,
  libraryTab,
  motionScale,
  prefetchDestination,
  profile,
  reducedMotionOverride,
  resolvedScheme,
  setCommandOpen,
  setCustomizeTab,
  setFocusMode,
  setLibraryTab,
  setTrainTab,
  THEME_META_LIST,
  THEME_SWATCH_MAP,
  trainTab,
};

export const APP_VERSION = '0.1.0-alpha' as const;
export const APP_STAGE = 'alpha' as const;
export type AppStage = 'alpha' | 'beta' | 'stable';

export const APP_LANGUAGES = ['en', 'es'] as const;
export type AppLanguage = (typeof APP_LANGUAGES)[number];
export const DEFAULT_LANGUAGE: AppLanguage = 'en';

export const PIECE_SETS = [
  'cburnett',
  'merida',
  'alpha',
  'staunty',
  'california',
  'maestro',
  'neo',
  'cardinal',
  'fresca',
  'tatiana',
  'governor',
  'dubrovny',
  'kosal',
  'companion',
  'inkbit',
  'pixel',
  'bauhaus',
  'riohacha',
  'spatial',
  'icpieces',
] as const;

export type PieceSet = (typeof PIECE_SETS)[number];

export const BOARD_THEMES = [
  'hielo',
  'piedra',
  'nogal',
  'esmeralda',
  'pizarra',
  'obsidiana',
  'marmol',
  'cobre',
  'bosque',
  'arena',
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
] as const;

export type BoardTheme = (typeof BOARD_THEMES)[number];

export const BOARD_COORDS_OPTIONS = ['corners', 'outside', 'hidden'] as const;
export type BoardCoords = (typeof BOARD_COORDS_OPTIONS)[number];

export const BOARD_ANIM_MS_OPTIONS = [0, 100, 180, 280] as const;
export type BoardAnimMs = (typeof BOARD_ANIM_MS_OPTIONS)[number];

export const BOARD_RADIUS_OPTIONS = ['sharp', 'soft', 'rounded'] as const;
export type BoardRadius = (typeof BOARD_RADIUS_OPTIONS)[number];

export const LEGACY_BOARD_THEME_MAP: Readonly<Record<string, BoardTheme>> = {
  slate: 'pizarra',
  walnut: 'nogal',
  emerald: 'esmeralda',
  olivo: 'oliva',
};

export interface BoardPreferences {
  pieceSet: PieceSet;
  boardTheme: BoardTheme;
  boardCoords: BoardCoords;
  boardAnimMs: BoardAnimMs;
  boardRadius: BoardRadius;
  showDestinations: boolean;
  showLastMove: boolean;
  soundEnabled: boolean;
  language: AppLanguage;
}

export const DEFAULT_BOARD_PREFERENCES: Readonly<BoardPreferences> = {
  pieceSet: 'cburnett',
  boardTheme: 'hielo',
  boardCoords: 'corners',
  boardAnimMs: 180,
  boardRadius: 'soft',
  showDestinations: true,
  showLastMove: true,
  soundEnabled: true,
  language: DEFAULT_LANGUAGE,
};

const APP_LANGUAGE_LOOKUP = new Set<string>(APP_LANGUAGES);
const PIECE_SET_LOOKUP = new Set<string>(PIECE_SETS);
const BOARD_THEME_LOOKUP = new Set<string>(BOARD_THEMES);
const BOARD_COORDS_LOOKUP = new Set<string>(BOARD_COORDS_OPTIONS);
const BOARD_ANIM_MS_LOOKUP = new Set<number>(BOARD_ANIM_MS_OPTIONS);
const BOARD_RADIUS_LOOKUP = new Set<string>(BOARD_RADIUS_OPTIONS);

export function isLanguage(value: unknown): value is AppLanguage {
  return typeof value === 'string' && APP_LANGUAGE_LOOKUP.has(value);
}

export function isPieceSet(value: unknown): value is PieceSet {
  return typeof value === 'string' && PIECE_SET_LOOKUP.has(value);
}

export function isBoardTheme(value: unknown): value is BoardTheme {
  return typeof value === 'string' && BOARD_THEME_LOOKUP.has(value);
}

export function isBoardCoords(value: unknown): value is BoardCoords {
  return typeof value === 'string' && BOARD_COORDS_LOOKUP.has(value);
}

export function isBoardAnimMs(value: unknown): value is BoardAnimMs {
  return typeof value === 'number' && BOARD_ANIM_MS_LOOKUP.has(value);
}

export function isBoardRadius(value: unknown): value is BoardRadius {
  return typeof value === 'string' && BOARD_RADIUS_LOOKUP.has(value);
}

export function normalizeLanguage(
  value: unknown,
  fallback: AppLanguage = DEFAULT_BOARD_PREFERENCES.language
): AppLanguage {
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim().toLowerCase();
  return APP_LANGUAGE_LOOKUP.has(normalized) ? (normalized as AppLanguage) : fallback;
}

/**
 * Resolves either a canonical BoardTheme or a legacy theme alias
 * (`slate` -> `pizarra`, `walnut` -> `nogal`, `emerald` -> `esmeralda`, `olivo` -> `oliva`).
 * Returns `null` when the input is neither valid nor a known legacy alias.
 */
export function resolveBoardTheme(value: unknown): BoardTheme | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  if (BOARD_THEME_LOOKUP.has(normalized)) {
    return normalized as BoardTheme;
  }
  const mapped = LEGACY_BOARD_THEME_MAP[normalized];
  return mapped ?? null;
}

export function normalizeBoardTheme(
  value: unknown,
  fallback: BoardTheme = DEFAULT_BOARD_PREFERENCES.boardTheme
): BoardTheme {
  return resolveBoardTheme(value) ?? fallback;
}

export function normalizePieceSet(
  value: unknown,
  fallback: PieceSet = DEFAULT_BOARD_PREFERENCES.pieceSet
): PieceSet {
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim().toLowerCase();
  return PIECE_SET_LOOKUP.has(normalized) ? (normalized as PieceSet) : fallback;
}

export function normalizeBoardCoords(
  value: unknown,
  fallback: BoardCoords = DEFAULT_BOARD_PREFERENCES.boardCoords
): BoardCoords {
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim().toLowerCase();
  return BOARD_COORDS_LOOKUP.has(normalized) ? (normalized as BoardCoords) : fallback;
}

export function normalizeBoardAnimMs(
  value: unknown,
  fallback: BoardAnimMs = DEFAULT_BOARD_PREFERENCES.boardAnimMs
): BoardAnimMs {
  const num =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : Number.NaN;
  return BOARD_ANIM_MS_LOOKUP.has(num) ? (num as BoardAnimMs) : fallback;
}

export function normalizeBoardRadius(
  value: unknown,
  fallback: BoardRadius = DEFAULT_BOARD_PREFERENCES.boardRadius
): BoardRadius {
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim().toLowerCase();
  return BOARD_RADIUS_LOOKUP.has(normalized) ? (normalized as BoardRadius) : fallback;
}

export function normalizeBoardPreferences(
  raw?: Partial<Record<string, unknown>> | null,
  base?: Partial<BoardPreferences>
): BoardPreferences {
  const defaults: BoardPreferences = {
    ...DEFAULT_BOARD_PREFERENCES,
    ...base,
  };
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }

  return {
    pieceSet: normalizePieceSet(raw.pieceSet, defaults.pieceSet),
    boardTheme: normalizeBoardTheme(raw.boardTheme, defaults.boardTheme),
    boardCoords: normalizeBoardCoords(raw.boardCoords, defaults.boardCoords),
    boardAnimMs: normalizeBoardAnimMs(raw.boardAnimMs, defaults.boardAnimMs),
    boardRadius: normalizeBoardRadius(raw.boardRadius, defaults.boardRadius),
    showDestinations:
      typeof raw.showDestinations === 'boolean' ? raw.showDestinations : defaults.showDestinations,
    showLastMove: typeof raw.showLastMove === 'boolean' ? raw.showLastMove : defaults.showLastMove,
    soundEnabled: typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : defaults.soundEnabled,
    language: normalizeLanguage(raw.language, defaults.language),
  };
}

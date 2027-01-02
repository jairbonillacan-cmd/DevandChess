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

export const BOARD_TEXTURE_OPTIONS = [
  'theme',
  'flat',
  'dither',
  'grain',
  'hatch',
  'blueprint',
  'linen',
  'wood',
] as const;
export type BoardTexture = (typeof BOARD_TEXTURE_OPTIONS)[number];

export const BOARD_FRAME_OPTIONS = ['subtle', 'none', 'classic', 'ink'] as const;
export type BoardFrame = (typeof BOARD_FRAME_OPTIONS)[number];

export const BOARD_HIGHLIGHT_OPTIONS = ['amber', 'accent', 'emerald', 'rose', 'ink'] as const;
export type BoardHighlightStyle = (typeof BOARD_HIGHLIGHT_OPTIONS)[number];

export const PIECE_SHADOW_OPTIONS = ['theme', 'none', 'soft', 'crisp', 'elevated'] as const;
export type PieceShadow = (typeof PIECE_SHADOW_OPTIONS)[number];

export const SOUND_PACK_OPTIONS = ['wood', 'marble', 'soft'] as const;
export type SoundPack = (typeof SOUND_PACK_OPTIONS)[number];
export const SOUND_VOLUME_MIN = 0;
export const SOUND_VOLUME_MAX = 100;

export const PIECE_TINT_OPTIONS = [
  'none',
  'ivory',
  'gold',
  'sky',
  'rose',
  'emerald',
  'cobalt',
  'amber',
  'violet',
  'obsidian',
  'espresso',
  'navy',
  'crimson',
  'forest',
  'plum',
  'slate',
  'bronze',
] as const;
export type PieceTint = (typeof PIECE_TINT_OPTIONS)[number];

export const PIECE_SLOTS = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'] as const;
export type PieceSlot = (typeof PIECE_SLOTS)[number];

export interface PieceSlotOverride {
  set?: PieceSet;
  tint?: PieceTint;
  scale?: number;
}

export type PieceOverridesMap = Partial<Record<PieceSlot, PieceSlotOverride>>;

export const PIECE_SCALE_MIN = 80;
export const PIECE_SCALE_MAX = 112;
export const PIECE_SLOT_SCALE_MIN = 75;
export const PIECE_SLOT_SCALE_MAX = 118;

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
  soundPack: SoundPack;
  voiceAnnouncer: boolean;
  soundVolume: number;
  language: AppLanguage;
  customLightSquare: string | null;
  customDarkSquare: string | null;
  boardTexture: BoardTexture;
  boardFrame: BoardFrame;
  highlightStyle: BoardHighlightStyle;
  whitePieceSet: PieceSet | null;
  blackPieceSet: PieceSet | null;
  pieceScale: number;
  pieceShadow: PieceShadow;
  whitePieceTint: PieceTint;
  blackPieceTint: PieceTint;
  pieceOverrides: PieceOverridesMap;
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
  soundPack: 'wood',
  voiceAnnouncer: true,
  soundVolume: 82,
  language: DEFAULT_LANGUAGE,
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

const APP_LANGUAGE_LOOKUP = new Set<string>(APP_LANGUAGES);
const PIECE_SET_LOOKUP = new Set<string>(PIECE_SETS);
const BOARD_THEME_LOOKUP = new Set<string>(BOARD_THEMES);
const BOARD_COORDS_LOOKUP = new Set<string>(BOARD_COORDS_OPTIONS);
const BOARD_ANIM_MS_LOOKUP = new Set<number>(BOARD_ANIM_MS_OPTIONS);
const BOARD_RADIUS_LOOKUP = new Set<string>(BOARD_RADIUS_OPTIONS);
const BOARD_TEXTURE_LOOKUP = new Set<string>(BOARD_TEXTURE_OPTIONS);
const BOARD_FRAME_LOOKUP = new Set<string>(BOARD_FRAME_OPTIONS);
const BOARD_HIGHLIGHT_LOOKUP = new Set<string>(BOARD_HIGHLIGHT_OPTIONS);
const PIECE_SHADOW_LOOKUP = new Set<string>(PIECE_SHADOW_OPTIONS);
const SOUND_PACK_LOOKUP = new Set<string>(SOUND_PACK_OPTIONS);
const PIECE_TINT_LOOKUP = new Set<string>(PIECE_TINT_OPTIONS);
const PIECE_SLOT_LOOKUP = new Set<string>(PIECE_SLOTS);
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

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

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value.trim());
}

export function isBoardTexture(value: unknown): value is BoardTexture {
  return typeof value === 'string' && BOARD_TEXTURE_LOOKUP.has(value);
}

export function isBoardFrame(value: unknown): value is BoardFrame {
  return typeof value === 'string' && BOARD_FRAME_LOOKUP.has(value);
}

export function isBoardHighlightStyle(value: unknown): value is BoardHighlightStyle {
  return typeof value === 'string' && BOARD_HIGHLIGHT_LOOKUP.has(value);
}

export function isPieceShadow(value: unknown): value is PieceShadow {
  return typeof value === 'string' && PIECE_SHADOW_LOOKUP.has(value);
}

export function isSoundPack(value: unknown): value is SoundPack {
  return typeof value === 'string' && SOUND_PACK_LOOKUP.has(value);
}

export function isPieceTint(value: unknown): value is PieceTint {
  return typeof value === 'string' && PIECE_TINT_LOOKUP.has(value);
}

export function isPieceSlot(value: unknown): value is PieceSlot {
  return typeof value === 'string' && PIECE_SLOT_LOOKUP.has(value);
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

export function normalizeHexColor(value: unknown, fallback: string | null = null): string | null {
  if (value === null || value === '') return null;
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim().toLowerCase();
  return HEX_COLOR_RE.test(trimmed) ? trimmed : fallback;
}

export function normalizeOptionalPieceSet(value: unknown, fallback: PieceSet | null = null): PieceSet | null {
  if (value === null || value === '') return null;
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim().toLowerCase();
  return PIECE_SET_LOOKUP.has(normalized) ? (normalized as PieceSet) : fallback;
}

export function normalizeBoardTexture(
  value: unknown,
  fallback: BoardTexture = DEFAULT_BOARD_PREFERENCES.boardTexture
): BoardTexture {
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim().toLowerCase();
  return BOARD_TEXTURE_LOOKUP.has(normalized) ? (normalized as BoardTexture) : fallback;
}

export function normalizeBoardFrame(
  value: unknown,
  fallback: BoardFrame = DEFAULT_BOARD_PREFERENCES.boardFrame
): BoardFrame {
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim().toLowerCase();
  return BOARD_FRAME_LOOKUP.has(normalized) ? (normalized as BoardFrame) : fallback;
}

export function normalizeBoardHighlightStyle(
  value: unknown,
  fallback: BoardHighlightStyle = DEFAULT_BOARD_PREFERENCES.highlightStyle
): BoardHighlightStyle {
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim().toLowerCase();
  return BOARD_HIGHLIGHT_LOOKUP.has(normalized) ? (normalized as BoardHighlightStyle) : fallback;
}

export function normalizePieceScale(
  value: unknown,
  fallback: number = DEFAULT_BOARD_PREFERENCES.pieceScale,
  min: number = PIECE_SCALE_MIN,
  max: number = PIECE_SCALE_MAX
): number {
  const num =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

export function normalizePieceShadow(
  value: unknown,
  fallback: PieceShadow = DEFAULT_BOARD_PREFERENCES.pieceShadow
): PieceShadow {
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim().toLowerCase();
  return PIECE_SHADOW_LOOKUP.has(normalized) ? (normalized as PieceShadow) : fallback;
}

export function normalizeSoundPack(
  value: unknown,
  fallback: SoundPack = DEFAULT_BOARD_PREFERENCES.soundPack
): SoundPack {
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim().toLowerCase();
  return SOUND_PACK_LOOKUP.has(normalized) ? (normalized as SoundPack) : fallback;
}

export function normalizeSoundVolume(
  value: unknown,
  fallback: number = DEFAULT_BOARD_PREFERENCES.soundVolume
): number {
  const num =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(num)) return fallback;
  return Math.max(SOUND_VOLUME_MIN, Math.min(SOUND_VOLUME_MAX, Math.round(num)));
}

export function normalizePieceTint(
  value: unknown,
  fallback: PieceTint = DEFAULT_BOARD_PREFERENCES.whitePieceTint
): PieceTint {
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim().toLowerCase();
  return PIECE_TINT_LOOKUP.has(normalized) ? (normalized as PieceTint) : fallback;
}

export function normalizePieceOverrides(raw: unknown, fallback: PieceOverridesMap = {}): PieceOverridesMap {
  if (raw === undefined) return { ...fallback };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: PieceOverridesMap = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!isPieceSlot(key) || !val || typeof val !== 'object' || Array.isArray(val)) continue;
    const rec = val as Record<string, unknown>;
    const entry: PieceSlotOverride = {};
    if (typeof rec.set === 'string') {
      const s = rec.set.trim().toLowerCase();
      if (PIECE_SET_LOOKUP.has(s)) entry.set = s as PieceSet;
    }
    if (typeof rec.tint === 'string') {
      const t = rec.tint.trim().toLowerCase();
      if (PIECE_TINT_LOOKUP.has(t) && t !== 'none') entry.tint = t as PieceTint;
    }
    if (rec.scale !== undefined && rec.scale !== null) {
      const sc = normalizePieceScale(rec.scale, 100, PIECE_SLOT_SCALE_MIN, PIECE_SLOT_SCALE_MAX);
      if (sc !== 100) entry.scale = sc;
    }
    if (entry.set !== undefined || entry.tint !== undefined || entry.scale !== undefined) {
      result[key] = entry;
    }
  }
  return result;
}

export function normalizeBoardPreferences(
  raw?: Partial<Record<string, unknown>> | null,
  base?: Partial<BoardPreferences>
): BoardPreferences {
  const defaults: BoardPreferences = {
    ...DEFAULT_BOARD_PREFERENCES,
    ...base,
    pieceOverrides: base?.pieceOverrides ? { ...base.pieceOverrides } : {},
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
    soundPack: normalizeSoundPack(raw.soundPack, defaults.soundPack),
    voiceAnnouncer: typeof raw.voiceAnnouncer === 'boolean' ? raw.voiceAnnouncer : defaults.voiceAnnouncer,
    soundVolume: normalizeSoundVolume(raw.soundVolume, defaults.soundVolume),
    language: normalizeLanguage(raw.language, defaults.language),
    customLightSquare:
      raw.customLightSquare !== undefined
        ? normalizeHexColor(raw.customLightSquare, defaults.customLightSquare)
        : defaults.customLightSquare,
    customDarkSquare:
      raw.customDarkSquare !== undefined
        ? normalizeHexColor(raw.customDarkSquare, defaults.customDarkSquare)
        : defaults.customDarkSquare,
    boardTexture: normalizeBoardTexture(raw.boardTexture, defaults.boardTexture),
    boardFrame: normalizeBoardFrame(raw.boardFrame, defaults.boardFrame),
    highlightStyle: normalizeBoardHighlightStyle(raw.highlightStyle, defaults.highlightStyle),
    whitePieceSet:
      raw.whitePieceSet !== undefined
        ? normalizeOptionalPieceSet(raw.whitePieceSet, defaults.whitePieceSet)
        : defaults.whitePieceSet,
    blackPieceSet:
      raw.blackPieceSet !== undefined
        ? normalizeOptionalPieceSet(raw.blackPieceSet, defaults.blackPieceSet)
        : defaults.blackPieceSet,
    pieceScale: normalizePieceScale(raw.pieceScale, defaults.pieceScale),
    pieceShadow: normalizePieceShadow(raw.pieceShadow, defaults.pieceShadow),
    whitePieceTint: normalizePieceTint(raw.whitePieceTint, defaults.whitePieceTint),
    blackPieceTint: normalizePieceTint(raw.blackPieceTint, defaults.blackPieceTint),
    pieceOverrides: normalizePieceOverrides(raw.pieceOverrides, defaults.pieceOverrides),
  };
}

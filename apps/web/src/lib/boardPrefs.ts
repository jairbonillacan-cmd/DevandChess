import {
  type BoardAnimMs,
  type BoardCoords,
  type BoardPreferences,
  type BoardRadius,
  type BoardTheme,
  DEFAULT_BOARD_PREFERENCES,
  normalizeBoardPreferences,
  normalizeBoardTheme,
  normalizePieceSet,
  type PieceSet,
} from '@escaque/shared';

export type { BoardAnimMs, BoardCoords, BoardPreferences, BoardRadius, BoardTheme, PieceSet };
export { DEFAULT_BOARD_PREFERENCES, normalizeBoardPreferences, normalizeBoardTheme, normalizePieceSet };

export interface PieceSetMeta {
  id: PieceSet;
  label: string;
  subtitle: string;
}

export interface BoardThemeMeta {
  id: BoardTheme;
  label: string;
  light: string;
  dark: string;
}

export const PIECE_SET_CATALOG: readonly PieceSetMeta[] = [
  { id: 'cburnett', label: 'Cburnett', subtitle: 'Clásico torneo' },
  { id: 'merida', label: 'Mérida', subtitle: 'Editorial FIDE' },
  { id: 'alpha', label: 'Alpha', subtitle: 'Alto contraste' },
  { id: 'staunty', label: 'Staunty', subtitle: 'Relieve suave' },
  { id: 'california', label: 'California', subtitle: 'Club americano' },
  { id: 'maestro', label: 'Maestro', subtitle: 'Silueta moderna' },
  { id: 'neo', label: 'Neo', subtitle: 'Geométrico limpio' },
] as const;

export const BOARD_THEME_CATALOG: readonly BoardThemeMeta[] = [
  { id: 'hielo', label: 'Hielo Azul', light: '#dee3e6', dark: '#8ca2ad' },
  { id: 'piedra', label: 'Piedra y Marfil', light: '#d8d3c8', dark: '#6e747d' },
  { id: 'nogal', label: 'Madera de Nogal', light: '#e6d5b8', dark: '#8c6239' },
  { id: 'esmeralda', label: 'Esmeralda', light: '#e4e8d8', dark: '#56775a' },
  { id: 'pizarra', label: 'Pizarra Azul', light: '#cfd7de', dark: '#536577' },
  { id: 'obsidiana', label: 'Obsidiana Mate', light: '#9ba3af', dark: '#383f4a' },
  { id: 'marmol', label: 'Mármol Clásico', light: '#ebe8e2', dark: '#7d828a' },
  { id: 'cobre', label: 'Cobre Tostado', light: '#ebd9c7', dark: '#9c5c38' },
  { id: 'bosque', label: 'Bosque Nórdico', light: '#d7dfd2', dark: '#3f6351' },
  { id: 'arena', label: 'Arena', light: '#efe1c6', dark: '#b48957' },
] as const;

export const BOARD_PREFS_STORAGE_KEY = 'devandchess-board-prefs-v1';

export function readStoredBoardPrefs(): BoardPreferences {
  try {
    const raw = localStorage.getItem(BOARD_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BOARD_PREFERENCES };
    return normalizeBoardPreferences(JSON.parse(raw) as Partial<Record<string, unknown>>);
  } catch {
    return { ...DEFAULT_BOARD_PREFERENCES };
  }
}

export function writeStoredBoardPrefs(prefs: BoardPreferences): void {
  try {
    localStorage.setItem(BOARD_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota
  }
}

export function pieceSvgUrl(set: PieceSet, code: string): string {
  return `/pieces/${set}/${code}.svg`;
}

export function getBoardThemeMeta(id: BoardTheme): BoardThemeMeta {
  return BOARD_THEME_CATALOG.find((t) => t.id === id) ?? BOARD_THEME_CATALOG[0];
}

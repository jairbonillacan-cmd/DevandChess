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
import type { ResolvedScheme, ThemeId } from 'devand-ui';
import { lang } from './i18n';

export type { BoardAnimMs, BoardCoords, BoardPreferences, BoardRadius, BoardTheme, PieceSet };
export { DEFAULT_BOARD_PREFERENCES, normalizeBoardPreferences, normalizeBoardTheme, normalizePieceSet };

export type BoardThemeCategory = 'classic' | 'wood' | 'modern' | 'soft';

export interface PieceSetMeta {
  id: PieceSet;
  label: string;
  subtitleEn: string;
  subtitleEs: string;
}

export interface BoardThemeMeta {
  id: BoardTheme;
  labelEn: string;
  labelEs: string;
  category: BoardThemeCategory;
  light: string;
  dark: string;
}

export interface CuratedPreset {
  id: string;
  labelEn: string;
  labelEs: string;
  noteEn: string;
  noteEs: string;
  boardTheme: BoardTheme;
  pieceSet: PieceSet;
  devandTheme: ThemeId;
  scheme: ResolvedScheme;
  swatch: string;
}

export const PIECE_SET_CATALOG: readonly PieceSetMeta[] = [
  { id: 'cburnett', label: 'Cburnett', subtitleEn: 'Tournament classic', subtitleEs: 'Clásico torneo' },
  { id: 'cardinal', label: 'Cardinal', subtitleEn: 'Crisp modern stroke', subtitleEs: 'Trazo moderno' },
  { id: 'merida', label: 'Merida', subtitleEn: 'Editorial FIDE', subtitleEs: 'Editorial FIDE' },
  { id: 'fresca', label: 'Fresca', subtitleEn: 'Clean balanced weight', subtitleEs: 'Equilibrio limpio' },
  { id: 'maestro', label: 'Maestro', subtitleEn: 'Sculpted silhouette', subtitleEs: 'Silueta esculpida' },
  { id: 'tatiana', label: 'Tatiana', subtitleEn: 'Refined classical', subtitleEs: 'Clásico refinado' },
  { id: 'staunty', label: 'Staunty', subtitleEn: 'Soft 3D relief', subtitleEs: 'Relieve suave' },
  { id: 'alpha', label: 'Alpha', subtitleEn: 'High contrast', subtitleEs: 'Alto contraste' },
  { id: 'california', label: 'California', subtitleEn: 'American club', subtitleEs: 'Club americano' },
  { id: 'neo', label: 'Neo', subtitleEn: 'Minimal geometric', subtitleEs: 'Geométrico limpio' },
  { id: 'governor', label: 'Governor', subtitleEn: 'Bold tournament', subtitleEs: 'Torneo sólido' },
  { id: 'dubrovny', label: 'Dubrovny', subtitleEn: 'Vintage Dubrovnik', subtitleEs: 'Dubrovnik clásico' },
  { id: 'kosal', label: 'Kosal', subtitleEn: 'Architectural flat', subtitleEs: 'Plano moderno' },
  { id: 'companion', label: 'Companion', subtitleEn: 'Friendly rounded', subtitleEs: 'Redondeado suave' },
] as const;

export const BOARD_THEME_CATALOG: readonly BoardThemeMeta[] = [
  // Classic
  {
    id: 'hielo',
    labelEn: 'Nordic Ice',
    labelEs: 'Hielo Azul',
    category: 'classic',
    light: '#dee3e6',
    dark: '#8ca2ad',
  },
  {
    id: 'oliva',
    labelEn: 'Tournament Olive',
    labelEs: 'Oliva Torneo',
    category: 'classic',
    light: '#eeeed2',
    dark: '#769656',
  },
  {
    id: 'esmeralda',
    labelEn: 'Emerald Club',
    labelEs: 'Esmeralda',
    category: 'classic',
    light: '#e4e8d8',
    dark: '#56775a',
  },
  {
    id: 'marmol',
    labelEn: 'Classic Marble',
    labelEs: 'Mármol Clásico',
    category: 'classic',
    light: '#ebe8e2',
    dark: '#7d828a',
  },
  // Wood
  {
    id: 'cerezo',
    labelEn: 'Classic Cherry',
    labelEs: 'Cerezo Clásico',
    category: 'wood',
    light: '#f0d9b5',
    dark: '#b58863',
  },
  {
    id: 'nogal',
    labelEn: 'Walnut Wood',
    labelEs: 'Madera de Nogal',
    category: 'wood',
    light: '#e6d5b8',
    dark: '#8c6239',
  },
  {
    id: 'caoba',
    labelEn: 'Royal Rosewood',
    labelEs: 'Caoba Real',
    category: 'wood',
    light: '#ebd7c5',
    dark: '#8c4a3c',
  },
  {
    id: 'cobre',
    labelEn: 'Burnished Copper',
    labelEs: 'Cobre Tostado',
    category: 'wood',
    light: '#ebd9c7',
    dark: '#9c5c38',
  },
  // Modern
  {
    id: 'obsidiana',
    labelEn: 'Matte Obsidian',
    labelEs: 'Obsidiana Mate',
    category: 'modern',
    light: '#9ba3af',
    dark: '#383f4a',
  },
  {
    id: 'grafito',
    labelEn: 'Minimal Graphite',
    labelEs: 'Grafito Minimal',
    category: 'modern',
    light: '#d8dadf',
    dark: '#5d626e',
  },
  {
    id: 'pizarra',
    labelEn: 'Slate Blue',
    labelEs: 'Pizarra Azul',
    category: 'modern',
    light: '#cfd7de',
    dark: '#536577',
  },
  {
    id: 'indigo',
    labelEn: 'Midnight Indigo',
    labelEs: 'Índigo Nocturno',
    category: 'modern',
    light: '#dbe4f0',
    dark: '#4c648c',
  },
  {
    id: 'oceano',
    labelEn: 'Deep Ocean',
    labelEs: 'Océano Profundo',
    category: 'modern',
    light: '#d9ebf2',
    dark: '#3e748d',
  },
  // Soft
  {
    id: 'lino',
    labelEn: 'Editorial Linen',
    labelEs: 'Lino Editorial',
    category: 'soft',
    light: '#f4efe6',
    dark: '#a89f91',
  },
  {
    id: 'piedra',
    labelEn: 'Stone & Ivory',
    labelEs: 'Piedra y Marfil',
    category: 'soft',
    light: '#d8d3c8',
    dark: '#6e747d',
  },
  {
    id: 'arena',
    labelEn: 'Warm Sand',
    labelEs: 'Arena',
    category: 'soft',
    light: '#efe1c6',
    dark: '#b48957',
  },
  {
    id: 'bosque',
    labelEn: 'Nordic Forest',
    labelEs: 'Bosque Nórdico',
    category: 'soft',
    light: '#d7dfd2',
    dark: '#3f6351',
  },
  {
    id: 'terracota',
    labelEn: 'Warm Terracotta',
    labelEs: 'Terracota Cálida',
    category: 'soft',
    light: '#f2dfd3',
    dark: '#b86c52',
  },
] as const;

export const CURATED_PRESETS: readonly CuratedPreset[] = [
  {
    id: 'nordic-ice',
    labelEn: 'Nordic Ice',
    labelEs: 'Hielo Nórdico',
    noteEn: 'Ice board · Cburnett · Dark',
    noteEs: 'Tablero Hielo · Cburnett · Oscuro',
    boardTheme: 'hielo',
    pieceSet: 'cburnett',
    devandTheme: 'obsidian',
    scheme: 'dark',
    swatch: '#8ca2ad',
  },
  {
    id: 'tournament-classic',
    labelEn: 'Tournament Classic',
    labelEs: 'Clásico Torneo',
    noteEn: 'Olive board · Cardinal · Dark',
    noteEs: 'Tablero Oliva · Cardinal · Oscuro',
    boardTheme: 'oliva',
    pieceSet: 'cardinal',
    devandTheme: 'emerald',
    scheme: 'dark',
    swatch: '#769656',
  },
  {
    id: 'warm-walnut',
    labelEn: 'Warm Walnut',
    labelEs: 'Nogal Cálido',
    noteEn: 'Cherry wood · Merida · Light',
    noteEs: 'Cerezo · Merida · Claro',
    boardTheme: 'cerezo',
    pieceSet: 'merida',
    devandTheme: 'amber',
    scheme: 'light',
    swatch: '#b58863',
  },
  {
    id: 'midnight-studio',
    labelEn: 'Midnight Studio',
    labelEs: 'Estudio Nocturno',
    noteEn: 'Obsidian · Maestro · Dark',
    noteEs: 'Obsidiana · Maestro · Oscuro',
    boardTheme: 'obsidiana',
    pieceSet: 'maestro',
    devandTheme: 'slate',
    scheme: 'dark',
    swatch: '#383f4a',
  },
  {
    id: 'editorial-linen',
    labelEn: 'Editorial Linen',
    labelEs: 'Lino Editorial',
    noteEn: 'Linen · Fresca · Light',
    noteEs: 'Lino · Fresca · Claro',
    boardTheme: 'lino',
    pieceSet: 'fresca',
    devandTheme: 'mocha',
    scheme: 'light',
    swatch: '#a89f91',
  },
  {
    id: 'royal-indigo',
    labelEn: 'Royal Indigo',
    labelEs: 'Índigo Real',
    noteEn: 'Indigo · Tatiana · Dark',
    noteEs: 'Índigo · Tatiana · Oscuro',
    boardTheme: 'indigo',
    pieceSet: 'tatiana',
    devandTheme: 'cobalt',
    scheme: 'dark',
    swatch: '#4c648c',
  },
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

export const PIECE_SVG_CODES = [
  'wK',
  'wQ',
  'wR',
  'wB',
  'wN',
  'wP',
  'bK',
  'bQ',
  'bR',
  'bB',
  'bN',
  'bP',
] as const;

export type PieceSvgCode = (typeof PIECE_SVG_CODES)[number];

export function pieceSvgUrl(set: PieceSet, code: string): string {
  return `/pieces/${set}/${code}.svg`;
}

const preloadedPieceSets = new Set<PieceSet>();

/**
 * Silently warms the browser image cache for all 12 piece SVGs (`wK..bP`) of the active
 * piece set so first drags, drops, and pawn promotion modals never blink for 1 frame.
 * Idempotent per piece set and safe in SSR/Node environments.
 */
export function preloadPieceSet(set: PieceSet, opts?: { force?: boolean }): Promise<void> {
  const normalized = normalizePieceSet(set);
  if (!opts?.force && preloadedPieceSets.has(normalized)) {
    return Promise.resolve();
  }
  if (typeof globalThis.Image !== 'function') {
    return Promise.resolve();
  }

  preloadedPieceSets.add(normalized);
  const ImageCtor = globalThis.Image;
  const inflight: HTMLImageElement[] = [];

  const tasks = PIECE_SVG_CODES.map((code) => {
    const img = new ImageCtor();
    inflight.push(img);
    img.decoding = 'async';

    return new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };

      img.onload = () => {
        if (typeof img.decode === 'function') {
          void img
            .decode()
            .catch(() => {})
            .finally(done);
        } else {
          done();
        }
      };
      img.onerror = done;
      img.src = pieceSvgUrl(normalized, code);

      if (img.complete) {
        if (typeof img.decode === 'function') {
          void img
            .decode()
            .catch(() => {})
            .finally(done);
        } else {
          done();
        }
      }
    });
  });

  return Promise.all(tasks).then(() => {
    inflight.length = 0;
  });
}

export function getPreloadedPieceSets(): readonly PieceSet[] {
  return [...preloadedPieceSets];
}

export function clearPreloadedPieceSets(): void {
  preloadedPieceSets.clear();
}

export function getBoardThemeMeta(id: BoardTheme): BoardThemeMeta {
  return BOARD_THEME_CATALOG.find((t) => t.id === id) ?? BOARD_THEME_CATALOG[0];
}

export function getBoardThemeLabel(t: BoardThemeMeta): string {
  return lang() === 'es' ? t.labelEs : t.labelEn;
}

export function getPieceSetSubtitle(p: PieceSetMeta): string {
  return lang() === 'es' ? p.subtitleEs : p.subtitleEn;
}

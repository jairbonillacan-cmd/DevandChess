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

export type BoardThemeCategory = 'artisan' | 'classic' | 'wood' | 'modern' | 'soft';
export type StyleGroup = 'original' | 'classic';

export interface PieceSetMeta {
  id: PieceSet;
  label: string;
  group: StyleGroup;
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
  group: StyleGroup;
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
  // Original & Distinctive
  {
    id: 'inkbit',
    label: '1-Bit Ink',
    group: 'original',
    subtitleEn: 'Dither ink',
    subtitleEs: 'Tinta dither',
  },
  {
    id: 'pixel',
    label: 'Pixel',
    group: 'original',
    subtitleEn: 'Retro 8-bit sprites',
    subtitleEs: 'Sprites retro 8-bit',
  },
  {
    id: 'bauhaus',
    label: 'Bauhaus',
    group: 'original',
    subtitleEn: '1923 geometric sculpture',
    subtitleEs: 'Geometría Bauhaus 1923',
  },
  {
    id: 'icpieces',
    label: 'Monograph',
    group: 'original',
    subtitleEn: 'Vintage printed book',
    subtitleEs: 'Libro impreso clásico',
  },
  {
    id: 'riohacha',
    label: 'Riohacha',
    group: 'original',
    subtitleEn: 'Hand-inked illustration',
    subtitleEs: 'Ilustración a tinta',
  },
  {
    id: 'spatial',
    label: 'Spatial',
    group: 'original',
    subtitleEn: 'Faceted studio craft',
    subtitleEs: 'Facetado moderno',
  },
  // Classic & Tournament
  {
    id: 'cburnett',
    label: 'Cburnett',
    group: 'classic',
    subtitleEn: 'Tournament classic',
    subtitleEs: 'Clásico torneo',
  },
  {
    id: 'cardinal',
    label: 'Cardinal',
    group: 'classic',
    subtitleEn: 'Crisp modern stroke',
    subtitleEs: 'Trazo moderno',
  },
  {
    id: 'merida',
    label: 'Merida',
    group: 'classic',
    subtitleEn: 'Editorial FIDE',
    subtitleEs: 'Editorial FIDE',
  },
  {
    id: 'fresca',
    label: 'Fresca',
    group: 'classic',
    subtitleEn: 'Clean balanced weight',
    subtitleEs: 'Equilibrio limpio',
  },
  {
    id: 'maestro',
    label: 'Maestro',
    group: 'classic',
    subtitleEn: 'Sculpted silhouette',
    subtitleEs: 'Silueta esculpida',
  },
  {
    id: 'tatiana',
    label: 'Tatiana',
    group: 'classic',
    subtitleEn: 'Refined classical',
    subtitleEs: 'Clásico refinado',
  },
  {
    id: 'staunty',
    label: 'Staunty',
    group: 'classic',
    subtitleEn: 'Soft 3D relief',
    subtitleEs: 'Relieve suave',
  },
  {
    id: 'alpha',
    label: 'Alpha',
    group: 'classic',
    subtitleEn: 'High contrast',
    subtitleEs: 'Alto contraste',
  },
  {
    id: 'california',
    label: 'California',
    group: 'classic',
    subtitleEn: 'American club',
    subtitleEs: 'Club americano',
  },
  {
    id: 'neo',
    label: 'Neo',
    group: 'classic',
    subtitleEn: 'Minimal geometric',
    subtitleEs: 'Geométrico limpio',
  },
  {
    id: 'governor',
    label: 'Governor',
    group: 'classic',
    subtitleEn: 'Bold tournament',
    subtitleEs: 'Torneo sólido',
  },
  {
    id: 'dubrovny',
    label: 'Dubrovny',
    group: 'classic',
    subtitleEn: 'Vintage Dubrovnik',
    subtitleEs: 'Dubrovnik clásico',
  },
  {
    id: 'kosal',
    label: 'Kosal',
    group: 'classic',
    subtitleEn: 'Architectural flat',
    subtitleEs: 'Plano moderno',
  },
  {
    id: 'companion',
    label: 'Companion',
    group: 'classic',
    subtitleEn: 'Friendly rounded',
    subtitleEs: 'Redondeado suave',
  },
] as const;

export const BOARD_THEME_CATALOG: readonly BoardThemeMeta[] = [
  // Original & Artisan Textured (Stardust 1-bit / Printmaking / Architectural)
  {
    id: 'onebit',
    labelEn: '1-Bit Mac',
    labelEs: '1-Bit Retro',
    category: 'artisan',
    light: '#f1ede2',
    dark: '#151513',
  },
  {
    id: 'grain',
    labelEn: 'Print Grain',
    labelEs: 'Grano Editorial',
    category: 'artisan',
    light: '#dcd8cc',
    dark: '#73706a',
  },
  {
    id: 'pocket',
    labelEn: 'Pocket LCD',
    labelEs: 'Pocket LCD',
    category: 'artisan',
    light: '#c4cf9c',
    dark: '#1f3318',
  },
  {
    id: 'rosedither',
    labelEn: 'Rose Press',
    labelEs: 'Rosa Dither',
    category: 'artisan',
    light: '#f4e3e0',
    dark: '#7a2434',
  },
  {
    id: 'engraving',
    labelEn: 'Copper Engraving',
    labelEs: 'Grabado 1925',
    category: 'artisan',
    light: '#f6f0e4',
    dark: '#2c261f',
  },
  {
    id: 'risograph',
    labelEn: 'Risograph',
    labelEs: 'Risografía',
    category: 'artisan',
    light: '#f9f2e4',
    dark: '#d44a38',
  },
  {
    id: 'blueprint',
    labelEn: 'Blueprint',
    labelEs: 'Plano Técnico',
    category: 'artisan',
    light: '#dceaf8',
    dark: '#183e72',
  },
  {
    id: 'phosphor',
    labelEn: 'CRT Phosphor',
    labelEs: 'Fósforo CRT',
    category: 'artisan',
    light: '#1e3424',
    dark: '#0d1710',
  },
  {
    id: 'bauhaus',
    labelEn: 'Bauhaus Grid',
    labelEs: 'Retícula Bauhaus',
    category: 'artisan',
    light: '#f3ede0',
    dark: '#274372',
  },
  {
    id: 'tatami',
    labelEn: 'Kyoto Tatami',
    labelEs: 'Tatami Kyoto',
    category: 'artisan',
    light: '#efe9dc',
    dark: '#5c6d51',
  },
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
  // Original & Artisan 1-click looks (Stardust-inspired & editorial graphic editions)
  {
    id: 'stardust-1bit',
    group: 'original',
    labelEn: 'Stardust 1-Bit',
    labelEs: 'Stardust 1-Bit',
    noteEn: '1-Bit Mac dither · 1-Bit Ink · Dark',
    noteEs: '1-Bit Retro · Tinta 1-Bit · Oscuro',
    boardTheme: 'onebit',
    pieceSet: 'inkbit',
    devandTheme: 'obsidian',
    scheme: 'dark',
    swatch: '#151513',
  },
  {
    id: 'pocket-1989',
    group: 'original',
    labelEn: 'Pocket 1989',
    labelEs: 'Pocket 1989',
    noteEn: 'Pocket LCD dither · Pixel · Dark',
    noteEs: 'Pocket LCD · Pixel · Oscuro',
    boardTheme: 'pocket',
    pieceSet: 'pixel',
    devandTheme: 'emerald',
    scheme: 'dark',
    swatch: '#c4cf9c',
  },
  {
    id: 'print-grain',
    group: 'original',
    labelEn: 'Print Grain',
    labelEs: 'Grano Editorial',
    noteEn: 'Stippled Grain · Monograph · Light',
    noteEs: 'Grano · Monografía · Claro',
    boardTheme: 'grain',
    pieceSet: 'icpieces',
    devandTheme: 'mocha',
    scheme: 'light',
    swatch: '#8e8a82',
  },
  {
    id: 'rose-press',
    group: 'original',
    labelEn: 'Rose Press',
    labelEs: 'Rosa Press',
    noteEn: 'Rose dither · 1-Bit Ink · Dark',
    noteEs: 'Rosa Dither · Tinta 1-Bit · Oscuro',
    boardTheme: 'rosedither',
    pieceSet: 'inkbit',
    devandTheme: 'crimson',
    scheme: 'dark',
    swatch: '#7a2434',
  },
  {
    id: 'cyan-blueprint',
    group: 'original',
    labelEn: 'Blueprint',
    labelEs: 'Plano Técnico',
    noteEn: 'Cyanotype grid · Bauhaus · Dark',
    noteEs: 'Plano Técnico · Bauhaus · Oscuro',
    boardTheme: 'blueprint',
    pieceSet: 'bauhaus',
    devandTheme: 'cobalt',
    scheme: 'dark',
    swatch: '#183e72',
  },
  {
    id: 'monograph-1925',
    group: 'original',
    labelEn: '1925 Book',
    labelEs: 'Libro 1925',
    noteEn: 'Copper Engraving · Monograph · Light',
    noteEs: 'Grabado 1925 · Monografía · Claro',
    boardTheme: 'engraving',
    pieceSet: 'icpieces',
    devandTheme: 'amber',
    scheme: 'light',
    swatch: '#2c261f',
  },
  // Classic 1-click looks
  {
    id: 'nordic-ice',
    group: 'classic',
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
    group: 'classic',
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
    group: 'classic',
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
    group: 'classic',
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
    group: 'classic',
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
    group: 'classic',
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
const preloadedPieceUrls = new Set<string>();
const inflightPieceSets = new Map<PieceSet, Promise<void>>();

type IdleCallbackScheduler = (callback: () => void, options?: { timeout?: number }) => number;

function runDuringIdle(fn: () => void, immediate = false): void {
  if (immediate) {
    fn();
    return;
  }
  const ric = (globalThis as { requestIdleCallback?: IdleCallbackScheduler }).requestIdleCallback;
  if (typeof ric === 'function') {
    ric(() => fn(), { timeout: 1200 });
  } else {
    globalThis.setTimeout(fn, 1);
  }
}

/**
 * Silently warms the browser image cache for all 12 piece SVGs (`wK..bP`) of the active
 * piece set during browser idle time so initial paint frames stay 120Hz-smooth while
 * drags, drops, and pawn promotion modals never blink for 1 frame.
 * Deduplicated per piece set, per SVG URL, and across concurrent in-flight requests.
 */
export function preloadPieceSet(
  set: PieceSet,
  opts?: { force?: boolean; immediate?: boolean }
): Promise<void> {
  const normalized = normalizePieceSet(set);
  if (typeof globalThis.Image !== 'function') {
    return Promise.resolve();
  }

  if (!opts?.force) {
    const existing = inflightPieceSets.get(normalized);
    if (existing) return existing;
    if (preloadedPieceSets.has(normalized)) return Promise.resolve();
  } else {
    for (const code of PIECE_SVG_CODES) {
      preloadedPieceUrls.delete(pieceSvgUrl(normalized, code));
    }
  }

  preloadedPieceSets.add(normalized);
  const ImageCtor = globalThis.Image;

  const task = new Promise<void>((resolveAll) => {
    runDuringIdle(() => {
      const inflight: HTMLImageElement[] = [];
      const urlsToLoad: string[] = [];

      for (const code of PIECE_SVG_CODES) {
        const url = pieceSvgUrl(normalized, code);
        if (!opts?.force && preloadedPieceUrls.has(url)) continue;
        preloadedPieceUrls.add(url);
        urlsToLoad.push(url);
      }

      if (urlsToLoad.length === 0) {
        resolveAll();
        return;
      }

      const decodeTasks = urlsToLoad.map((url) => {
        const img = new ImageCtor();
        inflight.push(img);
        img.decoding = 'async';

        return new Promise<void>((resolve) => {
          let settled = false;
          const finish = (ok: boolean) => {
            if (settled) return;
            settled = true;
            if (!ok) preloadedPieceUrls.delete(url);
            resolve();
          };

          const decodeAndFinish = () => {
            if (typeof img.decode === 'function') {
              void img
                .decode()
                .catch(() => {})
                .finally(() => finish(true));
            } else {
              finish(true);
            }
          };

          img.onload = decodeAndFinish;
          img.onerror = () => finish(false);
          img.src = url;

          if (img.complete) {
            if (img.naturalWidth > 0) decodeAndFinish();
            else finish(false);
          }
        });
      });

      void Promise.all(decodeTasks).then(() => {
        inflight.length = 0;
        resolveAll();
      });
    }, Boolean(opts?.immediate));
  }).finally(() => {
    if (inflightPieceSets.get(normalized) === task) {
      inflightPieceSets.delete(normalized);
    }
  });

  inflightPieceSets.set(normalized, task);
  return task;
}

export function getPreloadedPieceSets(): readonly PieceSet[] {
  return [...preloadedPieceSets];
}

export function clearPreloadedPieceSets(): void {
  preloadedPieceSets.clear();
  preloadedPieceUrls.clear();
  inflightPieceSets.clear();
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

import {
  type BoardPreferences,
  type BoardTexture,
  type BoardTheme,
  PIECE_SLOTS,
  type PieceSet,
  type PieceShadow,
  type PieceSlot,
  type PieceTint,
} from '@escaque/shared';

const BOARD_THEME_HEX: Record<BoardTheme, readonly [string, string]> = {
  onebit: ['#f1ede2', '#151513'],
  grain: ['#dcd8cc', '#73706a'],
  pocket: ['#c4cf9c', '#1f3318'],
  rosedither: ['#f4e3e0', '#7a2434'],
  engraving: ['#f6f0e4', '#2c261f'],
  risograph: ['#f9f2e4', '#d44a38'],
  blueprint: ['#dceaf8', '#183e72'],
  phosphor: ['#1e3424', '#0d1710'],
  bauhaus: ['#f3ede0', '#274372'],
  tatami: ['#efe9dc', '#5c6d51'],
  hielo: ['#dee3e6', '#8ca2ad'],
  oliva: ['#eeeed2', '#769656'],
  esmeralda: ['#e4e8d8', '#56775a'],
  marmol: ['#ebe8e2', '#7d828a'],
  cerezo: ['#f0d9b5', '#b58863'],
  nogal: ['#e6d5b8', '#8c6239'],
  caoba: ['#ebd7c5', '#8c4a3c'],
  cobre: ['#ebd9c7', '#9c5c38'],
  obsidiana: ['#9ba3af', '#383f4a'],
  grafito: ['#d8dadf', '#5d626e'],
  pizarra: ['#cfd7de', '#536577'],
  indigo: ['#dbe4f0', '#4c648c'],
  oceano: ['#d9ebf2', '#3e748d'],
  lino: ['#f4efe6', '#a89f91'],
  piedra: ['#d8d3c8', '#6e747d'],
  arena: ['#efe1c6', '#b48957'],
  bosque: ['#d7dfd2', '#3f6351'],
  terracota: ['#f2dfd3', '#b86c52'],
};

export interface PieceTintMeta {
  id: PieceTint;
  labelEn: string;
  labelEs: string;
  swatch: string;
  filter: string;
}

export const WHITE_TINT_OPTIONS: readonly PieceTintMeta[] = [
  { id: 'none', labelEn: 'Default', labelEs: 'Original', swatch: '#f4f2ec', filter: '' },
  {
    id: 'ivory',
    labelEn: 'Warm Ivory',
    labelEs: 'Marfil',
    swatch: '#f6ebd2',
    filter: 'sepia(0.28) saturate(1.18) brightness(1.02)',
  },
  {
    id: 'gold',
    labelEn: 'Gold',
    labelEs: 'Oro',
    swatch: '#e8c468',
    filter: 'sepia(0.82) saturate(2.55) hue-rotate(-2deg) brightness(1.01)',
  },
  {
    id: 'amber',
    labelEn: 'Amber',
    labelEs: 'Ámbar',
    swatch: '#e89d54',
    filter: 'sepia(0.85) saturate(3.1) hue-rotate(-20deg) brightness(0.98)',
  },
  {
    id: 'rose',
    labelEn: 'Rose',
    labelEs: 'Rosa',
    swatch: '#e8a2b2',
    filter: 'sepia(0.55) saturate(2.35) hue-rotate(300deg) brightness(0.99)',
  },
  {
    id: 'sky',
    labelEn: 'Sky',
    labelEs: 'Cielo',
    swatch: '#9cc8f0',
    filter: 'sepia(0.55) saturate(2.1) hue-rotate(172deg) brightness(1.01)',
  },
  {
    id: 'cobalt',
    labelEn: 'Cobalt',
    labelEs: 'Cobalto',
    swatch: '#6b9be8',
    filter: 'sepia(0.75) saturate(3.2) hue-rotate(186deg) brightness(0.96)',
  },
  {
    id: 'emerald',
    labelEn: 'Mint',
    labelEs: 'Menta',
    swatch: '#86d4a8',
    filter: 'sepia(0.62) saturate(2.2) hue-rotate(102deg) brightness(1.0)',
  },
  {
    id: 'violet',
    labelEn: 'Lilac',
    labelEs: 'Lila',
    swatch: '#b89cf0',
    filter: 'sepia(0.62) saturate(2.5) hue-rotate(228deg) brightness(0.98)',
  },
] as const;

export const BLACK_TINT_OPTIONS: readonly PieceTintMeta[] = [
  { id: 'none', labelEn: 'Default', labelEs: 'Original', swatch: '#22252b', filter: '' },
  {
    id: 'obsidian',
    labelEn: 'Deep Ink',
    labelEs: 'Tinta',
    swatch: '#101216',
    filter: 'contrast(1.22) brightness(0.84)',
  },
  {
    id: 'slate',
    labelEn: 'Slate',
    labelEs: 'Pizarra',
    swatch: '#4a5568',
    filter: 'brightness(1.22) contrast(0.94) saturate(0.75)',
  },
  {
    id: 'espresso',
    labelEn: 'Espresso',
    labelEs: 'Espresso',
    swatch: '#573624',
    filter: 'sepia(0.75) saturate(1.9) hue-rotate(-14deg) brightness(0.96)',
  },
  {
    id: 'bronze',
    labelEn: 'Bronze',
    labelEs: 'Bronce',
    swatch: '#8a5d32',
    filter: 'sepia(0.88) saturate(2.5) hue-rotate(-6deg) brightness(1.08)',
  },
  {
    id: 'crimson',
    labelEn: 'Crimson',
    labelEs: 'Carmesí',
    swatch: '#8c2836',
    filter: 'sepia(0.85) saturate(3.4) hue-rotate(316deg) brightness(0.94)',
  },
  {
    id: 'navy',
    labelEn: 'Navy',
    labelEs: 'Marino',
    swatch: '#264270',
    filter: 'sepia(0.82) saturate(2.9) hue-rotate(184deg) brightness(0.95)',
  },
  {
    id: 'forest',
    labelEn: 'Forest',
    labelEs: 'Bosque',
    swatch: '#27593d',
    filter: 'sepia(0.78) saturate(2.5) hue-rotate(102deg) brightness(0.95)',
  },
  {
    id: 'plum',
    labelEn: 'Plum',
    labelEs: 'Ciruela',
    swatch: '#58326e',
    filter: 'sepia(0.82) saturate(2.9) hue-rotate(242deg) brightness(0.96)',
  },
] as const;

const ALL_TINT_LOOKUP: Record<PieceTint, PieceTintMeta> = Object.fromEntries(
  [...WHITE_TINT_OPTIONS, ...BLACK_TINT_OPTIONS].map((item) => [item.id, item])
) as Record<PieceTint, PieceTintMeta>;

export function getPieceTintMeta(tint: PieceTint): PieceTintMeta {
  return ALL_TINT_LOOKUP[tint] ?? WHITE_TINT_OPTIONS[0];
}

export interface BoardColorHarmony {
  id: string;
  labelEn: string;
  labelEs: string;
  light: string;
  dark: string;
}

export const BOARD_COLOR_HARMONIES: readonly BoardColorHarmony[] = [
  { id: 'nordic', labelEn: 'Nordic', labelEs: 'Nórdico', light: '#dee3e6', dark: '#8ca2ad' },
  { id: 'matcha', labelEn: 'Matcha', labelEs: 'Matcha', light: '#eef0dc', dark: '#6d8b58' },
  { id: 'espresso', labelEn: 'Espresso', labelEs: 'Espresso', light: '#ecd8be', dark: '#7c5132' },
  { id: 'midnight', labelEn: 'Midnight', labelEs: 'Nocturno', light: '#b8c3d4', dark: '#2d3b55' },
  { id: 'sakura', labelEn: 'Sakura', labelEs: 'Sakura', light: '#f6e7e9', dark: '#a65367' },
  { id: 'gold', labelEn: 'Sand & Slate', labelEs: 'Arena', light: '#f1e4c9', dark: '#666d78' },
  { id: 'mono', labelEn: 'Monochrome', labelEs: 'Monocromo', light: '#f1ede2', dark: '#222220' },
  { id: 'cobalt', labelEn: 'Cyanotype', labelEs: 'Cianotipo', light: '#dceaf8', dark: '#183e72' },
] as const;

const SLOT_TO_SELECTOR: Record<PieceSlot, string> = {
  wK: 'piece.king.white',
  wQ: 'piece.queen.white',
  wR: 'piece.rook.white',
  wB: 'piece.bishop.white',
  wN: 'piece.knight.white',
  wP: 'piece.pawn.white',
  bK: 'piece.king.black',
  bQ: 'piece.queen.black',
  bR: 'piece.rook.black',
  bB: 'piece.bishop.black',
  bN: 'piece.knight.black',
  bP: 'piece.pawn.black',
};

const ARTISAN_PIXEL_THEMES = new Set(['onebit', 'grain', 'pocket', 'rosedither', 'phosphor']);
const ARTISAN_SHADOW_THEMES = new Set([
  'onebit',
  'grain',
  'pocket',
  'rosedither',
  'engraving',
  'risograph',
  'phosphor',
]);

function mixHex(hexA: string, hexB: string, weightB: number): string {
  const parse = (h: string): readonly [number, number, number] => {
    const clean = h.startsWith('#') ? h.slice(1) : h;
    if (clean.length < 6) return [128, 128, 128];
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    return [Number.isFinite(r) ? r : 128, Number.isFinite(g) ? g : 128, Number.isFinite(b) ? b : 128];
  };
  const [r1, g1, b1] = parse(hexA);
  const [r2, g2, b2] = parse(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  const r = Math.round(r1 * (1 - w) + r2 * w);
  const g = Math.round(g1 * (1 - w) + g2 * w);
  const b = Math.round(b1 * (1 - w) + b2 * w);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function encSvg(svg: string): string {
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

export interface BoardTextureTile {
  backgroundImage: string;
  pixelated: boolean;
}

const MAX_TEXTURE_TILE_CACHE = 64;
const textureTileCache = new Map<string, BoardTextureTile>();

export function buildBoardTextureTile(
  texture: BoardTexture,
  lightHex: string,
  darkHex: string
): BoardTextureTile | null {
  if (texture === 'theme') return null;

  const cacheKey = `${texture}\u001f${lightHex}\u001f${darkHex}`;
  const cached = textureTileCache.get(cacheKey);
  if (cached) return cached;

  let result: BoardTextureTile;

  if (texture === 'flat') {
    result = {
      backgroundImage: `repeating-conic-gradient(${darkHex} 0% 25%, ${lightHex} 0% 50%)`,
      pixelated: false,
    };
  } else if (texture === 'dither') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32' shape-rendering='crispEdges'><defs><pattern id='d' width='2' height='2' patternUnits='userSpaceOnUse'><rect width='2' height='2' fill='${lightHex}'/><rect width='1' height='1' fill='${darkHex}'/><rect x='1' y='1' width='1' height='1' fill='${darkHex}'/></pattern></defs><rect width='32' height='32' fill='${lightHex}'/><rect x='16' y='0' width='16' height='16' fill='url(#d)'/><rect x='0' y='16' width='16' height='16' fill='url(#d)'/></svg>`;
    result = { backgroundImage: encSvg(svg), pixelated: true };
  } else if (texture === 'grain') {
    const lightDot = mixHex(lightHex, darkHex, 0.16);
    const darkBase = mixHex(darkHex, lightHex, 0.18);
    const darkDot = mixHex(darkHex, '#000000', 0.18);
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32' shape-rendering='crispEdges'><defs><pattern id='gl' width='2' height='2' patternUnits='userSpaceOnUse'><rect width='2' height='2' fill='${lightHex}'/><rect width='1' height='1' fill='${lightDot}'/></pattern><pattern id='gd' width='2' height='2' patternUnits='userSpaceOnUse'><rect width='2' height='2' fill='${darkBase}'/><rect width='1' height='1' fill='${darkDot}'/><rect x='1' y='1' width='1' height='1' fill='${darkDot}'/></pattern></defs><rect width='32' height='32' fill='url(#gl)'/><rect x='16' y='0' width='16' height='16' fill='url(#gd)'/><rect x='0' y='16' width='16' height='16' fill='url(#gd)'/></svg>`;
    result = { backgroundImage: encSvg(svg), pixelated: true };
  } else if (texture === 'hatch') {
    const hatchBg = mixHex(lightHex, darkHex, 0.14);
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><defs><pattern id='eh' width='6' height='6' patternUnits='userSpaceOnUse' patternTransform='rotate(45)'><rect width='6' height='6' fill='${hatchBg}'/><line x1='0' y1='0' x2='0' y2='6' stroke='${darkHex}' stroke-width='1.55'/></pattern></defs><rect width='64' height='64' fill='${lightHex}'/><rect x='32' y='0' width='32' height='32' fill='url(#eh)'/><rect x='0' y='32' width='32' height='32' fill='url(#eh)'/></svg>`;
    result = { backgroundImage: encSvg(svg), pixelated: false };
  } else if (texture === 'blueprint') {
    const lLine = mixHex(lightHex, darkHex, 0.2);
    const dLine = mixHex(darkHex, lightHex, 0.24);
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64' shape-rendering='crispEdges'><defs><pattern id='bl' width='8' height='8' patternUnits='userSpaceOnUse'><rect width='8' height='8' fill='${lightHex}'/><path d='M8 0H0V8' fill='none' stroke='${lLine}' stroke-width='0.7'/></pattern><pattern id='bd' width='8' height='8' patternUnits='userSpaceOnUse'><rect width='8' height='8' fill='${darkHex}'/><path d='M8 0H0V8' fill='none' stroke='${dLine}' stroke-width='0.85'/></pattern></defs><rect width='64' height='64' fill='url(#bl)'/><rect x='32' y='0' width='32' height='32' fill='url(#bd)'/><rect x='0' y='32' width='32' height='32' fill='url(#bd)'/></svg>`;
    result = { backgroundImage: encSvg(svg), pixelated: false };
  } else if (texture === 'linen') {
    const lWeave = mixHex(lightHex, darkHex, 0.09);
    const dWeaveA = mixHex(darkHex, '#000000', 0.12);
    const dWeaveB = mixHex(darkHex, lightHex, 0.12);
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64' shape-rendering='crispEdges'><defs><pattern id='ll' width='8' height='4' patternUnits='userSpaceOnUse'><rect width='8' height='4' fill='${lightHex}'/><rect y='2' width='8' height='1' fill='${lWeave}'/></pattern><pattern id='ld' width='4' height='8' patternUnits='userSpaceOnUse'><rect width='4' height='8' fill='${darkHex}'/><rect x='2' width='1' height='8' fill='${dWeaveA}'/><rect y='4' width='4' height='1' fill='${dWeaveB}'/></pattern></defs><rect width='64' height='64' fill='url(#ll)'/><rect x='32' y='0' width='32' height='32' fill='url(#ld)'/><rect x='0' y='32' width='32' height='32' fill='url(#ld)'/></svg>`;
    result = { backgroundImage: encSvg(svg), pixelated: false };
  } else {
    // wood
    const lGrain = mixHex(lightHex, darkHex, 0.14);
    const dGrain = mixHex(darkHex, '#000000', 0.18);
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><defs><pattern id='wl' width='32' height='12' patternUnits='userSpaceOnUse'><rect width='32' height='12' fill='${lightHex}'/><path d='M0 3 Q8 1 16 3 T32 3 M0 9 Q10 11 20 8 T32 9' fill='none' stroke='${lGrain}' stroke-width='0.9' opacity='0.75'/></pattern><pattern id='wd' width='32' height='12' patternUnits='userSpaceOnUse'><rect width='32' height='12' fill='${darkHex}'/><path d='M0 4 Q9 2 18 4 T32 4 M0 10 Q11 8 22 10 T32 10' fill='none' stroke='${dGrain}' stroke-width='1.05' opacity='0.65'/></pattern></defs><rect width='64' height='64' fill='url(#wl)'/><rect x='32' y='0' width='32' height='32' fill='url(#wd)'/><rect x='0' y='32' width='32' height='32' fill='url(#wd)'/></svg>`;
    result = { backgroundImage: encSvg(svg), pixelated: false };
  }

  if (textureTileCache.size >= MAX_TEXTURE_TILE_CACHE) {
    const oldestKey = textureTileCache.keys().next().value;
    if (oldestKey !== undefined) textureTileCache.delete(oldestKey);
  }
  textureTileCache.set(cacheKey, result);
  return result;
}

function shadowFilterFor(shadow: PieceShadow, boardTheme: string): string {
  switch (shadow) {
    case 'none':
      return '';
    case 'soft':
      return 'drop-shadow(0 2px 3px rgba(0, 0, 0, 0.28))';
    case 'crisp':
      return 'drop-shadow(0 2px 0 rgba(0, 0, 0, 0.42))';
    case 'elevated':
      return 'drop-shadow(0 4px 6px rgba(0, 0, 0, 0.42))';
    default:
      return ARTISAN_SHADOW_THEMES.has(boardTheme) ? 'drop-shadow(0 2px 0 rgba(0, 0, 0, 0.34))' : '';
  }
}

export interface ResolvedPieceVisual {
  slot: PieceSlot;
  set: PieceSet;
  src: string;
  tint: PieceTint;
  filter: string;
  scalePct: number;
  isPixel: boolean;
  hasSlotOverride: boolean;
}

export function resolvePieceVisual(
  prefs: BoardPreferences,
  slot: PieceSlot,
  forcedSet?: PieceSet
): ResolvedPieceVisual {
  const isWhite = slot[0] === 'w';
  const override = prefs.pieceOverrides[slot];
  const sideSet = isWhite ? prefs.whitePieceSet : prefs.blackPieceSet;
  const set: PieceSet = forcedSet ?? override?.set ?? sideSet ?? prefs.pieceSet;
  const sideTint: PieceTint = isWhite ? prefs.whitePieceTint : prefs.blackPieceTint;
  const tint: PieceTint = override?.tint ?? sideTint;
  const tintFilter = getPieceTintMeta(tint).filter;
  const shadowFilter = shadowFilterFor(prefs.pieceShadow, prefs.boardTheme);
  const filter = [tintFilter, shadowFilter].filter(Boolean).join(' ');
  const baseScale = prefs.pieceScale || 100;
  const slotScale = override?.scale;
  const scalePct = slotScale !== undefined ? slotScale : baseScale;

  return {
    slot,
    set,
    src: `/pieces/${set}/${slot}.svg`,
    tint,
    filter,
    scalePct,
    isPixel: set === 'pixel',
    hasSlotOverride: Boolean(override && (override.set || override.tint || override.scale)),
  };
}

export function resolveBoardColors(prefs: BoardPreferences): { light: string; dark: string } {
  const [themeLight, themeDark] = BOARD_THEME_HEX[prefs.boardTheme] ?? BOARD_THEME_HEX.hielo;
  return {
    light: prefs.customLightSquare ?? themeLight,
    dark: prefs.customDarkSquare ?? themeDark,
  };
}

export function hasCustomBoardTuning(prefs: BoardPreferences): boolean {
  return Boolean(
    prefs.customLightSquare ||
      prefs.customDarkSquare ||
      prefs.boardTexture !== 'theme' ||
      prefs.boardFrame !== 'subtle' ||
      prefs.highlightStyle !== 'amber'
  );
}

export function countPieceCustomizations(prefs: BoardPreferences): number {
  let count = 0;
  if (prefs.whitePieceSet && prefs.whitePieceSet !== prefs.pieceSet) count += 1;
  if (prefs.blackPieceSet && prefs.blackPieceSet !== prefs.pieceSet) count += 1;
  if (prefs.pieceScale !== 100) count += 1;
  if (prefs.pieceShadow !== 'theme') count += 1;
  if (prefs.whitePieceTint !== 'none') count += 1;
  if (prefs.blackPieceTint !== 'none') count += 1;
  count += Object.keys(prefs.pieceOverrides).length;
  return count;
}

export function collectActivePieceSets(prefs: BoardPreferences): PieceSet[] {
  const sets = new Set<PieceSet>([prefs.pieceSet]);
  if (prefs.whitePieceSet) sets.add(prefs.whitePieceSet);
  if (prefs.blackPieceSet) sets.add(prefs.blackPieceSet);
  for (const ov of Object.values(prefs.pieceOverrides)) {
    if (ov?.set) sets.add(ov.set);
  }
  return [...sets];
}

const MAX_APPEARANCE_CSS_CACHE = 64;
const appearanceCssCache = new Map<string, string>();

/**
 * Deterministic, canonical hash key covering only the `BoardPreferences` fields
 * that influence generated appearance CSS (ignoring sound, language, coords, animMs, etc.).
 */
function serializeAppearanceKey(prefs: BoardPreferences): string {
  const overrides = prefs.pieceOverrides;
  let overrideKey = '';
  if (overrides) {
    for (const slot of PIECE_SLOTS) {
      const ov = overrides[slot];
      if (ov && (ov.set || ov.tint || ov.scale !== undefined)) {
        overrideKey += `|${slot}:${ov.set ?? ''},${ov.tint ?? ''},${ov.scale ?? ''}`;
      }
    }
  }
  return [
    prefs.boardTheme,
    prefs.customLightSquare ?? '',
    prefs.customDarkSquare ?? '',
    prefs.boardTexture,
    prefs.boardFrame,
    prefs.highlightStyle,
    prefs.pieceSet,
    prefs.whitePieceSet ?? '',
    prefs.blackPieceSet ?? '',
    prefs.pieceScale || 100,
    prefs.pieceShadow,
    prefs.whitePieceTint,
    prefs.blackPieceTint,
    overrideKey,
  ].join('\u001f');
}

function buildBoardAppearanceCssWithKey(prefs: BoardPreferences, key: string): string {
  const cached = appearanceCssCache.get(key);
  if (cached !== undefined) return cached;

  const rules: string[] = [];
  const scope = '.escaque-board-outer:not([data-isolated-preview="true"])';
  const { light, dark } = resolveBoardColors(prefs);
  const hasCustomColors = Boolean(prefs.customLightSquare || prefs.customDarkSquare);

  // 1. Custom board square colors & surface texture
  if (hasCustomColors || prefs.boardTexture !== 'theme') {
    const effectiveTex: BoardTexture =
      prefs.boardTexture !== 'theme'
        ? prefs.boardTexture
        : ARTISAN_PIXEL_THEMES.has(prefs.boardTheme)
          ? 'dither'
          : 'flat';
    const tile = buildBoardTextureTile(effectiveTex, light, dark);
    if (tile) {
      rules.push(
        `${scope} .escaque-board-frame { --sq-l: ${light}; --sq-d: ${dark}; --board-tile: ${tile.backgroundImage}; }`
      );
      rules.push(
        `${scope} .escaque-board-frame cg-board { background-color: ${light}; background-image: ${tile.backgroundImage}; background-size: 25% 25%; image-rendering: ${tile.pixelated ? 'pixelated' : 'auto'}; }`
      );
      if (effectiveTex === 'dither' || effectiveTex === 'grain' || effectiveTex === 'hatch') {
        rules.push(
          `${scope}:not(.board-coords-outside) .cg-wrap coords.ranks { width: 16px; }`,
          `${scope}:not(.board-coords-outside) .cg-wrap coords.files { height: 16px; }`,
          `${scope}:not(.board-coords-outside) .cg-wrap coords.ranks coord { background-image: linear-gradient(var(--coord-chip-bg), var(--coord-chip-bg)); background-repeat: no-repeat; background-size: 12px 13px; background-position: 2px 2px; padding: 3.5px 0 0 4.5px; }`,
          `${scope}:not(.board-coords-outside) .cg-wrap coords.files coord { background-image: linear-gradient(var(--coord-chip-bg), var(--coord-chip-bg)); background-repeat: no-repeat; background-size: 12px 13px; background-position: right 2px bottom 2px; padding: 0 4.5px 3.5px 0; }`,
          `${scope}:not(.board-coords-outside) .cg-wrap coords.ranks coord:nth-child(odd), ${scope}:not(.board-coords-outside) .cg-wrap coords.files coord:nth-child(odd), ${scope}:not(.board-coords-outside) .cg-wrap coords.ranks.black coord:nth-child(even), ${scope}:not(.board-coords-outside) .cg-wrap coords.files.black coord:nth-child(even) { --coord-chip-bg: ${dark}; color: ${light}; }`,
          `${scope}:not(.board-coords-outside) .cg-wrap coords.ranks coord:nth-child(even), ${scope}:not(.board-coords-outside) .cg-wrap coords.files coord:nth-child(even), ${scope}:not(.board-coords-outside) .cg-wrap coords.ranks.black coord:nth-child(odd), ${scope}:not(.board-coords-outside) .cg-wrap coords.files.black coord:nth-child(odd) { --coord-chip-bg: ${light}; color: ${dark}; }`
        );
      }
    }
  }

  // 2. Board frame style
  if (prefs.boardFrame === 'none') {
    rules.push(`${scope} .escaque-board-frame { box-shadow: none; }`);
  } else if (prefs.boardFrame === 'classic') {
    rules.push(
      `${scope} .escaque-board-frame { box-shadow: 0 0 0 3px color-mix(in oklab, ${dark} 72%, #111), 0 0 0 4px color-mix(in oklab, var(--md-sys-color-on-surface) 14%, transparent), 0 14px 34px -10px light-dark(rgba(0, 0, 0, 0.28), rgba(0, 0, 0, 0.52)); }`
    );
  } else if (prefs.boardFrame === 'ink') {
    rules.push(
      `${scope} .escaque-board-frame { box-shadow: 0 0 0 2.5px #0b0c0e, 4px 4px 0 light-dark(rgba(0, 0, 0, 0.22), rgba(0, 0, 0, 0.42)); }`
    );
  }

  // 3. Last-move & selection highlight palette
  if (prefs.highlightStyle === 'accent') {
    rules.push(
      `${scope} .cg-wrap square.last-move { background-color: color-mix(in oklab, var(--md-sys-color-primary) 34%, transparent); box-shadow: inset 0 0 0 1.5px color-mix(in oklab, var(--md-sys-color-primary) 65%, transparent); }`
    );
  } else if (prefs.highlightStyle === 'emerald') {
    rules.push(
      `${scope} .cg-wrap square.last-move { background-color: rgba(59, 154, 110, 0.36); box-shadow: inset 0 0 0 1.5px rgba(59, 154, 110, 0.65); }`
    );
  } else if (prefs.highlightStyle === 'rose') {
    rules.push(
      `${scope} .cg-wrap square.last-move { background-color: rgba(214, 78, 108, 0.34); box-shadow: inset 0 0 0 1.5px rgba(214, 78, 108, 0.62); }`
    );
  } else if (prefs.highlightStyle === 'ink') {
    rules.push(
      `${scope} .cg-wrap square.last-move { background-color: color-mix(in oklab, ${dark} 14%, transparent); box-shadow: inset 0 0 0 2.5px ${dark}; }`
    );
  }

  // 4. Global piece shadow & scale (using background-size so Chessground transform positioning stays 100% intact!)
  const baseScale = prefs.pieceScale || 100;
  if (baseScale !== 100) {
    rules.push(
      `${scope} .cg-wrap piece { background-size: ${baseScale}% ${baseScale}%; background-position: center center; background-repeat: no-repeat; }`
    );
  }
  if (prefs.pieceShadow !== 'theme') {
    const sh = shadowFilterFor(prefs.pieceShadow, prefs.boardTheme);
    rules.push(`${scope} .cg-wrap piece { filter: ${sh || 'none'}; }`);
  }

  // 5. Split White / Black piece sets, side tints, and all 12 individual per-piece overrides
  const needsPerSlot =
    Boolean(prefs.whitePieceSet) ||
    Boolean(prefs.blackPieceSet) ||
    prefs.whitePieceTint !== 'none' ||
    prefs.blackPieceTint !== 'none' ||
    Object.keys(prefs.pieceOverrides).length > 0;

  if (needsPerSlot) {
    for (const slot of PIECE_SLOTS) {
      const vis = resolvePieceVisual(prefs, slot);
      const decls: string[] = [];
      const hasCustomSet = vis.set !== prefs.pieceSet;
      if (hasCustomSet) {
        decls.push(`background-image: url("${vis.src}");`);
        decls.push(`image-rendering: ${vis.isPixel ? 'pixelated' : 'auto'};`);
      }
      if (vis.scalePct !== baseScale || (vis.scalePct !== 100 && hasCustomSet)) {
        decls.push(
          `background-size: ${vis.scalePct}% ${vis.scalePct}%; background-position: center center; background-repeat: no-repeat;`
        );
      }
      if (vis.filter || prefs.pieceShadow !== 'theme') {
        decls.push(`filter: ${vis.filter || 'none'};`);
      }
      if (decls.length > 0) {
        rules.push(`${scope} .cg-wrap ${SLOT_TO_SELECTOR[slot]} { ${decls.join(' ')} }`);
      }
    }
  }

  const css = rules.length === 0 ? '' : `@layer components {\n${rules.join('\n')}\n}`;
  if (appearanceCssCache.size >= MAX_APPEARANCE_CSS_CACHE) {
    const oldestKey = appearanceCssCache.keys().next().value;
    if (oldestKey !== undefined) appearanceCssCache.delete(oldestKey);
  }
  appearanceCssCache.set(key, css);
  return css;
}

export function buildBoardAppearanceCss(prefs: BoardPreferences): string {
  return buildBoardAppearanceCssWithKey(prefs, serializeAppearanceKey(prefs));
}

const STYLE_ELEMENT_ID = 'dc-board-appearance-style';
let lastAppliedKey: string | null = null;
let lastAppliedCss: string | null = null;
let cachedStyleEl: HTMLStyleElement | null = null;

export function applyBoardAppearanceCss(prefs: BoardPreferences): void {
  if (typeof document === 'undefined') return;
  const key = serializeAppearanceKey(prefs);

  // O(1) fast path: skip rebuild & DOM mutation when serialized prefs hash matches live <style>
  if (key === lastAppliedKey) {
    if (!lastAppliedCss) {
      if (cachedStyleEl?.isConnected && cachedStyleEl.firstChild !== null) {
        cachedStyleEl.textContent = '';
      }
      return;
    }
    if (cachedStyleEl?.isConnected && cachedStyleEl.firstChild !== null) {
      return;
    }
  }

  const css = buildBoardAppearanceCssWithKey(prefs, key);
  lastAppliedKey = key;

  let el = cachedStyleEl?.isConnected
    ? cachedStyleEl
    : (document.getElementById(STYLE_ELEMENT_ID) as HTMLStyleElement | null);

  if (css === lastAppliedCss) {
    if (!css) {
      if (el && el.firstChild !== null) el.textContent = '';
      cachedStyleEl = el;
      return;
    }
    if (el && el.firstChild?.nodeValue === css) {
      cachedStyleEl = el;
      return;
    }
  }
  lastAppliedCss = css;

  if (!css) {
    if (el && el.firstChild !== null) el.textContent = '';
    cachedStyleEl = el;
    return;
  }

  if (!el) {
    el = document.createElement('style');
    el.id = STYLE_ELEMENT_ID;
    document.head.appendChild(el);
  }
  if (el.firstChild?.nodeValue !== css) {
    el.textContent = css;
  }
  cachedStyleEl = el;
}

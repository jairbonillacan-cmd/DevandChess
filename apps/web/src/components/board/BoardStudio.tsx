import {
  type BoardAnimMs,
  type BoardCoords,
  type BoardFrame,
  type BoardHighlightStyle,
  type BoardRadius,
  type BoardTexture,
  PIECE_SCALE_MAX,
  PIECE_SCALE_MIN,
  PIECE_SLOT_SCALE_MAX,
  PIECE_SLOT_SCALE_MIN,
  type PieceOverridesMap,
  type PieceSet,
  type PieceShadow,
  type PieceSlot,
  type PieceSlotOverride,
  type PieceTint,
  type SoundPack,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import { ArrowLeftRight, Check, Copy, FlipVertical2, RotateCcw, Volume2 } from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, Show, untrack } from 'solid-js';
import {
  applyBoardAppearanceCss,
  BLACK_TINT_OPTIONS,
  BOARD_COLOR_HARMONIES,
  buildBoardTextureTile,
  countPieceCustomizations,
  getPieceTintMeta,
  hasCustomBoardTuning,
  type ResolvedPieceVisual,
  resolveBoardColors,
  resolvePieceVisual,
  WHITE_TINT_OPTIONS,
} from '../../lib/boardAppearanceCss';
import {
  BOARD_THEME_CATALOG,
  type BoardThemeCategory,
  CURATED_PRESETS,
  getBoardThemeLabel,
  getBoardThemeMeta,
  PIECE_SET_CATALOG,
  pieceSvgUrl,
  type StyleGroup,
} from '../../lib/boardPrefs';
import { lang, tr } from '../../lib/i18n';
import { configureChessAudio, playChessSound, previewChessAudio, prewarmSoundPack } from '../../lib/sound';
import {
  applyCuratedPreset,
  boardPrefs,
  devandTheme,
  resetBoardPrefs,
  resolvedScheme,
  showToast,
  updateBoardPrefs,
} from '../../store/appStore';
import {
  DuBadge,
  DuHoldButton,
  DuIconSwapButton,
  DuMagneticSlider,
  DuPrettyChoice,
  DuPrettySelect,
  DuPrettyTabs,
  type DuSelectOption,
  DuSwitch,
  DuTooltip,
} from '../devand/DevandPrimitives';
import { type BoardArrow, ChessboardSolid } from './ChessboardSolid';

export interface BoardStudioProps {
  compact?: boolean;
}

const PREVIEW_FEN = 'r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P1B2/2PBPN2/PP1N1PPP/R2QK2R w KQ - 4 8';
const PREVIEW_ARROWS: BoardArrow[] = [{ from: 'f3', to: 'e5', brush: 'green' }];

const WHITE_SLOTS: readonly PieceSlot[] = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP'];
const BLACK_SLOTS: readonly PieceSlot[] = ['bK', 'bQ', 'bR', 'bB', 'bN', 'bP'];
const ALL_SLOTS: readonly PieceSlot[] = [...WHITE_SLOTS, ...BLACK_SLOTS];
const GLOBAL_SCALE_SNAPS = [80, 90, 100, 110] as const;
const SLOT_SCALE_SNAPS = [85, 100, 115] as const;

type PieceTypeCode = 'K' | 'Q' | 'R' | 'B' | 'N' | 'P';
const PIECE_TYPES: ReadonlyArray<{ code: PieceTypeCode; labelEn: string; labelEs: string }> = [
  { code: 'K', labelEn: 'King', labelEs: 'Rey' },
  { code: 'Q', labelEn: 'Queen', labelEs: 'Dama' },
  { code: 'R', labelEn: 'Rook', labelEs: 'Torre' },
  { code: 'B', labelEn: 'Bishop', labelEs: 'Alfil' },
  { code: 'N', labelEn: 'Knight', labelEs: 'Caballo' },
  { code: 'P', labelEn: 'Pawn', labelEs: 'Peón' },
];

const PIECE_SET_LABEL_MAP: Record<PieceSet, string> = Object.fromEntries(
  PIECE_SET_CATALOG.map((item) => [item.id, item.label])
) as Record<PieceSet, string>;

const SLOT_LABELS: Record<PieceSlot, { en: string; es: string }> = {
  wK: { en: 'White King', es: 'Rey blanco' },
  wQ: { en: 'White Queen', es: 'Dama blanca' },
  wR: { en: 'White Rook', es: 'Torre blanca' },
  wB: { en: 'White Bishop', es: 'Alfil blanco' },
  wN: { en: 'White Knight', es: 'Caballo blanco' },
  wP: { en: 'White Pawn', es: 'Peón blanco' },
  bK: { en: 'Black King', es: 'Rey negro' },
  bQ: { en: 'Black Queen', es: 'Dama negra' },
  bR: { en: 'Black Rook', es: 'Torre negra' },
  bB: { en: 'Black Bishop', es: 'Alfil negro' },
  bN: { en: 'Black Knight', es: 'Caballo negro' },
  bP: { en: 'Black Pawn', es: 'Peón negro' },
};

const QUICK_OVERRIDE_SETS: readonly PieceSet[] = ['inkbit', 'bauhaus', 'pixel', 'riohacha', 'cburnett'];

const PIECE_SET_TAGS: Record<PieceSet, { en: string; es: string }> = {
  inkbit: { en: 'Dither Ink', es: 'Tinta Dither' },
  pixel: { en: '8-Bit Retro', es: 'Retro 8-Bit' },
  bauhaus: { en: '1923 Modern', es: 'Bauhaus' },
  icpieces: { en: 'Book Print', es: 'Libro' },
  riohacha: { en: 'Hand-Inked', es: 'Ilustrado' },
  spatial: { en: 'Faceted', es: 'Facetado' },
  cburnett: { en: 'Tournament', es: 'Torneo' },
  cardinal: { en: 'Modern', es: 'Moderno' },
  merida: { en: 'Editorial', es: 'Editorial' },
  fresca: { en: 'Balanced', es: 'Equilibrado' },
  maestro: { en: 'Sculpted', es: 'Esculpido' },
  tatiana: { en: 'Classical', es: 'Clásico' },
  staunty: { en: '3D Relief', es: 'Relieve 3D' },
  alpha: { en: 'Contrast', es: 'Contraste' },
  california: { en: 'Club', es: 'Club' },
  neo: { en: 'Minimal', es: 'Minimal' },
  governor: { en: 'Bold', es: 'Sólido' },
  dubrovny: { en: 'Vintage', es: 'Vintage' },
  kosal: { en: 'Flat', es: 'Plano' },
  companion: { en: 'Rounded', es: 'Suave' },
};

const PRESET_SHORT: Record<string, { en: string; es: string; tagEn: string; tagEs: string }> = {
  'stardust-1bit': { en: 'Stardust 1-Bit', es: 'Stardust 1-Bit', tagEn: 'Dither', tagEs: 'Dither' },
  'pocket-1989': { en: 'Pocket 1989', es: 'Pocket 1989', tagEn: 'Pixel', tagEs: 'Pixel' },
  'print-grain': { en: 'Print Grain', es: 'Grano', tagEn: 'Stipple', tagEs: 'Grano' },
  'rose-press': { en: 'Rose Press', es: 'Rosa Press', tagEn: 'Dither', tagEs: 'Dither' },
  'cyan-blueprint': { en: 'Blueprint', es: 'Blueprint', tagEn: 'Bauhaus', tagEs: 'Bauhaus' },
  'monograph-1925': { en: '1925 Book', es: 'Libro 1925', tagEn: 'Engraved', tagEs: 'Grabado' },
  'nordic-ice': { en: 'Nordic Ice', es: 'Hielo Azul', tagEn: 'Dark', tagEs: 'Oscuro' },
  'tournament-classic': { en: 'Tournament', es: 'Torneo', tagEn: 'Dark', tagEs: 'Oscuro' },
  'warm-walnut': { en: 'Warm Walnut', es: 'Nogal', tagEn: 'Light', tagEs: 'Claro' },
  'midnight-studio': { en: 'Midnight', es: 'Nocturno', tagEn: 'Dark', tagEs: 'Oscuro' },
  'editorial-linen': { en: 'Linen', es: 'Lino', tagEn: 'Light', tagEs: 'Claro' },
  'royal-indigo': { en: 'Royal Indigo', es: 'Índigo', tagEn: 'Dark', tagEs: 'Oscuro' },
};

const TEXTURE_CHOICES: ReadonlyArray<{ id: BoardTexture; labelEn: string; labelEs: string }> = [
  { id: 'theme', labelEn: 'Theme', labelEs: 'Tema' },
  { id: 'flat', labelEn: 'Flat', labelEs: 'Plano' },
  { id: 'dither', labelEn: '1-Bit', labelEs: '1-Bit' },
  { id: 'grain', labelEn: 'Grain', labelEs: 'Grano' },
  { id: 'hatch', labelEn: 'Engraved', labelEs: 'Grabado' },
  { id: 'blueprint', labelEn: 'Grid', labelEs: 'Retícula' },
  { id: 'linen', labelEn: 'Linen', labelEs: 'Lino' },
  { id: 'wood', labelEn: 'Wood', labelEs: 'Madera' },
];

const FRAME_CHOICES: ReadonlyArray<{ id: BoardFrame; labelEn: string; labelEs: string }> = [
  { id: 'subtle', labelEn: 'Hairline', labelEs: 'Sutil' },
  { id: 'none', labelEn: 'None', labelEs: 'Ninguno' },
  { id: 'classic', labelEn: 'Classic', labelEs: 'Clásico' },
  { id: 'ink', labelEn: 'Ink', labelEs: 'Tinta' },
];

const HIGHLIGHT_CHOICES: ReadonlyArray<{
  id: BoardHighlightStyle;
  labelEn: string;
  labelEs: string;
  swatch: string;
}> = [
  { id: 'amber', labelEn: 'Amber', labelEs: 'Ámbar', swatch: '#f6ce46' },
  { id: 'accent', labelEn: 'Theme', labelEs: 'Tema', swatch: 'var(--md-sys-color-primary)' },
  { id: 'emerald', labelEn: 'Emerald', labelEs: 'Verde', swatch: '#3b9a6e' },
  { id: 'rose', labelEn: 'Rose', labelEs: 'Rosa', swatch: '#d64e6c' },
  { id: 'ink', labelEn: 'Ink', labelEs: 'Marco', swatch: '#1c1e22' },
];

const SHADOW_CHOICES: ReadonlyArray<{ id: PieceShadow; labelEn: string; labelEs: string }> = [
  { id: 'theme', labelEn: 'Auto', labelEs: 'Auto' },
  { id: 'none', labelEn: 'Flat', labelEs: 'Sin sombra' },
  { id: 'soft', labelEn: 'Soft', labelEs: 'Suave' },
  { id: 'crisp', labelEn: '1-Bit', labelEs: 'Dura' },
  { id: 'elevated', labelEn: 'Deep', labelEs: 'Elevada' },
];

/** Crisp high-contrast active ring calibrated for all 19 Light & Dark devand-ui themes. */
const SWATCH_ACTIVE_STYLE = {
  'border-color': 'var(--md-sys-color-primary)',
  'box-shadow':
    '0 0 0 1.5px var(--md-sys-color-primary) inset, 0 2px 10px -3px color-mix(in oklab, var(--md-sys-color-primary) 34%, transparent)',
} as const;

/** Dual-moat active ring for checkerboard piece cells so selection pops over both light and dark squares. */
const PIECE_CELL_ACTIVE_STYLE = {
  'border-color': 'var(--md-sys-color-primary)',
  'box-shadow':
    '0 0 0 2px var(--md-sys-color-surface-container-low), 0 0 0 3.5px var(--md-sys-color-primary)',
} as const;

export function BoardStudio(props: BoardStudioProps) {
  const [previewFen, setPreviewFen] = createSignal(PREVIEW_FEN);
  const [previewLast, setPreviewLast] = createSignal<[string, string] | null>(['c7', 'c5']);
  const [previewOrient, setPreviewOrient] = createSignal<'white' | 'black'>('white');
  const [presetGroup, setPresetGroup] = createSignal<StyleGroup>('original');
  const [studioTab, setStudioTab] = createSignal<'boards' | 'board-tune' | 'pieces' | 'piece-tune'>('boards');
  const [pieceFilter, setPieceFilter] = createSignal<'all' | StyleGroup>('all');
  const [pieceTarget, setPieceTarget] = createSignal<'both' | 'white' | 'black'>('both');
  const [boardCategory, setBoardCategory] = createSignal<'all' | BoardThemeCategory>('all');
  const [overrideScope, setOverrideScope] = createSignal<'slot' | 'type'>('slot');
  const [selectedSlot, setSelectedSlot] = createSignal<PieceSlot>('wQ');
  const [selectedType, setSelectedType] = createSignal<PieceTypeCode>('Q');

  let slotRackEl: HTMLFieldSetElement | undefined;
  let typeRackEl: HTMLFieldSetElement | undefined;

  const soundPackOptions = createMemo<ReadonlyArray<{ id: SoundPack; label: string }>>(() => [
    { id: 'wood', label: tr('Wood', 'Madera') },
    { id: 'marble', label: tr('Marble', 'Mármol') },
    { id: 'soft', label: tr('Soft', 'Suave') },
  ]);

  // Keep live preview board appearance CSS synchronously applied on every tweak (zero microtask frame lag)
  createEffect(() => {
    applyBoardAppearanceCss(boardPrefs());
  });

  const coordsOptions = createMemo<ReadonlyArray<{ id: BoardCoords; label: string }>>(() => [
    { id: 'corners', label: tr('Corners', 'Esquinas') },
    { id: 'outside', label: tr('Outside', 'Exterior') },
    { id: 'hidden', label: tr('Hidden', 'Ocultas') },
  ]);

  const animOptions = createMemo<ReadonlyArray<{ id: string; label: string }>>(() => [
    { id: '0', label: tr('Off', 'No') },
    { id: '100', label: tr('Fast', 'Rápida') },
    { id: '180', label: tr('Smooth', 'Suave') },
    { id: '280', label: tr('Calm', 'Lenta') },
  ]);

  const radiusOptions = createMemo<ReadonlyArray<{ id: BoardRadius; label: string }>>(() => [
    { id: 'sharp', label: tr('Sharp', 'Recto') },
    { id: 'soft', label: tr('Soft', 'Suave') },
    { id: 'rounded', label: tr('Rounded', 'Redondo') },
  ]);

  const categoryFilters = createMemo<ReadonlyArray<{ id: 'all' | BoardThemeCategory; label: string }>>(() => [
    { id: 'all', label: tr('All', 'Todos') },
    { id: 'artisan', label: tr('Original', 'Originales') },
    { id: 'classic', label: tr('Classic', 'Clásico') },
    { id: 'wood', label: tr('Wood', 'Madera') },
    { id: 'modern', label: tr('Modern', 'Moderno') },
    { id: 'soft', label: tr('Soft', 'Suave') },
  ]);

  const pieceFilters = createMemo<ReadonlyArray<{ id: 'all' | StyleGroup; label: string }>>(() => [
    { id: 'all', label: tr('All (20)', 'Todos (20)') },
    { id: 'original', label: tr('Original (6)', 'Originales (6)') },
    { id: 'classic', label: tr('Classic (14)', 'Clásicos (14)') },
  ]);

  const pieceTargetOptions = createMemo<ReadonlyArray<{ id: 'both' | 'white' | 'black'; label: string }>>(
    () => [
      { id: 'both', label: tr('Both', 'Ambas') },
      { id: 'white', label: tr('White', 'Blancas') },
      { id: 'black', label: tr('Black', 'Negras') },
    ]
  );

  const frameOptions = createMemo<ReadonlyArray<{ id: BoardFrame; label: string }>>(() =>
    FRAME_CHOICES.map((fr) => ({ id: fr.id, label: lang() === 'es' ? fr.labelEs : fr.labelEn }))
  );

  const shadowOptions = createMemo<ReadonlyArray<{ id: PieceShadow; label: string }>>(() =>
    SHADOW_CHOICES.map((sh) => ({ id: sh.id, label: lang() === 'es' ? sh.labelEs : sh.labelEn }))
  );

  const overrideScopeOptions = createMemo<ReadonlyArray<{ id: 'slot' | 'type'; label: string }>>(() => [
    { id: 'slot', label: tr('12 Individual', '12 Individuales') },
    { id: 'type', label: tr('6 Types (W+B)', '6 Tipos (B+N)') },
  ]);

  const presetGroupOptions = createMemo<ReadonlyArray<{ id: StyleGroup; label: string }>>(() => [
    { id: 'original', label: tr('Original', 'Originales') },
    { id: 'classic', label: tr('Classic', 'Clásicos') },
  ]);

  const visiblePresets = createMemo(() => CURATED_PRESETS.filter((p) => p.group === presetGroup()));

  const visiblePieces = createMemo(() => {
    const f = pieceFilter();
    if (f === 'all') return PIECE_SET_CATALOG;
    return PIECE_SET_CATALOG.filter((p) => p.group === f);
  });

  const visibleBoards = createMemo(() => {
    const cat = boardCategory();
    if (cat === 'all') return BOARD_THEME_CATALOG;
    return BOARD_THEME_CATALOG.filter((b) => b.category === cat);
  });

  const activeBoardMeta = createMemo(() => getBoardThemeMeta(boardPrefs().boardTheme));
  const activeBoardColors = createMemo(() => resolveBoardColors(boardPrefs()), undefined, {
    equals: (a, b) => a.light === b.light && a.dark === b.dark,
  });
  const activePieceMeta = createMemo(
    () => PIECE_SET_CATALOG.find((p) => p.id === boardPrefs().pieceSet) ?? PIECE_SET_CATALOG[0]
  );
  const boardCustomized = createMemo(() => hasCustomBoardTuning(boardPrefs()));
  const pieceCustomCount = createMemo(() => countPieceCustomizations(boardPrefs()));
  const slotOverrideCount = createMemo(() => Object.keys(boardPrefs().pieceOverrides).length);

  // TDZ guard: keep `setLabel` declared ABOVE `livePreviewSummary` and all option memos
  const setLabel = (id: PieceSet) => PIECE_SET_LABEL_MAP[id] ?? id;
  const pieceTag = (id: PieceSet) => {
    const entry = PIECE_SET_TAGS[id];
    return lang() === 'es' ? entry.es : entry.en;
  };
  const tintLabel = (tint: PieceTint) => {
    const meta = getPieceTintMeta(tint);
    return lang() === 'es' ? meta.labelEs : meta.labelEn;
  };

  const pieceOverrideSelectOptions = createMemo<readonly DuSelectOption<string>[]>(() => [
    {
      value: '',
      label: tr('Inherit side default set', 'Usar set por defecto del bando'),
      meta: tr('Matches global/side piece set', 'Sigue el set global o de bando'),
    },
    ...PIECE_SET_CATALOG.map((set) => ({
      value: set.id,
      label: set.label,
      meta: pieceTag(set.id),
      badge: set.group === 'original' ? tr('Original', 'Original') : undefined,
    })),
  ]);

  const workshopTabOptions = createMemo(() => [
    { id: 'boards' as const, label: tr('Boards (28)', 'Tableros (28)') },
    {
      id: 'board-tune' as const,
      label: tr('Board Studio', 'Ajustar tablero'),
      badge: boardCustomized() ? '•' : undefined,
    },
    { id: 'pieces' as const, label: tr('Piece Sets (20)', 'Piezas (20)') },
    {
      id: 'piece-tune' as const,
      label: tr('Piece Studio', 'Piezas a medida'),
      badge: pieceCustomCount() > 0 ? pieceCustomCount() : undefined,
    },
  ]);

  const livePreviewSummary = createMemo(() => {
    const prefs = boardPrefs();
    const pieceSummary =
      prefs.whitePieceSet || prefs.blackPieceSet
        ? `${setLabel(prefs.whitePieceSet ?? prefs.pieceSet)} / ${setLabel(prefs.blackPieceSet ?? prefs.pieceSet)}`
        : activePieceMeta().label;
    const texChoice = TEXTURE_CHOICES.find((t) => t.id === prefs.boardTexture);
    const boardSummary =
      prefs.customLightSquare || prefs.customDarkSquare
        ? texChoice && prefs.boardTexture !== 'theme'
          ? `${tr('Custom', 'A medida')} ${lang() === 'es' ? texChoice.labelEs : texChoice.labelEn}`
          : tr('Custom Board', 'Tablero a medida')
        : getBoardThemeLabel(activeBoardMeta());
    return `${pieceSummary} · ${boardSummary}`;
  });

  // Memoize surface texture SVG preview tiles once per square color pair (only while Board Studio tab is open)
  const texturePreviewMap = createMemo<
    Partial<Record<BoardTexture, { backgroundImage: string; pixelated: boolean }>>
  >(() => {
    if (studioTab() !== 'board-tune') return {};
    const { light, dark } = activeBoardColors();
    const map: Partial<Record<BoardTexture, { backgroundImage: string; pixelated: boolean }>> = {};
    for (const tex of TEXTURE_CHOICES) {
      if (tex.id === 'theme') continue;
      const tile = buildBoardTextureTile(tex.id, light, dark);
      if (tile) map[tex.id] = tile;
    }
    return map;
  });

  // Track only piece-visual-relevant preferences so unrelated toggles (sound, coords, anim, colors) skip rack recalcs
  const pieceVisualSlice = createMemo(
    () => {
      const p = boardPrefs();
      return {
        pieceSet: p.pieceSet,
        whitePieceSet: p.whitePieceSet,
        blackPieceSet: p.blackPieceSet,
        whitePieceTint: p.whitePieceTint,
        blackPieceTint: p.blackPieceTint,
        pieceShadow: p.pieceShadow,
        boardTheme: p.boardTheme,
        pieceScale: p.pieceScale,
        pieceOverrides: p.pieceOverrides,
      };
    },
    undefined,
    {
      equals: (a, b) =>
        a.pieceSet === b.pieceSet &&
        a.whitePieceSet === b.whitePieceSet &&
        a.blackPieceSet === b.blackPieceSet &&
        a.whitePieceTint === b.whitePieceTint &&
        a.blackPieceTint === b.blackPieceTint &&
        a.pieceShadow === b.pieceShadow &&
        a.boardTheme === b.boardTheme &&
        a.pieceScale === b.pieceScale &&
        a.pieceOverrides === b.pieceOverrides,
    }
  );

  // Resolve all 12 piece visuals once per piece-slice change (only while Piece Studio tab is open)
  const slotVisuals = createMemo<Record<PieceSlot, ResolvedPieceVisual> | null>(() => {
    if (studioTab() !== 'piece-tune') return null;
    pieceVisualSlice();
    const prefs = untrack(boardPrefs);
    const out = {} as Record<PieceSlot, ResolvedPieceVisual>;
    for (const slot of ALL_SLOTS) {
      out[slot] = resolvePieceVisual(prefs, slot);
    }
    return out;
  });

  const handlePreviewMove = (from: string, to: string, promo?: string) => {
    const chess = new Chess(previewFen());
    const mv = chess.move({ from, to, promotion: promo ?? 'q' });
    if (!mv) return;
    setPreviewFen(chess.fen());
    setPreviewLast([mv.from, mv.to]);
    playChessSound(
      chess.inCheck() ? 'check' : mv.captured ? 'capture' : mv.san.startsWith('O-O') ? 'castle' : 'move',
      boardPrefs().soundEnabled
    );
  };

  const handleSquareColorInput = (key: 'customLightSquare' | 'customDarkSquare', value: string) => {
    const normalized = value.toLowerCase();
    if (boardPrefs()[key] === normalized) return;
    void updateBoardPrefs({ [key]: normalized });
  };

  const applyPieceSetForTarget = (id: PieceSet) => {
    const target = pieceTarget();
    if (target === 'both') {
      void updateBoardPrefs({ pieceSet: id, whitePieceSet: null, blackPieceSet: null });
    } else if (target === 'white') {
      void updateBoardPrefs({ whitePieceSet: id });
    } else {
      void updateBoardPrefs({ blackPieceSet: id });
    }
  };

  const isPieceSetSelectedForTarget = (id: PieceSet): boolean => {
    const prefs = boardPrefs();
    const target = pieceTarget();
    if (target === 'white') return (prefs.whitePieceSet ?? prefs.pieceSet) === id;
    if (target === 'black') return (prefs.blackPieceSet ?? prefs.pieceSet) === id;
    return !prefs.whitePieceSet && !prefs.blackPieceSet && prefs.pieceSet === id;
  };

  const targetSlotsForEditor = createMemo<PieceSlot[]>(() => {
    if (overrideScope() === 'slot') return [selectedSlot()];
    const code = selectedType();
    return [`w${code}` as PieceSlot, `b${code}` as PieceSlot];
  });

  const primaryEditSlot = createMemo<PieceSlot>(() => targetSlotsForEditor()[0]);
  const primaryOverride = createMemo<PieceSlotOverride>(
    () => boardPrefs().pieceOverrides[primaryEditSlot()] ?? {}
  );
  const primaryVisual = createMemo<ResolvedPieceVisual>(
    () => slotVisuals()?.[primaryEditSlot()] ?? resolvePieceVisual(boardPrefs(), primaryEditSlot())
  );

  const handleSlotRackKeyDown = (e: KeyboardEvent, slot: PieceSlot) => {
    const idx = ALL_SLOTS.indexOf(slot);
    if (idx < 0) return;
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % ALL_SLOTS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + ALL_SLOTS.length) % ALL_SLOTS.length;
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') nextIdx = (idx + 6) % ALL_SLOTS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = ALL_SLOTS.length - 1;
    if (nextIdx < 0) return;

    e.preventDefault();
    const nextSlot = ALL_SLOTS[nextIdx];
    setSelectedSlot(nextSlot);
    slotRackEl
      ?.querySelector<HTMLButtonElement>(`button[data-slot="${nextSlot}"]`)
      ?.focus({ preventScroll: true });
  };

  const handleTypeRackKeyDown = (e: KeyboardEvent, code: PieceTypeCode) => {
    const idx = PIECE_TYPES.findIndex((t) => t.code === code);
    if (idx < 0) return;
    let nextIdx = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (idx + 1) % PIECE_TYPES.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp')
      nextIdx = (idx - 1 + PIECE_TYPES.length) % PIECE_TYPES.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = PIECE_TYPES.length - 1;
    if (nextIdx < 0) return;

    e.preventDefault();
    const nextCode = PIECE_TYPES[nextIdx].code;
    setSelectedType(nextCode);
    typeRackEl
      ?.querySelector<HTMLButtonElement>(`button[data-piece-type="${nextCode}"]`)
      ?.focus({ preventScroll: true });
  };

  const patchTargetOverrides = (patch: Partial<{ set: PieceSet | null; tint: PieceTint; scale: number }>) => {
    const nextMap: PieceOverridesMap = { ...boardPrefs().pieceOverrides };
    for (const slot of targetSlotsForEditor()) {
      const cur: PieceSlotOverride = { ...(nextMap[slot] ?? {}) };
      if (patch.set !== undefined) {
        if (patch.set === null) delete cur.set;
        else cur.set = patch.set;
      }
      if (patch.tint !== undefined) {
        if (patch.tint === 'none') delete cur.tint;
        else cur.tint = patch.tint;
      }
      if (patch.scale !== undefined) {
        if (patch.scale === 100) delete cur.scale;
        else cur.scale = patch.scale;
      }
      if (cur.set || cur.tint || cur.scale) {
        nextMap[slot] = cur;
      } else {
        delete nextMap[slot];
      }
    }
    void updateBoardPrefs({ pieceOverrides: nextMap });
  };

  const clearTargetOverrides = () => {
    const nextMap: PieceOverridesMap = { ...boardPrefs().pieceOverrides };
    for (const slot of targetSlotsForEditor()) {
      delete nextMap[slot];
    }
    void updateBoardPrefs({ pieceOverrides: nextMap });
  };

  const mirrorSlotToOpponent = () => {
    if (overrideScope() !== 'slot') return;
    const src = selectedSlot();
    const dst = `${src[0] === 'w' ? 'b' : 'w'}${src[1]}` as PieceSlot;
    const srcOv = boardPrefs().pieceOverrides[src];
    const nextMap: PieceOverridesMap = { ...boardPrefs().pieceOverrides };
    if (srcOv && (srcOv.set || srcOv.scale)) {
      const mirrored: PieceSlotOverride = { ...(nextMap[dst] ?? {}) };
      if (srcOv.set) mirrored.set = srcOv.set;
      if (srcOv.scale) mirrored.scale = srcOv.scale;
      nextMap[dst] = mirrored;
      void updateBoardPrefs({ pieceOverrides: nextMap });
      showToast(
        tr(`Mirrored style to ${SLOT_LABELS[dst].en}.`, `Estilo copiado a ${SLOT_LABELS[dst].es}.`),
        'info',
        { duration: 1600 }
      );
    }
  };

  const activeTintPaletteForSlot = createMemo(() => {
    if (overrideScope() === 'type') return WHITE_TINT_OPTIONS;
    return selectedSlot()[0] === 'w' ? WHITE_TINT_OPTIONS : BLACK_TINT_OPTIONS;
  });

  const selectedEditorTitle = createMemo(() => {
    if (overrideScope() === 'slot') {
      const entry = SLOT_LABELS[selectedSlot()];
      return lang() === 'es' ? entry.es : entry.en;
    }
    const meta = PIECE_TYPES.find((t) => t.code === selectedType()) ?? PIECE_TYPES[1];
    return lang() === 'es' ? `${meta.labelEs} (Blancas y Negras)` : `${meta.labelEn}s (White & Black)`;
  });

  return (
    <div class="space-y-3">
      {/* ==================== SINGLE-ROW 6-COLUMN INSTANT LOOK PRESETS ==================== */}
      <section class="content-box surface-container-low gap-6" style={{ padding: '10px 12px' }}>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2.5">
            <h3 class="title-small on-surface-text" style={{ margin: 0 }}>
              {tr('Instant Look Presets', 'Estilos en un clic')}
            </h3>
            <DuPrettyChoice
              compact
              ariaLabel={tr('Preset collection', 'Colección de presets')}
              value={presetGroup()}
              onChange={setPresetGroup}
              options={presetGroupOptions()}
            />
          </div>
          <Show when={boardCustomized() || pieceCustomCount() > 0}>
            <DuBadge tone="primary" size="xs" dot>
              {tr('Custom setup active', 'Diseño personalizado activo')}
            </DuBadge>
          </Show>
        </div>

        <div
          class={
            props.compact
              ? 'grid grid-cols-2 gap-2 sm:grid-cols-3'
              : 'grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6'
          }
        >
          <For each={visiblePresets()}>
            {(preset) => {
              const isActive = () =>
                !boardCustomized() &&
                pieceCustomCount() === 0 &&
                boardPrefs().boardTheme === preset.boardTheme &&
                boardPrefs().pieceSet === preset.pieceSet &&
                devandTheme() === preset.devandTheme &&
                resolvedScheme() === preset.scheme;
              const shortMeta = PRESET_SHORT[preset.id];
              const label = () =>
                shortMeta
                  ? lang() === 'es'
                    ? shortMeta.es
                    : shortMeta.en
                  : lang() === 'es'
                    ? preset.labelEs
                    : preset.labelEn;
              const sub = () =>
                shortMeta ? (lang() === 'es' ? shortMeta.tagEs : shortMeta.tagEn) : preset.scheme;
              return (
                <button
                  type="button"
                  data-active={isActive() ? 'true' : 'false'}
                  aria-pressed={isActive() ? 'true' : 'false'}
                  onClick={() => void applyCuratedPreset(preset)}
                  class="dc-preset-tile"
                  style={{
                    padding: '7px 8px',
                    ...(isActive() ? SWATCH_ACTIVE_STYLE : undefined),
                  }}
                  title={lang() === 'es' ? preset.noteEs : preset.noteEn}
                >
                  <div
                    class={`dc-board-swatch board-theme-${preset.boardTheme} relative h-8 w-8 shrink-0 overflow-hidden rounded-[7px] shadow-xs`}
                  >
                    <img
                      src={pieceSvgUrl(preset.pieceSet, 'wN')}
                      alt=""
                      width="14"
                      height="14"
                      decoding="async"
                      draggable={false}
                      class="pointer-events-none absolute top-0.5 left-0.5 h-3.5 w-3.5 object-contain"
                    />
                    <img
                      src={pieceSvgUrl(preset.pieceSet, 'bK')}
                      alt=""
                      width="14"
                      height="14"
                      decoding="async"
                      draggable={false}
                      class="pointer-events-none absolute right-0.5 bottom-0.5 h-3.5 w-3.5 object-contain"
                    />
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center justify-between gap-1">
                      <span class="label-medium on-surface-text leading-tight truncate">{label()}</span>
                      <Show when={isActive()}>
                        <span
                          class="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full"
                          style={{
                            background: 'var(--md-sys-color-primary)',
                            color: 'var(--md-sys-color-on-primary)',
                          }}
                          aria-hidden="true"
                        >
                          <Check class="h-2.5 w-2.5" stroke-width={3} />
                        </span>
                      </Show>
                    </div>
                    <div class="body-small outline-text leading-tight mt-0.5">{sub()}</div>
                  </div>
                </button>
              );
            }}
          </For>
        </div>
      </section>

      {/* ==================== BALANCED TWO-COLUMN CUSTOMIZATION STUDIO ==================== */}
      <div class={props.compact ? 'space-y-3' : 'grid grid-cols-1 items-start gap-3 lg:grid-cols-12'}>
        {/* Left: Sticky Live Interactive Preview + Compact Board Feel */}
        <div
          class={
            props.compact
              ? 'grid grid-cols-1 items-start gap-2.5 md:grid-cols-2'
              : 'space-y-2.5 lg:col-span-5 lg:sticky lg:top-[52px]'
          }
        >
          <div
            class="content-box surface-container-low gap-6 items-center"
            style={{ padding: props.compact ? '9px 10px' : '11px 12px' }}
          >
            <div class="flex w-full items-center justify-between gap-2">
              <div class="min-w-0 flex items-center gap-2">
                <div class="title-small on-surface-text whitespace-nowrap shrink-0">
                  {tr('Live Preview', 'Vista previa')}
                </div>
                <span class="body-small outline-text truncate" title={livePreviewSummary()}>
                  {livePreviewSummary()}
                </span>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <DuTooltip text={tr('Flip preview board', 'Voltear tablero de vista previa')}>
                  {(hintId) => (
                    <button
                      type="button"
                      {...({ interestfor: hintId } as Record<string, string>)}
                      onClick={() => setPreviewOrient((o) => (o === 'white' ? 'black' : 'white'))}
                      class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon"
                      aria-label={tr('Flip preview board', 'Voltear tablero de vista previa')}
                    >
                      <FlipVertical2 class="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </DuTooltip>
                <DuTooltip text={tr('Reset preview position', 'Restaurar posición de prueba')}>
                  {(hintId) => (
                    <button
                      type="button"
                      {...({ interestfor: hintId } as Record<string, string>)}
                      onClick={() => {
                        setPreviewFen(PREVIEW_FEN);
                        setPreviewLast(['c7', 'c5']);
                      }}
                      class="dc-tool-btn dc-tool-btn--compact shrink-0"
                    >
                      <RotateCcw class="h-3 w-3" aria-hidden="true" />
                      <span>{tr('Reset', 'Restaurar')}</span>
                    </button>
                  )}
                </DuTooltip>
              </div>
            </div>

            <ChessboardSolid
              fen={previewFen()}
              orientation={previewOrient()}
              lastMove={previewLast()}
              arrows={PREVIEW_ARROWS}
              onMove={handlePreviewMove}
              maxWidth={props.compact ? 188 : 256}
            />
          </div>

          <div
            class="content-box surface-container-low gap-6"
            style={{ padding: props.compact ? '9px 10px' : '11px 12px' }}
          >
            <div class="flex items-center justify-between gap-2">
              <div class="title-small on-surface-text">{tr('Board Feel', 'Comportamiento')}</div>
              <button
                type="button"
                onClick={() => {
                  const p = boardPrefs();
                  previewChessAudio({
                    pack: p.soundPack,
                    voiceAnnouncer: p.voiceAnnouncer,
                    volume: p.soundVolume,
                  });
                }}
                class="dc-tool-btn dc-tool-btn--compact"
              >
                <Volume2 class="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tr('Test audio', 'Probar sonido')}</span>
              </button>
            </div>

            <div class="space-y-1.5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="body-small on-surface-variant-text">{tr('Coordinates', 'Coordenadas')}</span>
                <DuPrettyChoice
                  compact
                  ariaLabel={tr('Coordinate placement', 'Ubicación de coordenadas')}
                  value={boardPrefs().boardCoords}
                  onChange={(val) => void updateBoardPrefs({ boardCoords: val })}
                  options={coordsOptions()}
                />
              </div>

              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="body-small on-surface-variant-text">{tr('Move speed', 'Velocidad')}</span>
                <DuPrettyChoice
                  compact
                  ariaLabel={tr('Piece animation speed', 'Velocidad de animación de piezas')}
                  value={String(boardPrefs().boardAnimMs)}
                  onChange={(val) => void updateBoardPrefs({ boardAnimMs: Number(val) as BoardAnimMs })}
                  options={animOptions()}
                />
              </div>

              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="body-small on-surface-variant-text">{tr('Corners', 'Esquinas')}</span>
                <DuPrettyChoice
                  compact
                  ariaLabel={tr('Board frame corners', 'Radio del marco del tablero')}
                  value={boardPrefs().boardRadius}
                  onChange={(val) => void updateBoardPrefs({ boardRadius: val })}
                  options={radiusOptions()}
                />
              </div>

              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="body-small on-surface-variant-text">{tr('Sound pack', 'Sonidos')}</span>
                <DuPrettyChoice
                  compact
                  ariaLabel={tr('Chess sound pack', 'Paquete de sonidos de ajedrez')}
                  value={boardPrefs().soundPack}
                  onChange={(val) => {
                    configureChessAudio({ pack: val });
                    prewarmSoundPack(val);
                    playChessSound('move', true, { pack: val, voice: false });
                    void updateBoardPrefs({ soundPack: val });
                  }}
                  options={soundPackOptions()}
                />
              </div>

              <Show when={boardPrefs().soundEnabled}>
                <div class="pt-0.5">
                  <DuMagneticSlider
                    label={tr('Volume', 'Volumen')}
                    ariaLabel={tr('Audio volume', 'Volumen de audio')}
                    min={0}
                    max={100}
                    step={2}
                    snapPoints={[0, 50, 82, 100]}
                    value={boardPrefs().soundVolume}
                    formatValue={(v) => `${v}%`}
                    onChange={(v) => {
                      configureChessAudio({ volume: v });
                      void updateBoardPrefs({ soundVolume: v });
                    }}
                  />
                </div>
              </Show>
            </div>

            <div
              class="grid grid-cols-1 gap-x-3 gap-y-2 pt-2 sm:grid-cols-2"
              style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
            >
              <DuSwitch
                checked={boardPrefs().showDestinations}
                onChange={(checked) => void updateBoardPrefs({ showDestinations: checked })}
                label={tr('Legal dots', 'Destinos legales')}
                class="whitespace-nowrap"
              />
              <DuSwitch
                checked={boardPrefs().showLastMove}
                onChange={(checked) => void updateBoardPrefs({ showLastMove: checked })}
                label={tr('Last move', 'Última jugada')}
                class="whitespace-nowrap"
              />
              <DuSwitch
                checked={boardPrefs().soundEnabled}
                onChange={(checked) => void updateBoardPrefs({ soundEnabled: checked })}
                label={tr('Board audio', 'Sonido')}
                class="whitespace-nowrap"
              />
              <DuSwitch
                checked={boardPrefs().voiceAnnouncer}
                disabled={!boardPrefs().soundEnabled}
                onChange={(checked) => {
                  configureChessAudio({ voiceAnnouncer: checked });
                  void updateBoardPrefs({ voiceAnnouncer: checked });
                }}
                label={tr('Voice (TTS)', 'Voz (TTS)')}
                class="whitespace-nowrap"
              />
              <div class="sm:col-span-2 flex items-center justify-end pt-0.5">
                <DuHoldButton
                  compact
                  holdDurationMs={750}
                  label={tr('Hold to reset', 'Restablecer')}
                  confirmedLabel={tr('Reset', 'Listo')}
                  title={tr(
                    'Hold to reset all board and piece settings to defaults',
                    'Mantén presionado para restablecer tablero y piezas'
                  )}
                  icon={() => <RotateCcw class="h-3 w-3" aria-hidden="true" />}
                  onConfirm={() => void resetBoardPrefs()}
                  class="whitespace-nowrap"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right: 4-Tab Board & Piece Customization Workshop */}
        <section
          class={`content-box surface-container-low gap-10 ${props.compact ? '' : 'lg:col-span-7'}`}
          style={{ padding: '14px' }}
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <DuPrettyTabs
              size="sm"
              ariaLabel={tr('Board and piece customization tabs', 'Pestañas de personalización')}
              value={studioTab()}
              onChange={setStudioTab}
              options={workshopTabOptions()}
            />
          </div>

          {/* ==================== TAB 1: 28 CURATED BOARD THEMES ==================== */}
          <Show when={studioTab() === 'boards'}>
            <div class="dc-view-enter space-y-2.5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <fieldset
                  class="flex flex-wrap items-center gap-1.5"
                  aria-label={tr('Filter board themes by style', 'Filtrar tableros por estilo')}
                  style={{ border: 'none', padding: 0, margin: 0 }}
                >
                  <For each={categoryFilters()}>
                    {(f) => (
                      <button
                        type="button"
                        aria-pressed={boardCategory() === f.id ? 'true' : 'false'}
                        onClick={() => setBoardCategory(f.id)}
                        class="dc-filter-pill"
                      >
                        {f.label}
                      </button>
                    )}
                  </For>
                </fieldset>
                <DuBadge tone="neutral" size="xs" mono>
                  {visibleBoards().length}/28
                </DuBadge>
              </div>

              <div
                class={
                  props.compact
                    ? 'dc-scroll-fade grid max-h-[248px] grid-cols-2 gap-2 overflow-y-auto p-0.5 sm:grid-cols-3 md:grid-cols-4'
                    : 'dc-scroll-fade grid max-h-[376px] grid-cols-2 gap-2 overflow-y-auto p-0.5 sm:grid-cols-3 md:grid-cols-4'
                }
              >
                <For each={visibleBoards()}>
                  {(theme) => {
                    const selected = () =>
                      boardPrefs().boardTheme === theme.id &&
                      !boardPrefs().customLightSquare &&
                      !boardPrefs().customDarkSquare;
                    const label = () => getBoardThemeLabel(theme);
                    return (
                      <button
                        type="button"
                        data-active={selected() ? 'true' : 'false'}
                        aria-pressed={selected() ? 'true' : 'false'}
                        onClick={() => {
                          void updateBoardPrefs({
                            boardTheme: theme.id,
                            customLightSquare: null,
                            customDarkSquare: null,
                            boardTexture: 'theme',
                          });
                        }}
                        class="dc-swatch-card dc-cv-item relative"
                        style={selected() ? SWATCH_ACTIVE_STYLE : undefined}
                      >
                        <div
                          class={`dc-board-swatch dc-board-swatch--wide board-theme-${theme.id} relative h-12 w-full overflow-hidden rounded-lg`}
                        >
                          <Show when={selected()}>
                            <span
                              class="absolute top-1 right-1 inline-flex h-4 w-4 items-center justify-center rounded-full shadow-xs"
                              style={{
                                background: 'var(--md-sys-color-primary)',
                                color: 'var(--md-sys-color-on-primary)',
                              }}
                              aria-hidden="true"
                            >
                              <Check class="h-2.5 w-2.5" stroke-width={3} />
                            </span>
                          </Show>
                        </div>
                        <div class="label-small on-surface-text leading-tight truncate w-full">{label()}</div>
                      </button>
                    );
                  }}
                </For>
              </div>
            </div>
          </Show>

          {/* ==================== TAB 2: CUSTOM BOARD STUDIO (COLORS, TEXTURE, FRAME, HIGHLIGHTS) ==================== */}
          <Show when={studioTab() === 'board-tune'}>
            <div class="dc-view-enter space-y-3.5">
              {/* Square Colors */}
              <div class="space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="label-large on-surface-text">
                    {tr('Square Colors', 'Colores de casillas')}
                  </span>
                  <div class="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void updateBoardPrefs({
                          customLightSquare: activeBoardColors().dark,
                          customDarkSquare: activeBoardColors().light,
                        })
                      }
                      class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                    >
                      <ArrowLeftRight class="h-3 w-3" aria-hidden="true" />
                      <span>{tr('Swap', 'Invertir')}</span>
                    </button>
                    <Show when={boardCustomized()}>
                      <button
                        type="button"
                        onClick={() =>
                          void updateBoardPrefs({
                            customLightSquare: null,
                            customDarkSquare: null,
                            boardTexture: 'theme',
                            boardFrame: 'subtle',
                            highlightStyle: 'amber',
                          })
                        }
                        class="dc-tool-btn dc-tool-btn--compact"
                      >
                        <RotateCcw class="h-3 w-3" aria-hidden="true" />
                        <span>{tr('Reset board', 'Restablecer')}</span>
                      </button>
                    </Show>
                  </div>
                </div>

                <div class="flex flex-wrap items-center gap-2.5">
                  <label class="dc-color-well">
                    <input
                      type="color"
                      aria-label={tr('Light square color', 'Color de casilla clara')}
                      value={activeBoardColors().light}
                      onInput={(e) => handleSquareColorInput('customLightSquare', e.currentTarget.value)}
                    />
                    <div class="leading-tight">
                      <div class="text-[11px] font-medium text-[var(--text-primary)]">
                        {tr('Light squares', 'Casillas claras')}
                      </div>
                      <div
                        class="text-[10.5px] uppercase text-[var(--text-muted)] tabular-nums"
                        style={{ 'font-family': 'var(--app-mono-font)' }}
                      >
                        {activeBoardColors().light}
                      </div>
                    </div>
                  </label>

                  <label class="dc-color-well">
                    <input
                      type="color"
                      aria-label={tr('Dark square color', 'Color de casilla oscura')}
                      value={activeBoardColors().dark}
                      onInput={(e) => handleSquareColorInput('customDarkSquare', e.currentTarget.value)}
                    />
                    <div class="leading-tight">
                      <div class="text-[11px] font-medium text-[var(--text-primary)]">
                        {tr('Dark squares', 'Casillas oscuras')}
                      </div>
                      <div
                        class="text-[10.5px] uppercase text-[var(--text-muted)] tabular-nums"
                        style={{ 'font-family': 'var(--app-mono-font)' }}
                      >
                        {activeBoardColors().dark}
                      </div>
                    </div>
                  </label>
                </div>

                {/* 8 One-Click Designer Square Harmonies (balanced 2x4 grid, zero orphans) */}
                <div class="grid grid-cols-2 gap-1.5 pt-0.5 sm:grid-cols-4">
                  <For each={BOARD_COLOR_HARMONIES}>
                    {(h) => {
                      const active = () =>
                        activeBoardColors().light === h.light && activeBoardColors().dark === h.dark;
                      return (
                        <button
                          type="button"
                          aria-pressed={active() ? 'true' : 'false'}
                          onClick={() =>
                            void updateBoardPrefs({
                              customLightSquare: h.light,
                              customDarkSquare: h.dark,
                            })
                          }
                          class="dc-filter-pill justify-start gap-1.5 w-full"
                          style={{
                            padding: '0 8px 0 6px',
                            ...(active()
                              ? {
                                  'border-color': 'var(--md-sys-color-primary)',
                                  'box-shadow': '0 0 0 1px var(--md-sys-color-primary) inset',
                                }
                              : undefined),
                          }}
                        >
                          <span
                            class="inline-block h-3.5 w-3.5 rounded-[4px] shrink-0"
                            style={{
                              background: `linear-gradient(135deg, ${h.light} 0% 50%, ${h.dark} 50% 100%)`,
                              border:
                                '1px solid color-mix(in oklab, var(--md-sys-color-on-surface) 22%, transparent)',
                            }}
                            aria-hidden="true"
                          />
                          <span class="truncate">{lang() === 'es' ? h.labelEs : h.labelEn}</span>
                        </button>
                      );
                    }}
                  </For>
                </div>
              </div>

              {/* Surface Texture Overlay (memoized SVG tiles in active square colors) */}
              <div class="space-y-2 pt-3" style={{ 'border-block-start': '1px solid var(--border-subtle)' }}>
                <span class="label-large on-surface-text block">
                  {tr('Surface Texture', 'Textura de superficie')}
                </span>
                <div class="grid grid-cols-4 gap-2 p-0.5">
                  <For each={TEXTURE_CHOICES}>
                    {(tex) => {
                      const active = () => boardPrefs().boardTexture === tex.id;
                      const previewTile = () => texturePreviewMap()[tex.id] ?? null;
                      return (
                        <button
                          type="button"
                          data-active={active() ? 'true' : 'false'}
                          aria-pressed={active() ? 'true' : 'false'}
                          onClick={() => void updateBoardPrefs({ boardTexture: tex.id })}
                          class="dc-swatch-card relative"
                          style={{
                            padding: '6px',
                            ...(active() ? SWATCH_ACTIVE_STYLE : undefined),
                          }}
                        >
                          <div
                            class={`relative h-9 w-full rounded-[6px] overflow-hidden ${
                              tex.id === 'theme'
                                ? `dc-board-swatch dc-board-swatch--wide board-theme-${boardPrefs().boardTheme}`
                                : ''
                            }`}
                            style={(() => {
                              const tile = previewTile();
                              if (!tile) return undefined;
                              return {
                                'background-color': activeBoardColors().light,
                                'background-image': tile.backgroundImage,
                                'background-size': '36px 36px',
                                'background-repeat': 'repeat',
                                'image-rendering': tile.pixelated ? 'pixelated' : 'auto',
                              };
                            })()}
                          >
                            <Show when={active()}>
                              <span
                                class="absolute top-1 right-1 inline-flex h-3.5 w-3.5 items-center justify-center rounded-full shadow-xs"
                                style={{
                                  background: 'var(--md-sys-color-primary)',
                                  color: 'var(--md-sys-color-on-primary)',
                                }}
                                aria-hidden="true"
                              >
                                <Check class="h-2.5 w-2.5" stroke-width={3} />
                              </span>
                            </Show>
                          </div>
                          <span class="label-small on-surface-text leading-tight">
                            {lang() === 'es' ? tex.labelEs : tex.labelEn}
                          </span>
                        </button>
                      );
                    }}
                  </For>
                </div>
              </div>

              {/* Frame & Last-Move Highlight */}
              <div
                class="grid grid-cols-1 gap-3 pt-3 sm:grid-cols-2"
                style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
              >
                <div class="space-y-1.5">
                  <span class="label-medium on-surface-variant-text block">
                    {tr('Board Frame', 'Marco del tablero')}
                  </span>
                  <DuPrettyChoice
                    compact
                    ariaLabel={tr('Board frame style', 'Estilo de marco')}
                    value={boardPrefs().boardFrame}
                    onChange={(val) => void updateBoardPrefs({ boardFrame: val })}
                    options={frameOptions()}
                  />
                </div>

                <div class="space-y-1.5">
                  <span class="label-medium on-surface-variant-text block">
                    {tr('Move Highlight', 'Resaltado de jugada')}
                  </span>
                  <div class="flex flex-wrap items-center gap-1">
                    <For each={HIGHLIGHT_CHOICES}>
                      {(hl) => {
                        const active = () => boardPrefs().highlightStyle === hl.id;
                        return (
                          <button
                            type="button"
                            aria-pressed={active() ? 'true' : 'false'}
                            onClick={() => void updateBoardPrefs({ highlightStyle: hl.id })}
                            class="dc-filter-pill gap-1"
                            style={{
                              padding: '0 7px 0 5px',
                              'font-size': '11.5px',
                              ...(active()
                                ? {
                                    'border-color': 'var(--md-sys-color-primary)',
                                    'box-shadow': '0 0 0 1px var(--md-sys-color-primary) inset',
                                  }
                                : undefined),
                            }}
                          >
                            <span
                              class="inline-block h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ background: hl.swatch }}
                              aria-hidden="true"
                            />
                            <span>{lang() === 'es' ? hl.labelEs : hl.labelEn}</span>
                          </button>
                        );
                      }}
                    </For>
                  </div>
                </div>
              </div>
            </div>
          </Show>

          {/* ==================== TAB 3: 20 PIECE SETS (WITH BOTH / WHITE / BLACK SPLIT TARGET) ==================== */}
          <Show when={studioTab() === 'pieces'}>
            <div class="dc-view-enter space-y-2.5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <fieldset
                  class="flex flex-wrap items-center gap-1.5"
                  aria-label={tr('Filter piece sets by style', 'Filtrar piezas por estilo')}
                  style={{ border: 'none', padding: 0, margin: 0 }}
                >
                  <For each={pieceFilters()}>
                    {(f) => (
                      <button
                        type="button"
                        aria-pressed={pieceFilter() === f.id ? 'true' : 'false'}
                        onClick={() => setPieceFilter(f.id)}
                        class="dc-filter-pill"
                      >
                        {f.label}
                      </button>
                    )}
                  </For>
                </fieldset>

                <div class="flex items-center gap-1.5">
                  <span class="text-[11px] font-medium text-[var(--text-muted)]">
                    {tr('Apply to:', 'Aplicar a:')}
                  </span>
                  <DuPrettyChoice
                    compact
                    ariaLabel={tr('Piece set side target', 'Lado objetivo del set de piezas')}
                    value={pieceTarget()}
                    onChange={setPieceTarget}
                    options={pieceTargetOptions()}
                  />
                </div>
              </div>

              <Show when={boardPrefs().whitePieceSet || boardPrefs().blackPieceSet}>
                <div class="flex flex-wrap items-center justify-between gap-2 rounded-[8px] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11.5px]">
                  <span class="text-[var(--text-secondary)]">
                    {tr('Mixed sides:', 'Sets separados:')}{' '}
                    <strong class="text-[var(--text-primary)]">
                      {tr('White', 'Blancas')} {setLabel(boardPrefs().whitePieceSet ?? boardPrefs().pieceSet)}
                    </strong>{' '}
                    ·{' '}
                    <strong class="text-[var(--text-primary)]">
                      {tr('Black', 'Negras')} {setLabel(boardPrefs().blackPieceSet ?? boardPrefs().pieceSet)}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => void updateBoardPrefs({ whitePieceSet: null, blackPieceSet: null })}
                    class="dc-tool-btn dc-tool-btn--compact"
                  >
                    {tr('Unify', 'Unificar')}
                  </button>
                </div>
              </Show>

              <div
                class={
                  props.compact
                    ? 'dc-scroll-fade grid max-h-[244px] grid-cols-2 gap-2 overflow-y-auto p-0.5 sm:grid-cols-3'
                    : 'dc-scroll-fade grid max-h-[352px] grid-cols-2 gap-2 overflow-y-auto p-0.5 sm:grid-cols-3 xl:grid-cols-4'
                }
              >
                <For each={visiblePieces()}>
                  {(set) => {
                    const selected = () => isPieceSetSelectedForTarget(set.id);
                    const pixelCls = set.id === 'pixel' ? '[image-rendering:pixelated]' : '';
                    return (
                      <button
                        type="button"
                        data-active={selected() ? 'true' : 'false'}
                        aria-pressed={selected() ? 'true' : 'false'}
                        onClick={() => applyPieceSetForTarget(set.id)}
                        class="dc-swatch-card dc-cv-item"
                        style={selected() ? SWATCH_ACTIVE_STYLE : undefined}
                      >
                        <div class="dc-piece-strip">
                          <img
                            src={pieceSvgUrl(set.id, 'wK')}
                            alt={`${set.label} ${tr('White King', 'Rey blanco')}`}
                            width="24"
                            height="24"
                            loading="lazy"
                            decoding="async"
                            draggable={false}
                            class={`h-6 w-6 object-contain ${pixelCls}`}
                          />
                          <img
                            src={pieceSvgUrl(set.id, 'wQ')}
                            alt={`${set.label} ${tr('White Queen', 'Dama blanca')}`}
                            width="24"
                            height="24"
                            loading="lazy"
                            decoding="async"
                            draggable={false}
                            class={`h-6 w-6 object-contain ${pixelCls}`}
                          />
                          <img
                            src={pieceSvgUrl(set.id, 'wN')}
                            alt={`${set.label} ${tr('White Knight', 'Caballo blanco')}`}
                            width="24"
                            height="24"
                            loading="lazy"
                            decoding="async"
                            draggable={false}
                            class={`h-6 w-6 object-contain ${pixelCls}`}
                          />
                          <img
                            src={pieceSvgUrl(set.id, 'bN')}
                            alt={`${set.label} ${tr('Black Knight', 'Caballo negro')}`}
                            width="24"
                            height="24"
                            loading="lazy"
                            decoding="async"
                            draggable={false}
                            class={`h-6 w-6 object-contain ${pixelCls}`}
                          />
                        </div>
                        <div class="min-w-0 w-full">
                          <div class="flex items-center justify-between gap-1">
                            <span class="label-medium on-surface-text leading-tight truncate">
                              {set.label}
                            </span>
                            <Show when={selected()}>
                              <span
                                class="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full"
                                style={{
                                  background: 'var(--md-sys-color-primary)',
                                  color: 'var(--md-sys-color-on-primary)',
                                }}
                                aria-hidden="true"
                              >
                                <Check class="h-2.5 w-2.5" stroke-width={3} />
                              </span>
                            </Show>
                          </div>
                          <div class="body-small outline-text leading-tight mt-0.5 truncate">
                            {pieceTag(set.id)}
                          </div>
                        </div>
                      </button>
                    );
                  }}
                </For>
              </div>
            </div>
          </Show>

          {/* ==================== TAB 4: PIECE STUDIO (GENERAL + INDIVIDUAL PER-PIECE CUSTOMIZER) ==================== */}
          <Show when={studioTab() === 'piece-tune'}>
            <div class="dc-view-enter space-y-3.5">
              {/* SECTION A: GENERAL PIECE STYLING */}
              <div class="space-y-2.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="label-large on-surface-text">
                    {tr('All Pieces (General)', 'Todas las piezas (General)')}
                  </span>
                  <Show when={pieceCustomCount() > 0}>
                    <button
                      type="button"
                      onClick={() =>
                        void updateBoardPrefs({
                          whitePieceSet: null,
                          blackPieceSet: null,
                          pieceScale: 100,
                          pieceShadow: 'theme',
                          whitePieceTint: 'none',
                          blackPieceTint: 'none',
                          pieceOverrides: {},
                        })
                      }
                      class="dc-tool-btn dc-tool-btn--compact"
                    >
                      <RotateCcw class="h-3 w-3" aria-hidden="true" />
                      <span>{tr('Reset pieces', 'Restablecer piezas')}</span>
                    </button>
                  </Show>
                </div>

                <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <DuMagneticSlider
                    label={tr('Piece size', 'Tamaño de piezas')}
                    min={PIECE_SCALE_MIN}
                    max={PIECE_SCALE_MAX}
                    step={2}
                    snapPoints={GLOBAL_SCALE_SNAPS}
                    value={boardPrefs().pieceScale}
                    unit="%"
                    onChange={(v) => void updateBoardPrefs({ pieceScale: v })}
                  />

                  <div class="space-y-1.5">
                    <span class="text-[11.5px] font-medium text-[var(--text-secondary)] block">
                      {tr('Piece shadow', 'Sombra de piezas')}
                    </span>
                    <DuPrettyChoice
                      compact
                      ariaLabel={tr('Piece shadow', 'Sombra de piezas')}
                      value={boardPrefs().pieceShadow}
                      onChange={(val) => void updateBoardPrefs({ pieceShadow: val })}
                      options={shadowOptions()}
                    />
                  </div>
                </div>

                {/* White & Black Side Tint Swatches */}
                <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div class="space-y-1.5">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-[11.5px] font-medium text-[var(--text-secondary)]">
                        {tr('White pieces tint', 'Tono de blancas')}
                      </span>
                      <span class="text-[11px] text-[var(--text-muted)]">
                        {tintLabel(boardPrefs().whitePieceTint)}
                      </span>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5">
                      <For each={WHITE_TINT_OPTIONS}>
                        {(t) => (
                          <button
                            type="button"
                            class="dc-tint-dot"
                            aria-label={`${tr('White tint', 'Tono blancas')}: ${lang() === 'es' ? t.labelEs : t.labelEn}`}
                            title={lang() === 'es' ? t.labelEs : t.labelEn}
                            aria-pressed={boardPrefs().whitePieceTint === t.id ? 'true' : 'false'}
                            style={{ background: t.swatch }}
                            onClick={() => void updateBoardPrefs({ whitePieceTint: t.id })}
                          />
                        )}
                      </For>
                    </div>
                  </div>

                  <div class="space-y-1.5">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-[11.5px] font-medium text-[var(--text-secondary)]">
                        {tr('Black pieces tint', 'Tono de negras')}
                      </span>
                      <span class="text-[11px] text-[var(--text-muted)]">
                        {tintLabel(boardPrefs().blackPieceTint)}
                      </span>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5">
                      <For each={BLACK_TINT_OPTIONS}>
                        {(t) => (
                          <button
                            type="button"
                            class="dc-tint-dot"
                            aria-label={`${tr('Black tint', 'Tono negras')}: ${lang() === 'es' ? t.labelEs : t.labelEn}`}
                            title={lang() === 'es' ? t.labelEs : t.labelEn}
                            aria-pressed={boardPrefs().blackPieceTint === t.id ? 'true' : 'false'}
                            style={{ background: t.swatch }}
                            onClick={() => void updateBoardPrefs({ blackPieceTint: t.id })}
                          />
                        )}
                      </For>
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION B: INDIVIDUAL PER-PIECE CUSTOMIZER */}
              <div
                class="space-y-2.5 pt-3"
                style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
              >
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2">
                    <span class="label-large on-surface-text">
                      {tr('Individual Pieces', 'Piezas individuales')}
                    </span>
                    <Show when={slotOverrideCount() > 0}>
                      <DuBadge tone="primary" size="xs" mono>
                        {slotOverrideCount()} {tr('custom', 'activas')}
                      </DuBadge>
                    </Show>
                  </div>

                  <DuPrettyChoice
                    compact
                    ariaLabel={tr('Piece selection scope', 'Modo de selección de pieza')}
                    value={overrideScope()}
                    onChange={setOverrideScope}
                    options={overrideScopeOptions()}
                  />
                </div>

                {/* Piece Selector Rack (Keyboard arrow-navigable with roving tabindex & dual-moat active ring) */}
                <Show
                  when={overrideScope() === 'slot'}
                  fallback={
                    <fieldset
                      ref={typeRackEl}
                      aria-label={tr(
                        'Piece types (use arrow keys to switch)',
                        'Tipos de pieza (usa las flechas para cambiar)'
                      )}
                      class="grid grid-cols-3 gap-2 sm:grid-cols-6"
                      style={{ border: 'none', margin: 0, padding: '4px', 'min-inline-size': 0 }}
                    >
                      <For each={PIECE_TYPES}>
                        {(pt) => {
                          const wSlot = `w${pt.code}` as PieceSlot;
                          const bSlot = `b${pt.code}` as PieceSlot;
                          const wVis = () =>
                            slotVisuals()?.[wSlot] ?? resolvePieceVisual(boardPrefs(), wSlot);
                          const bVis = () =>
                            slotVisuals()?.[bSlot] ?? resolvePieceVisual(boardPrefs(), bSlot);
                          const hasCustom = () => wVis().hasSlotOverride || bVis().hasSlotOverride;
                          const active = () => selectedType() === pt.code;
                          const typeLabel = () => (lang() === 'es' ? pt.labelEs : pt.labelEn);
                          return (
                            <button
                              type="button"
                              data-piece-type={pt.code}
                              data-active={active() ? 'true' : 'false'}
                              aria-pressed={active() ? 'true' : 'false'}
                              tabIndex={active() ? 0 : -1}
                              onClick={() => setSelectedType(pt.code)}
                              onKeyDown={(e) => handleTypeRackKeyDown(e, pt.code)}
                              class="dc-swatch-card dc-piece-cell relative items-center justify-center"
                              style={{
                                padding: '6px 4px',
                                gap: '4px',
                                ...(active() ? PIECE_CELL_ACTIVE_STYLE : undefined),
                              }}
                            >
                              <Show when={hasCustom()}>
                                <span
                                  class="absolute top-1 right-1 h-2 w-2 rounded-full"
                                  style={{
                                    background: 'var(--md-sys-color-primary)',
                                    'box-shadow': '0 0 0 1.5px var(--md-sys-color-surface-container-low)',
                                  }}
                                  aria-hidden="true"
                                />
                              </Show>
                              <div class="flex items-center justify-center gap-0.5">
                                <img
                                  src={wVis().src}
                                  alt=""
                                  width="24"
                                  height="24"
                                  loading="lazy"
                                  decoding="async"
                                  draggable={false}
                                  class={`h-6 w-6 object-contain ${wVis().isPixel ? '[image-rendering:pixelated]' : ''}`}
                                  style={{ filter: wVis().filter || undefined }}
                                />
                                <img
                                  src={bVis().src}
                                  alt=""
                                  width="24"
                                  height="24"
                                  loading="lazy"
                                  decoding="async"
                                  draggable={false}
                                  class={`h-6 w-6 object-contain ${bVis().isPixel ? '[image-rendering:pixelated]' : ''}`}
                                  style={{ filter: bVis().filter || undefined }}
                                />
                              </div>
                              <span
                                class="rounded-[4px] px-1.5 py-0.5 text-[10px] font-semibold leading-none"
                                style={{
                                  background:
                                    'color-mix(in oklab, var(--md-sys-color-surface) 88%, transparent)',
                                  color: 'var(--md-sys-color-on-surface)',
                                }}
                              >
                                {typeLabel()}
                              </span>
                            </button>
                          );
                        }}
                      </For>
                    </fieldset>
                  }
                >
                  <fieldset
                    ref={slotRackEl}
                    aria-label={tr(
                      '12 individual pieces (use arrow keys to navigate White and Black rows)',
                      '12 piezas individuales (usa las flechas para navegar blancas y negras)'
                    )}
                    class="space-y-2"
                    style={{ border: 'none', margin: 0, padding: '4px', 'min-inline-size': 0 }}
                  >
                    <div class="grid grid-cols-6 gap-2">
                      <For each={WHITE_SLOTS}>
                        {(slot) => {
                          const vis = () => slotVisuals()?.[slot] ?? resolvePieceVisual(boardPrefs(), slot);
                          const active = () => selectedSlot() === slot;
                          const label = () => (lang() === 'es' ? SLOT_LABELS[slot].es : SLOT_LABELS[slot].en);
                          return (
                            <button
                              type="button"
                              data-slot={slot}
                              data-active={active() ? 'true' : 'false'}
                              aria-pressed={active() ? 'true' : 'false'}
                              aria-label={label()}
                              title={label()}
                              tabIndex={active() ? 0 : -1}
                              onClick={() => setSelectedSlot(slot)}
                              onKeyDown={(e) => handleSlotRackKeyDown(e, slot)}
                              class="dc-swatch-card dc-piece-cell relative items-center justify-center"
                              style={{
                                padding: '5px',
                                ...(active() ? PIECE_CELL_ACTIVE_STYLE : undefined),
                              }}
                            >
                              <Show when={vis().hasSlotOverride}>
                                <span
                                  class="absolute top-1 right-1 h-2 w-2 rounded-full"
                                  style={{
                                    background: 'var(--md-sys-color-primary)',
                                    'box-shadow': '0 0 0 1.5px var(--md-sys-color-surface-container-low)',
                                  }}
                                  aria-hidden="true"
                                />
                              </Show>
                              <img
                                src={vis().src}
                                alt={label()}
                                width="28"
                                height="28"
                                loading="lazy"
                                decoding="async"
                                draggable={false}
                                class={`h-7 w-7 object-contain ${vis().isPixel ? '[image-rendering:pixelated]' : ''}`}
                                style={{
                                  filter: vis().filter || undefined,
                                  transform:
                                    vis().scalePct !== 100
                                      ? `scale(${(vis().scalePct / 100).toFixed(2)})`
                                      : active()
                                        ? 'scale(1.07)'
                                        : undefined,
                                }}
                              />
                            </button>
                          );
                        }}
                      </For>
                    </div>

                    <div class="grid grid-cols-6 gap-2">
                      <For each={BLACK_SLOTS}>
                        {(slot) => {
                          const vis = () => slotVisuals()?.[slot] ?? resolvePieceVisual(boardPrefs(), slot);
                          const active = () => selectedSlot() === slot;
                          const label = () => (lang() === 'es' ? SLOT_LABELS[slot].es : SLOT_LABELS[slot].en);
                          return (
                            <button
                              type="button"
                              data-slot={slot}
                              data-active={active() ? 'true' : 'false'}
                              aria-pressed={active() ? 'true' : 'false'}
                              aria-label={label()}
                              title={label()}
                              tabIndex={active() ? 0 : -1}
                              onClick={() => setSelectedSlot(slot)}
                              onKeyDown={(e) => handleSlotRackKeyDown(e, slot)}
                              class="dc-swatch-card dc-piece-cell relative items-center justify-center"
                              style={{
                                padding: '5px',
                                ...(active() ? PIECE_CELL_ACTIVE_STYLE : undefined),
                              }}
                            >
                              <Show when={vis().hasSlotOverride}>
                                <span
                                  class="absolute top-1 right-1 h-2 w-2 rounded-full"
                                  style={{
                                    background: 'var(--md-sys-color-primary)',
                                    'box-shadow': '0 0 0 1.5px var(--md-sys-color-surface-container-low)',
                                  }}
                                  aria-hidden="true"
                                />
                              </Show>
                              <img
                                src={vis().src}
                                alt={label()}
                                width="28"
                                height="28"
                                loading="lazy"
                                decoding="async"
                                draggable={false}
                                class={`h-7 w-7 object-contain ${vis().isPixel ? '[image-rendering:pixelated]' : ''}`}
                                style={{
                                  filter: vis().filter || undefined,
                                  transform:
                                    vis().scalePct !== 100
                                      ? `scale(${(vis().scalePct / 100).toFixed(2)})`
                                      : active()
                                        ? 'scale(1.07)'
                                        : undefined,
                                }}
                              />
                            </button>
                          );
                        }}
                      </For>
                    </div>
                  </fieldset>
                </Show>

                {/* Selected Piece Inspector Card */}
                <div class="dc-row-card space-y-2.5" style={{ padding: '10px 12px' }}>
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2 min-w-0">
                      <img
                        src={primaryVisual().src}
                        alt=""
                        width="24"
                        height="24"
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                        class={`h-6 w-6 shrink-0 object-contain ${primaryVisual().isPixel ? '[image-rendering:pixelated]' : ''}`}
                        style={{
                          filter: primaryVisual().filter || undefined,
                        }}
                      />
                      <span class="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                        {selectedEditorTitle()}
                      </span>
                    </div>
                    <div class="flex items-center gap-1 shrink-0">
                      <Show
                        when={
                          overrideScope() === 'slot' && (primaryOverride().set || primaryOverride().scale)
                        }
                      >
                        <DuIconSwapButton
                          label={tr('Mirror', 'Espejar')}
                          swappedLabel={tr('Mirrored', 'Copiado')}
                          icon={() => <Copy class="h-3 w-3" aria-hidden="true" />}
                          onClick={mirrorSlotToOpponent}
                          title={tr(
                            'Copy set & size to opponent piece',
                            'Copiar set y tamaño a la pieza rival'
                          )}
                          class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                        />
                      </Show>
                      <Show when={primaryOverride().set || primaryOverride().tint || primaryOverride().scale}>
                        <button
                          type="button"
                          onClick={clearTargetOverrides}
                          class="dc-tool-btn dc-tool-btn--compact"
                        >
                          <RotateCcw class="h-3 w-3" aria-hidden="true" />
                          <span>{tr('Reset', 'Restablecer')}</span>
                        </button>
                      </Show>
                    </div>
                  </div>

                  {/* Per-piece Set (DuPrettySelect — zero native <select>) + Quick chips */}
                  <div class="flex flex-wrap items-center gap-2">
                    <DuPrettySelect
                      compact
                      searchable
                      ariaLabel={tr('Piece style override', 'Estilo de esta pieza')}
                      searchPlaceholder={tr('Filter piece sets…', 'Filtrar sets…')}
                      class="flex-1 min-w-[172px]"
                      value={primaryOverride().set ?? ''}
                      options={pieceOverrideSelectOptions()}
                      onChange={(val) => {
                        patchTargetOverrides({ set: val ? (val as PieceSet) : null });
                      }}
                    />

                    <div class="flex flex-wrap items-center gap-1">
                      <For each={QUICK_OVERRIDE_SETS}>
                        {(sid) => {
                          const isChosen = () => primaryOverride().set === sid;
                          return (
                            <button
                              type="button"
                              aria-pressed={isChosen() ? 'true' : 'false'}
                              onClick={() => patchTargetOverrides({ set: isChosen() ? null : sid })}
                              class="dc-filter-pill"
                              style={{
                                'block-size': '25px',
                                padding: '0 8px',
                                'font-size': '11px',
                                ...(isChosen()
                                  ? {
                                      'border-color': 'var(--md-sys-color-primary)',
                                      'box-shadow': '0 0 0 1px var(--md-sys-color-primary) inset',
                                    }
                                  : undefined),
                              }}
                            >
                              {setLabel(sid)}
                            </button>
                          );
                        }}
                      </For>
                    </div>
                  </div>

                  {/* Per-piece Tint + Per-piece Scale */}
                  <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2 items-center">
                    <div class="space-y-1.5">
                      <div class="flex items-center justify-between gap-2">
                        <span class="text-[11px] font-medium text-[var(--text-muted)]">
                          {tr('Piece color tint', 'Tono individual')}
                        </span>
                        <span class="text-[10.5px] text-[var(--text-muted)]">
                          {tintLabel(primaryOverride().tint ?? 'none')}
                        </span>
                      </div>
                      <div class="flex flex-wrap items-center gap-1.5">
                        <For each={activeTintPaletteForSlot()}>
                          {(t) => (
                            <button
                              type="button"
                              class="dc-tint-dot"
                              aria-label={`${selectedEditorTitle()}: ${lang() === 'es' ? t.labelEs : t.labelEn}`}
                              title={lang() === 'es' ? t.labelEs : t.labelEn}
                              aria-pressed={(primaryOverride().tint ?? 'none') === t.id ? 'true' : 'false'}
                              style={{ background: t.swatch }}
                              onClick={() => patchTargetOverrides({ tint: t.id })}
                            />
                          )}
                        </For>
                      </div>
                    </div>

                    <DuMagneticSlider
                      label={tr('Individual size', 'Tamaño individual')}
                      min={PIECE_SLOT_SCALE_MIN}
                      max={PIECE_SLOT_SCALE_MAX}
                      step={2}
                      snapPoints={SLOT_SCALE_SNAPS}
                      value={primaryOverride().scale ?? 100}
                      unit="%"
                      onChange={(v) => patchTargetOverrides({ scale: v })}
                    />
                  </div>
                </div>
              </div>
            </div>
          </Show>
        </section>
      </div>
    </div>
  );
}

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
} from '@escaque/shared';
import { Chess } from 'chess.js';
import { ArrowLeftRight, Copy, FlipVertical2, RotateCcw, Volume2 } from 'lucide-solid';
import { createMemo, createSignal, For, Show } from 'solid-js';
import {
  BLACK_TINT_OPTIONS,
  BOARD_COLOR_HARMONIES,
  buildBoardTextureTile,
  countPieceCustomizations,
  hasCustomBoardTuning,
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
import { playChessSound } from '../../lib/sound';
import {
  applyCuratedPreset,
  boardPrefs,
  devandTheme,
  resetBoardPrefs,
  resolvedScheme,
  showToast,
  updateBoardPrefs,
} from '../../store/appStore';
import { DuHoldConfirmButton, DuMagneticSlider, DuSwitch } from '../devand/DevandPrimitives';
import { ChessboardSolid } from './ChessboardSolid';

export interface BoardStudioProps {
  compact?: boolean;
}

const PREVIEW_FEN = 'r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P1B2/2PBPN2/PP1N1PPP/R2QK2R w KQ - 4 8';

const WHITE_SLOTS: readonly PieceSlot[] = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP'];
const BLACK_SLOTS: readonly PieceSlot[] = ['bK', 'bQ', 'bR', 'bB', 'bN', 'bP'];

type PieceTypeCode = 'K' | 'Q' | 'R' | 'B' | 'N' | 'P';
const PIECE_TYPES: ReadonlyArray<{ code: PieceTypeCode; labelEn: string; labelEs: string }> = [
  { code: 'K', labelEn: 'King', labelEs: 'Rey' },
  { code: 'Q', labelEn: 'Queen', labelEs: 'Dama' },
  { code: 'R', labelEn: 'Rook', labelEs: 'Torre' },
  { code: 'B', labelEn: 'Bishop', labelEs: 'Alfil' },
  { code: 'N', labelEn: 'Knight', labelEs: 'Caballo' },
  { code: 'P', labelEn: 'Pawn', labelEs: 'Peón' },
];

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

  const coordsOptions = createMemo<ReadonlyArray<{ id: BoardCoords; label: string }>>(() => [
    { id: 'corners', label: tr('Corners', 'Esquinas') },
    { id: 'outside', label: tr('Outside', 'Exterior') },
    { id: 'hidden', label: tr('Hidden', 'Ocultas') },
  ]);

  const animOptions = createMemo<ReadonlyArray<{ id: BoardAnimMs; label: string }>>(() => [
    { id: 0, label: tr('Off', 'No') },
    { id: 100, label: tr('Fast', 'Rápida') },
    { id: 180, label: tr('Smooth', 'Suave') },
    { id: 280, label: tr('Calm', 'Lenta') },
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
  const activeBoardColors = createMemo(() => resolveBoardColors(boardPrefs()));
  const activePieceMeta = createMemo(
    () => PIECE_SET_CATALOG.find((p) => p.id === boardPrefs().pieceSet) ?? PIECE_SET_CATALOG[0]
  );
  const boardCustomized = createMemo(() => hasCustomBoardTuning(boardPrefs()));
  const pieceCustomCount = createMemo(() => countPieceCustomizations(boardPrefs()));
  const slotOverrideCount = createMemo(() => Object.keys(boardPrefs().pieceOverrides).length);

  const setLabel = (id: PieceSet) => PIECE_SET_CATALOG.find((p) => p.id === id)?.label ?? id;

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

  const pieceTag = (id: PieceSet) => {
    const entry = PIECE_SET_TAGS[id];
    return lang() === 'es' ? entry.es : entry.en;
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
      <section class="content-box surface-container-low gap-6" style={{ padding: '9px 12px' }}>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2.5">
            <h3 class="title-small on-surface-text" style={{ margin: 0 }}>
              {tr('Instant Look Presets', 'Estilos en un clic')}
            </h3>
            <fieldset class="dc-toggle-group" aria-label={tr('Preset collection', 'Colección de presets')}>
              <button
                type="button"
                class="dc-toggle-chip"
                data-active={presetGroup() === 'original' ? 'true' : 'false'}
                aria-pressed={presetGroup() === 'original' ? 'true' : 'false'}
                onClick={() => setPresetGroup('original')}
              >
                {tr('Original', 'Originales')}
              </button>
              <button
                type="button"
                class="dc-toggle-chip"
                data-active={presetGroup() === 'classic' ? 'true' : 'false'}
                aria-pressed={presetGroup() === 'classic' ? 'true' : 'false'}
                onClick={() => setPresetGroup('classic')}
              >
                {tr('Classic', 'Clásicos')}
              </button>
            </fieldset>
          </div>
          <Show when={boardCustomized() || pieceCustomCount() > 0}>
            <span class="rounded-[6px] bg-[var(--dc-active-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] tabular-nums">
              {tr('Custom setup active', 'Diseño personalizado activo')}
            </span>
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
                  style={{ padding: '7px 8px' }}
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
                      class="pointer-events-none absolute top-0.5 left-0.5 h-3.5 w-3.5 object-contain"
                    />
                    <img
                      src={pieceSvgUrl(preset.pieceSet, 'bK')}
                      alt=""
                      width="14"
                      height="14"
                      class="pointer-events-none absolute right-0.5 bottom-0.5 h-3.5 w-3.5 object-contain"
                    />
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="label-medium on-surface-text leading-tight truncate">{label()}</div>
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
            style={{ padding: props.compact ? '8px 10px' : '10px 12px' }}
          >
            <div class="flex w-full items-center justify-between gap-2">
              <div class="min-w-0 flex items-center gap-2">
                <div class="title-small on-surface-text whitespace-nowrap shrink-0">
                  {tr('Live Preview', 'Vista previa')}
                </div>
                <span class="body-small outline-text truncate">{livePreviewSummary()}</span>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setPreviewOrient((o) => (o === 'white' ? 'black' : 'white'))}
                  class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon"
                  aria-label={tr('Flip preview board', 'Voltear tablero de vista previa')}
                  title={tr('Flip board', 'Voltear tablero')}
                >
                  <FlipVertical2 class="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewFen(PREVIEW_FEN);
                    setPreviewLast(['c7', 'c5']);
                  }}
                  class="dc-tool-btn dc-tool-btn--compact shrink-0"
                >
                  <RotateCcw class="h-3 w-3" aria-hidden="true" />
                  <span>{tr('Reset', 'Restaurar')}</span>
                </button>
              </div>
            </div>

            <ChessboardSolid
              fen={previewFen()}
              orientation={previewOrient()}
              lastMove={previewLast()}
              arrows={[{ from: 'f3', to: 'e5', brush: 'green' }]}
              onMove={handlePreviewMove}
              maxWidth={props.compact ? 188 : 256}
            />
          </div>

          <div
            class="content-box surface-container-low gap-6"
            style={{ padding: props.compact ? '8px 10px' : '10px 12px' }}
          >
            <div class="flex items-center justify-between gap-2">
              <div class="title-small on-surface-text">{tr('Board Feel', 'Comportamiento')}</div>
              <button
                type="button"
                onClick={() => {
                  playChessSound('capture', true);
                  window.setTimeout(() => playChessSound('check', true), 180);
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
                <fieldset
                  class="dc-toggle-group"
                  aria-label={tr('Coordinate placement', 'Ubicación de coordenadas')}
                >
                  <For each={coordsOptions()}>
                    {(opt) => (
                      <button
                        type="button"
                        class="dc-toggle-chip"
                        data-active={boardPrefs().boardCoords === opt.id ? 'true' : 'false'}
                        aria-pressed={boardPrefs().boardCoords === opt.id ? 'true' : 'false'}
                        onClick={() => void updateBoardPrefs({ boardCoords: opt.id })}
                      >
                        {opt.label}
                      </button>
                    )}
                  </For>
                </fieldset>
              </div>

              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="body-small on-surface-variant-text">{tr('Move speed', 'Velocidad')}</span>
                <fieldset
                  class="dc-toggle-group"
                  aria-label={tr('Piece animation speed', 'Velocidad de animación de piezas')}
                >
                  <For each={animOptions()}>
                    {(opt) => (
                      <button
                        type="button"
                        class="dc-toggle-chip"
                        data-active={boardPrefs().boardAnimMs === opt.id ? 'true' : 'false'}
                        aria-pressed={boardPrefs().boardAnimMs === opt.id ? 'true' : 'false'}
                        onClick={() => void updateBoardPrefs({ boardAnimMs: opt.id })}
                      >
                        {opt.label}
                      </button>
                    )}
                  </For>
                </fieldset>
              </div>

              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="body-small on-surface-variant-text">{tr('Corners', 'Esquinas')}</span>
                <fieldset
                  class="dc-toggle-group"
                  aria-label={tr('Board frame corners', 'Radio del marco del tablero')}
                >
                  <For each={radiusOptions()}>
                    {(opt) => (
                      <button
                        type="button"
                        class="dc-toggle-chip"
                        data-active={boardPrefs().boardRadius === opt.id ? 'true' : 'false'}
                        aria-pressed={boardPrefs().boardRadius === opt.id ? 'true' : 'false'}
                        onClick={() => void updateBoardPrefs({ boardRadius: opt.id })}
                      >
                        {opt.label}
                      </button>
                    )}
                  </For>
                </fieldset>
              </div>
            </div>

            <div
              class="grid grid-cols-1 gap-x-3 gap-y-2 pt-1.5 sm:grid-cols-2"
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
              <div class="flex items-center justify-end">
                <DuHoldConfirmButton
                  label={tr('Hold to reset', 'Restablecer')}
                  confirmedLabel={tr('Reset', 'Listo')}
                  icon={() => <RotateCcw class="h-3 w-3" />}
                  onConfirm={() => void resetBoardPrefs()}
                  class="py-1 px-2.5 text-[11.5px] whitespace-nowrap"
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
            <div
              role="tablist"
              aria-label={tr('Board and piece customization tabs', 'Pestañas de personalización')}
              class="dc-subtabs"
            >
              <button
                type="button"
                role="tab"
                class="dc-subtab"
                aria-selected={studioTab() === 'boards' ? 'true' : 'false'}
                onClick={() => setStudioTab('boards')}
              >
                {tr('Boards (28)', 'Tableros (28)')}
              </button>
              <button
                type="button"
                role="tab"
                class="dc-subtab"
                aria-selected={studioTab() === 'board-tune' ? 'true' : 'false'}
                onClick={() => setStudioTab('board-tune')}
              >
                <span>{tr('Board Studio', 'Ajustar tablero')}</span>
                <Show when={boardCustomized()}>
                  <span
                    class="inline-block h-1.5 w-1.5 rounded-full"
                    style={{ background: 'var(--md-sys-color-primary)' }}
                    aria-hidden="true"
                  />
                </Show>
              </button>
              <button
                type="button"
                role="tab"
                class="dc-subtab"
                aria-selected={studioTab() === 'pieces' ? 'true' : 'false'}
                onClick={() => setStudioTab('pieces')}
              >
                {tr('Piece Sets (20)', 'Piezas (20)')}
              </button>
              <button
                type="button"
                role="tab"
                class="dc-subtab"
                aria-selected={studioTab() === 'piece-tune' ? 'true' : 'false'}
                onClick={() => setStudioTab('piece-tune')}
              >
                <span>{tr('Piece Studio', 'Piezas a medida')}</span>
                <Show when={pieceCustomCount() > 0}>
                  <span class="rounded px-1 text-[10px] font-semibold bg-[var(--bg-elevated)] text-[var(--text-primary)] tabular-nums">
                    {pieceCustomCount()}
                  </span>
                </Show>
              </button>
            </div>
          </div>

          {/* ==================== TAB 1: 28 CURATED BOARD THEMES ==================== */}
          <Show when={studioTab() === 'boards'}>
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
              <span class="body-small outline-text tabular-nums">{visibleBoards().length}/28</span>
            </div>

            <div
              class={
                props.compact
                  ? 'dc-scroll-fade grid max-h-[244px] grid-cols-2 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-3 md:grid-cols-4'
                  : 'dc-scroll-fade grid max-h-[372px] grid-cols-2 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-3 md:grid-cols-4'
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
                      class="dc-swatch-card dc-cv-item"
                    >
                      <div
                        class={`dc-board-swatch dc-board-swatch--wide board-theme-${theme.id} h-12 w-full overflow-hidden rounded-lg`}
                      />
                      <div class="label-small on-surface-text leading-tight">{label()}</div>
                    </button>
                  );
                }}
              </For>
            </div>
          </Show>

          {/* ==================== TAB 2: CUSTOM BOARD STUDIO (COLORS, TEXTURE, FRAME, HIGHLIGHTS) ==================== */}
          <Show when={studioTab() === 'board-tune'}>
            <div class="space-y-3.5">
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
                      onInput={(e) => void updateBoardPrefs({ customLightSquare: e.currentTarget.value })}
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
                      onInput={(e) => void updateBoardPrefs({ customDarkSquare: e.currentTarget.value })}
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
                          style={{ padding: '0 8px 0 6px' }}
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

              {/* Surface Texture Overlay (live-rendered in active square colors!) */}
              <div class="space-y-2 pt-3" style={{ 'border-block-start': '1px solid var(--border-subtle)' }}>
                <span class="label-large on-surface-text block">
                  {tr('Surface Texture', 'Textura de superficie')}
                </span>
                <div class="grid grid-cols-4 gap-2">
                  <For each={TEXTURE_CHOICES}>
                    {(tex) => {
                      const active = () => boardPrefs().boardTexture === tex.id;
                      const previewTile = () =>
                        tex.id === 'theme'
                          ? null
                          : buildBoardTextureTile(
                              tex.id,
                              activeBoardColors().light,
                              activeBoardColors().dark
                            );
                      return (
                        <button
                          type="button"
                          data-active={active() ? 'true' : 'false'}
                          aria-pressed={active() ? 'true' : 'false'}
                          onClick={() => void updateBoardPrefs({ boardTexture: tex.id })}
                          class="dc-swatch-card"
                          style={{ padding: '6px' }}
                        >
                          <div
                            class={`h-9 w-full rounded-[6px] overflow-hidden ${
                              tex.id === 'theme'
                                ? `dc-board-swatch dc-board-swatch--wide board-theme-${boardPrefs().boardTheme}`
                                : ''
                            }`}
                            style={
                              previewTile()
                                ? {
                                    'background-color': activeBoardColors().light,
                                    'background-image': previewTile()!.backgroundImage,
                                    'background-size': '36px 36px',
                                    'background-repeat': 'repeat',
                                    'image-rendering': previewTile()!.pixelated ? 'pixelated' : 'auto',
                                  }
                                : undefined
                            }
                          />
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
                  <fieldset class="dc-toggle-group" aria-label={tr('Board frame style', 'Estilo de marco')}>
                    <For each={FRAME_CHOICES}>
                      {(fr) => (
                        <button
                          type="button"
                          class="dc-toggle-chip"
                          data-active={boardPrefs().boardFrame === fr.id ? 'true' : 'false'}
                          aria-pressed={boardPrefs().boardFrame === fr.id ? 'true' : 'false'}
                          onClick={() => void updateBoardPrefs({ boardFrame: fr.id })}
                        >
                          {lang() === 'es' ? fr.labelEs : fr.labelEn}
                        </button>
                      )}
                    </For>
                  </fieldset>
                </div>

                <div class="space-y-1.5">
                  <span class="label-medium on-surface-variant-text block">
                    {tr('Move Highlight', 'Resaltado de jugada')}
                  </span>
                  <div class="flex flex-wrap items-center gap-1">
                    <For each={HIGHLIGHT_CHOICES}>
                      {(hl) => (
                        <button
                          type="button"
                          aria-pressed={boardPrefs().highlightStyle === hl.id ? 'true' : 'false'}
                          onClick={() => void updateBoardPrefs({ highlightStyle: hl.id })}
                          class="dc-filter-pill gap-1"
                          style={{ padding: '0 7px 0 5px', 'font-size': '11.5px' }}
                        >
                          <span
                            class="inline-block h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ background: hl.swatch }}
                            aria-hidden="true"
                          />
                          <span>{lang() === 'es' ? hl.labelEs : hl.labelEn}</span>
                        </button>
                      )}
                    </For>
                  </div>
                </div>
              </div>
            </div>
          </Show>

          {/* ==================== TAB 3: 20 PIECE SETS (WITH BOTH / WHITE / BLACK SPLIT TARGET) ==================== */}
          <Show when={studioTab() === 'pieces'}>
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
                <fieldset
                  class="dc-toggle-group"
                  aria-label={tr('Piece set side target', 'Lado objetivo del set de piezas')}
                >
                  <For
                    each={[
                      { id: 'both' as const, labelEn: 'Both', labelEs: 'Ambas' },
                      { id: 'white' as const, labelEn: 'White', labelEs: 'Blancas' },
                      { id: 'black' as const, labelEn: 'Black', labelEs: 'Negras' },
                    ]}
                  >
                    {(opt) => (
                      <button
                        type="button"
                        class="dc-toggle-chip"
                        data-active={pieceTarget() === opt.id ? 'true' : 'false'}
                        aria-pressed={pieceTarget() === opt.id ? 'true' : 'false'}
                        onClick={() => setPieceTarget(opt.id)}
                      >
                        {lang() === 'es' ? opt.labelEs : opt.labelEn}
                      </button>
                    )}
                  </For>
                </fieldset>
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
                  ? 'dc-scroll-fade grid max-h-[240px] grid-cols-2 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-3'
                  : 'dc-scroll-fade grid max-h-[348px] grid-cols-2 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-3 xl:grid-cols-4'
              }
            >
              <For each={visiblePieces()}>
                {(set) => {
                  const selected = () => isPieceSetSelectedForTarget(set.id);
                  return (
                    <button
                      type="button"
                      data-active={selected() ? 'true' : 'false'}
                      aria-pressed={selected() ? 'true' : 'false'}
                      onClick={() => applyPieceSetForTarget(set.id)}
                      class="dc-swatch-card dc-cv-item"
                    >
                      <div class="dc-piece-strip">
                        <img
                          src={pieceSvgUrl(set.id, 'wK')}
                          alt={`${set.label} ${tr('White King', 'Rey blanco')}`}
                          width="26"
                          height="26"
                          loading="lazy"
                          decoding="async"
                          class={`h-6 w-6 object-contain ${set.id === 'pixel' ? '[image-rendering:pixelated]' : ''}`}
                        />
                        <img
                          src={pieceSvgUrl(set.id, 'wQ')}
                          alt={`${set.label} ${tr('White Queen', 'Dama blanca')}`}
                          width="26"
                          height="26"
                          loading="lazy"
                          decoding="async"
                          class={`h-6 w-6 object-contain ${set.id === 'pixel' ? '[image-rendering:pixelated]' : ''}`}
                        />
                        <img
                          src={pieceSvgUrl(set.id, 'wN')}
                          alt={`${set.label} ${tr('White Knight', 'Caballo blanco')}`}
                          width="26"
                          height="26"
                          loading="lazy"
                          decoding="async"
                          class={`h-6 w-6 object-contain ${set.id === 'pixel' ? '[image-rendering:pixelated]' : ''}`}
                        />
                        <img
                          src={pieceSvgUrl(set.id, 'bN')}
                          alt={`${set.label} ${tr('Black Knight', 'Caballo negro')}`}
                          width="26"
                          height="26"
                          loading="lazy"
                          decoding="async"
                          class={`h-6 w-6 object-contain ${set.id === 'pixel' ? '[image-rendering:pixelated]' : ''}`}
                        />
                      </div>
                      <div class="min-w-0">
                        <div class="label-medium on-surface-text leading-tight">{set.label}</div>
                        <div class="body-small outline-text leading-tight mt-0.5">{pieceTag(set.id)}</div>
                      </div>
                    </button>
                  );
                }}
              </For>
            </div>
          </Show>

          {/* ==================== TAB 4: PIECE STUDIO (GENERAL + INDIVIDUAL PER-PIECE CUSTOMIZER) ==================== */}
          <Show when={studioTab() === 'piece-tune'}>
            <div class="space-y-3.5">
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
                    value={boardPrefs().pieceScale}
                    unit="%"
                    onChange={(v) => void updateBoardPrefs({ pieceScale: v })}
                  />

                  <div class="space-y-1.5">
                    <span class="text-[11.5px] font-medium text-[var(--text-secondary)] block">
                      {tr('Piece shadow', 'Sombra de piezas')}
                    </span>
                    <fieldset class="dc-toggle-group" aria-label={tr('Piece shadow', 'Sombra de piezas')}>
                      <For each={SHADOW_CHOICES}>
                        {(sh) => (
                          <button
                            type="button"
                            class="dc-toggle-chip"
                            data-active={boardPrefs().pieceShadow === sh.id ? 'true' : 'false'}
                            aria-pressed={boardPrefs().pieceShadow === sh.id ? 'true' : 'false'}
                            onClick={() => void updateBoardPrefs({ pieceShadow: sh.id })}
                          >
                            {lang() === 'es' ? sh.labelEs : sh.labelEn}
                          </button>
                        )}
                      </For>
                    </fieldset>
                  </div>
                </div>

                {/* White & Black Side Tint Swatches */}
                <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div class="space-y-1">
                    <span class="text-[11.5px] font-medium text-[var(--text-secondary)] block">
                      {tr('White pieces tint', 'Tono de blancas')}
                    </span>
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

                  <div class="space-y-1">
                    <span class="text-[11.5px] font-medium text-[var(--text-secondary)] block">
                      {tr('Black pieces tint', 'Tono de negras')}
                    </span>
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
                      <span class="rounded-[5px] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--text-secondary)] tabular-nums">
                        {slotOverrideCount()} {tr('custom', 'activas')}
                      </span>
                    </Show>
                  </div>

                  <fieldset
                    class="dc-toggle-group"
                    aria-label={tr('Piece selection scope', 'Modo de selección de pieza')}
                  >
                    <button
                      type="button"
                      class="dc-toggle-chip"
                      data-active={overrideScope() === 'slot' ? 'true' : 'false'}
                      aria-pressed={overrideScope() === 'slot' ? 'true' : 'false'}
                      onClick={() => setOverrideScope('slot')}
                    >
                      {tr('12 Individual', '12 Individuales')}
                    </button>
                    <button
                      type="button"
                      class="dc-toggle-chip"
                      data-active={overrideScope() === 'type' ? 'true' : 'false'}
                      aria-pressed={overrideScope() === 'type' ? 'true' : 'false'}
                      onClick={() => setOverrideScope('type')}
                    >
                      {tr('6 Types (W+B)', '6 Tipos (B+N)')}
                    </button>
                  </fieldset>
                </div>

                {/* Piece Selector Rack */}
                <Show
                  when={overrideScope() === 'slot'}
                  fallback={
                    <div class="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                      <For each={PIECE_TYPES}>
                        {(pt) => {
                          const wSlot = `w${pt.code}` as PieceSlot;
                          const bSlot = `b${pt.code}` as PieceSlot;
                          const wVis = () => resolvePieceVisual(boardPrefs(), wSlot);
                          const bVis = () => resolvePieceVisual(boardPrefs(), bSlot);
                          const hasCustom = () => wVis().hasSlotOverride || bVis().hasSlotOverride;
                          const active = () => selectedType() === pt.code;
                          return (
                            <button
                              type="button"
                              data-active={active() ? 'true' : 'false'}
                              aria-pressed={active() ? 'true' : 'false'}
                              onClick={() => setSelectedType(pt.code)}
                              class="dc-swatch-card dc-piece-cell relative items-center justify-center"
                              style={{ padding: '6px 4px', gap: '3px' }}
                            >
                              <Show when={hasCustom()}>
                                <span
                                  class="absolute top-1 right-1 h-1.5 w-1.5 rounded-full"
                                  style={{ background: 'var(--md-sys-color-primary)' }}
                                  aria-hidden="true"
                                />
                              </Show>
                              <div class="flex items-center justify-center gap-0.5">
                                <img
                                  src={wVis().src}
                                  alt=""
                                  class={`h-6 w-6 object-contain ${wVis().isPixel ? '[image-rendering:pixelated]' : ''}`}
                                  style={{ filter: wVis().filter || undefined }}
                                />
                                <img
                                  src={bVis().src}
                                  alt=""
                                  class={`h-6 w-6 object-contain ${bVis().isPixel ? '[image-rendering:pixelated]' : ''}`}
                                  style={{ filter: bVis().filter || undefined }}
                                />
                              </div>
                              <span class="text-[10.5px] font-semibold text-[#181a1f]">
                                {lang() === 'es' ? pt.labelEs : pt.labelEn}
                              </span>
                            </button>
                          );
                        }}
                      </For>
                    </div>
                  }
                >
                  <div class="space-y-1.5">
                    <div class="grid grid-cols-6 gap-1.5">
                      <For each={WHITE_SLOTS}>
                        {(slot) => {
                          const vis = () => resolvePieceVisual(boardPrefs(), slot);
                          const active = () => selectedSlot() === slot;
                          const label = () => (lang() === 'es' ? SLOT_LABELS[slot].es : SLOT_LABELS[slot].en);
                          return (
                            <button
                              type="button"
                              data-active={active() ? 'true' : 'false'}
                              aria-pressed={active() ? 'true' : 'false'}
                              aria-label={label()}
                              title={label()}
                              onClick={() => setSelectedSlot(slot)}
                              class="dc-swatch-card dc-piece-cell relative items-center justify-center"
                              style={{ padding: '5px' }}
                            >
                              <Show when={vis().hasSlotOverride}>
                                <span
                                  class="absolute top-1 right-1 h-1.5 w-1.5 rounded-full"
                                  style={{ background: 'var(--md-sys-color-primary)' }}
                                  aria-hidden="true"
                                />
                              </Show>
                              <img
                                src={vis().src}
                                alt={label()}
                                class={`h-7 w-7 object-contain ${vis().isPixel ? '[image-rendering:pixelated]' : ''}`}
                                style={{
                                  filter: vis().filter || undefined,
                                  transform:
                                    vis().scalePct !== 100
                                      ? `scale(${(vis().scalePct / 100).toFixed(2)})`
                                      : undefined,
                                }}
                              />
                            </button>
                          );
                        }}
                      </For>
                    </div>

                    <div class="grid grid-cols-6 gap-1.5">
                      <For each={BLACK_SLOTS}>
                        {(slot) => {
                          const vis = () => resolvePieceVisual(boardPrefs(), slot);
                          const active = () => selectedSlot() === slot;
                          const label = () => (lang() === 'es' ? SLOT_LABELS[slot].es : SLOT_LABELS[slot].en);
                          return (
                            <button
                              type="button"
                              data-active={active() ? 'true' : 'false'}
                              aria-pressed={active() ? 'true' : 'false'}
                              aria-label={label()}
                              title={label()}
                              onClick={() => setSelectedSlot(slot)}
                              class="dc-swatch-card dc-piece-cell relative items-center justify-center"
                              style={{ padding: '5px' }}
                            >
                              <Show when={vis().hasSlotOverride}>
                                <span
                                  class="absolute top-1 right-1 h-1.5 w-1.5 rounded-full"
                                  style={{ background: 'var(--md-sys-color-primary)' }}
                                  aria-hidden="true"
                                />
                              </Show>
                              <img
                                src={vis().src}
                                alt={label()}
                                class={`h-7 w-7 object-contain ${vis().isPixel ? '[image-rendering:pixelated]' : ''}`}
                                style={{
                                  filter: vis().filter || undefined,
                                  transform:
                                    vis().scalePct !== 100
                                      ? `scale(${(vis().scalePct / 100).toFixed(2)})`
                                      : undefined,
                                }}
                              />
                            </button>
                          );
                        }}
                      </For>
                    </div>
                  </div>
                </Show>

                {/* Selected Piece Inspector Card */}
                <div class="dc-row-card space-y-2.5" style={{ padding: '10px 12px' }}>
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2 min-w-0">
                      <img
                        src={resolvePieceVisual(boardPrefs(), primaryEditSlot()).src}
                        alt=""
                        class="h-6 w-6 shrink-0 object-contain"
                        style={{
                          filter: resolvePieceVisual(boardPrefs(), primaryEditSlot()).filter || undefined,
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
                        <button
                          type="button"
                          onClick={mirrorSlotToOpponent}
                          class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                          title={tr(
                            'Copy set & size to opponent piece',
                            'Copiar set y tamaño a la pieza rival'
                          )}
                        >
                          <Copy class="h-3 w-3" aria-hidden="true" />
                          <span>{tr('Mirror', 'Espejar')}</span>
                        </button>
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

                  {/* Per-piece Set + Quick chips */}
                  <div class="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={tr('Piece style override', 'Estilo de esta pieza')}
                      class="du-custom-select flex-1 min-w-[160px]"
                      value={primaryOverride().set ?? ''}
                      onChange={(e) => {
                        const val = e.currentTarget.value;
                        patchTargetOverrides({ set: val ? (val as PieceSet) : null });
                      }}
                    >
                      <option value="">
                        {tr('Inherit side default set', 'Usar set por defecto del bando')}
                      </option>
                      <For each={PIECE_SET_CATALOG}>
                        {(set) => <option value={set.id}>{set.label}</option>}
                      </For>
                    </select>

                    <div class="flex flex-wrap items-center gap-1">
                      <For each={QUICK_OVERRIDE_SETS}>
                        {(sid) => (
                          <button
                            type="button"
                            aria-pressed={primaryOverride().set === sid ? 'true' : 'false'}
                            onClick={() =>
                              patchTargetOverrides({ set: primaryOverride().set === sid ? null : sid })
                            }
                            class="dc-filter-pill"
                            style={{ 'block-size': '25px', padding: '0 8px', 'font-size': '11px' }}
                          >
                            {setLabel(sid)}
                          </button>
                        )}
                      </For>
                    </div>
                  </div>

                  {/* Per-piece Tint + Per-piece Scale */}
                  <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2 items-center">
                    <div class="space-y-1">
                      <span class="text-[11px] font-medium text-[var(--text-muted)] block">
                        {tr('Piece color tint', 'Tono individual')}
                      </span>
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

import type { BoardAnimMs, BoardCoords, BoardRadius, PieceSet } from '@escaque/shared';
import { Chess } from 'chess.js';
import { ChevronRight, RotateCcw, Volume2 } from 'lucide-solid';
import { createMemo, createSignal, For, Show } from 'solid-js';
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
import { DuHoldConfirmButton, DuSwitch } from '../devand/DevandPrimitives';
import { ChessboardSolid } from './ChessboardSolid';

export interface BoardStudioProps {
  compact?: boolean;
}

const PREVIEW_FEN = 'r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P1B2/2PBPN2/PP1N1PPP/R2QK2R w KQ - 4 8';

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

export function BoardStudio(props: BoardStudioProps) {
  const [previewFen, setPreviewFen] = createSignal(PREVIEW_FEN);
  const [previewLast, setPreviewLast] = createSignal<[string, string] | null>(['c7', 'c5']);
  const [presetGroup, setPresetGroup] = createSignal<StyleGroup>('original');
  const [galleryTab, setGalleryTab] = createSignal<'pieces' | 'boards'>('boards');
  const [pieceFilter, setPieceFilter] = createSignal<'all' | StyleGroup>('all');
  const [boardCategory, setBoardCategory] = createSignal<'all' | BoardThemeCategory>('all');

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
  const activePieceMeta = createMemo(
    () => PIECE_SET_CATALOG.find((p) => p.id === boardPrefs().pieceSet) ?? PIECE_SET_CATALOG[0]
  );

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

      {/* ==================== ZERO-SLICING BALANCED TWO-COLUMN STUDIO ==================== */}
      <div class={props.compact ? 'space-y-3' : 'grid grid-cols-1 items-start gap-3 lg:grid-cols-12'}>
        {/* Left: Sticky Live Preview + Compact Board Feel (fits 100% cleanly above 900px fold!) */}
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
                <span class="body-small outline-text truncate">
                  {activePieceMeta().label} · {getBoardThemeLabel(activeBoardMeta())}
                </span>
              </div>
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

            <ChessboardSolid
              fen={previewFen()}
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

        {/* Right: Clean Toggle Studio (Board Themes 28 | Piece Sets 20) — ZERO bottom-fold chopping! */}
        <section
          class={`content-box surface-container-low gap-10 ${props.compact ? '' : 'lg:col-span-7'}`}
          style={{ padding: '14px' }}
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <fieldset
              class="dc-toggle-group"
              aria-label={tr('Choose piece sets or board themes', 'Elegir sets de piezas o temas de tablero')}
            >
              <button
                type="button"
                class="dc-toggle-chip"
                data-active={galleryTab() === 'boards' ? 'true' : 'false'}
                aria-pressed={galleryTab() === 'boards' ? 'true' : 'false'}
                onClick={() => setGalleryTab('boards')}
              >
                {tr('Board Themes (28)', 'Tableros (28)')}
              </button>
              <button
                type="button"
                class="dc-toggle-chip"
                data-active={galleryTab() === 'pieces' ? 'true' : 'false'}
                aria-pressed={galleryTab() === 'pieces' ? 'true' : 'false'}
                onClick={() => setGalleryTab('pieces')}
              >
                {tr('Piece Sets (20)', 'Piezas (20)')}
              </button>
            </fieldset>

            <span class="body-small outline-text tabular-nums shrink-0">
              {galleryTab() === 'pieces'
                ? `${visiblePieces().length}/20 SVG`
                : `${visibleBoards().length}/28`}
            </span>
          </div>

          {/* GALLERY 1: 20 PIECE SETS WITH HARMONIZED ALTERNATING SLATE CHECKERBOARD STRIP */}
          <Show when={galleryTab() === 'pieces'}>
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

            <div
              class={
                props.compact
                  ? 'dc-scroll-fade grid max-h-[244px] grid-cols-2 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-3'
                  : 'dc-scroll-fade grid max-h-[356px] grid-cols-2 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-3 xl:grid-cols-4'
              }
            >
              <For each={visiblePieces()}>
                {(set) => {
                  const selected = () => boardPrefs().pieceSet === set.id;
                  return (
                    <button
                      type="button"
                      data-active={selected() ? 'true' : 'false'}
                      aria-pressed={selected() ? 'true' : 'false'}
                      onClick={() => {
                        void updateBoardPrefs({ pieceSet: set.id });
                        showToast(tr(`Pieces: ${set.label}`, `Piezas: ${set.label}`), 'info', {
                          duration: 1500,
                        });
                      }}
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

            {/* Quiet footer cue to switch directly to the 28 Board Themes */}
            <div
              class="flex flex-wrap items-center justify-between gap-2 pt-2.5"
              style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
            >
              <div class="flex items-center gap-2.5 min-w-0">
                <div
                  class={`dc-board-swatch board-theme-${activeBoardMeta().id} h-6 w-6 shrink-0 overflow-hidden rounded-[5px]`}
                />
                <span class="body-small on-surface-variant-text truncate">
                  {tr('Active board:', 'Tablero activo:')}{' '}
                  <strong class="on-surface-text font-medium">{getBoardThemeLabel(activeBoardMeta())}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setGalleryTab('boards')}
                class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal shrink-0"
              >
                <span>{tr('Browse 28 board themes', 'Ver 28 tableros')}</span>
                <ChevronRight class="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
              </button>
            </div>
          </Show>

          {/* GALLERY 2: 28 BOARD THEMES (10 ORIGINAL TEXTURED + 18 FLAT CALIBRATED) */}
          <Show when={galleryTab() === 'boards'}>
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

            <div
              class={
                props.compact
                  ? 'dc-scroll-fade grid max-h-[244px] grid-cols-2 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-3 md:grid-cols-4'
                  : 'dc-scroll-fade grid max-h-[376px] grid-cols-2 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-3 md:grid-cols-4'
              }
            >
              <For each={visibleBoards()}>
                {(theme) => {
                  const selected = () => boardPrefs().boardTheme === theme.id;
                  const label = () => getBoardThemeLabel(theme);
                  return (
                    <button
                      type="button"
                      data-active={selected() ? 'true' : 'false'}
                      aria-pressed={selected() ? 'true' : 'false'}
                      onClick={() => {
                        void updateBoardPrefs({ boardTheme: theme.id });
                        showToast(tr(`Board: ${label()}`, `Tablero: ${label()}`), 'info', {
                          duration: 1500,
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

            {/* Quiet footer cue to switch directly to the 20 Piece Sets */}
            <div
              class="flex flex-wrap items-center justify-between gap-2 pt-2.5"
              style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
            >
              <div class="flex items-center gap-2.5 min-w-0">
                <img
                  src={pieceSvgUrl(activePieceMeta().id, 'wN')}
                  alt=""
                  width="22"
                  height="22"
                  class="h-5 w-5 shrink-0 object-contain"
                />
                <span class="body-small on-surface-variant-text truncate">
                  {tr('Active pieces:', 'Piezas activas:')}{' '}
                  <strong class="on-surface-text font-medium">{activePieceMeta().label}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setGalleryTab('pieces')}
                class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal shrink-0"
              >
                <span>{tr('Browse 20 piece sets', 'Ver 20 sets de piezas')}</span>
                <ChevronRight class="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
              </button>
            </div>
          </Show>
        </section>
      </div>
    </div>
  );
}

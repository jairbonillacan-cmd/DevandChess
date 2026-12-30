import type { BoardAnimMs, BoardCoords, BoardRadius, PieceSet } from '@escaque/shared';
import { Chess } from 'chess.js';
import { RotateCcw, Volume2 } from 'lucide-solid';
import { createMemo, createSignal, For } from 'solid-js';
import {
  BOARD_THEME_CATALOG,
  type BoardThemeCategory,
  CURATED_PRESETS,
  getBoardThemeLabel,
  getBoardThemeMeta,
  PIECE_SET_CATALOG,
  pieceSvgUrl,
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

/** Concise 1-2 word descriptors guaranteed never to clip at any viewport width */
const PIECE_SET_TAGS: Record<PieceSet, { en: string; es: string }> = {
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

/** Short single-row preset titles & compact mode tags so all 6 fit cleanly in 1 row */
const PRESET_SHORT: Record<string, { en: string; es: string; tagEn: string; tagEs: string }> = {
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
    { id: 'classic', label: tr('Classic', 'Clásico') },
    { id: 'wood', label: tr('Wood', 'Madera') },
    { id: 'modern', label: tr('Modern', 'Moderno') },
    { id: 'soft', label: tr('Soft', 'Suave') },
  ]);

  const visibleBoards = createMemo(() => {
    const cat = boardCategory();
    if (cat === 'all') return BOARD_THEME_CATALOG;
    return BOARD_THEME_CATALOG.filter((b) => b.category === cat);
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

  return (
    <div class="space-y-4">
      {/* ==================== 6 ONE-CLICK PRESETS IN ONE SINGLE 6-COLUMN ROW ==================== */}
      <section class="content-box surface-container-low gap-10" style={{ padding: '12px 14px' }}>
        <div class="flex items-center justify-between gap-2">
          <h3 class="title-small on-surface-text" style={{ margin: 0 }}>
            {tr('Instant Look Presets', 'Estilos en un clic')}
          </h3>
          <span class="body-small outline-text">
            {tr('Board · Pieces · Theme', 'Tablero · Piezas · Tema')}
          </span>
        </div>

        <div
          class={
            props.compact
              ? 'grid grid-cols-2 gap-2 sm:grid-cols-3'
              : 'grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6'
          }
        >
          <For each={CURATED_PRESETS}>
            {(preset) => {
              const boardMeta = getBoardThemeMeta(preset.boardTheme);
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
                  title={lang() === 'es' ? preset.noteEs : preset.noteEn}
                >
                  <div class="relative grid h-9 w-9 shrink-0 grid-cols-2 overflow-hidden rounded-lg shadow-xs">
                    <span style={{ background: boardMeta.light }} />
                    <span style={{ background: boardMeta.dark }} />
                    <span style={{ background: boardMeta.dark }} />
                    <span style={{ background: boardMeta.light }} />
                    <img
                      src={pieceSvgUrl(preset.pieceSet, 'wN')}
                      alt=""
                      width="16"
                      height="16"
                      class="pointer-events-none absolute top-0.5 left-0.5 h-4 w-4 object-contain"
                    />
                    <img
                      src={pieceSvgUrl(preset.pieceSet, 'bK')}
                      alt=""
                      width="16"
                      height="16"
                      class="pointer-events-none absolute right-0.5 bottom-0.5 h-4 w-4 object-contain"
                    />
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="label-medium on-surface-text leading-tight">{label()}</div>
                    <div class="body-small outline-text leading-tight mt-0.5">{sub()}</div>
                  </div>
                </button>
              );
            }}
          </For>
        </div>
      </section>

      <div class={props.compact ? 'space-y-4' : 'grid grid-cols-1 items-start gap-4 lg:grid-cols-12'}>
        {/* Left column (or top 2-col row in compact modal): Live Interactive Preview + Board Feel */}
        <div
          class={
            props.compact
              ? 'grid grid-cols-1 items-start gap-3 md:grid-cols-2'
              : 'space-y-3 lg:col-span-5 lg:sticky lg:top-[64px]'
          }
        >
          <div class="content-box surface-container-low gap-10 items-center" style={{ padding: '14px' }}>
            <div class="flex w-full items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="title-small on-surface-text">{tr('Live Preview', 'Vista previa')}</div>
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
              maxWidth={props.compact ? 250 : 350}
            />
          </div>

          <div class="content-box surface-container-low gap-10" style={{ padding: '14px' }}>
            <div class="title-small on-surface-text">{tr('Board Feel', 'Comportamiento')}</div>

            {/* Compact single-row segmented groups — never wrap an orphan option onto row 2 */}
            <div class="space-y-2.5">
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

            <div class="simple-container direction-column gap-8 pt-1">
              <DuSwitch
                checked={boardPrefs().showDestinations}
                onChange={(checked) => void updateBoardPrefs({ showDestinations: checked })}
                label={tr('Legal move dots', 'Destinos legales')}
              />
              <DuSwitch
                checked={boardPrefs().showLastMove}
                onChange={(checked) => void updateBoardPrefs({ showLastMove: checked })}
                label={tr('Last move highlight', 'Resaltar última jugada')}
              />
              <div class="simple-container justify-between align-center wrap gap-8">
                <DuSwitch
                  checked={boardPrefs().soundEnabled}
                  onChange={(checked) => void updateBoardPrefs({ soundEnabled: checked })}
                  label={tr('Board audio', 'Sonido del tablero')}
                />
                <button
                  type="button"
                  onClick={() => {
                    playChessSound('capture', true);
                    window.setTimeout(() => playChessSound('check', true), 180);
                  }}
                  class="dc-tool-btn dc-tool-btn--compact"
                >
                  <Volume2 class="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tr('Test', 'Probar')}</span>
                </button>
              </div>
            </div>

            <div class="pt-1">
              <DuHoldConfirmButton
                label={tr('Hold to reset board', 'Mantén para restablecer')}
                confirmedLabel={tr('Board reset', 'Restablecido')}
                icon={() => <RotateCcw class="h-3.5 w-3.5" />}
                onConfirm={() => void resetBoardPrefs()}
                class="w-full justify-center"
              />
            </div>
          </div>
        </div>

        {/* Right column (or full-width below in compact modal): 14 Piece Sets + 18 Board Themes */}
        <div class={props.compact ? 'space-y-4' : 'space-y-4 lg:col-span-7'}>
          {/* 14 Piece Sets — generous card width so zero names or tags ever clip */}
          <div class="content-box surface-container-low gap-10" style={{ padding: '14px' }}>
            <div class="simple-container justify-between align-center gap-8">
              <h3 class="title-small on-surface-text" style={{ margin: 0 }}>
                {tr('Piece Sets', 'Sets de Piezas')}
              </h3>
              <span class="body-small outline-text tabular-nums shrink-0">14 SVG</span>
            </div>

            <div
              class={
                props.compact
                  ? 'grid grid-cols-2 gap-2 sm:grid-cols-3'
                  : 'grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4'
              }
            >
              <For each={PIECE_SET_CATALOG}>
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
                      <div
                        class="grid grid-cols-4 items-center justify-items-center rounded-[8px] p-1"
                        style={{
                          background:
                            'linear-gradient(135deg, rgba(226,231,236,0.92) 50%, rgba(142,162,175,0.92) 50%)',
                        }}
                      >
                        <img
                          src={pieceSvgUrl(set.id, 'wK')}
                          alt={`${set.label} ${tr('White King', 'Rey blanco')}`}
                          width="26"
                          height="26"
                          loading="lazy"
                          decoding="async"
                          class="h-6 w-6 object-contain"
                        />
                        <img
                          src={pieceSvgUrl(set.id, 'wQ')}
                          alt={`${set.label} ${tr('White Queen', 'Dama blanca')}`}
                          width="26"
                          height="26"
                          loading="lazy"
                          decoding="async"
                          class="h-6 w-6 object-contain"
                        />
                        <img
                          src={pieceSvgUrl(set.id, 'wN')}
                          alt={`${set.label} ${tr('White Knight', 'Caballo blanco')}`}
                          width="26"
                          height="26"
                          loading="lazy"
                          decoding="async"
                          class="h-6 w-6 object-contain"
                        />
                        <img
                          src={pieceSvgUrl(set.id, 'bN')}
                          alt={`${set.label} ${tr('Black Knight', 'Caballo negro')}`}
                          width="26"
                          height="26"
                          loading="lazy"
                          decoding="async"
                          class="h-6 w-6 object-contain"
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
          </div>

          {/* 18 Curated Board Themes — 4 spacious columns (~134px inner text) so 0/18 names ever clip */}
          <div class="content-box surface-container-low gap-10" style={{ padding: '14px' }}>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="title-small on-surface-text" style={{ margin: 0 }}>
                {tr('Board Themes', 'Temas de Tablero')}
              </h3>
              <span class="body-small outline-text tabular-nums shrink-0">{visibleBoards().length}/18</span>
            </div>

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

            <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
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
                      <div class="grid h-12 w-full grid-cols-2 overflow-hidden rounded-lg">
                        <span style={{ background: theme.light }} />
                        <span style={{ background: theme.dark }} />
                        <span style={{ background: theme.dark }} />
                        <span style={{ background: theme.light }} />
                      </div>
                      <div class="label-small on-surface-text leading-tight">{label()}</div>
                    </button>
                  );
                }}
              </For>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

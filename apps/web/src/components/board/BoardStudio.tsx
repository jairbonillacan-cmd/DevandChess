import type { BoardAnimMs, BoardCoords, BoardRadius } from '@escaque/shared';
import { Chess } from 'chess.js';
import { RotateCcw, Sparkles, Volume2 } from 'lucide-solid';
import { createMemo, createSignal, For } from 'solid-js';
import {
  BOARD_THEME_CATALOG,
  type BoardThemeCategory,
  CURATED_PRESETS,
  getBoardThemeLabel,
  getBoardThemeMeta,
  getPieceSetSubtitle,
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
import { DuHoldConfirmButton, DuPrettyChoice, DuSwitch } from '../devand/DevandPrimitives';
import { ChessboardSolid } from './ChessboardSolid';

export interface BoardStudioProps {
  compact?: boolean;
}

const PREVIEW_FEN = 'r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P1B2/2PBPN2/PP1N1PPP/R2QK2R w KQ - 4 8';

export function BoardStudio(props: BoardStudioProps) {
  const [previewFen, setPreviewFen] = createSignal(PREVIEW_FEN);
  const [previewLast, setPreviewLast] = createSignal<[string, string] | null>(['c7', 'c5']);
  const [boardCategory, setBoardCategory] = createSignal<'all' | BoardThemeCategory>('all');

  const coordsOptions = createMemo<ReadonlyArray<{ id: BoardCoords; label: string }>>(() => [
    { id: 'corners', label: tr('Corners', 'Esquinas') },
    { id: 'outside', label: tr('Outside', 'Exterior') },
    { id: 'hidden', label: tr('Hidden', 'Ocultas') },
  ]);

  const animOptions = createMemo<ReadonlyArray<{ id: string; label: string }>>(() => [
    { id: '0', label: tr('Instant', 'Instant.') },
    { id: '100', label: tr('Fast', 'Rápida') },
    { id: '180', label: tr('Smooth', 'Suave') },
    { id: '280', label: tr('Calm', 'Pausada') },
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

  return (
    <div class="space-y-5">
      {/* ==================== 6 ONE-CLICK CURATED PRESETS ("INSTANT LOOK") ==================== */}
      <section class="content-box surface-container-low border-radius-24 padding-16 gap-12">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="title-small on-surface-text flex items-center gap-2" style={{ margin: 0 }}>
              <Sparkles class="h-4 w-4 primary-text" />
              <span>{tr('Instant Look Presets', 'Estilos en un clic')}</span>
            </h3>
            <p class="body-small outline-text mt-0.5" style={{ margin: 0 }}>
              {tr(
                'Set board, pieces, app palette, and light or dark mode together in one click.',
                'Aplica tablero, piezas, paleta y modo claro u oscuro en armonía con un solo clic.'
              )}
            </p>
          </div>
        </div>

        <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          <For each={CURATED_PRESETS}>
            {(preset) => {
              const boardMeta = getBoardThemeMeta(preset.boardTheme);
              const isActive = () =>
                boardPrefs().boardTheme === preset.boardTheme &&
                boardPrefs().pieceSet === preset.pieceSet &&
                devandTheme() === preset.devandTheme &&
                resolvedScheme() === preset.scheme;
              const label = () => (lang() === 'es' ? preset.labelEs : preset.labelEn);
              const note = () => (lang() === 'es' ? preset.noteEs : preset.noteEn);
              return (
                <button
                  type="button"
                  data-active={isActive() ? 'true' : 'false'}
                  aria-pressed={isActive() ? 'true' : 'false'}
                  onClick={() => void applyCuratedPreset(preset)}
                  class="dc-preset-card anim-ripple"
                >
                  <div class="relative grid h-12 w-12 shrink-0 grid-cols-2 overflow-hidden rounded-xl shadow-sm">
                    <span style={{ background: boardMeta.light }} />
                    <span style={{ background: boardMeta.dark }} />
                    <span style={{ background: boardMeta.dark }} />
                    <span style={{ background: boardMeta.light }} />
                    <img
                      src={pieceSvgUrl(preset.pieceSet, 'wN')}
                      alt=""
                      class="pointer-events-none absolute top-0.5 left-0.5 h-5 w-5 object-contain"
                    />
                    <img
                      src={pieceSvgUrl(preset.pieceSet, 'bK')}
                      alt=""
                      class="pointer-events-none absolute right-0.5 bottom-0.5 h-5 w-5 object-contain"
                    />
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5">
                      <span class="truncate label-large on-surface-text">{label()}</span>
                    </div>
                    <div class="truncate body-small outline-text">{note()}</div>
                  </div>
                </button>
              );
            }}
          </For>
        </div>
      </section>

      <div class="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Left column: Live Interactive Preview + Simple Behavior Controls */}
        <div class={`space-y-4 lg:col-span-5 ${props.compact ? '' : 'lg:sticky lg:top-[76px]'}`}>
          <div class="content-box surface-container-low border-radius-24 padding-16 gap-12 items-center">
            <div class="flex w-full flex-wrap items-center justify-between gap-3">
              <div class="min-w-0 flex-1">
                <div class="title-small on-surface-text">{tr('Live preview', 'Vista previa')}</div>
                <div class="body-small outline-text">
                  {tr('Move pieces to test feel and sound', 'Mueve piezas para probar tacto y sonido')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPreviewFen(PREVIEW_FEN);
                  setPreviewLast(['c7', 'c5']);
                }}
                class="style-7 slim rounded surface-container anim-ripple shrink-0"
              >
                <RotateCcw class="h-3.5 w-3.5" />
                <span>{tr('Reset', 'Restaurar')}</span>
              </button>
            </div>

            <ChessboardSolid
              fen={previewFen()}
              lastMove={previewLast()}
              arrows={[{ from: 'f3', to: 'e5', brush: 'green' }]}
              onMove={handlePreviewMove}
              maxWidth={props.compact ? 300 : 370}
            />
          </div>

          <div class="content-box surface-container-low border-radius-24 padding-16 gap-12">
            <div class="title-small on-surface-text">{tr('Board feel', 'Comportamiento del tablero')}</div>

            <div class="space-y-2.5">
              <div class="simple-container justify-between align-center wrap gap-8">
                <span class="body-small on-surface-variant-text">{tr('Coordinates', 'Coordenadas')}</span>
                <DuPrettyChoice
                  ariaLabel={tr('Coordinate placement', 'Ubicación de coordenadas')}
                  value={boardPrefs().boardCoords}
                  onChange={(v) => void updateBoardPrefs({ boardCoords: v })}
                  options={coordsOptions()}
                />
              </div>

              <div class="simple-container justify-between align-center wrap gap-8">
                <span class="body-small on-surface-variant-text">
                  {tr('Move animation', 'Animación de pieza')}
                </span>
                <DuPrettyChoice
                  ariaLabel={tr('Piece animation speed', 'Velocidad de animación de piezas')}
                  value={String(boardPrefs().boardAnimMs)}
                  onChange={(v) => void updateBoardPrefs({ boardAnimMs: Number(v) as BoardAnimMs })}
                  options={animOptions()}
                />
              </div>

              <div class="simple-container justify-between align-center wrap gap-8">
                <span class="body-small on-surface-variant-text">{tr('Board corners', 'Esquinas')}</span>
                <DuPrettyChoice
                  ariaLabel={tr('Board frame corners', 'Radio del marco del tablero')}
                  value={boardPrefs().boardRadius}
                  onChange={(v) => void updateBoardPrefs({ boardRadius: v })}
                  options={radiusOptions()}
                />
              </div>
            </div>

            <div class="simple-container direction-column gap-8 pt-1">
              <DuSwitch
                checked={boardPrefs().showDestinations}
                onChange={(checked) => void updateBoardPrefs({ showDestinations: checked })}
                label={tr('Show legal move dots', 'Mostrar destinos legales')}
              />
              <DuSwitch
                checked={boardPrefs().showLastMove}
                onChange={(checked) => void updateBoardPrefs({ showLastMove: checked })}
                label={tr('Highlight last move', 'Resaltar última jugada')}
              />
              <div class="simple-container justify-between align-center wrap gap-8">
                <DuSwitch
                  checked={boardPrefs().soundEnabled}
                  onChange={(checked) => void updateBoardPrefs({ soundEnabled: checked })}
                  label={tr('Board sound effects', 'Sonido del tablero')}
                />
                <button
                  type="button"
                  onClick={() => {
                    playChessSound('capture', true);
                    window.setTimeout(() => playChessSound('check', true), 180);
                  }}
                  class="style-7 slim rounded surface-container anim-ripple"
                >
                  <Volume2 class="h-3.5 w-3.5" />
                  <span>{tr('Test sound', 'Probar')}</span>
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

        {/* Right column: 14 Offline Piece Sets + 18 Categorized Board Themes */}
        <div class="space-y-4 lg:col-span-7">
          {/* 14 Piece Sets */}
          <div class="content-box surface-container-low border-radius-24 padding-16 gap-12">
            <div class="simple-container justify-between align-center gap-8">
              <div>
                <h3 class="title-small on-surface-text" style={{ margin: 0 }}>
                  {tr('Piece Sets', 'Sets de Piezas')}
                </h3>
                <p class="body-small outline-text mt-0.5" style={{ margin: 0 }}>
                  {tr(
                    '14 crisp offline SVG sets. Changes apply everywhere instantly.',
                    '14 sets SVG offline. El cambio se aplica al instante en toda la app.'
                  )}
                </p>
              </div>
              <span class="body-small outline-text tabular-nums shrink-0">14</span>
            </div>

            <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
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
                          duration: 1600,
                        });
                      }}
                      class="dc-swatch-card anim-ripple"
                    >
                      <div
                        class="grid grid-cols-4 items-center justify-items-center rounded-xl p-1.5"
                        style={{
                          background:
                            'linear-gradient(135deg, rgba(226,231,236,0.95) 50%, rgba(142,162,175,0.95) 50%)',
                        }}
                      >
                        <img
                          src={pieceSvgUrl(set.id, 'wK')}
                          alt={`${set.label} ${tr('White King', 'Rey blanco')}`}
                          class="h-7 w-7 object-contain"
                        />
                        <img
                          src={pieceSvgUrl(set.id, 'wQ')}
                          alt={`${set.label} ${tr('White Queen', 'Dama blanca')}`}
                          class="h-7 w-7 object-contain"
                        />
                        <img
                          src={pieceSvgUrl(set.id, 'wN')}
                          alt={`${set.label} ${tr('White Knight', 'Caballo blanco')}`}
                          class="h-7 w-7 object-contain"
                        />
                        <img
                          src={pieceSvgUrl(set.id, 'bN')}
                          alt={`${set.label} ${tr('Black Knight', 'Caballo negro')}`}
                          class="h-7 w-7 object-contain"
                        />
                      </div>
                      <div class="min-w-0">
                        <div class="truncate label-large on-surface-text">{set.label}</div>
                        <div class="truncate body-small outline-text">{getPieceSetSubtitle(set)}</div>
                      </div>
                    </button>
                  );
                }}
              </For>
            </div>
          </div>

          {/* 18 Curated Board Themes with Category Filters */}
          <div class="content-box surface-container-low border-radius-24 padding-16 gap-12">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="title-small on-surface-text" style={{ margin: 0 }}>
                  {tr('Board Themes', 'Temas de Tablero')}
                </h3>
                <p class="body-small outline-text mt-0.5" style={{ margin: 0 }}>
                  {tr(
                    '18 balanced high-contrast boards designed for long sessions.',
                    '18 tableros equilibrados de alto contraste para sesiones largas.'
                  )}
                </p>
              </div>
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

            <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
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
                          duration: 1600,
                        });
                      }}
                      class="dc-swatch-card anim-ripple"
                    >
                      <div class="grid aspect-square w-full grid-cols-2 overflow-hidden rounded-xl shadow-sm">
                        <span style={{ background: theme.light }} />
                        <span style={{ background: theme.dark }} />
                        <span style={{ background: theme.dark }} />
                        <span style={{ background: theme.light }} />
                      </div>
                      <div class="truncate label-medium on-surface-text">{label()}</div>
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

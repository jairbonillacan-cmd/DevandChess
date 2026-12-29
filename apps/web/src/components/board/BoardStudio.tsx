import type { BoardAnimMs, BoardCoords, BoardRadius } from '@escaque/shared';
import { Chess } from 'chess.js';
import { RotateCcw, Volume2 } from 'lucide-solid';
import { createSignal, For } from 'solid-js';
import { BOARD_THEME_CATALOG, PIECE_SET_CATALOG, pieceSvgUrl } from '../../lib/boardPrefs';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, resetBoardPrefs, showToast, updateBoardPrefs } from '../../store/appStore';
import { DuHoldConfirmButton, DuPrettyChoice, DuSwitch } from '../devand/DevandPrimitives';
import { ChessboardSolid } from './ChessboardSolid';

export interface BoardStudioProps {
  compact?: boolean;
}

const PREVIEW_FEN = 'r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P1B2/2PBPN2/PP1N1PPP/R2QK2R w KQ - 4 8';

const COORDS_OPTIONS: ReadonlyArray<{ id: BoardCoords; label: string }> = [
  { id: 'corners', label: 'Esquinas' },
  { id: 'outside', label: 'Exterior' },
  { id: 'hidden', label: 'Ocultas' },
];

const ANIM_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: '0', label: '0 ms' },
  { id: '100', label: '100 ms' },
  { id: '180', label: '180 ms' },
  { id: '280', label: '280 ms' },
];

const RADIUS_OPTIONS: ReadonlyArray<{ id: BoardRadius; label: string }> = [
  { id: 'sharp', label: 'Recto' },
  { id: 'soft', label: 'Suave' },
  { id: 'rounded', label: 'Redondeado' },
];

export function BoardStudio(props: BoardStudioProps) {
  const [previewFen, setPreviewFen] = createSignal(PREVIEW_FEN);
  const [previewLast, setPreviewLast] = createSignal<[string, string] | null>(['c7', 'c5']);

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
    <div class="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Columna izquierda: Vista previa interactiva + Opciones de interacción */}
      <div class="space-y-4 lg:col-span-5">
        <div class="content-box surface-container-low border-radius-24 padding-16 gap-12 items-center">
          <div class="flex w-full flex-wrap items-center justify-between gap-3">
            <div class="min-w-0 flex-1">
              <div class="title-small on-surface-text">Vista previa en vivo</div>
              <div class="body-small outline-text">Mueve piezas para probar tacto y sonido</div>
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
              <span>Restaurar</span>
            </button>
          </div>

          <ChessboardSolid
            fen={previewFen()}
            lastMove={previewLast()}
            arrows={[{ from: 'f3', to: 'e5', brush: 'green' }]}
            onMove={handlePreviewMove}
            maxWidth={props.compact ? 310 : 370}
          />
        </div>

        {/* Ajustes granulares */}
        <div class="content-box surface-container-low border-radius-24 padding-16 gap-12">
          <div class="title-small on-surface-text">Comportamiento y detalle</div>

          <div class="space-y-2.5">
            <div class="simple-container justify-between align-center wrap gap-8">
              <span class="body-small on-surface-variant-text">Coordenadas</span>
              <DuPrettyChoice
                ariaLabel="Ubicación de coordenadas"
                value={boardPrefs().boardCoords}
                onChange={(v) => void updateBoardPrefs({ boardCoords: v })}
                options={COORDS_OPTIONS}
              />
            </div>

            <div class="simple-container justify-between align-center wrap gap-8">
              <span class="body-small on-surface-variant-text">Animación de pieza</span>
              <DuPrettyChoice
                ariaLabel="Duración de animación de piezas"
                value={String(boardPrefs().boardAnimMs)}
                onChange={(v) => void updateBoardPrefs({ boardAnimMs: Number(v) as BoardAnimMs })}
                options={ANIM_OPTIONS}
              />
            </div>

            <div class="simple-container justify-between align-center wrap gap-8">
              <span class="body-small on-surface-variant-text">Marco del tablero</span>
              <DuPrettyChoice
                ariaLabel="Radio del marco del tablero"
                value={boardPrefs().boardRadius}
                onChange={(v) => void updateBoardPrefs({ boardRadius: v })}
                options={RADIUS_OPTIONS}
              />
            </div>
          </div>

          <div class="simple-container direction-column gap-8 pt-1">
            <DuSwitch
              checked={boardPrefs().showDestinations}
              onChange={(checked) => void updateBoardPrefs({ showDestinations: checked })}
              label="Mostrar puntos de destinos legales"
            />
            <DuSwitch
              checked={boardPrefs().showLastMove}
              onChange={(checked) => void updateBoardPrefs({ showLastMove: checked })}
              label="Resaltar casillas de la última jugada"
            />
            <div class="simple-container justify-between align-center wrap gap-8">
              <DuSwitch
                checked={boardPrefs().soundEnabled}
                onChange={(checked) => void updateBoardPrefs({ soundEnabled: checked })}
                label="Audio acústico sintetizado (WebAudio)"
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
                <span>Probar audio</span>
              </button>
            </div>
          </div>

          <div class="pt-1">
            <DuHoldConfirmButton
              label="Mantén para restablecer tablero"
              confirmedLabel="Tablero restablecido"
              icon={() => <RotateCcw class="h-3.5 w-3.5" />}
              onConfirm={() => void resetBoardPrefs()}
              class="w-full justify-center"
            />
          </div>
        </div>
      </div>

      {/* Columna derecha: 7 Sets de Piezas SVG + 10 Temas de Tablero */}
      <div class="space-y-4 lg:col-span-7">
        {/* 7 Sets de Piezas Offline */}
        <div class="content-box surface-container-low border-radius-24 padding-16 gap-12">
          <div class="simple-container justify-between align-center gap-8">
            <div>
              <div class="title-small on-surface-text">7 Sets de Piezas SVG (100% Offline)</div>
              <div class="body-small outline-text">Cambio instantáneo en todos los módulos sin recargar.</div>
            </div>
            <span class="du-badge shrink-0">7 × 12</span>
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
                      showToast(`Piezas: ${set.label}`, 'info', { duration: 1800 });
                    }}
                    class="dc-swatch-card anim-ripple"
                  >
                    <div
                      class="grid grid-cols-4 items-center justify-items-center rounded-xl p-1.5"
                      style={{
                        background:
                          'linear-gradient(135deg, rgba(222,227,230,0.92) 50%, rgba(140,162,173,0.92) 50%)',
                      }}
                    >
                      <img src={pieceSvgUrl(set.id, 'wK')} alt={`${set.label} Rey`} class="h-7 w-7" />
                      <img src={pieceSvgUrl(set.id, 'wQ')} alt={`${set.label} Dama`} class="h-7 w-7" />
                      <img src={pieceSvgUrl(set.id, 'wN')} alt={`${set.label} Caballo`} class="h-7 w-7" />
                      <img
                        src={pieceSvgUrl(set.id, 'bN')}
                        alt={`${set.label} Caballo negro`}
                        class="h-7 w-7"
                      />
                    </div>
                    <div>
                      <div class="label-large on-surface-text">{set.label}</div>
                      <div class="body-small outline-text">{set.subtitle}</div>
                    </div>
                  </button>
                );
              }}
            </For>
          </div>
        </div>

        {/* 10 Temas Curados de Tablero */}
        <div class="content-box surface-container-low border-radius-24 padding-16 gap-12">
          <div class="simple-container justify-between align-center gap-8">
            <div>
              <div class="title-small on-surface-text">10 Temas Curados de Tablero</div>
              <div class="body-small outline-text">
                Tableros de alto contraste calibrados para sesiones largas.
              </div>
            </div>
            <span class="du-badge shrink-0">10 temas</span>
          </div>

          <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            <For each={BOARD_THEME_CATALOG}>
              {(t) => {
                const selected = () => boardPrefs().boardTheme === t.id;
                return (
                  <button
                    type="button"
                    data-active={selected() ? 'true' : 'false'}
                    aria-pressed={selected() ? 'true' : 'false'}
                    onClick={() => {
                      void updateBoardPrefs({ boardTheme: t.id });
                      showToast(`Tablero: ${t.label}`, 'info', { duration: 1800 });
                    }}
                    class="dc-swatch-card anim-ripple"
                  >
                    <div class="grid aspect-square w-full grid-cols-2 overflow-hidden rounded-xl shadow-sm">
                      <span style={{ background: t.light }} />
                      <span style={{ background: t.dark }} />
                      <span style={{ background: t.dark }} />
                      <span style={{ background: t.light }} />
                    </div>
                    <div class="truncate label-medium on-surface-text">{t.label}</div>
                  </button>
                );
              }}
            </For>
          </div>
        </div>
      </div>
    </div>
  );
}

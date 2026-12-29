import type { BoardAnimMs, BoardCoords, BoardRadius, BoardTheme, PieceSet } from '@escaque/shared';
import { Chess } from 'chess.js';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import { createEffect, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { normalizeBoardTheme, normalizePieceSet, pieceSvgUrl } from '../../lib/boardPrefs';
import { lang, tr } from '../../lib/i18n';
import { boardPrefs } from '../../store/appStore';

export type BoardBrush = 'green' | 'purple' | 'blue' | 'yellow' | 'red';

export interface BoardArrow {
  from: string;
  to: string;
  brush: BoardBrush;
}

export interface BoardHighlight {
  square: string;
  brush: BoardBrush;
}

export interface ChessboardSolidProps {
  fen: string;
  orientation?: 'white' | 'black';
  interactive?: boolean;
  movableColor?: 'white' | 'black' | 'both' | null;
  lastMove?: [string, string] | null;
  arrows?: BoardArrow[];
  highlightedSquares?: BoardHighlight[];
  coordinates?: boolean;
  blindfold?: boolean;
  onMove?: (from: string, to: string, promotion?: string) => void;
  onSquareClick?: (square: string) => void;
  maxWidth?: number;
  pieceSet?: PieceSet;
  boardTheme?: BoardTheme;
  boardCoords?: BoardCoords;
  boardAnimMs?: BoardAnimMs;
  boardRadius?: BoardRadius;
  showDestinations?: boolean;
  showLastMove?: boolean;
}

function computeDests(fen: string): Map<Key, Key[]> {
  const dests = new Map<Key, Key[]>();
  try {
    const chess = new Chess(fen);
    for (const m of chess.moves({ verbose: true })) {
      const from = m.from as Key;
      const to = m.to as Key;
      const list = dests.get(from) ?? [];
      if (!list.includes(to)) list.push(to);
      dests.set(from, list);
    }
  } catch {
    // Ignore partial/invalid FEN while editing
  }
  return dests;
}

function isPromotionMove(fen: string, from: string, to: string): boolean {
  try {
    const chess = new Chess(fen);
    const piece = chess.get(from as Parameters<Chess['get']>[0]);
    if (piece?.type !== 'p') return false;
    return (piece.color === 'w' && to[1] === '8') || (piece.color === 'b' && to[1] === '1');
  } catch {
    return false;
  }
}

const PROMO_PIECES = [
  { code: 'q' as const, svgKey: 'Q', labelEn: 'Queen', labelEs: 'Dama' },
  { code: 'r' as const, svgKey: 'R', labelEn: 'Rook', labelEs: 'Torre' },
  { code: 'b' as const, svgKey: 'B', labelEn: 'Bishop', labelEs: 'Alfil' },
  { code: 'n' as const, svgKey: 'N', labelEn: 'Knight', labelEs: 'Caballo' },
];

export function ChessboardSolid(props: ChessboardSolidProps) {
  let containerEl: HTMLDivElement | undefined;
  let cgApi: Api | null = null;
  let latestShapes: DrawShape[] = [];

  // Guard against Chessground rendering NaN SVG coordinates when mounted inside a 0x0 hidden container
  const hasNonZeroBounds = () =>
    Boolean(containerEl && containerEl.clientWidth > 0 && containerEl.clientHeight > 0);

  const [pendingPromo, setPendingPromo] = createSignal<{
    from: string;
    to: string;
    color: 'w' | 'b';
  } | null>(null);

  const activePieceSet = () => normalizePieceSet(props.pieceSet ?? boardPrefs().pieceSet);
  const activeBoardTheme = () => normalizeBoardTheme(props.boardTheme ?? boardPrefs().boardTheme);
  const activeBoardCoords = (): BoardCoords => {
    if (props.coordinates === false) return 'hidden';
    return props.boardCoords ?? boardPrefs().boardCoords;
  };
  const activeAnimMs = () => props.boardAnimMs ?? boardPrefs().boardAnimMs;
  const activeRadius = () => props.boardRadius ?? boardPrefs().boardRadius;
  const activeShowDests = () => props.showDestinations ?? boardPrefs().showDestinations;
  const activeShowLastMove = () => props.showLastMove ?? boardPrefs().showLastMove;

  const isInteractive = () => props.interactive ?? true;
  const orientation = () => props.orientation ?? 'white';
  const movableColor = () => (props.movableColor === undefined ? 'both' : props.movableColor);
  const maxWidth = () => props.maxWidth ?? 580;

  onMount(() => {
    if (!containerEl) return;

    const api = Chessground(containerEl, {
      fen: props.fen,
      orientation: orientation(),
      coordinates: activeBoardCoords() !== 'hidden',
      viewOnly: !isInteractive() && !props.onSquareClick,
      highlight: { lastMove: activeShowLastMove(), check: true },
      animation: { enabled: activeAnimMs() > 0, duration: activeAnimMs() },
      draggable: { enabled: isInteractive(), showGhost: true },
      selectable: { enabled: isInteractive() || Boolean(props.onSquareClick) },
      drawable: {
        enabled: true,
        visible: true,
        brushes: {
          green: { key: 'g', color: '#3B9A6E', opacity: 0.88, lineWidth: 9 },
          purple: { key: 'p', color: '#9A6BBE', opacity: 0.88, lineWidth: 9 },
          blue: { key: 'b', color: '#4A8DB7', opacity: 0.86, lineWidth: 9 },
          yellow: { key: 'y', color: '#C9953B', opacity: 0.88, lineWidth: 9 },
          red: { key: 'r', color: '#C9524C', opacity: 0.88, lineWidth: 9 },
        },
      },
      events: {
        select: (key) => {
          props.onSquareClick?.(key);
        },
      },
      movable: {
        free: false,
        color: isInteractive() ? (movableColor() ?? undefined) : undefined,
        dests: isInteractive() ? computeDests(props.fen) : new Map(),
        showDests: isInteractive() && activeShowDests(),
        events: {
          after: (orig, dest) => {
            const currentFen = props.fen;
            if (isPromotionMove(currentFen, orig, dest)) {
              const turn = currentFen.split(' ')[1] === 'b' ? 'b' : 'w';
              setPendingPromo({ from: orig, to: dest, color: turn });
            } else {
              props.onMove?.(orig, dest);
            }
          },
        },
      },
    });

    cgApi = api;

    let rafId = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (!hasNonZeroBounds()) return;
        api.redrawAll();
        if (latestShapes.length > 0) {
          api.set({ drawable: { autoShapes: latestShapes } });
        }
      });
    });
    ro.observe(containerEl);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && pendingPromo()) {
        setPendingPromo(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    onCleanup(() => {
      window.removeEventListener('keydown', onKeyDown);
      cancelAnimationFrame(rafId);
      ro.disconnect();
      api.destroy();
      cgApi = null;
    });
  });

  createEffect(() => {
    const api = cgApi;
    if (!api) return;

    const fen = props.fen;
    const orient = orientation();
    const interactive = isInteractive();
    const coords = activeBoardCoords() !== 'hidden';
    const animMs = activeAnimMs();
    const showDests = activeShowDests();
    const showLast = activeShowLastMove();
    const movColor = movableColor();
    const last = props.lastMove ?? null;
    const arrows = props.arrows ?? [];
    const highlights = props.highlightedSquares ?? [];
    const hasSquareClick = Boolean(props.onSquareClick);

    let inCheck = false;
    let turnColor: 'white' | 'black' = 'white';
    try {
      const chess = new Chess(fen);
      inCheck = chess.inCheck();
      turnColor = chess.turn() === 'w' ? 'white' : 'black';
    } catch {
      // Ignore partial FEN
    }

    const shapes: DrawShape[] = [
      ...arrows.map((a) => ({
        orig: a.from as Key,
        dest: a.to as Key,
        brush: a.brush,
      })),
      ...highlights.map((h) => ({
        orig: h.square as Key,
        brush: h.brush,
      })),
    ];
    latestShapes = shapes;
    const visibleBounds = hasNonZeroBounds();

    const config: Config = {
      fen,
      orientation: orient,
      coordinates: coords,
      turnColor,
      check: inCheck,
      viewOnly: !interactive && !hasSquareClick,
      lastMove: last ? [last[0] as Key, last[1] as Key] : undefined,
      highlight: { lastMove: showLast, check: true },
      animation: { enabled: animMs > 0, duration: animMs },
      draggable: { enabled: interactive, showGhost: true },
      selectable: { enabled: interactive || hasSquareClick },
      movable: {
        free: false,
        color: interactive ? (movColor ?? undefined) : undefined,
        dests: interactive ? computeDests(fen) : new Map(),
        showDests: interactive && showDests,
      },
      drawable: {
        autoShapes: visibleBounds ? shapes : [],
      },
    };

    api.set(config);
  });

  const choosePromotion = (piece: 'q' | 'r' | 'b' | 'n') => {
    const p = pendingPromo();
    if (!p) return;
    setPendingPromo(null);
    props.onMove?.(p.from, p.to, piece);
  };

  return (
    <div
      class={`escaque-board-outer piece-set-${activePieceSet()} board-coords-${activeBoardCoords()} ${
        !activeShowDests() ? 'board-hide-dests' : ''
      } ${!activeShowLastMove() ? 'board-hide-last-move' : ''}`}
      style={{ 'max-width': `${maxWidth()}px` }}
    >
      <div
        class={`relative w-full aspect-square escaque-board-frame board-theme-${activeBoardTheme()} board-radius-${activeRadius()} ${
          props.blindfold ? 'blindfold-board' : ''
        }`}
      >
        <div ref={containerEl} class="h-full w-full" />

        <Show when={pendingPromo()}>
          {(promo) => (
            <div class="absolute inset-0 z-30 flex items-center justify-center bg-black/60 backdrop-blur-[6px]">
              <div class="modal-window d2-modal--mini animation-spring-pop" style={{ padding: '18px' }}>
                <p class="title-small on-surface-text text-center" style={{ margin: 0 }}>
                  {tr('Promote pawn to', 'Pieza de coronación')}
                </p>
                <div class="grid grid-cols-4 gap-2">
                  <For each={PROMO_PIECES}>
                    {(item) => {
                      const label = () => (lang() === 'es' ? item.labelEs : item.labelEn);
                      return (
                        <button
                          type="button"
                          onClick={() => choosePromotion(item.code)}
                          class="style-3 surface-container flex-col anim-ripple"
                          style={{ padding: '10px 6px', 'border-radius': '16px' }}
                        >
                          <img
                            src={pieceSvgUrl(activePieceSet(), `${promo().color}${item.svgKey}`)}
                            alt={label()}
                            class="h-9 w-9 object-contain"
                          />
                          <span class="label-small outline-text mt-1">{label()}</span>
                        </button>
                      );
                    }}
                  </For>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingPromo(null)}
                  class="style-7 slim rounded clear full-width"
                >
                  {tr('Cancel', 'Cancelar')}
                </button>
              </div>
            </div>
          )}
        </Show>
      </div>
    </div>
  );
}

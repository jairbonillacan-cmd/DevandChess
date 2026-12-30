import type { BoardAnimMs, BoardCoords, BoardRadius, BoardTheme, PieceSet, PieceSlot } from '@escaque/shared';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import { createEffect, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { resolvePieceVisual } from '../../lib/boardAppearanceCss';
import { normalizeBoardTheme, normalizePieceSet } from '../../lib/boardPrefs';
import { computeLegalDests, getCachedPositionInfo, isPromotionMoveCached } from '../../lib/chessCache';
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

const PROMO_PIECES = [
  { code: 'q' as const, svgKey: 'Q', labelEn: 'Queen', labelEs: 'Dama' },
  { code: 'r' as const, svgKey: 'R', labelEn: 'Rook', labelEs: 'Torre' },
  { code: 'b' as const, svgKey: 'B', labelEn: 'Bishop', labelEs: 'Alfil' },
  { code: 'n' as const, svgKey: 'N', labelEn: 'Knight', labelEs: 'Caballo' },
];

export function ChessboardSolid(props: ChessboardSolidProps) {
  let containerEl: HTMLDivElement | undefined;
  let cgApi: Api | null = null;
  let canEverInteractFlag = false;
  let latestShapes: DrawShape[] = [];
  let boundsReady = false;
  let drawSyncRafId = 0;

  // Guard against Chessground rendering NaN SVG coordinates when mounted inside a 0x0 or scale(0) <dialog>.
  // Chessground's internal state.dom.bounds() reads cg-board.getBoundingClientRect() and computes width/height.
  const hasNonZeroBounds = (): boolean => {
    if (!containerEl?.isConnected) return false;
    if (containerEl.clientWidth < 16 || containerEl.clientHeight < 16) return false;
    const boardEl = containerEl.querySelector('cg-board') ?? containerEl;
    const rect = boardEl.getBoundingClientRect();
    return (
      Number.isFinite(rect.width) && Number.isFinite(rect.height) && rect.width >= 16 && rect.height >= 16
    );
  };

  const syncDrawShapesSafely = (retriesLeft = 0) => {
    const api = cgApi;
    if (!api) return;
    if (!hasNonZeroBounds()) {
      boundsReady = false;
      api.set({ drawable: { autoShapes: [] } });
      if (retriesLeft > 0) {
        cancelAnimationFrame(drawSyncRafId);
        drawSyncRafId = requestAnimationFrame(() => syncDrawShapesSafely(retriesLeft - 1));
      }
      return;
    }
    api.redrawAll();
    boundsReady = true;
    api.set({ drawable: { autoShapes: latestShapes } });
  };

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

  const restoreBoardPosition = () => {
    const api = cgApi;
    if (!api) return;
    const fen = props.fen;
    const interactive = isInteractive();
    const info = getCachedPositionInfo(fen);
    api.set({
      fen,
      turnColor: info.turnColor,
      check: info.inCheck,
      movable: {
        free: false,
        color: interactive ? (movableColor() ?? undefined) : undefined,
        dests: interactive ? computeLegalDests(fen) : new Map(),
        showDests: interactive && activeShowDests(),
      },
    });
  };

  onMount(() => {
    if (!containerEl) return;

    const initialInfo = getCachedPositionInfo(props.fen);
    const interactive = isInteractive();
    // CRITICAL Chessground invariant: `bindBoard`/`bindDocument` (and `toggleOrientation` -> `redrawAll`)
    // skip attaching pointer/drag listeners whenever `state.viewOnly === true`.
    // Keep `viewOnly: false` permanently on any board that can interact, and gate moves via
    // `draggable.enabled`, `selectable.enabled`, `movable.color`, `movable.dests`, and `.manipulable`.
    canEverInteractFlag = interactive || Boolean(props.onMove) || Boolean(props.onSquareClick);

    const api = Chessground(containerEl, {
      fen: props.fen,
      orientation: orientation(),
      coordinates: activeBoardCoords() !== 'hidden',
      turnColor: initialInfo.turnColor,
      check: initialInfo.inCheck,
      viewOnly: !canEverInteractFlag,
      highlight: { lastMove: activeShowLastMove(), check: true },
      animation: { enabled: activeAnimMs() > 0, duration: activeAnimMs() },
      draggable: { enabled: interactive, showGhost: true },
      selectable: { enabled: interactive || Boolean(props.onSquareClick) },
      drawable: {
        enabled: true,
        visible: true,
        autoShapes: [],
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
        color: interactive ? (movableColor() ?? undefined) : undefined,
        dests: interactive ? computeLegalDests(props.fen) : new Map(),
        showDests: interactive && activeShowDests(),
        events: {
          after: (orig, dest) => {
            const currentFen = props.fen;
            if (isPromotionMoveCached(currentFen, orig, dest)) {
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
    containerEl
      .querySelector('.cg-wrap')
      ?.classList.toggle('manipulable', interactive || Boolean(props.onSquareClick));

    let rafId = 0;
    const scheduleRedraw = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => syncDrawShapesSafely(6));
    };

    const ro = new ResizeObserver(scheduleRedraw);
    ro.observe(containerEl);

    // If mounted inside a modal <dialog> (e.g. #liquidModalGoo), re-sync after open transition settles
    const hostDialog = containerEl.closest('dialog');
    hostDialog?.addEventListener('animationend', scheduleRedraw);
    hostDialog?.addEventListener('transitionend', scheduleRedraw);
    scheduleRedraw();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && pendingPromo()) {
        setPendingPromo(null);
        restoreBoardPosition();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    onCleanup(() => {
      window.removeEventListener('keydown', onKeyDown);
      hostDialog?.removeEventListener('animationend', scheduleRedraw);
      hostDialog?.removeEventListener('transitionend', scheduleRedraw);
      cancelAnimationFrame(rafId);
      cancelAnimationFrame(drawSyncRafId);
      ro.disconnect();
      boundsReady = false;
      api.destroy();
      cgApi = null;
    });
  });

  // Effect 1: Position & legal destinations — NEVER runs on engine arrow/highlight streams
  createEffect(() => {
    const api = cgApi;
    if (!api) return;

    const fen = props.fen;
    const interactive = isInteractive();
    const showDests = activeShowDests();
    const movColor = movableColor();
    const last = props.lastMove ?? null;
    const hasSquareClick = Boolean(props.onSquareClick);

    const info = getCachedPositionInfo(fen);
    const manipulable = interactive || hasSquareClick;

    api.set({
      fen,
      turnColor: info.turnColor,
      check: info.inCheck,
      viewOnly: !canEverInteractFlag,
      lastMove: last ? [last[0] as Key, last[1] as Key] : undefined,
      draggable: { enabled: interactive, showGhost: true },
      selectable: { enabled: manipulable },
      movable: {
        free: false,
        color: interactive ? (movColor ?? undefined) : undefined,
        dests: interactive ? computeLegalDests(fen) : new Map(),
        showDests: interactive && showDests,
      },
      ...(!hasNonZeroBounds() ? { drawable: { autoShapes: [] } } : {}),
    });
    containerEl?.querySelector('.cg-wrap')?.classList.toggle('manipulable', manipulable);
  });

  // Effect 2: Board orientation & visual preferences — zero chess.js allocation
  createEffect(() => {
    const api = cgApi;
    if (!api) return;

    const orient = orientation();
    const coords = activeBoardCoords() !== 'hidden';
    const animMs = activeAnimMs();
    const showLast = activeShowLastMove();

    api.set({
      orientation: orient,
      coordinates: coords,
      highlight: { lastMove: showLast, check: true },
      animation: { enabled: animMs > 0, duration: animMs },
    });
    containerEl
      ?.querySelector('.cg-wrap')
      ?.classList.toggle('manipulable', isInteractive() || Boolean(props.onSquareClick));
  });

  // Effect 3: Engine arrows & square highlights — 60fps updates without recomputing legal dests or NaN SVGs
  createEffect(() => {
    const api = cgApi;
    if (!api) return;

    const arrows = props.arrows ?? [];
    const highlights = props.highlightedSquares ?? [];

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
    if (shapes.length === 0) {
      api.set({ drawable: { autoShapes: [] } });
      return;
    }

    if (boundsReady && hasNonZeroBounds()) {
      api.set({ drawable: { autoShapes: shapes } });
    } else {
      cancelAnimationFrame(drawSyncRafId);
      drawSyncRafId = requestAnimationFrame(() => syncDrawShapesSafely(24));
    }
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
            <div class="absolute inset-0 z-30 flex items-center justify-center bg-black/55 backdrop-blur-[6px]">
              <div class="modal-window d2-modal--mini animation-spring-pop" style={{ padding: '16px' }}>
                <p class="title-small on-surface-text text-center" style={{ margin: 0 }}>
                  {tr('Promote pawn to', 'Pieza de coronación')}
                </p>
                <div class="grid grid-cols-4 gap-2">
                  <For each={PROMO_PIECES}>
                    {(item) => {
                      const label = () => (lang() === 'es' ? item.labelEs : item.labelEn);
                      const slot = () => `${promo().color}${item.svgKey}` as PieceSlot;
                      const visual = () => resolvePieceVisual(boardPrefs(), slot(), props.pieceSet);
                      return (
                        <button
                          type="button"
                          onClick={() => choosePromotion(item.code)}
                          class="dc-swatch-card items-center justify-center"
                          style={{ padding: '8px 6px' }}
                        >
                          <img
                            src={visual().src}
                            alt={label()}
                            class={`h-9 w-9 object-contain ${visual().isPixel ? '[image-rendering:pixelated]' : ''}`}
                            style={{ filter: visual().filter || undefined }}
                          />
                          <span class="label-small outline-text">{label()}</span>
                        </button>
                      );
                    }}
                  </For>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPendingPromo(null);
                    restoreBoardPosition();
                  }}
                  class="dc-tool-btn dc-tool-btn--tonal w-full justify-center"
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

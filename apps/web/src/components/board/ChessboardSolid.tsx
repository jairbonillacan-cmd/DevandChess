import type { BoardAnimMs, BoardCoords, BoardRadius, BoardTheme, PieceSet, PieceSlot } from '@escaque/shared';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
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
  { code: 'q' as const, svgKey: 'Q', shortcut: '1', labelEn: 'Queen', labelEs: 'Dama' },
  { code: 'r' as const, svgKey: 'R', shortcut: '2', labelEn: 'Rook', labelEs: 'Torre' },
  { code: 'b' as const, svgKey: 'B', shortcut: '3', labelEn: 'Bishop', labelEs: 'Alfil' },
  { code: 'n' as const, svgKey: 'N', shortcut: '4', labelEn: 'Knight', labelEs: 'Caballo' },
] as const;

const PROMO_KEY_TO_CODE: Record<string, 'q' | 'r' | 'b' | 'n'> = {
  '1': 'q',
  q: 'q',
  d: 'q',
  '2': 'r',
  r: 'r',
  t: 'r',
  '3': 'b',
  b: 'b',
  a: 'b',
  '4': 'n',
  n: 'n',
  c: 'n',
};

const START_PLACEMENT = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';

interface PosSnapshot {
  fen: string;
  interactive: boolean;
  showDests: boolean;
  movableColor: 'white' | 'black' | 'both' | undefined;
  lastMoveFrom: string;
  lastMoveTo: string;
  manipulable: boolean;
}

interface VisualSnapshot {
  orientation: 'white' | 'black';
  coordinates: boolean;
  animMs: number;
  showLastMove: boolean;
}

function buildShapesSignature(arrows: readonly BoardArrow[], highlights: readonly BoardHighlight[]): string {
  if (arrows.length === 0 && highlights.length === 0) return '';
  let sig = '';
  for (let i = 0; i < arrows.length; i++) {
    const a = arrows[i];
    sig += `A:${a.from}>${a.to}:${a.brush};`;
  }
  for (let i = 0; i < highlights.length; i++) {
    const h = highlights[i];
    sig += `H:${h.square}:${h.brush};`;
  }
  return sig;
}

function extractFenPlacement(fen: string): string {
  const trimmed = fen.trim();
  if (trimmed === 'start') return START_PLACEMENT;
  const spaceIdx = trimmed.indexOf(' ');
  return spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx);
}

function promotionOriginForSquare(square: string, orient: 'white' | 'black'): string {
  const fileCode = square.charCodeAt(0) - 97; // 'a'..'h' -> 0..7
  const rankNum = Number.parseInt(square[1] ?? '8', 10);
  if (fileCode < 0 || fileCode > 7 || !Number.isFinite(rankNum)) return '50% 50%';
  const col = orient === 'white' ? fileCode : 7 - fileCode;
  const row = orient === 'white' ? 8 - rankNum : rankNum - 1;
  const xPct = Math.max(12, Math.min(88, Math.round((col + 0.5) * 12.5)));
  const yPct = Math.max(12, Math.min(88, Math.round((row + 0.5) * 12.5)));
  return `${xPct}% ${yPct}%`;
}

export function ChessboardSolid(props: ChessboardSolidProps) {
  let containerEl: HTMLDivElement | undefined;
  let promoGroupEl: HTMLDivElement | undefined;
  let cgApi: Api | null = null;
  let canEverInteractFlag = false;
  let latestShapes: DrawShape[] = [];
  let boundsReady = false;
  let lastWidth = 0;
  let lastHeight = 0;
  let resizeRafId = 0;
  let drawSyncRafId = 0;
  let promoFocusRafId = 0;
  let prevPos: PosSnapshot | null = null;
  let prevVisual: VisualSnapshot | null = null;
  let prevShapesSig = '';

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

  const syncManipulableClass = (manipulable: boolean) => {
    const wrap = containerEl?.classList.contains('cg-wrap')
      ? containerEl
      : containerEl?.querySelector<HTMLElement>('.cg-wrap');
    wrap?.classList.toggle('manipulable', manipulable);
  };

  // Guard against Chessground rendering NaN SVG coordinates when mounted inside a 0x0 or scale(0) <dialog>.
  const measureNonZeroBounds = (): { w: number; h: number; rawW: number; rawH: number } | null => {
    if (!containerEl?.isConnected) return null;
    if (containerEl.clientWidth < 16 || containerEl.clientHeight < 16) return null;
    const rect = containerEl.getBoundingClientRect();
    if (
      !Number.isFinite(rect.width) ||
      !Number.isFinite(rect.height) ||
      rect.width < 16 ||
      rect.height < 16
    ) {
      return null;
    }
    return { w: Math.round(rect.width), h: Math.round(rect.height), rawW: rect.width, rawH: rect.height };
  };

  const syncBoundsAndShapes = (retriesLeft = 0) => {
    const api = cgApi;
    if (!api) return;
    const measured = measureNonZeroBounds();
    if (!measured) {
      boundsReady = false;
      lastWidth = 0;
      lastHeight = 0;
      if (api.state.drawable.autoShapes.length > 0) {
        api.setAutoShapes([]);
      }
      if (retriesLeft > 0) {
        cancelAnimationFrame(drawSyncRafId);
        drawSyncRafId = requestAnimationFrame(() => syncBoundsAndShapes(retriesLeft - 1));
      }
      return;
    }

    if (!boundsReady) {
      // First valid layout after mounting inside a hidden/0x0 container (e.g. <dialog>):
      // run redrawAll ONCE to initialize container dimensions and SVG viewBox cleanly.
      lastWidth = measured.w;
      lastHeight = measured.h;
      api.redrawAll();
      syncManipulableClass(isInteractive() || Boolean(props.onSquareClick));
      boundsReady = true;
      if (latestShapes.length > 0) {
        api.setAutoShapes(latestShapes);
      }
      return;
    }

    if (measured.w !== lastWidth || measured.h !== lastHeight) {
      lastWidth = measured.w;
      lastHeight = measured.h;
      // Fast 120Hz resize path: snap cg-container bounds and schedule lightweight redraw
      // without rebuilding DOM or leaking Chessground's internal ResizeObserver.
      const dpr = window.devicePixelRatio || 1;
      const snappedW = (Math.floor((measured.rawW * dpr) / 8) * 8) / dpr;
      const snappedH = snappedW * (measured.rawH / measured.rawW);
      const cgContainer = api.state.dom.elements.container;
      if (Number.isFinite(snappedW) && Number.isFinite(snappedH) && snappedW >= 16 && snappedH >= 16) {
        cgContainer.style.width = `${snappedW}px`;
        cgContainer.style.height = `${snappedH}px`;
      }
      api.state.dom.bounds.clear();
      api.state.dom.redraw();
      return;
    }

    if (latestShapes.length > 0 && api.state.drawable.autoShapes.length === 0) {
      api.setAutoShapes(latestShapes);
    }
  };

  const restoreBoardPosition = () => {
    const api = cgApi;
    if (!api) return;
    const fen = props.fen;
    const interactive = isInteractive();
    const showDests = activeShowDests();
    const movColor = interactive ? (movableColor() ?? undefined) : undefined;
    const last = props.lastMove ?? null;
    const manipulable = interactive || Boolean(props.onSquareClick);
    const info = getCachedPositionInfo(fen);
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
        color: movColor,
        dests: interactive ? computeLegalDests(fen) : new Map(),
        showDests: interactive && showDests,
      },
    });
    syncManipulableClass(manipulable);
  };

  const reconcileRejectedMove = () => {
    queueMicrotask(() => {
      const api = cgApi;
      if (!api || pendingPromo()) return;
      const expectedPlacement = extractFenPlacement(props.fen);
      if (!expectedPlacement) return;
      const actualPlacement = api.getFen().replace(/~/g, '');
      if (actualPlacement !== expectedPlacement) {
        restoreBoardPosition();
      }
    });
  };

  const cancelPromotion = () => {
    if (!pendingPromo()) return;
    setPendingPromo(null);
    restoreBoardPosition();
  };

  const choosePromotion = (piece: 'q' | 'r' | 'b' | 'n') => {
    const p = pendingPromo();
    if (!p) return;
    setPendingPromo(null);
    props.onMove?.(p.from, p.to, piece);
    reconcileRejectedMove();
  };

  onMount(() => {
    if (!containerEl) return;

    const initialFen = props.fen;
    const initialInfo = getCachedPositionInfo(initialFen);
    const interactive = isInteractive();
    const showDests = activeShowDests();
    const movColor = interactive ? (movableColor() ?? undefined) : undefined;
    const last = props.lastMove ?? null;
    const manipulable = interactive || Boolean(props.onSquareClick);
    const orient = orientation();
    const coords = activeBoardCoords() !== 'hidden';
    const animMs = activeAnimMs();
    const showLast = activeShowLastMove();

    // CRITICAL Chessground invariant: `bindBoard`/`bindDocument` (and `toggleOrientation` -> `redrawAll`)
    // skip attaching pointer/drag listeners whenever `state.viewOnly === true`.
    // Keep `viewOnly: false` permanently on any board that can interact, and gate moves via
    // `draggable.enabled`, `selectable.enabled`, `movable.color`, `movable.dests`, and `.manipulable`.
    canEverInteractFlag = interactive || Boolean(props.onMove) || Boolean(props.onSquareClick);

    const api = Chessground(containerEl, {
      fen: initialFen,
      orientation: orient,
      coordinates: coords,
      turnColor: initialInfo.turnColor,
      check: initialInfo.inCheck,
      viewOnly: !canEverInteractFlag,
      lastMove: last ? [last[0] as Key, last[1] as Key] : undefined,
      highlight: { lastMove: showLast, check: true },
      animation: { enabled: animMs > 0, duration: animMs },
      draggable: { enabled: interactive, showGhost: true },
      selectable: { enabled: manipulable },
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
        color: movColor,
        dests: interactive ? computeLegalDests(initialFen) : new Map(),
        showDests: interactive && showDests,
        events: {
          after: (orig, dest) => {
            const currentFen = props.fen;
            if (isPromotionMoveCached(currentFen, orig, dest)) {
              const turn = currentFen.split(' ')[1] === 'b' ? 'b' : 'w';
              setPendingPromo({ from: orig, to: dest, color: turn });
            } else {
              props.onMove?.(orig, dest);
              reconcileRejectedMove();
            }
          },
        },
      },
    });

    cgApi = api;
    prevPos = {
      fen: initialFen,
      interactive,
      showDests,
      movableColor: movColor,
      lastMoveFrom: last?.[0] ?? '',
      lastMoveTo: last?.[1] ?? '',
      manipulable,
    };
    prevVisual = {
      orientation: orient,
      coordinates: coords,
      animMs,
      showLastMove: showLast,
    };
    prevShapesSig = '';

    syncManipulableClass(manipulable);

    const initialBounds = measureNonZeroBounds();
    if (initialBounds) {
      boundsReady = true;
      lastWidth = initialBounds.w;
      lastHeight = initialBounds.h;
    } else {
      boundsReady = false;
      lastWidth = 0;
      lastHeight = 0;
    }

    const scheduleResizeSync = (retries = 0) => {
      cancelAnimationFrame(resizeRafId);
      resizeRafId = requestAnimationFrame(() => syncBoundsAndShapes(retries));
    };

    const ro = new ResizeObserver(() => scheduleResizeSync(0));
    ro.observe(containerEl);

    // If mounted inside a modal <dialog> (e.g. #liquidModalGoo), re-sync once open transition settles
    const hostDialog = containerEl.closest('dialog');
    const onDialogSettled = () => scheduleResizeSync(6);
    hostDialog?.addEventListener('animationend', onDialogSettled);
    hostDialog?.addEventListener('transitionend', onDialogSettled);
    if (!boundsReady) {
      scheduleResizeSync(6);
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (!pendingPromo()) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancelPromotion();
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const mapped = PROMO_KEY_TO_CODE[e.key.toLowerCase()];
        if (mapped) {
          e.preventDefault();
          e.stopPropagation();
          choosePromotion(mapped);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);

    onCleanup(() => {
      window.removeEventListener('keydown', onKeyDown, true);
      hostDialog?.removeEventListener('animationend', onDialogSettled);
      hostDialog?.removeEventListener('transitionend', onDialogSettled);
      cancelAnimationFrame(resizeRafId);
      cancelAnimationFrame(drawSyncRafId);
      cancelAnimationFrame(promoFocusRafId);
      ro.disconnect();
      boundsReady = false;
      prevPos = null;
      prevVisual = null;
      prevShapesSig = '';
      api.destroy();
      cgApi = null;
    });
  });

  // Auto-focus first promotion piece option when promotion popover opens
  createEffect(() => {
    const promo = pendingPromo();
    cancelAnimationFrame(promoFocusRafId);
    if (!promo) return;
    promoFocusRafId = requestAnimationFrame(() => {
      promoGroupEl?.querySelector<HTMLButtonElement>('button[data-promo]')?.focus({ preventScroll: true });
    });
  });

  // Effect 1: Position, lastMove & movable gating — strictly diffed so unrelated re-renders skip cg.set()
  createEffect(() => {
    const api = cgApi;
    if (!api) return;

    const fen = props.fen;
    const interactive = isInteractive();
    const showDests = activeShowDests();
    const movColor = interactive ? (movableColor() ?? undefined) : undefined;
    const last = props.lastMove ?? null;
    const lastFrom = last?.[0] ?? '';
    const lastTo = last?.[1] ?? '';
    const manipulable = interactive || Boolean(props.onSquareClick);

    const prev = prevPos;
    const fenChanged = !prev || prev.fen !== fen;
    const interactiveChanged = !prev || prev.interactive !== interactive;
    const manipulableChanged = !prev || prev.manipulable !== manipulable;
    const lastMoveChanged = !prev || prev.lastMoveFrom !== lastFrom || prev.lastMoveTo !== lastTo;
    const movableChanged =
      fenChanged ||
      interactiveChanged ||
      !prev ||
      prev.movableColor !== movColor ||
      prev.showDests !== showDests;

    if (!fenChanged && !interactiveChanged && !manipulableChanged && !lastMoveChanged && !movableChanged) {
      return;
    }

    const patch: Config = {
      viewOnly: !canEverInteractFlag,
    };

    if (fenChanged) {
      if (pendingPromo()) setPendingPromo(null);
      const info = getCachedPositionInfo(fen);
      patch.fen = fen;
      patch.turnColor = info.turnColor;
      patch.check = info.inCheck;
    }

    if (lastMoveChanged) {
      patch.lastMove = last ? [last[0] as Key, last[1] as Key] : undefined;
    }

    if (interactiveChanged) {
      patch.draggable = { enabled: interactive, showGhost: true };
    }

    if (manipulableChanged) {
      patch.selectable = { enabled: manipulable };
    }

    if (movableChanged) {
      patch.movable = {
        free: false,
        color: movColor,
        dests: interactive ? computeLegalDests(fen) : new Map(),
        showDests: interactive && showDests,
      };
    }

    if (!measureNonZeroBounds()) {
      patch.drawable = { autoShapes: [] };
    }

    prevPos = {
      fen,
      interactive,
      showDests,
      movableColor: movColor,
      lastMoveFrom: lastFrom,
      lastMoveTo: lastTo,
      manipulable,
    };

    api.set(patch);
    if (manipulableChanged) {
      syncManipulableClass(manipulable);
    }
  });

  // Effect 2: Board orientation & visual preferences — diffed, zero chess.js allocation
  createEffect(() => {
    const api = cgApi;
    if (!api) return;

    const orient = orientation();
    const coords = activeBoardCoords() !== 'hidden';
    const animMs = activeAnimMs();
    const showLast = activeShowLastMove();

    const prev = prevVisual;
    const orientChanged = !prev || prev.orientation !== orient;
    const coordsChanged = !prev || prev.coordinates !== coords;
    const animChanged = !prev || prev.animMs !== animMs;
    const showLastChanged = !prev || prev.showLastMove !== showLast;

    if (!orientChanged && !coordsChanged && !animChanged && !showLastChanged) {
      return;
    }

    const patch: Config = {};
    if (orientChanged) patch.orientation = orient;
    if (coordsChanged) patch.coordinates = coords;
    if (showLastChanged) patch.highlight = { lastMove: showLast, check: true };
    if (animChanged) patch.animation = { enabled: animMs > 0, duration: animMs };

    prevVisual = {
      orientation: orient,
      coordinates: coords,
      animMs,
      showLastMove: showLast,
    };

    api.set(patch);
    if (coordsChanged && !orientChanged && coords && !containerEl?.querySelector('coords')) {
      api.redrawAll();
    }
    if (orientChanged || coordsChanged) {
      syncManipulableClass(isInteractive() || Boolean(props.onSquareClick));
    }
  });

  // Effect 3: Engine arrows & square highlights — value-diffed + lightweight setAutoShapes()
  createEffect(() => {
    const api = cgApi;
    if (!api) return;

    const arrows = props.arrows ?? [];
    const highlights = props.highlightedSquares ?? [];
    const sig = buildShapesSignature(arrows, highlights);

    if (sig === prevShapesSig) return;
    prevShapesSig = sig;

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
      cancelAnimationFrame(drawSyncRafId);
      api.setAutoShapes([]);
      return;
    }

    if (boundsReady && measureNonZeroBounds()) {
      api.setAutoShapes(shapes);
    } else {
      cancelAnimationFrame(drawSyncRafId);
      drawSyncRafId = requestAnimationFrame(() => syncBoundsAndShapes(24));
    }
  });

  const handlePromoGridKeyDown = (e: KeyboardEvent, idx: number) => {
    let nextIdx = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      nextIdx = (idx + 1) % PROMO_PIECES.length;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      nextIdx = (idx - 1 + PROMO_PIECES.length) % PROMO_PIECES.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = PROMO_PIECES.length - 1;
    }
    if (nextIdx >= 0) {
      e.preventDefault();
      promoGroupEl?.querySelectorAll<HTMLButtonElement>('button[data-promo]')[nextIdx]?.focus();
    }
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
        <div ref={containerEl} class="cg-wrap h-full w-full" />

        <Show when={pendingPromo()}>
          {(promo) => (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={tr('Promote pawn to', 'Pieza de coronación')}
              class="absolute inset-0 z-30 flex items-center justify-center bg-black/52 p-3 backdrop-blur-[6px]"
              onClick={(e) => {
                if (e.target === e.currentTarget) cancelPromotion();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  cancelPromotion();
                }
              }}
            >
              <div
                ref={promoGroupEl}
                class="modal-window d2-modal--mini animation-spring-pop space-y-2.5"
                style={{
                  padding: '14px 16px',
                  'transform-origin': promotionOriginForSquare(promo().to, orientation()),
                }}
              >
                <div class="flex items-center justify-between gap-2">
                  <p class="title-small on-surface-text" style={{ margin: 0 }}>
                    {tr('Promote pawn to', 'Pieza de coronación')}
                  </p>
                  <span class="dc-kbd" aria-hidden="true">
                    Esc
                  </span>
                </div>
                <fieldset
                  class="m-0 grid grid-cols-4 gap-2 border-0 p-0"
                  aria-label={tr('Promotion pieces', 'Piezas de coronación')}
                >
                  <For each={PROMO_PIECES}>
                    {(item, idx) => {
                      const label = () => (lang() === 'es' ? item.labelEs : item.labelEn);
                      const slot = () => `${promo().color}${item.svgKey}` as PieceSlot;
                      const visual = () => resolvePieceVisual(boardPrefs(), slot(), props.pieceSet);
                      return (
                        <button
                          type="button"
                          data-promo={item.code}
                          aria-label={`${label()} (${item.shortcut})`}
                          onClick={() => choosePromotion(item.code)}
                          onKeyDown={(e) => handlePromoGridKeyDown(e, idx())}
                          class="dc-swatch-card dc-piece-cell relative items-center justify-center"
                          style={{ padding: '8px 6px 6px', gap: '4px' }}
                        >
                          <span
                            aria-hidden="true"
                            class="dc-kbd pointer-events-none absolute top-1 right-1"
                            style={{
                              padding: '1px 4px',
                              'font-size': '9px',
                              background:
                                'color-mix(in oklab, var(--md-sys-color-background) 78%, transparent)',
                            }}
                          >
                            {item.shortcut}
                          </span>
                          <img
                            src={visual().src}
                            alt={label()}
                            class={`h-9 w-9 object-contain ${visual().isPixel ? '[image-rendering:pixelated]' : ''}`}
                            style={{ filter: visual().filter || undefined }}
                          />
                          <span
                            class="label-small rounded-[4px] px-1.5 py-0.5 leading-none"
                            style={{
                              background:
                                'color-mix(in oklab, var(--md-sys-color-background) 82%, transparent)',
                              color: 'var(--md-sys-color-on-surface)',
                            }}
                          >
                            {label()}
                          </span>
                        </button>
                      );
                    }}
                  </For>
                </fieldset>
                <button
                  type="button"
                  onClick={cancelPromotion}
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

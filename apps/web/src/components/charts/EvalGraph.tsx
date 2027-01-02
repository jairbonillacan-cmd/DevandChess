import {
  cpToWinProbability,
  formatEvalScore,
  formatSan,
  MOVE_CLASS_META,
  type MoveClassification,
  type ReviewedMove,
} from '@escaque/shared';
import { createMemo, createSignal, createUniqueId, For, Show } from 'solid-js';
import { lang, tr } from '../../lib/i18n';

const CLASS_LABEL_EN: Record<MoveClassification, string> = {
  book: 'Book',
  brilliant: 'Brilliant',
  best: 'Best',
  excellent: 'Excellent',
  good: 'Good',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
};

const CLASS_COLOR_VAR: Record<MoveClassification, string> = {
  book: 'var(--md-sys-color-outline)',
  brilliant: 'var(--nag-brilliant)',
  best: 'var(--nag-good)',
  excellent: 'var(--nag-good)',
  good: 'var(--nag-good)',
  inaccuracy: 'var(--nag-dubious)',
  mistake: 'var(--nag-mistake)',
  blunder: 'var(--nag-blunder)',
};

interface GraphPoint {
  x: number;
  y: number;
  idx: number;
  move: ReviewedMove;
}

/**
 * Fritsch-Carlson monotone cubic spline: produces smooth Lichess/En-Croissant
 * evaluation curves without ever overshooting plot bounds on sharp blunder cliffs.
 */
function buildMonotoneLinePath(pts: readonly GraphPoint[], padX: number, innerW: number): string {
  const n = pts.length;
  if (n === 0) return '';
  if (n === 1) {
    const y = pts[0].y.toFixed(1);
    return `M ${padX.toFixed(1)} ${y} L ${(padX + innerW).toFixed(1)} ${y}`;
  }
  if (n === 2) {
    return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)} ${pts[1].y.toFixed(1)}`;
  }

  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const span = pts[i + 1].x - pts[i].x;
    dx.push(span);
    slope.push(span > 0 ? (pts[i + 1].y - pts[i].y) / span : 0);
  }

  const tangents = new Array<number>(n).fill(0);
  tangents[0] = slope[0];
  tangents[n - 1] = slope[n - 2];

  for (let i = 1; i < n - 1; i++) {
    const s0 = slope[i - 1];
    const s1 = slope[i];
    if (s0 * s1 <= 0) {
      tangents[i] = 0;
    } else {
      const w0 = 2 * dx[i] + dx[i - 1];
      const w1 = dx[i] + 2 * dx[i - 1];
      tangents[i] = (w0 + w1) / (w0 / s0 + w1 / s1);
    }
  }

  for (let i = 0; i < n - 1; i++) {
    const s = slope[i];
    if (s === 0) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / s;
      const b = tangents[i + 1] / s;
      const norm = Math.hypot(a, b);
      if (norm > 3) {
        const scale = 3 / norm;
        tangents[i] = scale * a * s;
        tangents[i + 1] = scale * b * s;
      }
    }
  }

  let path = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const third = dx[i] / 3;
    const cp1x = pts[i].x + third;
    const cp1y = pts[i].y + tangents[i] * third;
    const cp2x = pts[i + 1].x - third;
    const cp2y = pts[i + 1].y - tangents[i + 1] * third;
    path += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${pts[i + 1].x.toFixed(1)} ${pts[i + 1].y.toFixed(1)}`;
  }
  return path;
}

export interface EvalGraphProps {
  moves: ReviewedMove[];
  currentPly: number;
  turningPointPlies?: readonly number[];
  notation?: 'en' | 'es';
  onSelectPly: (ply: number) => void;
}

export function EvalGraph(props: EvalGraphProps) {
  const uid = createUniqueId();
  const [hoveredIdx, setHoveredIdx] = createSignal<number | null>(null);
  const [scrubbing, setScrubbing] = createSignal(false);
  let plotEl: HTMLDivElement | undefined;
  let handledByPointerDown = false;

  const width = 460;
  const height = 108;
  const padX = 6;
  const padY = 8;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  const midY = padY + innerH / 2;
  const upperQuarterY = padY + innerH * 0.25;
  const lowerQuarterY = padY + innerH * 0.75;

  const points = createMemo<GraphPoint[]>(() => {
    const list = props.moves;
    const lastIdx = list.length - 1;
    return list.map((m, idx) => {
      const winWhite =
        m.mateAfter !== undefined && m.mateAfter !== null
          ? m.mateAfter > 0
            ? 99
            : 1
          : cpToWinProbability(m.evalAfterCp);
      const x = padX + (lastIdx > 0 ? (idx / lastIdx) * innerW : innerW / 2);
      const rawY = padY + ((100 - winWhite) / 100) * innerH;
      const y = Math.max(padY, Math.min(padY + innerH, rawY));
      return { x, y, idx, move: m };
    });
  });

  const linePath = createMemo(() => buildMonotoneLinePath(points(), padX, innerW));

  const areaPath = createMemo(() => {
    const pts = points();
    if (pts.length === 0) return '';
    if (pts.length === 1) {
      return `${linePath()} L ${(padX + innerW).toFixed(1)} ${midY} L ${padX.toFixed(1)} ${midY} Z`;
    }
    return `${linePath()} L ${pts[pts.length - 1].x.toFixed(1)} ${midY} L ${pts[0].x.toFixed(1)} ${midY} Z`;
  });

  const turningPointSet = createMemo(() => new Set(props.turningPointPlies ?? []));

  const notablePoints = createMemo(() => {
    const tpSet = turningPointSet();
    return points().filter(
      (p) =>
        tpSet.has(p.move.ply) ||
        p.move.classification === 'blunder' ||
        p.move.classification === 'mistake' ||
        p.move.classification === 'brilliant'
    );
  });

  const currentPoint = createMemo(() => points().find((p) => p.move.ply === props.currentPly) ?? null);
  const hoveredPoint = createMemo(() => {
    const idx = hoveredIdx();
    if (idx === null) return null;
    return points()[idx] ?? null;
  });

  const inspectedPoint = createMemo(() => hoveredPoint() ?? currentPoint());

  const indexFromClientX = (clientX: number): number => {
    const rect = plotEl?.getBoundingClientRect();
    const count = props.moves.length;
    if (!rect || rect.width <= 0 || count <= 1) return 0;
    const padFrac = padX / width;
    const innerFrac = innerW / width;
    const rel = ((clientX - rect.left) / rect.width - padFrac) / innerFrac;
    const clamped = Math.max(0, Math.min(1, rel));
    return Math.round(clamped * (count - 1));
  };

  const selectIndex = (idx: number) => {
    const target = props.moves[idx];
    if (!target) return;
    if (target.ply !== props.currentPly) {
      props.onSelectPly(target.ply);
    }
  };

  const handlePointerDown = (e: PointerEvent & { currentTarget: HTMLDivElement }) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    handledByPointerDown = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without an active pointer ID
    }
    setScrubbing(true);
    const idx = indexFromClientX(e.clientX);
    setHoveredIdx(idx);
    selectIndex(idx);
  };

  const handlePointerMove = (e: PointerEvent) => {
    const idx = indexFromClientX(e.clientX);
    setHoveredIdx(idx);
    if (scrubbing()) {
      selectIndex(idx);
    }
  };

  const finishScrub = (e: PointerEvent & { currentTarget: HTMLDivElement }) => {
    if (scrubbing()) {
      setScrubbing(false);
    }
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors on synthetic events
    }
    if (e.pointerType !== 'mouse') {
      setHoveredIdx(null);
    }
  };

  const handleClick = (e: MouseEvent) => {
    if (handledByPointerDown) {
      handledByPointerDown = false;
      return;
    }
    const idx = indexFromClientX(e.clientX);
    selectIndex(idx);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    const list = props.moves;
    if (list.length === 0) return;
    const currentIdx = list.findIndex((m) => m.ply === props.currentPly);
    const baseIdx = Math.max(0, currentIdx);
    let nextIdx = currentIdx;

    if (e.key === 'ArrowRight') {
      nextIdx = Math.min(list.length - 1, currentIdx < 0 ? 0 : currentIdx + 1);
    } else if (e.key === 'ArrowLeft') {
      nextIdx = Math.max(0, currentIdx - 1);
    } else if (e.key === 'PageUp') {
      nextIdx = Math.min(list.length - 1, baseIdx + 5);
    } else if (e.key === 'PageDown') {
      nextIdx = Math.max(0, baseIdx - 5);
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = list.length - 1;
    } else {
      return;
    }

    e.preventDefault();
    setHoveredIdx(null);
    selectIndex(nextIdx);
  };

  const ariaValueText = createMemo(() => {
    const pt = inspectedPoint();
    if (!pt) {
      return tr('Starting position, evaluation 0.0', 'Posición inicial, evaluación 0.0');
    }
    const mv = pt.move;
    const prefix = mv.color === 'w' ? `${mv.moveNumber}.` : `${mv.moveNumber}…`;
    const san = formatSan(mv.san, props.notation ?? 'en');
    const score = formatEvalScore(mv.evalAfterCp, mv.mateAfter ?? undefined);
    const label =
      lang() === 'es' ? MOVE_CLASS_META[mv.classification].labelEs : CLASS_LABEL_EN[mv.classification];
    return `${prefix} ${san}, ${label}, ${score}`;
  });

  const whiteClipId = `eval-w-${uid}`;
  const blackClipId = `eval-b-${uid}`;
  const gradWhiteId = `eval-gw-${uid}`;
  const gradBlackId = `eval-gb-${uid}`;

  return (
    <Show when={props.moves.length > 0}>
      <div
        class="relative w-full overflow-hidden rounded-[10px] px-2 pt-1.5 pb-2"
        style={{
          background: 'var(--bg-elevated)',
          'box-shadow': '0 0 0 1px var(--border-subtle) inset',
        }}
      >
        {/* Zero-shift tabular HUD strip respecting EN/ES notation */}
        <div class="mb-1 flex h-[22px] items-center justify-between gap-2 px-0.5 text-[11px]">
          <Show
            when={inspectedPoint()}
            fallback={
              <>
                <span class="truncate outline-text">
                  {tr('Hover or drag chart to scrub moves', 'Pasa o arrastra para recorrer jugadas')}
                </span>
                <span
                  class="inline-flex min-w-[46px] shrink-0 items-center justify-center rounded-[5px] px-1.5 py-[1px] text-[10.5px] font-semibold tabular-nums outline-text"
                  style={{
                    'font-family': 'var(--app-mono-font)',
                    background: 'color-mix(in oklab, var(--md-sys-color-on-surface) 7%, transparent)',
                  }}
                >
                  0.0
                </span>
              </>
            }
          >
            {(pt) => {
              const mv = () => pt().move;
              const meta = () => MOVE_CLASS_META[mv().classification];
              const classColor = () => CLASS_COLOR_VAR[mv().classification] ?? meta().color;
              const classLabel = () =>
                lang() === 'es' ? meta().labelEs : CLASS_LABEL_EN[mv().classification];
              const evalStr = () => formatEvalScore(mv().evalAfterCp, mv().mateAfter ?? undefined);
              const movePrefix = () => (mv().color === 'w' ? `${mv().moveNumber}.` : `${mv().moveNumber}…`);
              const whiteAhead = () =>
                mv().mateAfter !== undefined && mv().mateAfter !== null
                  ? (mv().mateAfter ?? 0) > 0
                  : mv().evalAfterCp >= 0;

              return (
                <>
                  <span class="flex min-w-0 items-center gap-1.5">
                    <span
                      class="h-2 w-2 shrink-0 rounded-full"
                      style={{
                        background: classColor(),
                        'box-shadow':
                          '0 0 0 1px color-mix(in oklab, var(--md-sys-color-on-surface) 22%, transparent)',
                      }}
                      aria-hidden="true"
                    />
                    <span
                      class="shrink-0 font-semibold on-surface-text tabular-nums"
                      style={{ 'font-family': 'var(--app-mono-font)' }}
                    >
                      {movePrefix()} {formatSan(mv().san, props.notation ?? 'en')}
                    </span>
                    <span class="truncate outline-text">{classLabel()}</span>
                  </span>

                  <span
                    class="inline-flex min-w-[48px] shrink-0 items-center justify-center rounded-[5px] px-1.5 py-[1px] text-[10.5px] font-semibold leading-tight tabular-nums"
                    style={{
                      'font-family': 'var(--app-mono-font)',
                      background: whiteAhead()
                        ? 'light-dark(#ffffff, #eceae2)'
                        : 'light-dark(#242730, #101217)',
                      color: whiteAhead() ? '#181b22' : '#f1efe8',
                      'box-shadow': whiteAhead()
                        ? '0 0 0 1px rgba(0, 0, 0, 0.14) inset'
                        : '0 0 0 1px rgba(255, 255, 255, 0.16) inset',
                    }}
                  >
                    {evalStr()}
                  </span>
                </>
              );
            }}
          </Show>
        </div>

        {/* Interactive SVG scrubbing surface with crisp Dark + Light contrast across all 19 themes */}
        <div
          ref={plotEl}
          role="slider"
          tabIndex={0}
          aria-label={tr('Game evaluation chart', 'Gráfica de evaluación de la partida')}
          aria-valuemin={1}
          aria-valuemax={props.moves.length}
          aria-valuenow={Math.max(1, Math.min(props.moves.length, props.currentPly || 1))}
          aria-valuetext={ariaValueText()}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishScrub}
          onPointerCancel={finishScrub}
          onPointerLeave={() => {
            if (!scrubbing()) setHoveredIdx(null);
          }}
          onClick={handleClick}
          onKeyDown={handleKeyDown}
          class={`relative w-full overflow-hidden rounded-[7px] select-none focus-visible:outline-2 focus-visible:outline-offset-1 ${
            scrubbing() ? 'cursor-ew-resize' : 'cursor-pointer'
          }`}
          style={{
            'touch-action': 'pan-y',
            background:
              'light-dark(color-mix(in oklab, var(--md-sys-color-surface-container-highest) 68%, #cfd4dc), color-mix(in oklab, var(--md-sys-color-surface-container-highest) 54%, #2d313b))',
            'box-shadow': '0 0 0 1px var(--border-subtle) inset',
          }}
        >
          <svg viewBox={`0 0 ${width} ${height}`} class="block h-[92px] w-full" aria-hidden="true">
            <defs>
              <clipPath id={whiteClipId}>
                <rect x={0} y={0} width={width} height={midY} />
              </clipPath>
              <clipPath id={blackClipId}>
                <rect x={0} y={midY} width={width} height={height - midY} />
              </clipPath>
              <linearGradient
                id={gradWhiteId}
                gradientUnits="userSpaceOnUse"
                x1="0"
                y1={padY}
                x2="0"
                y2={midY}
              >
                <stop
                  offset="0%"
                  style={{ 'stop-color': 'light-dark(#ffffff, #f0eee6)', 'stop-opacity': '0.96' }}
                />
                <stop
                  offset="100%"
                  style={{ 'stop-color': 'light-dark(#f6f5ee, #dcd9ce)', 'stop-opacity': '0.68' }}
                />
              </linearGradient>
              <linearGradient
                id={gradBlackId}
                gradientUnits="userSpaceOnUse"
                x1="0"
                y1={midY}
                x2="0"
                y2={height - padY}
              >
                <stop
                  offset="0%"
                  style={{ 'stop-color': 'light-dark(#323742, #181b22)', 'stop-opacity': '0.66' }}
                />
                <stop
                  offset="100%"
                  style={{ 'stop-color': 'light-dark(#1a1d24, #090b0f)', 'stop-opacity': '0.94' }}
                />
              </linearGradient>
            </defs>

            {/* Subtle 25% / 75% advantage reference lines */}
            <line
              x1={padX}
              y1={upperQuarterY}
              x2={width - padX}
              y2={upperQuarterY}
              stroke-width="1"
              style={{ stroke: 'light-dark(rgba(18, 22, 30, 0.10), rgba(242, 244, 248, 0.10))' }}
            />
            <line
              x1={padX}
              y1={lowerQuarterY}
              x2={width - padX}
              y2={lowerQuarterY}
              stroke-width="1"
              style={{ stroke: 'light-dark(rgba(18, 22, 30, 0.10), rgba(242, 244, 248, 0.10))' }}
            />

            {/* Split White (top) / Black (bottom) advantage area fills */}
            <path d={areaPath()} fill={`url(#${gradWhiteId})`} clip-path={`url(#${whiteClipId})`} />
            <path d={areaPath()} fill={`url(#${gradBlackId})`} clip-path={`url(#${blackClipId})`} />

            {/* Crisp 0.0 zero-balance midline */}
            <line
              x1={padX}
              y1={midY}
              x2={width - padX}
              y2={midY}
              stroke-dasharray="3 3"
              stroke-width="1"
              style={{ stroke: 'light-dark(rgba(18, 22, 30, 0.34), rgba(242, 244, 248, 0.32))' }}
            />

            {/* Smooth monotone evaluation curve */}
            <path
              d={linePath()}
              fill="none"
              stroke-width="1.65"
              stroke-linecap="round"
              stroke-linejoin="round"
              style={{
                stroke:
                  'light-dark(color-mix(in oklab, var(--md-sys-color-on-surface) 74%, var(--md-sys-color-primary)), color-mix(in oklab, #ffffff 82%, var(--md-sys-color-primary)))',
              }}
            />

            {/* Subtle blunder / mistake / brilliant / turning-point dot indicators on key plies */}
            <For each={notablePoints()}>
              {(p) => {
                const isActiveOrHovered = () => p.move.ply === props.currentPly || hoveredIdx() === p.idx;
                const isTurningPoint = () => turningPointSet().has(p.move.ply);
                const radius = () =>
                  p.move.classification === 'blunder'
                    ? 3.1
                    : p.move.classification === 'brilliant'
                      ? 3.0
                      : isTurningPoint()
                        ? 2.85
                        : 2.55;
                return (
                  <Show when={!isActiveOrHovered()}>
                    <g>
                      <Show when={isTurningPoint()}>
                        <circle
                          cx={p.x}
                          cy={p.y}
                          r={radius() + 2.4}
                          style={{ fill: CLASS_COLOR_VAR[p.move.classification], 'fill-opacity': '0.22' }}
                        />
                      </Show>
                      <circle
                        cx={p.x}
                        cy={p.y}
                        r={radius()}
                        stroke-width="1.25"
                        style={{
                          fill: CLASS_COLOR_VAR[p.move.classification],
                          stroke: 'light-dark(#ffffff, #14161c)',
                        }}
                      />
                    </g>
                  </Show>
                );
              }}
            </For>

            {/* Active ply vertical guideline + top caret */}
            <Show when={currentPoint()}>
              {(cp) => {
                const activeColor = () => {
                  const cls = cp().move.classification;
                  if (cls === 'blunder' || cls === 'mistake' || cls === 'brilliant') {
                    return CLASS_COLOR_VAR[cls];
                  }
                  return 'var(--md-sys-color-primary)';
                };
                const isSameAsHovered = () => hoveredPoint()?.move.ply === cp().move.ply;
                return (
                  <g>
                    <line
                      x1={cp().x}
                      y1={padY - 2}
                      x2={cp().x}
                      y2={height - padY + 2}
                      stroke-width="1.35"
                      style={{ stroke: 'var(--md-sys-color-primary)', 'stroke-opacity': '0.58' }}
                    />
                    <polygon
                      points={`${(cp().x - 3.5).toFixed(1)},1 ${(cp().x + 3.5).toFixed(1)},1 ${cp().x.toFixed(1)},5.5`}
                      style={{ fill: 'var(--md-sys-color-primary)' }}
                    />
                    <Show when={!isSameAsHovered()}>
                      <circle
                        cx={cp().x}
                        cy={cp().y}
                        r="6.6"
                        style={{ fill: activeColor(), 'fill-opacity': '0.2' }}
                      />
                      <circle
                        cx={cp().x}
                        cy={cp().y}
                        r="4.0"
                        stroke-width="1.5"
                        style={{ fill: activeColor(), stroke: 'light-dark(#ffffff, #14161c)' }}
                      />
                    </Show>
                  </g>
                );
              }}
            </Show>

            {/* Smooth vertical hover crosshair + focus dot */}
            <Show when={hoveredPoint()}>
              {(hp) => {
                const hoverColor = () => CLASS_COLOR_VAR[hp().move.classification];
                const isDifferentFromCurrent = () => hp().move.ply !== props.currentPly;
                return (
                  <g>
                    <Show when={isDifferentFromCurrent()}>
                      <line
                        x1={hp().x}
                        y1={2}
                        x2={hp().x}
                        y2={height - 2}
                        stroke-width="1.15"
                        stroke-dasharray="2.5 2.5"
                        style={{ stroke: 'light-dark(#151821, #f3f4f7)', 'stroke-opacity': '0.56' }}
                      />
                    </Show>
                    <circle
                      cx={hp().x}
                      cy={hp().y}
                      r="7.4"
                      style={{ fill: hoverColor(), 'fill-opacity': '0.22' }}
                    />
                    <circle
                      cx={hp().x}
                      cy={hp().y}
                      r="4.3"
                      stroke-width="1.55"
                      style={{ fill: hoverColor(), stroke: 'light-dark(#ffffff, #14161c)' }}
                    />
                  </g>
                );
              }}
            </Show>
          </svg>
        </div>
      </div>
    </Show>
  );
}

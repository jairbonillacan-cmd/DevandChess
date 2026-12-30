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

export interface EvalGraphProps {
  moves: ReviewedMove[];
  currentPly: number;
  notation?: 'en' | 'es';
  onSelectPly: (ply: number) => void;
}

export function EvalGraph(props: EvalGraphProps) {
  const uid = createUniqueId();
  const [hoveredIdx, setHoveredIdx] = createSignal<number | null>(null);

  const width = 460;
  const height = 104;
  const padX = 6;
  const padY = 8;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  const midY = padY + innerH / 2;

  const points = createMemo(() => {
    const list = props.moves;
    return list.map((m, idx) => {
      const winWhite = cpToWinProbability(m.evalAfterCp);
      const x = padX + (list.length > 1 ? (idx / (list.length - 1)) * innerW : innerW / 2);
      const y = padY + ((100 - winWhite) / 100) * innerH;
      return { x, y, idx, move: m };
    });
  });

  const linePath = createMemo(() =>
    points()
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ')
  );

  const areaPath = createMemo(() => {
    const pts = points();
    if (pts.length === 0) return '';
    return `${linePath()} L ${pts[pts.length - 1].x.toFixed(1)} ${midY} L ${pts[0].x.toFixed(1)} ${midY} Z`;
  });

  const currentPoint = createMemo(() => points().find((p) => p.move.ply === props.currentPly) ?? null);
  const hoveredPoint = createMemo(() => {
    const idx = hoveredIdx();
    if (idx === null) return null;
    return points()[idx] ?? null;
  });

  const inspectedPoint = createMemo(() => hoveredPoint() ?? currentPoint());

  const whiteClipId = `eval-w-${uid}`;
  const blackClipId = `eval-b-${uid}`;
  const gradWhiteId = `eval-gw-${uid}`;
  const gradBlackId = `eval-gb-${uid}`;

  return (
    <Show when={props.moves.length > 0}>
      <div
        class="relative w-full overflow-hidden rounded-[10px] px-2 pt-1.5 pb-1"
        style={{
          background: 'var(--bg-elevated)',
          'box-shadow': '0 0 0 1px var(--border-subtle) inset',
        }}
        onPointerLeave={() => setHoveredIdx(null)}
      >
        {/* Crisp zero-shift HUD readout strip */}
        <div class="flex h-[20px] items-center justify-between gap-2 px-1 text-[11px]">
          <Show
            when={inspectedPoint()}
            fallback={
              <span class="truncate outline-text">
                {tr('Hover or click chart to inspect moves', 'Pasa o pulsa la gráfica para inspeccionar')}
              </span>
            }
          >
            {(pt) => {
              const mv = () => pt().move;
              const meta = () => MOVE_CLASS_META[mv().classification];
              const classLabel = () =>
                lang() === 'es' ? meta().labelEs : CLASS_LABEL_EN[mv().classification];
              const evalStr = () => formatEvalScore(mv().evalAfterCp, mv().mateAfter ?? undefined);
              const movePrefix = () => (mv().color === 'w' ? `${mv().moveNumber}.` : `${mv().moveNumber}…`);

              return (
                <>
                  <span class="flex min-w-0 items-center gap-1.5">
                    <span
                      class="h-2 w-2 shrink-0 rounded-full"
                      style={{ background: meta().color }}
                      aria-hidden="true"
                    />
                    <span
                      class="font-semibold on-surface-text tabular-nums shrink-0"
                      style={{ 'font-family': 'var(--app-mono-font)' }}
                    >
                      {movePrefix()} {formatSan(mv().san, props.notation ?? 'en')}
                    </span>
                    <span class="truncate outline-text">{classLabel()}</span>
                  </span>
                  <span
                    class="shrink-0 font-semibold tabular-nums on-surface-text"
                    style={{ 'font-family': 'var(--app-mono-font)' }}
                  >
                    {evalStr()}
                  </span>
                </>
              );
            }}
          </Show>
        </div>

        <div class="relative w-full">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            class="block h-[88px] w-full"
            role="img"
            aria-label={tr('Game evaluation chart', 'Gráfica de evaluación de la partida')}
          >
            <defs>
              <clipPath id={whiteClipId}>
                <rect x={padX} y={0} width={innerW} height={midY} />
              </clipPath>
              <clipPath id={blackClipId}>
                <rect x={padX} y={midY} width={innerW} height={height - midY} />
              </clipPath>
              <linearGradient id={gradWhiteId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="var(--md-sys-color-primary)" stop-opacity="0.32" />
                <stop offset="100%" stop-color="var(--md-sys-color-primary)" stop-opacity="0.06" />
              </linearGradient>
              <linearGradient id={gradBlackId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="var(--md-sys-color-on-surface)" stop-opacity="0.05" />
                <stop offset="100%" stop-color="var(--md-sys-color-on-surface)" stop-opacity="0.24" />
              </linearGradient>
            </defs>

            {/* Zero-balance midline */}
            <line
              x1={padX}
              y1={midY}
              x2={width - padX}
              y2={midY}
              stroke="var(--md-sys-color-outline-variant)"
              stroke-dasharray="3 3"
              stroke-width="1"
            />

            {/* Split advantage area fill */}
            <path d={areaPath()} fill={`url(#${gradWhiteId})`} clip-path={`url(#${whiteClipId})`} />
            <path d={areaPath()} fill={`url(#${gradBlackId})`} clip-path={`url(#${blackClipId})`} />

            {/* Crisp evaluation stroke */}
            <path
              d={linePath()}
              fill="none"
              stroke="var(--md-sys-color-primary)"
              stroke-width="1.85"
              stroke-linecap="round"
              stroke-linejoin="round"
            />

            {/* Active ply vertical guideline */}
            <Show when={currentPoint()}>
              {(cp) => (
                <line
                  x1={cp().x}
                  y1={padY}
                  x2={cp().x}
                  y2={height - padY}
                  stroke="var(--md-sys-color-primary)"
                  stroke-opacity="0.4"
                  stroke-width="1"
                />
              )}
            </Show>

            {/* Interactive hover vertical cursor */}
            <Show when={hoveredPoint()}>
              {(hp) => (
                <line
                  x1={hp().x}
                  y1={padY}
                  x2={hp().x}
                  y2={height - padY}
                  stroke="var(--md-sys-color-on-surface)"
                  stroke-opacity="0.34"
                  stroke-width="1"
                  stroke-dasharray="2 2"
                />
              )}
            </Show>

            {/* Notable classification & active/hovered dots */}
            <For each={points()}>
              {(p) => {
                const isCurrent = () => p.move.ply === props.currentPly;
                const isHovered = () => hoveredIdx() === p.idx;
                const isNotable = () =>
                  p.move.classification === 'blunder' ||
                  p.move.classification === 'mistake' ||
                  p.move.classification === 'brilliant';
                const dotColor = () =>
                  isCurrent()
                    ? 'var(--md-sys-color-primary)'
                    : (MOVE_CLASS_META[p.move.classification]?.color ?? 'var(--md-sys-color-error)');

                return (
                  <Show when={isCurrent() || isHovered() || isNotable()}>
                    <g>
                      <Show when={isCurrent() || isHovered()}>
                        <circle
                          cx={p.x}
                          cy={p.y}
                          r={isHovered() ? 7.5 : 6.8}
                          fill={dotColor()}
                          fill-opacity="0.18"
                        />
                      </Show>
                      <circle
                        cx={p.x}
                        cy={p.y}
                        r={isHovered() ? 4.5 : isCurrent() ? 4.2 : 3.0}
                        fill={dotColor()}
                        stroke="var(--bg-elevated)"
                        stroke-width="1.5"
                      />
                    </g>
                  </Show>
                );
              }}
            </For>
          </svg>

          {/* Accessible hit-target columns */}
          <div class="absolute inset-0 flex">
            <For each={points()}>
              {(p) => (
                <button
                  type="button"
                  onPointerEnter={() => setHoveredIdx(p.idx)}
                  onFocus={() => setHoveredIdx(p.idx)}
                  onBlur={() => setHoveredIdx((prev) => (prev === p.idx ? null : prev))}
                  onClick={() => props.onSelectPly(p.move.ply)}
                  aria-label={`${tr('Go to move', 'Ir a jugada')} ${p.move.moveNumber} (${formatSan(p.move.san, props.notation ?? 'en')})`}
                  class="h-full flex-1 cursor-pointer border-0 bg-transparent p-0 focus-visible:outline-none focus-visible:bg-[var(--dc-row-hover)]"
                />
              )}
            </For>
          </div>
        </div>
      </div>
    </Show>
  );
}

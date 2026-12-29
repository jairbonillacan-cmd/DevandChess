import { cpToWinProbability, MOVE_CLASS_META, type ReviewedMove } from '@escaque/shared';
import { createMemo, For, Show } from 'solid-js';
import { tr } from '../../lib/i18n';

export interface EvalGraphProps {
  moves: ReviewedMove[];
  currentPly: number;
  onSelectPly: (ply: number) => void;
}

export function EvalGraph(props: EvalGraphProps) {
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
      return { x, y, move: m };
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

  return (
    <Show when={props.moves.length > 0}>
      <div class="relative w-full overflow-hidden content-box surface-container border-radius-20 padding-8">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          class="h-24 w-full"
          role="img"
          aria-label={tr('Game evaluation chart', 'Gráfica de evaluación de la partida')}
        >
          <line
            x1={padX}
            y1={midY}
            x2={width - padX}
            y2={midY}
            stroke="var(--md-sys-color-outline-variant)"
            stroke-dasharray="3 3"
            stroke-width="1"
          />
          <path d={areaPath()} fill="var(--md-sys-color-primary)" fill-opacity="0.18" />
          <path
            d={linePath()}
            fill="none"
            stroke="var(--md-sys-color-primary)"
            stroke-width="2"
            stroke-linejoin="round"
          />

          <For each={points()}>
            {(p) => {
              const isCurrent = () => p.move.ply === props.currentPly;
              const isNotable = () =>
                p.move.classification === 'blunder' || p.move.classification === 'mistake';
              const dotColor = () =>
                isCurrent()
                  ? 'var(--md-sys-color-on-surface)'
                  : (MOVE_CLASS_META[p.move.classification]?.color ?? 'var(--md-sys-color-error)');

              return (
                <Show when={isCurrent() || isNotable()}>
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={isCurrent() ? 4.4 : 3.2}
                    fill={dotColor()}
                    stroke="var(--md-sys-color-surface-container-low)"
                    stroke-width="1.5"
                  />
                </Show>
              );
            }}
          </For>
        </svg>

        <div class="absolute inset-2 flex">
          <For each={points()}>
            {(p) => (
              <button
                type="button"
                onClick={() => props.onSelectPly(p.move.ply)}
                aria-label={`${tr('Go to move', 'Ir a jugada')} ${p.move.moveNumber} (${p.move.san})`}
                title={`${tr('Move', 'Jugada')} ${p.move.moveNumber} · ${p.move.san}`}
                class="h-full flex-1 cursor-pointer bg-transparent"
              />
            )}
          </For>
        </div>
      </div>
    </Show>
  );
}

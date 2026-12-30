import { cpToWinProbability, formatEvalScore } from '@escaque/shared';
import { createMemo } from 'solid-js';
import { tr } from '../../lib/i18n';

export interface EvalBarProps {
  scoreCp?: number;
  scoreMate?: number;
  orientation?: 'white' | 'black';
}

export function EvalBar(props: EvalBarProps) {
  const whitePct = createMemo(() => {
    if (props.scoreMate !== undefined && props.scoreMate !== null) {
      return props.scoreMate > 0 ? 98 : 2;
    }
    if (props.scoreCp !== undefined && props.scoreCp !== null) {
      return Math.max(3, Math.min(97, cpToWinProbability(props.scoreCp)));
    }
    return 50;
  });

  const label = createMemo(() => formatEvalScore(props.scoreCp, props.scoreMate));

  const whiteAdvantage = createMemo(() =>
    props.scoreMate !== undefined && props.scoreMate !== null
      ? props.scoreMate > 0
      : (props.scoreCp ?? 0) >= 0
  );

  const whiteAtBottom = () => (props.orientation ?? 'white') === 'white';
  const topScale = createMemo(() => {
    const pct = whiteAtBottom() ? 100 - whitePct() : whitePct();
    return Math.max(0.02, Math.min(0.98, pct / 100));
  });
  const ariaText = () => `${tr('Engine evaluation', 'Evaluación del motor')}: ${label()}`;

  return (
    <div
      role="img"
      aria-label={ariaText()}
      class="relative flex w-7 shrink-0 overflow-hidden select-none"
      style={{
        'border-radius': '8px',
        'box-shadow': '0 0 0 1px var(--border-strong)',
        background: whiteAtBottom() ? '#f1eee8' : '#1b1d22',
      }}
      title={ariaText()}
    >
      {/* Compositor-only transform: scaleY() for zero layout thrash at 60fps */}
      <div
        class="absolute inset-0 w-full"
        style={{
          'background-color': whiteAtBottom() ? '#1b1d22' : '#f1eee8',
          'transform-origin': 'top center',
          transform: `scaleY(${topScale().toFixed(4)})`,
          transition: 'transform calc(240ms * var(--motion-scale, 1)) var(--ease-crisp)',
          'will-change': 'transform',
        }}
      />
      <div
        class={`pointer-events-none absolute inset-x-0 z-10 px-0.5 text-center text-[9.5px] font-bold tabular-nums leading-tight tracking-tight ${
          whiteAdvantage() === whiteAtBottom() ? 'bottom-1.5 text-[#171a1f]' : 'top-1.5 text-[#f4f1ea]'
        }`}
        style={{ 'font-family': 'var(--app-mono-font)' }}
      >
        {label()}
      </div>
    </div>
  );
}

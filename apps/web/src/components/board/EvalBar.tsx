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
  const ariaText = () => `${tr('Engine evaluation', 'Evaluación del motor')}: ${label()}`;

  return (
    <div
      role="img"
      aria-label={ariaText()}
      class="relative flex w-9 shrink-0 flex-col overflow-hidden select-none"
      style={{
        'border-radius': '14px',
        'box-shadow': '0 0 0 1px var(--md-sys-color-outline-variant)',
        background: '#1c1c20',
      }}
      title={ariaText()}
    >
      <div
        class="w-full"
        style={{
          height: `${whiteAtBottom() ? 100 - whitePct() : whitePct()}%`,
          'background-color': whiteAtBottom() ? '#1c1c20' : '#f1eee8',
          transition: 'height calc(280ms * var(--motion-scale, 1)) var(--ease-smooth-out)',
        }}
      />
      <div
        class="w-full flex-1"
        style={{
          'background-color': whiteAtBottom() ? '#f1eee8' : '#1c1c20',
        }}
      />
      <div
        class={`pointer-events-none absolute inset-x-0 px-0.5 text-center text-[10px] font-bold tabular-nums leading-tight tracking-tight ${
          whiteAdvantage() === whiteAtBottom() ? 'bottom-1.5 text-[#171a1f]' : 'top-1.5 text-[#f4f1ea]'
        }`}
        style={{ 'font-family': 'var(--app-mono-font)' }}
      >
        {label()}
      </div>
    </div>
  );
}

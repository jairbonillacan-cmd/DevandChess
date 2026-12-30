import { cpToWinProbability, formatEvalScore } from '@escaque/shared';
import { createMemo } from 'solid-js';
import { tr } from '../../lib/i18n';

export interface EvalBarProps {
  scoreCp?: number;
  scoreMate?: number;
  orientation?: 'white' | 'black';
}

function formatCompactBarLabel(scoreCp?: number, scoreMate?: number): string {
  if (scoreMate !== undefined && scoreMate !== null) {
    return `M${Math.abs(scoreMate)}`;
  }
  if (scoreCp !== undefined && scoreCp !== null) {
    const absPawns = Math.abs(scoreCp) / 100;
    if (absPawns >= 10) return String(Math.round(absPawns));
    return absPawns.toFixed(1);
  }
  return '0.0';
}

export function EvalBar(props: EvalBarProps) {
  const isMate = () => props.scoreMate !== undefined && props.scoreMate !== null;

  const whitePct = createMemo(() => {
    if (props.scoreMate !== undefined && props.scoreMate !== null) {
      return props.scoreMate > 0 ? 98 : 2;
    }
    if (props.scoreCp !== undefined && props.scoreCp !== null) {
      return Math.max(3, Math.min(97, cpToWinProbability(props.scoreCp)));
    }
    return 50;
  });

  const fullLabel = createMemo(() => formatEvalScore(props.scoreCp, props.scoreMate));
  const compactLabel = createMemo(() => formatCompactBarLabel(props.scoreCp, props.scoreMate));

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
  const ariaText = () => `${tr('Engine evaluation', 'Evaluación del motor')}: ${fullLabel()}`;
  const labelAtBottom = () => whiteAdvantage() === whiteAtBottom();

  return (
    <div
      role="img"
      aria-label={ariaText()}
      class="relative flex w-[22px] shrink-0 overflow-hidden rounded-[6px] select-none"
      style={{
        'box-shadow': isMate()
          ? '0 0 0 1px color-mix(in oklab, var(--md-sys-color-primary) 50%, transparent)'
          : '0 0 0 1px color-mix(in oklab, var(--md-sys-color-on-surface) 10%, transparent)',
        background: whiteAtBottom() ? '#e5e3dc' : '#25282f',
      }}
      title={ariaText()}
    >
      {/* Compositor-only transform: scaleY() for zero layout thrash at 60fps */}
      <div
        class="dc-eval-bar__fill absolute inset-0 w-full"
        style={{
          'background-color': whiteAtBottom() ? '#25282f' : '#e5e3dc',
          'transform-origin': 'top center',
          transform: `scaleY(${topScale().toFixed(4)})`,
        }}
      />
      {/* Precision 0.0 center hairline tick */}
      <div
        aria-hidden="true"
        class="pointer-events-none absolute inset-x-0 top-1/2 z-10 h-px -translate-y-px"
        style={{ background: 'rgba(130, 134, 144, 0.48)' }}
      />
      <div
        class={`pointer-events-none absolute inset-x-0 z-10 text-center text-[9.5px] font-semibold tabular-nums leading-none tracking-tight ${
          labelAtBottom()
            ? whiteAtBottom()
              ? 'bottom-1.5 text-[#1c1f26]'
              : 'bottom-1.5 text-[#e5e3dc]'
            : whiteAtBottom()
              ? 'top-1.5 text-[#e5e3dc]'
              : 'top-1.5 text-[#1c1f26]'
        }`}
        style={{ 'font-family': 'var(--app-mono-font)' }}
      >
        {compactLabel()}
      </div>
    </div>
  );
}

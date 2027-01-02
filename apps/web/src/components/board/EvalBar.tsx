import { cpToWinProbability, formatEvalScore } from '@escaque/shared';
import { createMemo, Show } from 'solid-js';
import { tr } from '../../lib/i18n';

export interface EvalBarProps {
  scoreCp?: number;
  scoreMate?: number;
  orientation?: 'white' | 'black';
}

function formatCompactBarLabel(scoreCp?: number, scoreMate?: number): string {
  if (scoreMate !== undefined && scoreMate !== null) {
    if (scoreMate === 0) return '#';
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
      if (props.scoreMate === 0) return 50;
      return props.scoreMate > 0 ? 100 : 0;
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
      ? props.scoreMate >= 0
      : (props.scoreCp ?? 0) >= 0
  );

  const whiteAtBottom = () => (props.orientation ?? 'white') === 'white';
  const topScale = createMemo(() => {
    const pct = whiteAtBottom() ? 100 - whitePct() : whitePct();
    return Math.max(0, Math.min(1, pct / 100));
  });
  const ariaText = () => `${tr('Engine evaluation', 'Evaluación del motor')}: ${fullLabel()}`;
  const hoverTitle = () =>
    isMate()
      ? `${ariaText()} · ${tr('Forced mate', 'Mate forzado')}`
      : `${ariaText()} · ${Math.round(whitePct())}% ${tr('White', 'Blancas')}`;
  const labelAtBottom = () => whiteAdvantage() === whiteAtBottom();

  return (
    <div
      role="img"
      aria-label={ariaText()}
      data-mate={isMate() ? 'true' : undefined}
      data-advantage={whiteAdvantage() ? 'white' : 'black'}
      class="relative flex w-[22px] shrink-0 overflow-hidden rounded-[6px] select-none"
      style={{
        'box-shadow': isMate()
          ? '0 0 0 1px color-mix(in oklab, var(--md-sys-color-primary) 58%, transparent)'
          : '0 0 0 1px color-mix(in oklab, var(--md-sys-color-on-surface) 11%, transparent)',
        background: whiteAtBottom() ? '#e5e3dc' : '#25282f',
      }}
      title={hoverTitle()}
    >
      {/* Compositor-only transform: scaleY() for zero layout thrash at 120Hz */}
      <div
        class="dc-eval-bar__fill absolute inset-0 w-full"
        style={{
          'background-color': whiteAtBottom() ? '#25282f' : '#e5e3dc',
          'transform-origin': 'top center',
          transform: `scaleY(${topScale().toFixed(4)})`,
          transition: 'transform calc(240ms * var(--motion-scale, 1)) cubic-bezier(0.23, 1, 0.32, 1)',
        }}
      />
      {/* Precision 0.0 center hairline tick */}
      <div
        aria-hidden="true"
        class="pointer-events-none absolute inset-x-0 top-1/2 z-10 h-px -translate-y-px"
        style={{
          background: isMate() ? 'rgba(130, 134, 144, 0.22)' : 'rgba(130, 134, 144, 0.5)',
        }}
      />
      <div
        class={`pointer-events-none absolute inset-x-0 z-10 flex justify-center text-center text-[9.5px] font-semibold tabular-nums leading-none tracking-[-0.03em] ${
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
        <Show when={isMate()} fallback={<span>{compactLabel()}</span>}>
          <span
            class="inline-flex items-center justify-center rounded-[3.5px] px-[2px] py-[2px] text-[8.5px] font-bold leading-none tracking-[-0.04em]"
            style={{
              background: 'var(--md-sys-color-primary)',
              color: 'var(--md-sys-color-on-primary)',
              'box-shadow': '0 1px 2px rgba(0, 0, 0, 0.24)',
            }}
          >
            {compactLabel()}
          </span>
        </Show>
      </div>
    </div>
  );
}

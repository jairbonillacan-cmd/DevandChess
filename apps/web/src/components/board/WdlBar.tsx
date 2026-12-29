import { Show } from 'solid-js';
import { tr } from '../../lib/i18n';

export interface WdlBarProps {
  white: number;
  draws: number;
  black: number;
  /** Optional explicit percentages if already computed */
  whitePct?: number;
  drawPct?: number;
  blackPct?: number;
  class?: string;
}

export function WdlBar(props: WdlBarProps) {
  const total = () => Math.max(1, props.white + props.draws + props.black);
  const wPct = () => props.whitePct ?? Math.round((props.white / total()) * 100);
  const dPct = () => props.drawPct ?? Math.round((props.draws / total()) * 100);
  const bPct = () => props.blackPct ?? Math.max(0, 100 - wPct() - dPct());

  const summary = () =>
    tr(
      `White ${wPct()}%, Draws ${dPct()}%, Black ${bPct()}%`,
      `Blancas ${wPct()}%, Tablas ${dPct()}%, Negras ${bPct()}%`
    );

  return (
    <div class={`dc-wdl-bar ${props.class ?? ''}`} role="img" aria-label={summary()} title={summary()}>
      <Show when={wPct() > 0}>
        <div class="dc-wdl-bar__w" style={{ width: `${wPct()}%` }}>
          {wPct() >= 14 ? `${wPct()}%` : ''}
        </div>
      </Show>
      <Show when={dPct() > 0}>
        <div class="dc-wdl-bar__d" style={{ width: `${dPct()}%` }}>
          {dPct() >= 14 ? `${dPct()}%` : ''}
        </div>
      </Show>
      <Show when={bPct() > 0}>
        <div class="dc-wdl-bar__b" style={{ width: `${bPct()}%` }}>
          {bPct() >= 14 ? `${bPct()}%` : ''}
        </div>
      </Show>
    </div>
  );
}

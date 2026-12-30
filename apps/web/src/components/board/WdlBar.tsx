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
  const wPct = () => Math.max(0, Math.min(100, props.whitePct ?? Math.round((props.white / total()) * 100)));
  const dPct = () => Math.max(0, Math.min(100, props.drawPct ?? Math.round((props.draws / total()) * 100)));
  const bPct = () => Math.max(0, Math.min(100, props.blackPct ?? Math.max(0, 100 - wPct() - dPct())));

  const summary = () =>
    tr(
      `White ${wPct()}%, Draws ${dPct()}%, Black ${bPct()}%`,
      `Blancas ${wPct()}%, Tablas ${dPct()}%, Negras ${bPct()}%`
    );

  return (
    <div class={`dc-wdl-bar ${props.class ?? ''}`} role="img" aria-label={summary()} title={summary()}>
      <div
        class="dc-wdl-bar__w"
        style={{ width: `${wPct()}%`, opacity: wPct() > 0 ? 1 : 0 }}
        aria-hidden={wPct() === 0 ? 'true' : undefined}
      >
        {wPct() >= 15 ? `${wPct()}%` : ''}
      </div>
      <div
        class="dc-wdl-bar__d"
        style={{ width: `${dPct()}%`, opacity: dPct() > 0 ? 1 : 0 }}
        aria-hidden={dPct() === 0 ? 'true' : undefined}
      >
        {dPct() >= 15 ? `${dPct()}%` : ''}
      </div>
      <div
        class="dc-wdl-bar__b"
        style={{ width: `${bPct()}%`, opacity: bPct() > 0 ? 1 : 0 }}
        aria-hidden={bPct() === 0 ? 'true' : undefined}
      >
        {bPct() >= 15 ? `${bPct()}%` : ''}
      </div>
    </div>
  );
}

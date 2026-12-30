import { createMemo, createSignal, createUniqueId, For, Show } from 'solid-js';
import { lang, tr } from '../../lib/i18n';

export interface SkillRadarProps {
  skills: {
    tactica: number;
    aperturas: number;
    finales: number;
    calculo: number;
    precision: number;
    constancia: number;
  };
}

const AXES: ReadonlyArray<{
  key: keyof SkillRadarProps['skills'];
  labelEn: string;
  labelEs: string;
  anchor: 'start' | 'middle' | 'end';
  dy: number;
}> = [
  { key: 'tactica', labelEn: 'Tactics', labelEs: 'Táctica', anchor: 'middle', dy: -2 },
  { key: 'aperturas', labelEn: 'Openings', labelEs: 'Aperturas', anchor: 'start', dy: 0 },
  { key: 'finales', labelEn: 'Endgames', labelEs: 'Finales', anchor: 'start', dy: 2 },
  { key: 'calculo', labelEn: 'Vision', labelEs: 'Cálculo', anchor: 'middle', dy: 4 },
  { key: 'precision', labelEn: 'Accuracy', labelEs: 'Precisión', anchor: 'end', dy: 2 },
  { key: 'constancia', labelEn: 'Consistency', labelEs: 'Constancia', anchor: 'end', dy: 0 },
];

const RINGS = [25, 50, 75, 100] as const;

export function SkillRadar(props: SkillRadarProps) {
  const gradId = `du-radar-fill-${createUniqueId()}`;
  const [activeIdx, setActiveIdx] = createSignal<number | null>(null);

  const cx = 152;
  const cy = 118;
  const maxR = 70;
  const labelR = 82;

  const clampPct = (val: number | undefined) => Math.max(0, Math.min(100, Math.round(val ?? 20)));

  const pointAt = (index: number, pct: number, radiusBase = maxR) => {
    const angle = (Math.PI * 2 * index) / AXES.length - Math.PI / 2;
    const r = (Math.max(8, Math.min(100, pct)) / 100) * radiusBase;
    return {
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
    };
  };

  const labelPointAt = (index: number) => {
    const angle = (Math.PI * 2 * index) / AXES.length - Math.PI / 2;
    return {
      x: cx + Math.cos(angle) * labelR,
      y: cy + Math.sin(angle) * labelR + AXES[index].dy,
    };
  };

  const values = createMemo(() => AXES.map((a) => clampPct(props.skills[a.key])));
  const dataPoints = createMemo(() => values().map((v, i) => pointAt(i, v)));
  const polygon = createMemo(() =>
    dataPoints()
      .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ')
  );

  const summaryDesc = createMemo(() =>
    AXES.map((axis, idx) => `${lang() === 'es' ? axis.labelEs : axis.labelEn}: ${values()[idx]}%`).join(', ')
  );

  return (
    <div class="space-y-3">
      <svg
        viewBox="0 0 304 236"
        class="mx-auto block w-full max-w-[296px] overflow-visible select-none"
        role="img"
        aria-label={tr('Skill radar', 'Radar de habilidades')}
        onPointerLeave={() => setActiveIdx(null)}
      >
        <title>{tr('Skill Profile Radar', 'Radar de perfil de habilidades')}</title>
        <desc>{summaryDesc()}</desc>

        <defs>
          <radialGradient id={gradId} cx="50%" cy="50%" r="65%">
            <stop offset="0%" stop-color="var(--md-sys-color-primary)" stop-opacity="0.30" />
            <stop offset="100%" stop-color="var(--md-sys-color-primary)" stop-opacity="0.09" />
          </radialGradient>
        </defs>

        {/* Concentric hexagonal scale rings */}
        <For each={RINGS}>
          {(rPct) => {
            const pts = AXES.map((_, i) => pointAt(i, rPct))
              .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
              .join(' ');
            const isOuter = rPct === 100;
            return (
              <polygon
                points={pts}
                fill="none"
                stroke="var(--md-sys-color-outline-variant)"
                stroke-opacity={isOuter ? '0.68' : '0.42'}
                stroke-width={isOuter ? '1.15' : '0.9'}
                stroke-dasharray={isOuter ? undefined : '2.5 3'}
              />
            );
          }}
        </For>

        {/* Subtle numeric scale ticks on 12-o'clock axis */}
        <text
          x={cx + 5}
          y={cy - maxR * 0.5 + 3}
          fill="var(--md-sys-color-outline)"
          font-size="8.5"
          font-family="var(--app-mono-font)"
          opacity="0.72"
        >
          50
        </text>
        <text
          x={cx + 5}
          y={cy - maxR + 3}
          fill="var(--md-sys-color-outline)"
          font-size="8.5"
          font-family="var(--app-mono-font)"
          opacity="0.72"
        >
          100
        </text>

        {/* Radial spokes and calibrated editorial labels */}
        <For each={AXES}>
          {(axis, idx) => {
            const outer = pointAt(idx(), 100);
            const labelPt = labelPointAt(idx());
            const isHighlighted = () => activeIdx() === idx();
            return (
              <g>
                <line
                  x1={cx}
                  y1={cy}
                  x2={outer.x}
                  y2={outer.y}
                  stroke={
                    isHighlighted() ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-outline-variant)'
                  }
                  stroke-opacity={isHighlighted() ? '0.82' : '0.45'}
                  stroke-width={isHighlighted() ? '1.35' : '0.9'}
                  style={{
                    transition: 'stroke 150ms var(--ease-crisp), stroke-opacity 150ms var(--ease-crisp)',
                  }}
                />
                <text
                  x={labelPt.x}
                  y={labelPt.y}
                  text-anchor={axis.anchor}
                  dominant-baseline="middle"
                  fill={
                    isHighlighted()
                      ? 'var(--md-sys-color-on-surface)'
                      : 'var(--md-sys-color-on-surface-variant)'
                  }
                  font-size="10.5"
                  font-weight={isHighlighted() ? '600' : '500'}
                  letter-spacing="-0.01em"
                  style={{ transition: 'fill 150ms var(--ease-crisp)' }}
                >
                  {lang() === 'es' ? axis.labelEs : axis.labelEn}
                </text>
              </g>
            );
          }}
        </For>

        {/* Filled skill polygon */}
        <polygon
          points={polygon()}
          fill={`url(#${gradId})`}
          stroke="var(--md-sys-color-primary)"
          stroke-width="1.85"
          stroke-linejoin="round"
        />

        {/* Vertex dots + hover halo + generous transparent pointer hit targets */}
        <For each={dataPoints()}>
          {(pt, idx) => {
            const isHighlighted = () => activeIdx() === idx();
            return (
              <g onPointerEnter={() => setActiveIdx(idx())}>
                <Show when={isHighlighted()}>
                  <circle cx={pt.x} cy={pt.y} r="8" fill="var(--md-sys-color-primary)" fill-opacity="0.18" />
                </Show>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isHighlighted() ? '4.4' : '3.3'}
                  fill="var(--md-sys-color-primary)"
                  stroke="var(--md-sys-color-surface-container-low)"
                  stroke-width="1.6"
                  style={{ transition: 'r 150ms var(--ease-crisp)' }}
                />
                <circle cx={pt.x} cy={pt.y} r="14" fill="transparent" class="cursor-pointer" />
              </g>
            );
          }}
        </For>
      </svg>

      {/* Accessible interactive breakdown — syncs hover/focus with radar vertices */}
      <div class="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        <For each={AXES}>
          {(axis, idx) => {
            const isHighlighted = () => activeIdx() === idx();
            return (
              <button
                type="button"
                onPointerEnter={() => setActiveIdx(idx())}
                onPointerLeave={() => setActiveIdx((cur) => (cur === idx() ? null : cur))}
                onFocus={() => setActiveIdx(idx())}
                onBlur={() => setActiveIdx((cur) => (cur === idx() ? null : cur))}
                class="flex items-center justify-between gap-1.5 rounded-[8px] px-2 py-1 text-left transition-colors cursor-pointer"
                style={{
                  border: isHighlighted() ? '1px solid var(--dc-active-border)' : '1px solid transparent',
                  background: isHighlighted() ? 'var(--dc-active-soft)' : 'var(--bg-elevated)',
                }}
              >
                <span class="truncate text-[11px] font-medium text-[var(--text-secondary)]">
                  {lang() === 'es' ? axis.labelEs : axis.labelEn}
                </span>
                <span
                  class="text-[11px] font-semibold tabular-nums shrink-0"
                  style={{
                    color: isHighlighted() ? 'var(--md-sys-color-primary)' : 'var(--text-primary)',
                    'font-family': 'var(--app-mono-font)',
                  }}
                >
                  {values()[idx()]}
                </span>
              </button>
            );
          }}
        </For>
      </div>
    </div>
  );
}

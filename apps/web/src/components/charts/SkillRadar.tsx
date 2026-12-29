import { createMemo, For } from 'solid-js';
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

const AXES: Array<{ key: keyof SkillRadarProps['skills']; labelEn: string; labelEs: string }> = [
  { key: 'tactica', labelEn: 'Tactics', labelEs: 'Táctica' },
  { key: 'aperturas', labelEn: 'Openings', labelEs: 'Aperturas' },
  { key: 'finales', labelEn: 'Endgames', labelEs: 'Finales' },
  { key: 'calculo', labelEn: 'Vision', labelEs: 'Cálculo' },
  { key: 'precision', labelEn: 'Accuracy', labelEs: 'Precisión' },
  { key: 'constancia', labelEn: 'Consistency', labelEs: 'Constancia' },
];

const RINGS = [25, 50, 75, 100];

export function SkillRadar(props: SkillRadarProps) {
  const cx = 130;
  const cy = 115;
  const maxR = 76;

  const pointAt = (index: number, pct: number) => {
    const angle = (Math.PI * 2 * index) / AXES.length - Math.PI / 2;
    const r = (Math.max(8, Math.min(100, pct)) / 100) * maxR;
    return {
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
    };
  };

  const dataPoints = createMemo(() => AXES.map((a, i) => pointAt(i, props.skills[a.key] ?? 20)));
  const polygon = createMemo(() =>
    dataPoints()
      .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ')
  );

  return (
    <svg
      viewBox="0 0 260 230"
      class="mx-auto w-full max-w-[260px]"
      role="img"
      aria-label={tr('Skill radar', 'Radar de habilidades')}
    >
      <For each={RINGS}>
        {(rPct) => {
          const pts = AXES.map((_, i) => pointAt(i, rPct))
            .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
            .join(' ');
          return (
            <polygon points={pts} fill="none" stroke="var(--md-sys-color-outline-variant)" stroke-width="1" />
          );
        }}
      </For>

      <For each={AXES}>
        {(axis, idx) => {
          const outer = pointAt(idx(), 100);
          const labelPt = pointAt(idx(), 122);
          return (
            <g>
              <line
                x1={cx}
                y1={cy}
                x2={outer.x}
                y2={outer.y}
                stroke="var(--md-sys-color-outline-variant)"
                stroke-width="1"
              />
              <text
                x={labelPt.x}
                y={labelPt.y}
                text-anchor="middle"
                dominant-baseline="middle"
                fill="var(--md-sys-color-on-surface-variant)"
                font-size="11"
                font-weight="500"
              >
                {lang() === 'es' ? axis.labelEs : axis.labelEn}
              </text>
            </g>
          );
        }}
      </For>

      <polygon
        points={polygon()}
        fill="var(--md-sys-color-primary)"
        fill-opacity="0.22"
        stroke="var(--md-sys-color-primary)"
        stroke-width="2"
      />
      <For each={dataPoints()}>
        {(pt) => <circle cx={pt.x} cy={pt.y} r="3.4" fill="var(--md-sys-color-primary)" />}
      </For>
    </svg>
  );
}

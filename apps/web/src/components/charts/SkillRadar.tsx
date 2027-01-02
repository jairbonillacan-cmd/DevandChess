import {
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  For,
  onCleanup,
  Show,
  untrack,
} from 'solid-js';
import { isReducedMotionPreferred } from '../../lib/devandRuntime';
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
  { key: 'tactica', labelEn: 'Tactics', labelEs: 'Táctica', anchor: 'middle', dy: -3 },
  { key: 'aperturas', labelEn: 'Openings', labelEs: 'Aperturas', anchor: 'start', dy: 0 },
  { key: 'finales', labelEn: 'Endgames', labelEs: 'Finales', anchor: 'start', dy: 2 },
  { key: 'calculo', labelEn: 'Vision', labelEs: 'Cálculo', anchor: 'middle', dy: 5 },
  { key: 'precision', labelEn: 'Accuracy', labelEs: 'Precisión', anchor: 'end', dy: 2 },
  { key: 'constancia', labelEn: 'Consistency', labelEs: 'Constancia', anchor: 'end', dy: 0 },
];

const RINGS_DESC = [100, 75, 50, 25] as const;
const VIEW_W = 320;
const VIEW_H = 244;

function readMotionScale(): number {
  if (typeof document === 'undefined') return 1;
  const raw = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--motion-scale')
  );
  return Number.isFinite(raw) && raw > 0 ? raw : 1;
}

function clampPct(val: number | undefined): number {
  return Math.max(0, Math.min(100, Math.round(val ?? 20)));
}

export function SkillRadar(props: SkillRadarProps) {
  const uid = createUniqueId();
  const gradId = `du-radar-fill-${uid}`;
  const descId = `du-radar-desc-${uid}`;

  const [hoveredIdx, setHoveredIdx] = createSignal<number | null>(null);
  const [focusedIdx, setFocusedIdx] = createSignal<number | null>(null);
  const [pinnedIdx, setPinnedIdx] = createSignal<number | null>(null);
  const [rovingIdx, setRovingIdx] = createSignal<number>(0);

  const vertexRefs: Array<HTMLButtonElement | undefined> = [];
  const metricRefs: Array<HTMLButtonElement | undefined> = [];

  const cx = VIEW_W / 2;
  const cy = VIEW_H / 2;
  const maxR = 70;
  const labelR = 86;

  const targetValues = createMemo(() => AXES.map((a) => clampPct(props.skills[a.key])));

  // Smooth interruptible score interpolation (instant on initial mount and under reduced motion)
  const [displayValues, setDisplayValues] = createSignal<number[]>(
    untrack(() => AXES.map((a) => clampPct(props.skills[a.key])))
  );
  let rafId: number | undefined;
  let hasInitialized = false;

  const cancelScoreAnimation = () => {
    if (rafId !== undefined) {
      cancelAnimationFrame(rafId);
      rafId = undefined;
    }
  };

  createEffect(() => {
    const nextVals = targetValues();
    if (!hasInitialized) {
      hasInitialized = true;
      setDisplayValues(nextVals);
      return;
    }

    const startVals = untrack(displayValues);
    const changed = nextVals.some((val, i) => Math.abs(val - (startVals[i] ?? val)) > 0.15);
    if (!changed) return;

    cancelScoreAnimation();

    if (typeof window === 'undefined' || isReducedMotionPreferred()) {
      setDisplayValues(nextVals);
      return;
    }

    const durationMs = Math.max(120, Math.round(280 * readMotionScale()));
    const startedAt = performance.now();

    const step = (now: number) => {
      const elapsed = now - startedAt;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - (1 - t) ** 3;
      const frameVals = nextVals.map((end, i) => {
        const start = startVals[i] ?? end;
        return start + (end - start) * eased;
      });
      setDisplayValues(frameVals);

      if (t < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        rafId = undefined;
        setDisplayValues(nextVals);
      }
    };

    rafId = requestAnimationFrame(step);
  });

  onCleanup(() => {
    cancelScoreAnimation();
  });

  const activeIdx = createMemo(() => hoveredIdx() ?? focusedIdx() ?? pinnedIdx());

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

  const axisLabel = (index: number) => {
    const axis = AXES[index];
    return lang() === 'es' ? axis.labelEs : axis.labelEn;
  };

  const dataPoints = createMemo(() => displayValues().map((v, i) => pointAt(i, v)));
  const polygon = createMemo(() =>
    dataPoints()
      .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ')
  );

  const summaryDesc = createMemo(() =>
    AXES.map((axis, idx) => `${lang() === 'es' ? axis.labelEs : axis.labelEn}: ${targetValues()[idx]}%`).join(
      ', '
    )
  );

  const togglePinned = (idx: number) => {
    setPinnedIdx((cur) => (cur === idx ? null : idx));
    setRovingIdx(idx);
  };

  const focusVertex = (nextIdx: number) => {
    const normalized = (nextIdx + AXES.length) % AXES.length;
    setRovingIdx(normalized);
    vertexRefs[normalized]?.focus();
  };

  const focusMetric = (nextIdx: number) => {
    const normalized = (nextIdx + AXES.length) % AXES.length;
    setRovingIdx(normalized);
    metricRefs[normalized]?.focus();
  };

  const handleVertexKeyDown = (e: KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      focusVertex(idx + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      focusVertex(idx - 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      focusVertex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      focusVertex(AXES.length - 1);
    } else if (e.key === 'Escape') {
      setPinnedIdx(null);
      setHoveredIdx(null);
    }
  };

  const handleMetricKeyDown = (e: KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      focusMetric(idx + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focusMetric(idx - 1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusMetric(idx + 3);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusMetric(idx - 3);
    } else if (e.key === 'Home') {
      e.preventDefault();
      focusMetric(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      focusMetric(AXES.length - 1);
    } else if (e.key === 'Escape') {
      setPinnedIdx(null);
      setHoveredIdx(null);
    }
  };

  const activePoint = createMemo(() => {
    const idx = activeIdx();
    return idx === null ? null : (dataPoints()[idx] ?? null);
  });

  return (
    <div class="space-y-3">
      {/* Relative aspect-locked stage pairs a pure accessible SVG chart with native overlay vertex buttons */}
      <div
        class="relative mx-auto w-full max-w-[312px] select-none"
        style={{ 'aspect-ratio': `${VIEW_W} / ${VIEW_H}` }}
        onPointerLeave={() => setHoveredIdx(null)}
      >
        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          class="block h-full w-full overflow-visible"
          role="img"
          aria-label={tr('Skill radar chart', 'Gráfico de radar de habilidades')}
          aria-describedby={descId}
        >
          <title>{tr('Skill Profile Radar', 'Radar de perfil de habilidades')}</title>
          <desc id={descId}>{summaryDesc()}</desc>

          <defs>
            <radialGradient id={gradId} cx="50%" cy="50%" r="68%">
              <stop offset="0%" stop-color="var(--md-sys-color-primary)" stop-opacity="0.30" />
              <stop offset="100%" stop-color="var(--md-sys-color-primary)" stop-opacity="0.10" />
            </radialGradient>
          </defs>

          {/* Concentric hexagonal scale rings — calibrated neutral ink contrast for all 19 Light/Dark themes */}
          <For each={RINGS_DESC}>
            {(rPct) => {
              const pts = AXES.map((_, i) => pointAt(i, rPct))
                .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
                .join(' ');
              const isOuter = rPct === 100;
              const hasBandFill = rPct === 100 || rPct === 50;
              return (
                <polygon
                  points={pts}
                  fill={
                    hasBandFill
                      ? 'color-mix(in oklab, var(--md-sys-color-on-surface) 2.5%, transparent)'
                      : 'none'
                  }
                  stroke={
                    isOuter
                      ? 'color-mix(in oklab, var(--md-sys-color-on-surface) 24%, transparent)'
                      : 'color-mix(in oklab, var(--md-sys-color-on-surface) 13%, transparent)'
                  }
                  stroke-width={isOuter ? '1.15' : '0.9'}
                  stroke-dasharray={isOuter ? undefined : '2.5 3'}
                />
              );
            }}
          </For>

          {/* Scale ticks with clean surface cutout halo so numbers stay readable over grid lines */}
          <text
            x={cx + 6}
            y={cy - maxR * 0.5 + 3}
            fill="var(--md-sys-color-on-surface-variant)"
            stroke="var(--md-sys-color-surface-container-low)"
            stroke-width="3"
            paint-order="stroke"
            font-size="8.5"
            font-weight="600"
            font-family="var(--app-mono-font)"
            opacity="0.82"
          >
            50
          </text>
          <text
            x={cx + 6}
            y={cy - maxR + 3}
            fill="var(--md-sys-color-on-surface-variant)"
            stroke="var(--md-sys-color-surface-container-low)"
            stroke-width="3"
            paint-order="stroke"
            font-size="8.5"
            font-weight="600"
            font-family="var(--app-mono-font)"
            opacity="0.82"
          >
            100
          </text>

          {/* Radial spokes and editorial axis labels */}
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
                      isHighlighted()
                        ? 'var(--md-sys-color-primary)'
                        : 'color-mix(in oklab, var(--md-sys-color-on-surface) 14%, transparent)'
                    }
                    stroke-opacity={isHighlighted() ? '0.84' : '1'}
                    stroke-width={isHighlighted() ? '1.45' : '0.9'}
                    style={{
                      transition:
                        'stroke calc(150ms * var(--motion-scale, 1)) var(--ease-crisp), stroke-opacity calc(150ms * var(--motion-scale, 1)) var(--ease-crisp)',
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
                    style={{
                      transition: 'fill calc(150ms * var(--motion-scale, 1)) var(--ease-crisp)',
                    }}
                  >
                    {lang() === 'es' ? axis.labelEs : axis.labelEn}
                  </text>
                </g>
              );
            }}
          </For>

          {/* Filled skill polygon with smooth stroke/fill emphasis */}
          <polygon
            points={polygon()}
            fill={`url(#${gradId})`}
            fill-opacity={activeIdx() !== null ? '1' : '0.88'}
            stroke="var(--md-sys-color-primary)"
            stroke-width={activeIdx() !== null ? '2.15' : '1.9'}
            stroke-linejoin="round"
            stroke-linecap="round"
            style={{
              transition:
                'fill-opacity calc(160ms * var(--motion-scale, 1)) var(--ease-crisp), stroke-width calc(160ms * var(--motion-scale, 1)) var(--ease-crisp)',
            }}
          />

          {/* Active spoke vector emphasis from center to highlighted vertex */}
          <Show when={activePoint()}>
            {(point) => (
              <line
                x1={cx}
                y1={cy}
                x2={point().x}
                y2={point().y}
                stroke="var(--md-sys-color-primary)"
                stroke-width="1.9"
                stroke-linecap="round"
                stroke-opacity="0.92"
              />
            )}
          </Show>

          {/* Vertex visual dots + halos keyed by static AXES */}
          <For each={AXES}>
            {(_axis, idx) => {
              const pt = () => dataPoints()[idx()] ?? { x: cx, y: cy };
              const isHighlighted = () => activeIdx() === idx();
              return (
                <g>
                  <circle
                    cx={pt().x}
                    cy={pt().y}
                    r={isHighlighted() ? '9' : '4'}
                    fill="var(--md-sys-color-primary)"
                    fill-opacity={isHighlighted() ? '0.20' : '0'}
                    style={{
                      transition:
                        'r calc(160ms * var(--motion-scale, 1)) var(--ease-crisp), fill-opacity calc(160ms * var(--motion-scale, 1)) var(--ease-crisp)',
                    }}
                  />
                  <circle
                    cx={pt().x}
                    cy={pt().y}
                    r={isHighlighted() ? '4.7' : '3.4'}
                    fill="var(--md-sys-color-primary)"
                    stroke="var(--md-sys-color-surface-container-low)"
                    stroke-width="1.75"
                    style={{
                      transition: 'r calc(150ms * var(--motion-scale, 1)) var(--ease-crisp)',
                    }}
                  />
                </g>
              );
            }}
          </For>
        </svg>

        {/* Native accessible vertex buttons aligned 1:1 to SVG coordinates (roving tabindex + 24x24 WCAG target) */}
        <For each={AXES}>
          {(_axis, idx) => {
            const pt = () => dataPoints()[idx()] ?? { x: cx, y: cy };
            const isPinned = () => pinnedIdx() === idx();
            return (
              <button
                ref={(el) => {
                  vertexRefs[idx()] = el;
                }}
                type="button"
                tabIndex={rovingIdx() === idx() ? 0 : -1}
                aria-label={`${axisLabel(idx())}: ${targetValues()[idx()]}%`}
                aria-pressed={isPinned() ? 'true' : 'false'}
                onPointerEnter={(e) => {
                  if (e.pointerType !== 'touch') setHoveredIdx(idx());
                }}
                onPointerLeave={(e) => {
                  if (e.pointerType !== 'touch') {
                    setHoveredIdx((cur) => (cur === idx() ? null : cur));
                  }
                }}
                onClick={() => togglePinned(idx())}
                onFocus={() => {
                  setRovingIdx(idx());
                  setFocusedIdx(idx());
                }}
                onBlur={() => {
                  setFocusedIdx((cur) => (cur === idx() ? null : cur));
                }}
                onKeyDown={(e) => handleVertexKeyDown(e, idx())}
                class="absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full border-0 bg-transparent p-0 focus-visible:outline-offset-0"
                style={{
                  left: `${(pt().x / VIEW_W) * 100}%`,
                  top: `${(pt().y / VIEW_H) * 100}%`,
                }}
              />
            );
          }}
        </For>
      </div>

      {/* Accessible 6-metric interactive grid — bidirectional hover, focus & click sync with radar vertices */}
      <fieldset
        aria-label={tr('Skill metrics breakdown', 'Desglose de métricas de habilidad')}
        class="m-0 grid grid-cols-2 gap-1.5 border-0 p-0 sm:grid-cols-3"
      >
        <For each={AXES}>
          {(axis, idx) => {
            const isHighlighted = () => activeIdx() === idx();
            const isPinned = () => pinnedIdx() === idx();
            const pct = () => targetValues()[idx()];
            const displayPct = () => Math.max(0, Math.min(100, displayValues()[idx()] ?? pct()));
            return (
              <button
                ref={(el) => {
                  metricRefs[idx()] = el;
                }}
                type="button"
                aria-pressed={isPinned() ? 'true' : 'false'}
                data-active={isHighlighted() ? 'true' : 'false'}
                onPointerEnter={(e) => {
                  if (e.pointerType !== 'touch') setHoveredIdx(idx());
                }}
                onPointerLeave={(e) => {
                  if (e.pointerType !== 'touch') {
                    setHoveredIdx((cur) => (cur === idx() ? null : cur));
                  }
                }}
                onClick={() => togglePinned(idx())}
                onFocus={() => {
                  setRovingIdx(idx());
                  setFocusedIdx(idx());
                }}
                onBlur={() => {
                  setFocusedIdx((cur) => (cur === idx() ? null : cur));
                }}
                onKeyDown={(e) => handleMetricKeyDown(e, idx())}
                class="group relative flex min-h-[34px] flex-col justify-between gap-1 overflow-hidden rounded-[8px] px-2.5 py-1.5 text-left cursor-pointer active:scale-[0.98] motion-reduce:transform-none"
                style={{
                  border: isHighlighted()
                    ? '1px solid var(--dc-active-border)'
                    : '1px solid var(--border-subtle)',
                  background: isHighlighted() ? 'var(--dc-active-soft)' : 'var(--bg-elevated)',
                  'box-shadow': isHighlighted() ? 'var(--dc-active-shadow)' : 'none',
                  transition:
                    'background-color calc(150ms * var(--motion-scale, 1)) var(--ease-crisp), border-color calc(150ms * var(--motion-scale, 1)) var(--ease-crisp), transform 120ms var(--ease-crisp)',
                }}
              >
                <div class="flex w-full items-center justify-between gap-1.5">
                  <span
                    class="truncate text-[11px] font-medium"
                    style={{
                      color: isHighlighted() ? 'var(--text-primary)' : 'var(--text-secondary)',
                      transition: 'color calc(150ms * var(--motion-scale, 1)) var(--ease-crisp)',
                    }}
                  >
                    {lang() === 'es' ? axis.labelEs : axis.labelEn}
                  </span>
                  <span
                    class="shrink-0 text-[11px] font-semibold tabular-nums"
                    style={{
                      color: isHighlighted() ? 'var(--md-sys-color-primary)' : 'var(--text-primary)',
                      'font-family': 'var(--app-mono-font)',
                      transition: 'color calc(150ms * var(--motion-scale, 1)) var(--ease-crisp)',
                    }}
                  >
                    {pct()}
                  </span>
                </div>
                <span
                  aria-hidden="true"
                  class="block h-[2px] w-full overflow-hidden rounded-full"
                  style={{
                    background: 'color-mix(in oklab, var(--md-sys-color-on-surface) 11%, transparent)',
                  }}
                >
                  <span
                    class="block h-full w-full origin-left rounded-full"
                    style={{
                      background: 'var(--md-sys-color-primary)',
                      opacity: isHighlighted() ? '0.96' : '0.48',
                      transform: `scaleX(${(displayPct() / 100).toFixed(3)})`,
                      transition: 'opacity calc(150ms * var(--motion-scale, 1)) var(--ease-crisp)',
                    }}
                  />
                </span>
              </button>
            );
          }}
        </For>
      </fieldset>
    </div>
  );
}

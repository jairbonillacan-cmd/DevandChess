import { createMemo, createUniqueId, onCleanup, onMount, Show } from 'solid-js';
import { loadDevandUiLazy } from '../../lib/devandRuntime';
import { localeTag, tr } from '../../lib/i18n';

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

const SCALE_TRANSITION = 'transform calc(240ms * var(--motion-scale, 1)) cubic-bezier(0.23, 1, 0.32, 1)';
let lastWdlTooltipClosedAt = 0;

export function WdlBar(props: WdlBarProps) {
  const uid = createUniqueId().replace(/[^a-zA-Z0-9_-]/g, '');
  const tipId = `wdl-tip-${uid}`;
  const anchorName = `--wdl-anchor-${uid}`;

  let barEl: HTMLDivElement | undefined;
  let tipEl: HTMLDivElement | undefined;
  let showTimer: number | undefined;
  let hideTimer: number | undefined;
  let disposed = false;

  const supportsPopover =
    typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');

  const rawTotal = () => Math.max(0, props.white + props.draws + props.black);
  const total = () => Math.max(1, rawTotal());

  const wPct = createMemo(() =>
    Math.max(0, Math.min(100, props.whitePct ?? Math.round((props.white / total()) * 100)))
  );
  const dPct = createMemo(() =>
    Math.max(0, Math.min(100, props.drawPct ?? Math.round((props.draws / total()) * 100)))
  );
  const bPct = createMemo(() =>
    Math.max(0, Math.min(100, props.blackPct ?? Math.max(0, 100 - wPct() - dPct())))
  );

  const hasData = () => wPct() + dPct() + bPct() > 0;
  const whiteScale = createMemo(() => Math.max(0, Math.min(1, wPct() / 100)));
  const whitePlusDrawScale = createMemo(() => Math.max(whiteScale(), Math.min(1, (wPct() + dPct()) / 100)));

  const summary = () =>
    tr(
      `White ${wPct()}%, Draws ${dPct()}%, Black ${bPct()}%`,
      `Blancas ${wPct()}%, Tablas ${dPct()}%, Negras ${bPct()}%`
    );

  const clearTimers = () => {
    window.clearTimeout(showTimer);
    window.clearTimeout(hideTimer);
    showTimer = undefined;
    hideTimer = undefined;
  };

  const hideTooltip = () => {
    clearTimers();
    const target = tipEl;
    if (!target) return;
    try {
      if (target.matches(':popover-open')) {
        target.hidePopover();
        lastWdlTooltipClosedAt = Date.now();
      }
    } catch {
      // ignore unsupported popover close
    }
  };

  const scheduleShowTooltip = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || !supportsPopover || disposed || !tipEl || !barEl) return;
    clearTimers();
    const target = tipEl;
    const anchor = barEl;
    const warm = Date.now() - lastWdlTooltipClosedAt < 450;
    if (warm) target.setAttribute('data-instant', '');
    else target.removeAttribute('data-instant');

    showTimer = window.setTimeout(
      () => {
        if (disposed || !target.isConnected || !anchor.isConnected) return;
        try {
          if (!target.matches(':popover-open')) {
            (target as HTMLElement & { showPopover: (opts?: { source?: Element }) => void }).showPopover({
              source: anchor,
            });
          }
        } catch {
          try {
            target.showPopover();
          } catch {
            // ignore
          }
        }
        if (typeof CSS === 'undefined' || !CSS.supports('position-area: block-start')) {
          void loadDevandUiLazy().then((du) => {
            if (!disposed && target.isConnected && target.matches(':popover-open')) {
              du.positionPopoverFallback(anchor, target);
            }
          });
        }
      },
      warm ? 0 : 180
    );
  };

  const scheduleHideTooltip = () => {
    clearTimers();
    hideTimer = window.setTimeout(hideTooltip, 80);
  };

  onMount(() => {
    const ac = new AbortController();
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') hideTooltip();
      },
      { signal: ac.signal }
    );
    window.addEventListener('scroll', hideTooltip, { capture: true, passive: true, signal: ac.signal });

    onCleanup(() => {
      disposed = true;
      ac.abort();
      hideTooltip();
    });
  });

  const dotRing = '0 0 0 1px color-mix(in oklab, currentColor 28%, transparent)';

  return (
    <div
      ref={barEl}
      class={`dc-wdl-bar relative select-none ${props.class ?? ''}`}
      role="img"
      aria-label={summary()}
      title={supportsPopover ? undefined : summary()}
      onPointerEnter={scheduleShowTooltip}
      onPointerLeave={scheduleHideTooltip}
      onPointerDown={hideTooltip}
      style={{
        'block-size': '13px',
        background: hasData() ? '#25282f' : 'var(--bg-hover)',
        'anchor-name': anchorName,
      }}
    >
      {/* Compositor-only layered scaleX fills — zero layout thrash & zero sub-pixel seams */}
      <span
        aria-hidden="true"
        class="dc-wdl-bar__d pointer-events-none absolute inset-0 block w-full"
        style={{
          'transform-origin': 'left center',
          transform: `scaleX(${whitePlusDrawScale().toFixed(4)})`,
          transition: SCALE_TRANSITION,
          'will-change': 'transform',
        }}
      />
      <span
        aria-hidden="true"
        class="dc-wdl-bar__w pointer-events-none absolute inset-0 block w-full"
        style={{
          'transform-origin': 'left center',
          transform: `scaleX(${whiteScale().toFixed(4)})`,
          transition: SCALE_TRANSITION,
          'will-change': 'transform',
        }}
      />

      {/* Undistorted crisp tabular percentage labels */}
      <span
        class="pointer-events-none relative z-10 flex min-w-0 items-center justify-center overflow-hidden whitespace-nowrap leading-none"
        style={{
          width: `${wPct()}%`,
          color: '#1c1f26',
          opacity: wPct() >= 15 ? 1 : 0,
          transition: 'opacity 140ms ease',
        }}
        aria-hidden={wPct() < 15 ? 'true' : undefined}
      >
        {wPct() >= 15 ? `${wPct()}%` : ''}
      </span>
      <span
        class="pointer-events-none relative z-10 flex min-w-0 items-center justify-center overflow-hidden whitespace-nowrap leading-none"
        style={{
          width: `${dPct()}%`,
          color: '#f6f5f0',
          opacity: dPct() >= 15 ? 1 : 0,
          transition: 'opacity 140ms ease',
        }}
        aria-hidden={dPct() < 15 ? 'true' : undefined}
      >
        {dPct() >= 15 ? `${dPct()}%` : ''}
      </span>
      <span
        class="pointer-events-none relative z-10 flex min-w-0 items-center justify-center overflow-hidden whitespace-nowrap leading-none"
        style={{
          width: `${bPct()}%`,
          color: '#e5e3dc',
          opacity: bPct() >= 15 ? 1 : 0,
          transition: 'opacity 140ms ease',
        }}
        aria-hidden={bPct() < 15 ? 'true' : undefined}
      >
        {bPct() >= 15 ? `${bPct()}%` : ''}
      </span>

      {/* Top-layer hover breakdown tooltip (zero clipping inside scroll lists, zero impact on 13px bar height) */}
      <div
        ref={tipEl}
        id={tipId}
        {...({ popover: 'hint' } as Record<string, string>)}
        role="tooltip"
        class="du-tooltip pointer-events-none"
        style={{ 'position-anchor': anchorName }}
      >
        <div class="du-tooltip__inner" style={{ padding: '6px 9px' }}>
          <div
            class="grid grid-cols-[auto_1fr_auto_auto] items-center gap-x-2 gap-y-0.5 text-[11px] leading-[1.35] tabular-nums"
            style={{ 'font-family': 'var(--app-main-font)' }}
          >
            <span
              class="inline-block h-[7px] w-[7px] rounded-full"
              style={{ background: '#dedcd4', 'box-shadow': dotRing }}
              aria-hidden="true"
            />
            <span class="font-medium">{tr('White', 'Blancas')}</span>
            <span class="text-right font-semibold" style={{ 'font-family': 'var(--app-mono-font)' }}>
              {wPct()}%
            </span>
            <Show when={rawTotal() > 0} fallback={<span />}>
              <span class="text-right opacity-70" style={{ 'font-family': 'var(--app-mono-font)' }}>
                {props.white.toLocaleString(localeTag())}
              </span>
            </Show>

            <span
              class="inline-block h-[7px] w-[7px] rounded-full"
              style={{ background: '#7f838c', 'box-shadow': dotRing }}
              aria-hidden="true"
            />
            <span class="font-medium">{tr('Draws', 'Tablas')}</span>
            <span class="text-right font-semibold" style={{ 'font-family': 'var(--app-mono-font)' }}>
              {dPct()}%
            </span>
            <Show when={rawTotal() > 0} fallback={<span />}>
              <span class="text-right opacity-70" style={{ 'font-family': 'var(--app-mono-font)' }}>
                {props.draws.toLocaleString(localeTag())}
              </span>
            </Show>

            <span
              class="inline-block h-[7px] w-[7px] rounded-full"
              style={{ background: '#25282f', 'box-shadow': dotRing }}
              aria-hidden="true"
            />
            <span class="font-medium">{tr('Black', 'Negras')}</span>
            <span class="text-right font-semibold" style={{ 'font-family': 'var(--app-mono-font)' }}>
              {bPct()}%
            </span>
            <Show when={rawTotal() > 0} fallback={<span />}>
              <span class="text-right opacity-70" style={{ 'font-family': 'var(--app-mono-font)' }}>
                {props.black.toLocaleString(localeTag())}
              </span>
            </Show>
          </div>
        </div>
      </div>
    </div>
  );
}

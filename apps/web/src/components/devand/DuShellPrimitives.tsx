import {
  createEffect,
  createSignal,
  createUniqueId,
  For,
  type JSX,
  mergeProps,
  onCleanup,
  onMount,
  Show,
} from 'solid-js';
import { isReducedMotionPreferred } from '../../lib/devandRuntime';
import { lang, tr } from '../../lib/i18n';

/* ---------- Micro-animation imperative triggers (anim.error-shake / anim.spring-pop) ---------- */
const activeAnimTimers = new WeakMap<HTMLElement, number>();

function runClassAnimation(el: HTMLElement | null | undefined, className: string, fallbackMs: number): void {
  if (!el?.isConnected || isReducedMotionPreferred()) return;
  const prevTimer = activeAnimTimers.get(el);
  if (prevTimer !== undefined) {
    window.clearTimeout(prevTimer);
    activeAnimTimers.delete(el);
  }
  el.classList.remove(className);
  // Force synchronous reflow so re-adding restarts CSS keyframe cleanly
  void el.offsetWidth;
  el.classList.add(className);

  const cleanup = () => {
    el.classList.remove(className);
    const t = activeAnimTimers.get(el);
    if (t !== undefined) {
      window.clearTimeout(t);
      activeAnimTimers.delete(el);
    }
  };
  el.addEventListener('animationend', cleanup, { once: true });
  const timer = window.setTimeout(cleanup, fallbackMs);
  activeAnimTimers.set(el, timer);
}

/** Triggers devand-ui `anim.error-shake` (±5px horizontal vibration, 320ms, reduced-motion safe). */
export function triggerErrorShake(el: HTMLElement | null | undefined): void {
  runClassAnimation(el, 'anim-error-shake', 420);
}

/** Triggers devand-ui `anim.spring-pop` (`animation-spring-pop`, reduced-motion safe). */
export function triggerSpringPop(el: HTMLElement | null | undefined): void {
  runClassAnimation(el, 'animation-spring-pop', 960);
}

/* ---------- Semantic Badge & Tag (Light + Dark calibrated across all 19 themes) ---------- */
export type DuBadgeTone =
  'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'sf' | 'lc0' | 'maia';

export interface DuBadgeProps {
  tone?: DuBadgeTone;
  size?: 'xs' | 'sm' | 'md';
  variant?: 'pill' | 'tag';
  dot?: boolean;
  pulse?: boolean;
  mono?: boolean;
  icon?: () => JSX.Element;
  class?: string;
  title?: string;
  children: JSX.Element;
}

export function DuBadge(props: DuBadgeProps) {
  const tone = () => props.tone ?? 'neutral';
  const size = () => props.size ?? 'sm';
  const variant = () => props.variant ?? 'pill';

  return (
    <span
      class={`dc-badge dc-badge--${size()} ${variant() === 'tag' ? 'dc-badge--tag' : ''} ${
        props.mono ? 'tabular-nums' : ''
      } ${props.class ?? ''}`}
      data-tone={tone()}
      title={props.title}
      style={props.mono ? { 'font-family': 'var(--app-mono-font)' } : undefined}
    >
      <Show when={props.dot}>
        <span class={`dc-badge__dot ${props.pulse ? 'is-pulsing' : ''}`} aria-hidden="true" />
      </Show>
      <Show when={props.icon}>{(renderIcon) => renderIcon()()}</Show>
      <span class="dc-badge__text">{props.children}</span>
    </span>
  );
}

export function DuTag(props: DuBadgeProps) {
  const merged = mergeProps({ variant: 'tag' as const }, props);
  return <DuBadge {...merged} />;
}

/* ---------- Skeleton Reveal (comp.skeleton-reveal — semantic aria-busy + oklab shimmer + crisp reveal) ---------- */
export interface DuSkeletonRevealProps {
  loading?: boolean;
  rows?: number;
  variant?: 'lines' | 'card' | 'list' | 'board' | 'bar';
  height?: string;
  class?: string;
  ariaLabel?: string;
  children?: JSX.Element;
}

const LINE_WIDTHS = ['88%', '100%', '72%', '94%', '64%', '82%'] as const;

export function DuSkeletonReveal(props: DuSkeletonRevealProps) {
  const isLoading = () => (props.loading === undefined ? !props.children : props.loading);
  const [wasLoading, setWasLoading] = createSignal(isLoading());

  createEffect(() => {
    if (isLoading()) setWasLoading(true);
  });

  const rowIndexes = () => {
    const count = Math.max(1, Math.min(12, props.rows ?? (props.variant === 'bar' ? 1 : 3)));
    return Array.from({ length: count }, (_, i) => i);
  };

  const variant = () => props.variant ?? 'lines';

  return (
    <Show
      when={!isLoading()}
      fallback={
        <div
          role="status"
          class={`du-skeleton-host dc-skel-group ${props.class ?? ''}`}
          aria-busy="true"
          aria-live="polite"
          aria-label={props.ariaLabel ?? tr('Loading content…', 'Cargando contenido…')}
          style={props.height ? { 'min-block-size': props.height } : undefined}
        >
          <Show when={variant() === 'board'}>
            <div class="du-skel-target dc-skel-board" />
          </Show>
          <Show when={variant() === 'bar'}>
            <div
              class="du-skel-target dc-skel-line"
              style={{ 'block-size': props.height ?? '18px', 'inline-size': '100%' }}
            />
          </Show>
          <Show when={variant() === 'card'}>
            <div class="dc-skel-card">
              <div class="flex items-center justify-between gap-3">
                <div
                  class="du-skel-target dc-skel-line"
                  style={{ 'inline-size': '38%', 'block-size': '14px' }}
                />
                <div
                  class="du-skel-target dc-skel-line"
                  style={{ 'inline-size': '18%', 'block-size': '12px' }}
                />
              </div>
              <For each={rowIndexes()}>
                {(idx) => (
                  <div
                    class="du-skel-target dc-skel-line"
                    style={{
                      'inline-size': LINE_WIDTHS[idx % LINE_WIDTHS.length],
                      'block-size': idx === 0 ? '13px' : '11px',
                    }}
                  />
                )}
              </For>
            </div>
          </Show>
          <Show when={variant() === 'list'}>
            <div class="space-y-2">
              <For each={rowIndexes()}>
                {(idx) => (
                  <div class="dc-skel-list-row">
                    <div class="du-skel-target dc-skel-avatar" />
                    <div class="flex-1 space-y-1.5">
                      <div
                        class="du-skel-target dc-skel-line"
                        style={{
                          'inline-size': LINE_WIDTHS[idx % LINE_WIDTHS.length],
                          'block-size': '12px',
                        }}
                      />
                      <div
                        class="du-skel-target dc-skel-line"
                        style={{ 'inline-size': '44%', 'block-size': '10px' }}
                      />
                    </div>
                  </div>
                )}
              </For>
            </div>
          </Show>
          <Show when={variant() === 'lines'}>
            <div class="space-y-2">
              <For each={rowIndexes()}>
                {(idx) => (
                  <div
                    class="du-skel-target dc-skel-line"
                    style={{
                      'inline-size': LINE_WIDTHS[idx % LINE_WIDTHS.length],
                      'block-size': idx === 0 ? '13px' : '11px',
                    }}
                  />
                )}
              </For>
            </div>
          </Show>
        </div>
      }
    >
      <div class={`du-skeleton-host ${wasLoading() ? 'dc-view-enter' : ''} ${props.class ?? ''}`}>
        {props.children}
      </div>
    </Show>
  );
}

/* ---------- PrettyTabs (comp.pretty-tabs — GPU FLIP translate3d + scaleX/scaleY, zero mount jump) ---------- */
export interface PrettyTabOption<T extends string = string> {
  id: T;
  label: string;
  icon?: () => JSX.Element;
  badge?: string | number;
  disabled?: boolean;
}

export interface DuPrettyTabsProps<T extends string = string> {
  options: readonly PrettyTabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  size?: 'sm' | 'md' | 'lg';
  orientation?: 'horizontal' | 'vertical';
  variant?: 'pill' | 'plain';
  ariaLabel?: string;
  class?: string;
}

interface IndicatorBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const INDICATOR_BASE_STYLE =
  'position-anchor:auto;top:0px;left:0px;right:auto;bottom:auto;inset-block-start:0px;inset-inline-start:0px;inset-block-end:auto;inset-inline-end:auto;transform-origin:0 0;will-change:transform;opacity:0;transition:none;';

export function DuPrettyTabs<T extends string = string>(props: DuPrettyTabsProps<T>) {
  let rootEl: HTMLDivElement | undefined;
  let indicatorEl: HTMLDivElement | undefined;
  let ro: ResizeObserver | undefined;
  let pendingRaf = 0;
  let hasPositioned = false;
  let disposed = false;
  let prevValue: T | undefined;
  let lastLayoutSig = '';

  const getActiveTabEl = (): HTMLButtonElement | null => {
    if (!rootEl) return null;
    return rootEl.querySelector<HTMLButtonElement>(
      `.pretty-tabs__tab[data-value="${CSS.escape(props.value)}"]`
    );
  };

  const measureTabBox = (tab: HTMLElement): IndicatorBox | null => {
    if (!rootEl) return null;
    const w = tab.offsetWidth;
    const h = tab.offsetHeight;
    if (w <= 0 || h <= 0) return null;
    if (tab.offsetParent === rootEl) {
      return { x: tab.offsetLeft, y: tab.offsetTop, w, h };
    }
    const rootRect = rootEl.getBoundingClientRect();
    const tabRect = tab.getBoundingClientRect();
    const scaleX = rootEl.offsetWidth > 0 ? rootRect.width / rootEl.offsetWidth || 1 : 1;
    const scaleY = rootEl.offsetHeight > 0 ? rootRect.height / rootEl.offsetHeight || 1 : 1;
    return {
      x: (tabRect.left - rootRect.left) / scaleX + rootEl.scrollLeft - rootEl.clientLeft,
      y: (tabRect.top - rootRect.top) / scaleY + rootEl.scrollTop - rootEl.clientTop,
      w: tabRect.width / scaleX,
      h: tabRect.height / scaleY,
    };
  };

  const measureLiveIndicatorBox = (): IndicatorBox | null => {
    if (!rootEl || !indicatorEl) return null;
    const rootRect = rootEl.getBoundingClientRect();
    const indRect = indicatorEl.getBoundingClientRect();
    if (indRect.width <= 0 || indRect.height <= 0) return null;
    const scaleX = rootEl.offsetWidth > 0 ? rootRect.width / rootEl.offsetWidth || 1 : 1;
    const scaleY = rootEl.offsetHeight > 0 ? rootRect.height / rootEl.offsetHeight || 1 : 1;
    const w = indRect.width / scaleX;
    const h = indRect.height / scaleY;
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
    return {
      x: (indRect.left - rootRect.left) / scaleX + rootEl.scrollLeft - rootEl.clientLeft,
      y: (indRect.top - rootRect.top) / scaleY + rootEl.scrollTop - rootEl.clientTop,
      w,
      h,
    };
  };

  const syncIndicator = (instant: boolean) => {
    if (disposed || !rootEl || !indicatorEl) return;
    const activeTab = getActiveTabEl();
    if (!activeTab) {
      indicatorEl.style.opacity = '0';
      return;
    }

    const target = measureTabBox(activeTab);
    if (!target) return;

    const shouldAnimate = !instant && hasPositioned && !isReducedMotionPreferred();

    if (!shouldAnimate) {
      indicatorEl.style.transition = 'none';
      indicatorEl.style.width = `${target.w}px`;
      indicatorEl.style.height = `${target.h}px`;
      indicatorEl.style.transform = `translate3d(${target.x}px, ${target.y}px, 0) scaleX(1) scaleY(1)`;
      indicatorEl.style.opacity = '1';
      hasPositioned = true;
      return;
    }

    const current = measureLiveIndicatorBox();
    const isUnchanged =
      current !== null &&
      Math.abs(current.x - target.x) < 0.5 &&
      Math.abs(current.y - target.y) < 0.5 &&
      Math.abs(current.w - target.w) < 0.5 &&
      Math.abs(current.h - target.h) < 0.5;

    if (!current || isUnchanged) {
      indicatorEl.style.transition = 'none';
      indicatorEl.style.width = `${target.w}px`;
      indicatorEl.style.height = `${target.h}px`;
      indicatorEl.style.transform = `translate3d(${target.x}px, ${target.y}px, 0) scaleX(1) scaleY(1)`;
      indicatorEl.style.opacity = '1';
      hasPositioned = true;
      return;
    }

    // Pure compositor FLIP: commit resting size once without animating layout, then glide via GPU transform only
    const sx = Math.max(0.05, current.w / target.w);
    const sy = Math.max(0.05, current.h / target.h);

    indicatorEl.style.transition = 'none';
    indicatorEl.style.width = `${target.w}px`;
    indicatorEl.style.height = `${target.h}px`;
    indicatorEl.style.transform = `translate3d(${current.x.toFixed(2)}px, ${current.y.toFixed(
      2
    )}px, 0) scaleX(${sx.toFixed(4)}) scaleY(${sy.toFixed(4)})`;
    indicatorEl.style.opacity = '1';

    // Commit inverted transform frame synchronously before starting GPU compositor transition
    void indicatorEl.offsetWidth;

    indicatorEl.style.transition = 'transform calc(220ms * var(--motion-scale, 1)) var(--ease-out)';
    indicatorEl.style.transform = `translate3d(${target.x}px, ${target.y}px, 0) scaleX(1) scaleY(1)`;
    hasPositioned = true;

    if (rootEl.scrollWidth > rootEl.clientWidth + 1) {
      activeTab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  };

  const scheduleInstantReflow = () => {
    if (disposed) return;
    if (pendingRaf) window.cancelAnimationFrame(pendingRaf);
    pendingRaf = window.requestAnimationFrame(() => {
      pendingRaf = 0;
      syncIndicator(true);
    });
  };

  const observeTabElements = () => {
    if (!ro || !rootEl) return;
    ro.disconnect();
    ro.observe(rootEl);
    for (const tab of rootEl.querySelectorAll<HTMLElement>('.pretty-tabs__tab')) {
      ro.observe(tab);
    }
  };

  onMount(() => {
    if (!rootEl || !indicatorEl) return;
    indicatorEl.style.setProperty('position-anchor', 'auto');
    syncIndicator(true);

    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => scheduleInstantReflow());
      observeTabElements();
    }

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!disposed) syncIndicator(true);
      });
    }

    onCleanup(() => {
      disposed = true;
      if (pendingRaf) {
        window.cancelAnimationFrame(pendingRaf);
        pendingRaf = 0;
      }
      ro?.disconnect();
      ro = undefined;
    });
  });

  // Track active tab selection transitions (smooth compositor glide)
  createEffect(() => {
    const val = props.value;
    const isFirst = prevValue === undefined;
    const changed = !isFirst && prevValue !== val;
    prevValue = val;
    if (!rootEl || !indicatorEl) return;
    if (changed) {
      if (pendingRaf) {
        window.cancelAnimationFrame(pendingRaf);
        pendingRaf = 0;
      }
      syncIndicator(false);
    } else if (!hasPositioned) {
      syncIndicator(true);
    }
  });

  // Track language switch (EN <-> ES), label/badge edits, size, and orientation (instant zero-lag reflow)
  createEffect(() => {
    const nextSig = `${lang()}|${props.size ?? 'md'}|${props.orientation ?? 'horizontal'}|${props.options
      .map((o) => `${o.id}:${o.label}:${o.badge ?? ''}:${o.disabled ? '1' : '0'}`)
      .join('|')}`;
    if (!rootEl || !indicatorEl) return;
    if (nextSig === lastLayoutSig) return;
    const isInitial = lastLayoutSig === '';
    lastLayoutSig = nextSig;
    observeTabElements();
    if (!isInitial) {
      scheduleInstantReflow();
    }
  });

  const findNextEnabledIndex = (startIdx: number, delta: 1 | -1): number => {
    const opts = props.options;
    const len = opts.length;
    if (!len) return -1;
    for (let step = 1; step <= len; step++) {
      const idx = (startIdx + delta * step + len) % len;
      if (!opts[idx]?.disabled) return idx;
    }
    return -1;
  };

  const findEdgeEnabledIndex = (fromEnd: boolean): number => {
    const opts = props.options;
    if (!opts.length) return -1;
    if (!fromEnd) return opts.findIndex((o) => !o.disabled);
    for (let i = opts.length - 1; i >= 0; i--) {
      if (!opts[i]?.disabled) return i;
    }
    return -1;
  };

  const handleTabKeyDown = (e: KeyboardEvent, idx: number) => {
    const opts = props.options;
    if (!opts.length) return;
    const isVert = props.orientation === 'vertical';
    const isRtl = !isVert && rootEl ? getComputedStyle(rootEl).direction === 'rtl' : false;
    let nextIdx = -1;

    if (isVert) {
      if (e.key === 'ArrowDown') nextIdx = findNextEnabledIndex(idx, 1);
      else if (e.key === 'ArrowUp') nextIdx = findNextEnabledIndex(idx, -1);
      else if (e.key === 'Home') nextIdx = findEdgeEnabledIndex(false);
      else if (e.key === 'End') nextIdx = findEdgeEnabledIndex(true);
    } else {
      if (e.key === 'ArrowRight') nextIdx = findNextEnabledIndex(idx, isRtl ? -1 : 1);
      else if (e.key === 'ArrowLeft') nextIdx = findNextEnabledIndex(idx, isRtl ? 1 : -1);
      else if (e.key === 'Home') nextIdx = findEdgeEnabledIndex(false);
      else if (e.key === 'End') nextIdx = findEdgeEnabledIndex(true);
    }

    if (nextIdx >= 0) {
      e.preventDefault();
      const target = opts[nextIdx];
      if (!target || target.disabled) return;
      props.onChange(target.id);
      const tabBtn = rootEl?.querySelector<HTMLButtonElement>(
        `.pretty-tabs__tab[data-value="${CSS.escape(target.id)}"]`
      );
      tabBtn?.focus({ preventScroll: true });
      if (rootEl && rootEl.scrollWidth > rootEl.clientWidth + 1) {
        tabBtn?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    }
  };

  const hasMatchingActive = () => props.options.some((o) => !o.disabled && o.id === props.value);
  const firstEnabledIdx = () => props.options.findIndex((o) => !o.disabled);

  const orientationCls = () =>
    props.orientation === 'vertical' ? 'orientation-vertical' : 'orientation-horizontal';
  const sizeCls = () => (props.size === 'sm' ? 'size-sm' : props.size === 'lg' ? 'size-lg' : '');
  const variantCls = () => (props.variant === 'plain' ? 'variant-plain' : '');

  return (
    <div
      ref={rootEl}
      role="tablist"
      aria-orientation={props.orientation === 'vertical' ? 'vertical' : 'horizontal'}
      aria-label={props.ariaLabel ?? tr('Tabs', 'Pestañas')}
      class={`pretty-tabs ${orientationCls()} ${sizeCls()} ${variantCls()} ${props.class ?? ''}`}
    >
      <div ref={indicatorEl} class="pretty-tabs__indicator" aria-hidden="true" style={INDICATOR_BASE_STYLE} />
      <For each={props.options}>
        {(opt, idx) => {
          const isActive = () => props.value === opt.id;
          const isTabStop = () =>
            !opt.disabled && (isActive() || (!hasMatchingActive() && idx() === firstEnabledIdx()));
          return (
            <button
              type="button"
              role="tab"
              disabled={opt.disabled}
              data-value={opt.id}
              aria-selected={isActive() ? 'true' : 'false'}
              tabIndex={isTabStop() ? 0 : -1}
              onClick={() => {
                if (!opt.disabled) props.onChange(opt.id);
              }}
              onKeyDown={(e) => handleTabKeyDown(e, idx())}
              class={`pretty-tabs__tab ${isActive() ? 'active' : ''}`}
            >
              <Show when={opt.icon}>{(renderIcon) => renderIcon()()}</Show>
              <span>{opt.label}</span>
              <Show when={opt.badge !== undefined}>
                <span class="du-badge" style={{ 'min-inline-size': '19px', 'block-size': '19px' }}>
                  {opt.badge}
                </span>
              </Show>
            </button>
          );
        }}
      </For>
    </div>
  );
}

/* ---------- Tooltip Hint (Emil Kowalski warm-group timing + viewport clamping + clean dismiss) ---------- */
export interface DuTooltipProps {
  text: string;
  placement?: 'auto' | 'top' | 'bottom';
  class?: string;
  children: (hintId: string) => JSX.Element;
}

const TOOLTIP_COLD_DELAY_MS = 280;
const TOOLTIP_WARM_WINDOW_MS = 400;
const TOOLTIP_HIDE_GRACE_MS = 80;
const TOOLTIP_VIEWPORT_MARGIN = 8;
const TOOLTIP_GAP = 8;

const TOOLTIP_POPOVER_BASE_STYLE =
  'position:fixed;inset:auto;margin:0;padding:0;position-area:none;position-try-fallbacks:none;max-inline-size:min(260px,calc(100dvw - 16px));z-index:var(--z-popover,300);';

let activeTooltipId: string | null = null;
let activeTooltipClose: ((instant: boolean, keepWarm: boolean) => void) | null = null;
let lastTooltipWarmAt = 0;

function isTooltipGroupWarm(): boolean {
  if (activeTooltipClose !== null) return true;
  return lastTooltipWarmAt > 0 && performance.now() - lastTooltipWarmAt <= TOOLTIP_WARM_WINDOW_MS;
}

function normalizeText(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function DuTooltip(props: DuTooltipProps) {
  const hintId = `du-hint-${createUniqueId()}`;
  const [placement, setPlacement] = createSignal<'top' | 'bottom'>('top');
  const [arrowLeft, setArrowLeft] = createSignal<number | null>(null);

  let hostEl: HTMLSpanElement | undefined;
  let tipEl: HTMLDivElement | undefined;
  let triggerEl: HTMLElement | null = null;
  let showTimer: number | undefined;
  let hideTimer: number | undefined;
  let repositionRaf = 0;
  let openAc: AbortController | null = null;
  let isOpen = false;
  let disposed = false;
  let managedAriaAttr: 'aria-describedby' | 'aria-labelledby' | null = null;

  const supportsPopover =
    typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');

  const clearTimers = () => {
    if (showTimer !== undefined) {
      window.clearTimeout(showTimer);
      showTimer = undefined;
    }
    if (hideTimer !== undefined) {
      window.clearTimeout(hideTimer);
      hideTimer = undefined;
    }
    if (repositionRaf) {
      window.cancelAnimationFrame(repositionRaf);
      repositionRaf = 0;
    }
  };

  const resolveTrigger = (): HTMLElement | null => {
    if (triggerEl?.isConnected) return triggerEl;
    if (!hostEl) return null;
    const explicit =
      hostEl.querySelector<HTMLElement>('[interestfor]') ??
      hostEl.querySelector<HTMLElement>(`[data-du-tooltip-trigger="${CSS.escape(hintId)}"]`);
    if (explicit && explicit !== tipEl) return explicit;
    const first = hostEl.firstElementChild;
    return first instanceof HTMLElement && first !== tipEl ? first : null;
  };

  const getAccessibleNameWithoutSelf = (el: HTMLElement): string => {
    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy && labelledBy !== hintId) {
      return labelledBy
        .split(/\s+/)
        .filter((id) => id && id !== hintId)
        .map((id) => document.getElementById(id)?.textContent ?? '')
        .join(' ');
    }
    return el.getAttribute('aria-label') ?? el.textContent ?? el.getAttribute('title') ?? '';
  };

  const syncTriggerAria = (el: HTMLElement) => {
    if (managedAriaAttr) {
      if (el.getAttribute(managedAriaAttr) === hintId) {
        el.removeAttribute(managedAriaAttr);
      }
      managedAriaAttr = null;
    }

    const tipText = normalizeText(props.text);
    if (!tipText) return;

    const triggerName = normalizeText(getAccessibleNameWithoutSelf(el));
    if (triggerName && triggerName === tipText) return;

    if (!triggerName) {
      if (!el.hasAttribute('aria-labelledby')) {
        el.setAttribute('aria-labelledby', hintId);
        managedAriaAttr = 'aria-labelledby';
      }
    } else if (!el.hasAttribute('aria-describedby')) {
      el.setAttribute('aria-describedby', hintId);
      managedAriaAttr = 'aria-describedby';
    }
  };

  const positionTooltip = () => {
    if (disposed || !tipEl) return;
    const trigger = resolveTrigger();
    if (!trigger?.isConnected) return;

    const trRect = trigger.getBoundingClientRect();
    if (trRect.width === 0 && trRect.height === 0) {
      closeTip(true, false);
      return;
    }

    const tipRect = tipEl.getBoundingClientRect();
    const tw = tipRect.width || tipEl.offsetWidth || 120;
    const th = tipRect.height || tipEl.offsetHeight || 28;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const preferred: 'top' | 'bottom' =
      props.placement === 'bottom'
        ? 'bottom'
        : props.placement === 'top'
          ? 'top'
          : trigger.closest('.app-header')
            ? 'bottom'
            : 'top';

    const spaceAbove = trRect.top - TOOLTIP_VIEWPORT_MARGIN;
    const spaceBelow = vh - trRect.bottom - TOOLTIP_VIEWPORT_MARGIN;
    const needed = th + TOOLTIP_GAP;

    let chosen: 'top' | 'bottom' = preferred;
    if (preferred === 'top' && spaceAbove < needed && spaceBelow > spaceAbove) {
      chosen = 'bottom';
    } else if (preferred === 'bottom' && spaceBelow < needed && spaceAbove > spaceBelow) {
      chosen = 'top';
    }

    const rawTop = chosen === 'top' ? trRect.top - th - TOOLTIP_GAP : trRect.bottom + TOOLTIP_GAP;
    const maxTop = Math.max(TOOLTIP_VIEWPORT_MARGIN, vh - th - TOOLTIP_VIEWPORT_MARGIN);
    const top = Math.max(TOOLTIP_VIEWPORT_MARGIN, Math.min(maxTop, rawTop));

    const triggerCenterX = trRect.left + trRect.width / 2;
    const rawLeft = triggerCenterX - tw / 2;
    const maxLeft = Math.max(TOOLTIP_VIEWPORT_MARGIN, vw - tw - TOOLTIP_VIEWPORT_MARGIN);
    const left = Math.max(TOOLTIP_VIEWPORT_MARGIN, Math.min(maxLeft, rawLeft));

    const maxOriginX = Math.max(10, tw - 10);
    const localOriginX = Math.max(10, Math.min(maxOriginX, triggerCenterX - left));

    setPlacement(chosen);
    setArrowLeft(localOriginX);

    tipEl.style.left = `${Math.round(left)}px`;
    tipEl.style.top = `${Math.round(top)}px`;
    tipEl.style.transformOrigin = `${localOriginX.toFixed(1)}px ${chosen === 'top' ? '100%' : '0%'}`;
  };

  const closeTip = (instant: boolean, keepWarm: boolean) => {
    clearTimers();
    openAc?.abort();
    openAc = null;

    const trigger = triggerEl ?? resolveTrigger();
    const target = tipEl;
    const wasOpen = isOpen;
    isOpen = false;

    if (wasOpen) {
      lastTooltipWarmAt = keepWarm ? performance.now() : 0;
    } else if (!keepWarm) {
      lastTooltipWarmAt = 0;
    }

    if (activeTooltipId === hintId) {
      activeTooltipId = null;
      activeTooltipClose = null;
    }

    trigger?.classList.remove('interest-source');
    if (!target) return;
    target.classList.remove('interest-target');

    if (instant || isReducedMotionPreferred()) {
      target.setAttribute('data-instant', '');
      target.style.transitionDuration = '0ms';
    } else {
      target.removeAttribute('data-instant');
      target.style.transitionDuration = '';
    }

    if (supportsPopover) {
      try {
        if (target.matches(':popover-open')) {
          target.hidePopover();
        }
      } catch {
        target.classList.remove(':popover-open');
        target.style.display = 'none';
      }
    } else {
      target.classList.remove(':popover-open');
      target.style.display = 'none';
    }
  };

  const openTip = (instant: boolean) => {
    if (disposed || !tipEl || !props.text.trim()) return;
    const trigger = resolveTrigger();
    if (!trigger?.isConnected) return;
    triggerEl = trigger;
    clearTimers();

    if (activeTooltipId !== null && activeTooltipId !== hintId) {
      activeTooltipClose?.(true, true);
    }

    const skipMotion = instant || isReducedMotionPreferred();
    if (skipMotion) {
      tipEl.setAttribute('data-instant', '');
      tipEl.style.transitionDuration = '0ms';
    } else {
      tipEl.removeAttribute('data-instant');
      tipEl.style.transitionDuration = '';
    }

    trigger.classList.add('interest-source');
    tipEl.classList.add('interest-target');

    if (supportsPopover) {
      try {
        if (!tipEl.matches(':popover-open')) {
          (tipEl as HTMLElement & { showPopover: (opts?: { source?: Element }) => void }).showPopover({
            source: trigger,
          });
        }
      } catch {
        try {
          if (!tipEl.matches(':popover-open')) tipEl.showPopover();
        } catch {
          tipEl.style.display = 'block';
          tipEl.classList.add(':popover-open');
        }
      }
    } else {
      tipEl.style.display = 'block';
      tipEl.classList.add(':popover-open');
    }

    isOpen = true;
    activeTooltipId = hintId;
    activeTooltipClose = closeTip;

    positionTooltip();

    openAc?.abort();
    const nextOpenAc = new AbortController();
    openAc = nextOpenAc;
    const { signal } = nextOpenAc;

    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') closeTip(false, false);
      },
      { capture: true, signal }
    );
    window.addEventListener('scroll', () => closeTip(true, false), {
      capture: true,
      passive: true,
      signal,
    });
    window.addEventListener('resize', () => closeTip(true, false), { passive: true, signal });
    window.addEventListener('blur', () => closeTip(true, false), { signal });
  };

  const scheduleHide = () => {
    clearTimers();
    if (!isOpen) return;
    hideTimer = window.setTimeout(() => {
      hideTimer = undefined;
      if (disposed) return;
      if (tipEl?.matches(':hover') || triggerEl?.matches(':hover')) return;
      closeTip(false, true);
    }, TOOLTIP_HIDE_GRACE_MS);
  };

  onMount(() => {
    const trigger = resolveTrigger();
    triggerEl = trigger;
    const ac = new AbortController();
    const { signal } = ac;

    if (trigger) {
      // Take exclusive ownership so native `interestfor` or `initTooltipsAndToggletips` never double-bind timers
      if (trigger.hasAttribute('interestfor')) {
        trigger.removeAttribute('interestfor');
      }
      trigger.setAttribute('data-du-tooltip-trigger', hintId);
      syncTriggerAria(trigger);

      trigger.addEventListener(
        'pointerenter',
        (e) => {
          if (e.pointerType === 'touch' || disposed) return;
          clearTimers();
          if (isOpen) return;
          if (isTooltipGroupWarm()) {
            openTip(true);
            return;
          }
          showTimer = window.setTimeout(() => {
            showTimer = undefined;
            if (!disposed) openTip(isTooltipGroupWarm());
          }, TOOLTIP_COLD_DELAY_MS);
        },
        { signal }
      );
      trigger.addEventListener('pointerleave', scheduleHide, { signal });
      trigger.addEventListener('pointerdown', () => closeTip(true, false), { signal });
      trigger.addEventListener('click', () => closeTip(true, false), { signal });
      trigger.addEventListener(
        'focus',
        () => {
          if (disposed) return;
          if (trigger.matches(':focus-visible')) {
            openTip(isTooltipGroupWarm());
          }
        },
        { signal }
      );
      trigger.addEventListener('blur', () => closeTip(false, false), { signal });
    }

    if (tipEl) {
      tipEl.addEventListener(
        'pointerenter',
        () => {
          if (hideTimer !== undefined) {
            window.clearTimeout(hideTimer);
            hideTimer = undefined;
          }
        },
        { signal }
      );
      tipEl.addEventListener('pointerleave', scheduleHide, { signal });
    }

    onCleanup(() => {
      disposed = true;
      ac.abort();
      closeTip(true, false);
    });
  });

  // Keep ARIA and viewport clamping synchronized if tooltip text updates dynamically (e.g. EN <-> ES)
  createEffect(() => {
    const currentText = props.text;
    const trigger = triggerEl;
    if (trigger?.isConnected) {
      syncTriggerAria(trigger);
    }
    if (isOpen) {
      if (!currentText.trim()) {
        closeTip(true, false);
      } else {
        if (repositionRaf) window.cancelAnimationFrame(repositionRaf);
        repositionRaf = window.requestAnimationFrame(() => {
          repositionRaf = 0;
          if (isOpen && !disposed) positionTooltip();
        });
      }
    }
  });

  return (
    <span ref={hostEl} class={`inline-flex ${props.class ?? ''}`}>
      {props.children(hintId)}
      <div
        ref={tipEl}
        id={hintId}
        {...({ popover: 'hint' } as Record<string, string>)}
        role="tooltip"
        data-placement={placement()}
        class="du-tooltip"
        style={TOOLTIP_POPOVER_BASE_STYLE}
      >
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            'inset-inline': '0',
            'block-size': `${TOOLTIP_GAP + 2}px`,
            ...(placement() === 'top' ? { 'inset-block-start': '100%' } : { 'inset-block-end': '100%' }),
          }}
        />
        <div
          style={{
            position: 'relative',
            padding: '5px 10px',
            'border-radius': '8px',
            background: 'var(--md-sys-color-inverse-surface)',
            color: 'var(--md-sys-color-inverse-on-surface)',
            'font-size': '11.5px',
            'font-weight': '500',
            'line-height': '1.35',
            'box-shadow': '0 6px 20px rgba(0, 0, 0, 0.24)',
            'white-space': 'normal',
            'overflow-wrap': 'break-word',
          }}
        >
          {props.text}
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: arrowLeft() !== null ? `${arrowLeft()?.toFixed(1)}px` : '50%',
              ...(placement() === 'top' ? { bottom: '-3.5px' } : { top: '-3.5px' }),
              'inline-size': '7px',
              'block-size': '7px',
              background: 'var(--md-sys-color-inverse-surface)',
              transform: 'translateX(-50%) rotate(45deg)',
              'border-radius': '1.5px',
              'pointer-events': 'none',
            }}
          />
        </div>
      </div>
    </span>
  );
}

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
import { isReducedMotionPreferred, loadDevandUiLazy } from '../../lib/devandRuntime';
import { tr } from '../../lib/i18n';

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

/* ---------- PrettyTabs (comp.pretty-tabs + Native CSS Anchor Positioning) ---------- */
export interface PrettyTabOption<T extends string = string> {
  id: T;
  label: string;
  icon?: () => JSX.Element;
  badge?: string | number;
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

export function DuPrettyTabs<T extends string = string>(props: DuPrettyTabsProps<T>) {
  let rootEl: HTMLDivElement | undefined;

  const syncIndicatorFallback = (instant = false) => {
    if (!rootEl) return;
    const usesCssAnchor =
      typeof CSS !== 'undefined' &&
      CSS.supports('anchor-scope: --active-tab') &&
      CSS.supports('position-anchor: --active-tab');
    if (usesCssAnchor) return;

    const indicator = rootEl.querySelector<HTMLElement>('.pretty-tabs__indicator');
    const activeTab = rootEl.querySelector<HTMLElement>(
      `.pretty-tabs__tab[data-value="${CSS.escape(props.value)}"]`
    );
    if (indicator && activeTab) {
      if (instant) indicator.style.transition = 'none';
      indicator.style.width = `${activeTab.offsetWidth}px`;
      indicator.style.height = `${activeTab.offsetHeight}px`;
      indicator.style.transform = `translate3d(${activeTab.offsetLeft}px, ${activeTab.offsetTop}px, 0)`;
      if (instant) {
        indicator.getBoundingClientRect();
        indicator.style.transition = '';
      }
    }
  };

  onMount(() => {
    if (!rootEl) return;
    const usesCssAnchor =
      typeof CSS !== 'undefined' &&
      CSS.supports('anchor-scope: --active-tab') &&
      CSS.supports('position-anchor: --active-tab');
    if (usesCssAnchor) return;

    syncIndicatorFallback(true);
    const ro = new ResizeObserver(() => syncIndicatorFallback(true));
    ro.observe(rootEl);
    onCleanup(() => ro.disconnect());
  });

  createEffect(() => {
    const _val = props.value;
    if (_val !== undefined) syncIndicatorFallback(false);
  });

  const handleTabKeyDown = (e: KeyboardEvent, idx: number) => {
    const opts = props.options;
    if (!opts.length) return;
    const isVert = props.orientation === 'vertical';
    let nextIdx = -1;
    if ((isVert && e.key === 'ArrowDown') || (!isVert && e.key === 'ArrowRight')) {
      nextIdx = (idx + 1) % opts.length;
    } else if ((isVert && e.key === 'ArrowUp') || (!isVert && e.key === 'ArrowLeft')) {
      nextIdx = (idx - 1 + opts.length) % opts.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = opts.length - 1;
    }
    if (nextIdx >= 0) {
      e.preventDefault();
      const target = opts[nextIdx];
      props.onChange(target.id);
      const tabBtn = rootEl?.querySelector<HTMLButtonElement>(
        `.pretty-tabs__tab[data-value="${CSS.escape(target.id)}"]`
      );
      tabBtn?.focus();
      tabBtn?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  };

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
      <div class="pretty-tabs__indicator" aria-hidden="true" />
      <For each={props.options}>
        {(opt, idx) => {
          const isActive = () => props.value === opt.id;
          return (
            <button
              type="button"
              role="tab"
              data-value={opt.id}
              aria-selected={isActive() ? 'true' : 'false'}
              tabIndex={isActive() ? 0 : -1}
              onClick={() => props.onChange(opt.id)}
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

/* ---------- Tooltip Hint 1:1 (popover="hint" + interestfor, shared warm-group instant scrubbing) ---------- */
export interface DuTooltipProps {
  text: string;
  children: (hintId: string) => JSX.Element;
}

let lastTooltipClosedAt = 0;

export function DuTooltip(props: DuTooltipProps) {
  const hintId = `du-hint-${createUniqueId()}`;
  let hostEl: HTMLSpanElement | undefined;
  let tipEl: HTMLDivElement | undefined;
  let showTimer: number | undefined;
  let hideTimer: number | undefined;
  let disposed = false;

  const hasNativeInterest =
    typeof HTMLButtonElement !== 'undefined' && 'interestForElement' in HTMLButtonElement.prototype;

  const clearTimers = () => {
    window.clearTimeout(showTimer);
    window.clearTimeout(hideTimer);
    showTimer = undefined;
    hideTimer = undefined;
  };

  const getTrigger = () => hostEl?.querySelector<HTMLElement>('[interestfor]') ?? null;

  const hideNow = () => {
    clearTimers();
    const trigger = getTrigger();
    const target = tipEl;
    if (!target) return;
    trigger?.classList.remove('interest-source');
    target.classList.remove('interest-target');
    try {
      if (target.matches(':popover-open')) {
        target.hidePopover();
        lastTooltipClosedAt = Date.now();
      }
    } catch {
      // ignore unsupported popover close
    }
  };

  const showTip = (immediate = false) => {
    if (hasNativeInterest || disposed || !tipEl) return;
    const trigger = getTrigger();
    if (!trigger) return;
    clearTimers();

    const warm = immediate || Date.now() - lastTooltipClosedAt < 450;
    if (warm) tipEl.setAttribute('data-instant', '');
    else tipEl.removeAttribute('data-instant');

    const delay = warm ? 0 : 220;
    const target = tipEl;
    showTimer = window.setTimeout(() => {
      if (disposed || !target.isConnected) return;
      trigger.classList.add('interest-source');
      target.classList.add('interest-target');
      try {
        if (!target.matches(':popover-open')) {
          (target as HTMLElement & { showPopover: (opts?: { source?: Element }) => void }).showPopover({
            source: trigger,
          });
        }
      } catch {
        try {
          target.showPopover();
        } catch {
          // ignore
        }
      }
      if (typeof CSS === 'undefined' || !CSS.supports('position-area: block-end')) {
        void loadDevandUiLazy().then((du) => {
          if (!disposed && target.isConnected && target.matches(':popover-open')) {
            du.positionPopoverFallback(trigger, target);
          }
        });
      }
    }, delay);
  };

  const scheduleHide = () => {
    if (hasNativeInterest) return;
    clearTimers();
    hideTimer = window.setTimeout(() => {
      if (tipEl?.matches(':hover')) return;
      hideNow();
    }, 90);
  };

  onMount(() => {
    const trigger = getTrigger();
    const ac = new AbortController();
    const { signal } = ac;

    if (trigger) {
      if (!trigger.hasAttribute('aria-describedby') && !trigger.hasAttribute('aria-labelledby')) {
        const triggerName = (trigger.getAttribute('aria-label') ?? trigger.textContent ?? '')
          .replace(/\s+/g, ' ')
          .trim()
          .toLowerCase();
        const tipText = props.text.replace(/\s+/g, ' ').trim().toLowerCase();
        if (triggerName && tipText && triggerName !== tipText) {
          trigger.setAttribute('aria-describedby', hintId);
        }
      }

      trigger.addEventListener('pointerdown', hideNow, { signal });
      trigger.addEventListener('click', hideNow, { signal });
      if (!hasNativeInterest) {
        trigger.addEventListener('pointerenter', () => showTip(false), { signal });
        trigger.addEventListener('pointerleave', scheduleHide, { signal });
        trigger.addEventListener(
          'focus',
          () => {
            if (trigger.matches(':focus-visible')) showTip(true);
          },
          { signal }
        );
        trigger.addEventListener('blur', scheduleHide, { signal });
      }
    }

    if (tipEl && !hasNativeInterest) {
      tipEl.addEventListener('pointerenter', clearTimers, { signal });
      tipEl.addEventListener('pointerleave', scheduleHide, { signal });
    }

    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') hideNow();
      },
      { signal }
    );

    onCleanup(() => {
      disposed = true;
      ac.abort();
      hideNow();
    });
  });

  return (
    <span ref={hostEl} class="inline-flex">
      {props.children(hintId)}
      <div
        ref={tipEl}
        id={hintId}
        {...({ popover: 'hint' } as Record<string, string>)}
        role="tooltip"
        class="du-tooltip"
      >
        <div class="du-tooltip__inner">{props.text}</div>
      </div>
    </span>
  );
}

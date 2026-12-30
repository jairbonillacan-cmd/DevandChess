import { createEffect, createUniqueId, For, type JSX, onCleanup, onMount, Show } from 'solid-js';
import { loadDevandUiLazy } from '../../lib/devandRuntime';
import { tr } from '../../lib/i18n';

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
                <span class="du-badge" style={{ 'min-inline-size': '20px', 'block-size': '20px' }}>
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

/* ---------- Tooltip Hint 1:1 (popover="hint" + interestfor, lazy JS fallback) ---------- */
export interface DuTooltipProps {
  text: string;
  children: (hintId: string) => JSX.Element;
}

export function DuTooltip(props: DuTooltipProps) {
  const hintId = `du-hint-${createUniqueId()}`;
  let hostEl: HTMLSpanElement | undefined;
  let stopFallback: (() => void) | undefined;
  let wired = false;
  let disposed = false;

  const ensureTooltipFallback = () => {
    if (wired || disposed || !hostEl) return;
    wired = true;
    void loadDevandUiLazy().then((du) => {
      if (disposed || !hostEl) return;
      stopFallback = du.initTooltipsAndToggletips(hostEl);
    });
  };

  onCleanup(() => {
    disposed = true;
    try {
      stopFallback?.();
    } catch {
      // ignore
    }
  });

  return (
    <span
      ref={hostEl}
      class="inline-flex"
      onPointerEnter={ensureTooltipFallback}
      onFocusIn={ensureTooltipFallback}
    >
      {props.children(hintId)}
      <div id={hintId} {...({ popover: 'hint' } as Record<string, string>)} role="tooltip" class="du-tooltip">
        <div class="du-tooltip__inner">{props.text}</div>
      </div>
    </span>
  );
}

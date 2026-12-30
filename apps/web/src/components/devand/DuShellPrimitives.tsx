import { initPrettyTabs, initTooltipsAndToggletips } from 'devand-ui';
import { createEffect, createUniqueId, For, type JSX, onCleanup, onMount, Show } from 'solid-js';
import { tr } from '../../lib/i18n';

/* ---------- PrettyTabs (comp.pretty-tabs + Anchor Positioning) ---------- */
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

  onMount(() => {
    if (!rootEl) return;
    const cleanup = initPrettyTabs(rootEl);
    onCleanup(cleanup);
  });

  // Resincronizar el indicador de fallback cuando el valor cambia desde código
  createEffect(() => {
    const val = props.value;
    if (!rootEl) return;
    const usesCssAnchor =
      typeof CSS !== 'undefined' &&
      CSS.supports('anchor-scope: --active-tab') &&
      CSS.supports('position-anchor: --active-tab');
    if (usesCssAnchor) return;

    const indicator = rootEl.querySelector<HTMLElement>('.pretty-tabs__indicator');
    const activeTab = rootEl.querySelector<HTMLElement>(`.pretty-tabs__tab[data-value="${CSS.escape(val)}"]`);
    if (indicator && activeTab) {
      indicator.style.width = `${activeTab.offsetWidth}px`;
      indicator.style.height = `${activeTab.offsetHeight}px`;
      indicator.style.transform = `translate3d(${activeTab.offsetLeft}px, ${activeTab.offsetTop}px, 0)`;
    }
  });

  const orientationCls = () =>
    props.orientation === 'vertical' ? 'orientation-vertical' : 'orientation-horizontal';
  const sizeCls = () => (props.size === 'sm' ? 'size-sm' : props.size === 'lg' ? 'size-lg' : '');
  const variantCls = () => (props.variant === 'plain' ? 'variant-plain' : '');

  return (
    <div
      ref={rootEl}
      role="tablist"
      aria-label={props.ariaLabel ?? tr('Tabs', 'Pestañas')}
      class={`pretty-tabs ${orientationCls()} ${sizeCls()} ${variantCls()} ${props.class ?? ''}`}
    >
      <div class="pretty-tabs__indicator" aria-hidden="true" />
      <For each={props.options}>
        {(opt) => {
          const isActive = () => props.value === opt.id;
          return (
            <button
              type="button"
              role="tab"
              data-value={opt.id}
              aria-selected={isActive() ? 'true' : 'false'}
              tabIndex={isActive() ? 0 : -1}
              onClick={() => props.onChange(opt.id)}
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

/* ---------- Tooltip Hint 1:1 (popover="hint" + interestfor) ---------- */
export interface DuTooltipProps {
  text: string;
  children: (hintId: string) => JSX.Element;
}

export function DuTooltip(props: DuTooltipProps) {
  const hintId = `du-hint-${createUniqueId()}`;
  let hostEl: HTMLSpanElement | undefined;

  onMount(() => {
    if (!hostEl) return;
    const stop = initTooltipsAndToggletips(hostEl);
    onCleanup(stop);
  });

  return (
    <span ref={hostEl} class="inline-flex">
      {props.children(hintId)}
      <div id={hintId} {...({ popover: 'hint' } as Record<string, string>)} role="tooltip" class="du-tooltip">
        <div class="du-tooltip__inner">{props.text}</div>
      </div>
    </span>
  );
}

import type { ModalAnimationVariant } from 'devand-ui';
import { Check, ChevronDown, Minus, Plus, Search } from 'lucide-solid';
import {
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  For,
  type JSX,
  mergeProps,
  onCleanup,
  onMount,
  Show,
} from 'solid-js';
import {
  closeModalLazy,
  loadDevandUiLazy,
  openModalLazy,
  wireAccessibleDialogLazy,
} from '../../lib/devandRuntime';
import { tr } from '../../lib/i18n';
import { triggerErrorShake } from './DuShellPrimitives';

function getMotionScaleFast(): number {
  if (typeof document === 'undefined') return 1;
  const raw = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--motion-scale')
  );
  return Number.isFinite(raw) && raw > 0 ? raw : 1;
}

function normalizeSearch(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

export {
  DuBadge,
  type DuBadgeProps,
  type DuBadgeTone,
  DuPrettyTabs,
  type DuPrettyTabsProps,
  DuSkeletonReveal,
  type DuSkeletonRevealProps,
  DuTag,
  DuTooltip,
  type DuTooltipProps,
  type PrettyTabOption,
  triggerErrorShake,
  triggerSpringPop,
} from './DuShellPrimitives';

/* ---------- 1. PrettySelect & SelectMenu (comp.pretty-select / comp.select-menu — Popover + Anchor) ---------- */
export interface DuSelectOption<T extends string = string> {
  value: T;
  label: string;
  meta?: string;
  badge?: string;
  color?: string;
  icon?: () => JSX.Element;
  disabled?: boolean;
}

export interface DuPrettySelectProps<T extends string = string> {
  options: readonly DuSelectOption<T>[];
  value: T;
  onChange: (value: T) => void;
  placeholder?: string;
  ariaLabel?: string;
  id?: string;
  disabled?: boolean;
  compact?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  align?: 'start' | 'end';
  class?: string;
  menuClass?: string;
}

export function DuPrettySelect<T extends string = string>(props: DuPrettySelectProps<T>) {
  const menuId = `du-select-menu-${createUniqueId()}`;
  let rootEl: HTMLDivElement | undefined;
  let triggerEl: HTMLButtonElement | undefined;
  let menuEl: HTMLDivElement | undefined;
  let searchEl: HTMLInputElement | undefined;
  const [open, setOpen] = createSignal(false);
  const [query, setQuery] = createSignal('');
  const [highlightIdx, setHighlightIdx] = createSignal(0);
  let fallbackOpen = false;
  let disposed = false;
  let typeBuffer = '';
  let typeTimer: number | undefined;

  const selectedOpt = createMemo(() => props.options.find((o) => o.value === props.value));

  const filteredOptions = createMemo(() => {
    const q = normalizeSearch(query().trim());
    if (!q || !props.searchable) return props.options;
    return props.options.filter(
      (o) =>
        normalizeSearch(o.label).includes(q) ||
        (o.meta ? normalizeSearch(o.meta).includes(q) : false) ||
        (o.badge ? normalizeSearch(o.badge).includes(q) : false)
    );
  });

  const findNextEnabled = (startIdx: number, delta: 1 | -1): number => {
    const list = filteredOptions();
    if (!list.length) return -1;
    let idx = startIdx;
    for (let step = 0; step < list.length; step++) {
      idx = (idx + delta + list.length) % list.length;
      if (!list[idx]?.disabled) return idx;
    }
    return -1;
  };

  const scrollHighlightedIntoView = (idx: number) => {
    const opts = menuEl?.querySelectorAll<HTMLButtonElement>('.option');
    opts?.[idx]?.scrollIntoView({ block: 'nearest' });
  };

  const positionFallback = () => {
    if (!triggerEl || !menuEl) return;
    const supportsAnchor = typeof CSS !== 'undefined' && CSS.supports('position-area: block-end');
    if (supportsAnchor) return;
    const trig = triggerEl;
    const menu = menuEl;
    const rect = trig.getBoundingClientRect();
    const minW = Math.max(rect.width, props.compact ? 148 : 188);
    menu.style.minInlineSize = `${Math.min(minW, window.innerWidth - 16)}px`;
    const mw = Math.max(menu.offsetWidth || minW, minW);
    const mh = menu.offsetHeight || 220;
    const spaceBelow = window.innerHeight - rect.bottom - 10;
    const openUp = spaceBelow < Math.min(mh, 220) && rect.top > spaceBelow;
    const top = openUp
      ? Math.max(8, rect.top - mh - 6)
      : Math.min(window.innerHeight - mh - 8, rect.bottom + 6);
    const preferredLeft = props.align === 'end' ? rect.right - mw : rect.left;
    const left = Math.max(8, Math.min(window.innerWidth - mw - 8, preferredLeft));
    menu.style.top = `${top}px`;
    menu.style.left = `${left}px`;
    menu.style.transformOrigin = `${openUp ? 'bottom' : 'top'} ${props.align === 'end' ? 'right' : 'left'}`;
  };

  const supportsNativePopover =
    typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');

  const closeMenu = (restoreFocus = false) => {
    if (!menuEl) return;
    try {
      if (menuEl.matches(':popover-open')) {
        menuEl.hidePopover();
      }
    } catch {
      menuEl.classList.remove(':popover-open');
      menuEl.style.display = 'none';
      fallbackOpen = false;
      setOpen(false);
    }
    setQuery('');
    if (restoreFocus) triggerEl?.focus({ preventScroll: true });
  };

  const syncOpenState = () => {
    setQuery('');
    const list = props.options;
    const curIdx = list.findIndex((o) => o.value === props.value && !o.disabled);
    const nextIdx = curIdx >= 0 ? curIdx : Math.max(0, findNextEnabled(-1, 1));
    setHighlightIdx(nextIdx);
    positionFallback();
    requestAnimationFrame(() => {
      if (disposed) return;
      if (props.searchable && searchEl) {
        searchEl.focus({ preventScroll: true });
      } else {
        const activeBtn =
          menuEl?.querySelector<HTMLButtonElement>('.option[aria-selected="true"]:not(:disabled)') ??
          menuEl?.querySelector<HTMLButtonElement>('.option:not(:disabled)');
        activeBtn?.focus({ preventScroll: true });
      }
      scrollHighlightedIntoView(nextIdx);
    });
  };

  const openMenu = () => {
    if (props.disabled || !menuEl || !triggerEl) return;
    try {
      if (!menuEl.matches(':popover-open')) {
        (menuEl as HTMLElement & { showPopover: (opts?: { source?: Element }) => void }).showPopover({
          source: triggerEl,
        });
      }
    } catch {
      try {
        menuEl.showPopover();
      } catch {
        menuEl.style.display = 'block';
        menuEl.classList.add(':popover-open');
        fallbackOpen = true;
        setOpen(true);
        syncOpenState();
      }
    }
  };

  const toggleMenuFallback = () => {
    if (supportsNativePopover) return;
    if (open()) closeMenu(true);
    else openMenu();
  };

  const commitOption = (opt: DuSelectOption<T>) => {
    if (opt.disabled) return;
    props.onChange(opt.value);
    closeMenu(true);
  };

  const handleMenuKeyDown = (e: KeyboardEvent) => {
    const list = filteredOptions();
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeMenu(true);
      return;
    }
    if (e.key === 'Tab') {
      closeMenu(false);
      return;
    }
    if (!list.length) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = findNextEnabled(highlightIdx(), 1);
      if (next >= 0) {
        setHighlightIdx(next);
        scrollHighlightedIntoView(next);
        if (!props.searchable) {
          menuEl?.querySelectorAll<HTMLButtonElement>('.option')[next]?.focus({ preventScroll: true });
        }
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = findNextEnabled(highlightIdx(), -1);
      if (prev >= 0) {
        setHighlightIdx(prev);
        scrollHighlightedIntoView(prev);
        if (!props.searchable) {
          menuEl?.querySelectorAll<HTMLButtonElement>('.option')[prev]?.focus({ preventScroll: true });
        }
      }
    } else if (e.key === 'Home') {
      e.preventDefault();
      const first = findNextEnabled(-1, 1);
      if (first >= 0) {
        setHighlightIdx(first);
        scrollHighlightedIntoView(first);
      }
    } else if (e.key === 'End') {
      e.preventDefault();
      const last = findNextEnabled(0, -1);
      if (last >= 0) {
        setHighlightIdx(last);
        scrollHighlightedIntoView(last);
      }
    } else if (e.key === 'Enter' || (e.key === ' ' && !props.searchable)) {
      if (e.isComposing) return;
      e.preventDefault();
      const chosen = list[highlightIdx()];
      if (chosen) commitOption(chosen);
    } else if (!props.searchable && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      typeBuffer += normalizeSearch(e.key);
      window.clearTimeout(typeTimer);
      typeTimer = window.setTimeout(() => {
        typeBuffer = '';
      }, 500);
      const matchIdx = list.findIndex((o) => !o.disabled && normalizeSearch(o.label).startsWith(typeBuffer));
      if (matchIdx >= 0) {
        setHighlightIdx(matchIdx);
        scrollHighlightedIntoView(matchIdx);
        menuEl?.querySelectorAll<HTMLButtonElement>('.option')[matchIdx]?.focus({ preventScroll: true });
      }
    }
  };

  onMount(() => {
    const ac = new AbortController();
    const { signal } = ac;

    if (menuEl) {
      menuEl.addEventListener(
        'toggle',
        (e) => {
          const isOpen = (e as ToggleEvent).newState === 'open';
          setOpen(isOpen);
          if (isOpen) {
            syncOpenState();
          } else {
            setQuery('');
          }
        },
        { signal }
      );
    }

    document.addEventListener(
      'pointerdown',
      (e) => {
        if (!fallbackOpen) return;
        const target = e.target as Node | null;
        if (target && !rootEl?.contains(target) && !menuEl?.contains(target)) {
          closeMenu(false);
        }
      },
      { signal }
    );

    window.addEventListener(
      'resize',
      () => {
        if (open()) positionFallback();
      },
      { passive: true, signal }
    );

    onCleanup(() => {
      disposed = true;
      window.clearTimeout(typeTimer);
      ac.abort();
      if (open()) closeMenu(false);
    });
  });

  return (
    <div
      ref={rootEl}
      class={`pretty-select ${props.compact ? 'is-compact' : ''} ${props.class ?? ''}`}
      data-open={open() ? 'true' : 'false'}
    >
      <button
        ref={triggerEl}
        id={props.id}
        type="button"
        disabled={props.disabled}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open() ? 'true' : 'false'}
        aria-controls={menuId}
        aria-label={props.ariaLabel ?? props.placeholder ?? tr('Select option', 'Seleccionar opción')}
        {...(supportsNativePopover
          ? ({ popovertarget: menuId, popovertargetaction: 'toggle' } as Record<string, string>)
          : {})}
        class="pretty-select__trigger"
        onClick={toggleMenuFallback}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            openMenu();
          } else if (!supportsNativePopover && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            openMenu();
          }
        }}
      >
        <Show when={selectedOpt()?.color}>
          {(col) => <span class="pretty-select__dot" style={{ background: col() }} aria-hidden="true" />}
        </Show>
        <Show when={selectedOpt()?.icon}>{(renderIcon) => renderIcon()()}</Show>
        <span class="pretty-select__label">
          {selectedOpt()?.label ?? props.placeholder ?? tr('Select…', 'Elegir…')}
        </span>
        <Show when={selectedOpt()?.badge}>
          {(b) => <span class="pretty-select__trigger-badge">{b()}</span>}
        </Show>
        <ChevronDown class="pretty-select__chevron h-3.5 w-3.5 shrink-0 opacity-65" aria-hidden="true" />
      </button>

      <div
        ref={menuEl}
        id={menuId}
        popover="auto"
        role="listbox"
        aria-label={props.ariaLabel ?? tr('Options', 'Opciones')}
        data-align={props.align ?? 'start'}
        class={`pretty-select__menu ${props.compact ? 'is-compact' : ''} ${props.menuClass ?? ''}`}
        onKeyDown={handleMenuKeyDown}
      >
        <Show when={props.searchable}>
          <div class="pretty-select__search-wrap">
            <Search class="h-3.5 w-3.5 shrink-0 opacity-55" aria-hidden="true" />
            <input
              ref={searchEl}
              type="search"
              value={query()}
              autocomplete="off"
              spellcheck={false}
              placeholder={props.searchPlaceholder ?? tr('Filter…', 'Filtrar…')}
              aria-label={props.searchPlaceholder ?? tr('Filter options', 'Filtrar opciones')}
              class="pretty-select__search"
              onInput={(e) => {
                setQuery(e.currentTarget.value);
                setHighlightIdx(0);
              }}
            />
          </div>
        </Show>

        <div class="pretty-select__scroll">
          <Show
            when={filteredOptions().length > 0}
            fallback={
              <div class="px-3 py-2 text-[12px] text-[var(--text-muted)]">
                {tr('No matching options', 'Sin coincidencias')}
              </div>
            }
          >
            <For each={filteredOptions()}>
              {(opt, idx) => {
                const isSelected = () => opt.value === props.value;
                const isHighlighted = () => idx() === highlightIdx();
                return (
                  <button
                    type="button"
                    role="option"
                    disabled={opt.disabled}
                    data-value={opt.value}
                    aria-selected={isSelected() ? 'true' : 'false'}
                    class={`option ${isHighlighted() ? 'is-highlighted' : ''}`}
                    onPointerEnter={() => setHighlightIdx(idx())}
                    onClick={() => commitOption(opt)}
                  >
                    <Show when={opt.color}>
                      {(col) => (
                        <span class="pretty-select__dot" style={{ background: col() }} aria-hidden="true" />
                      )}
                    </Show>
                    <Show when={opt.icon}>{(renderIcon) => renderIcon()()}</Show>
                    <span class="pretty-select__opt-body">
                      <span class="pretty-select__opt-label">{opt.label}</span>
                      <Show when={opt.meta}>
                        <span class="pretty-select__opt-meta">{opt.meta}</span>
                      </Show>
                    </span>
                    <Show when={opt.badge}>{(b) => <span class="pretty-select__opt-badge">{b()}</span>}</Show>
                    <Show when={isSelected()}>
                      <Check class="h-3.5 w-3.5 shrink-0 primary-text" aria-hidden="true" />
                    </Show>
                  </button>
                );
              }}
            </For>
          </Show>
        </div>
      </div>
    </div>
  );
}

/** Searchable `devand-ui` SelectMenu preset over `DuPrettySelect`. */
export function DuSelectMenu<T extends string = string>(props: DuPrettySelectProps<T>) {
  const merged = mergeProps({ searchable: true }, props);
  return <DuPrettySelect {...merged} />;
}

/* ---------- 2. PrettyChoice (comp.pretty-choice — crisp segmented choice + roving focus) ---------- */
export interface PrettyChoiceOption<T extends string = string> {
  id: T;
  label: string;
  desc?: string;
  accent?: string;
  icon?: () => JSX.Element;
  disabled?: boolean;
}

export interface DuPrettyChoiceProps<T extends string = string> {
  options: readonly PrettyChoiceOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  compact?: boolean;
  disabled?: boolean;
  class?: string;
}

export function DuPrettyChoice<T extends string = string>(props: DuPrettyChoiceProps<T>) {
  let groupEl: HTMLFieldSetElement | undefined;

  const handleChoiceKeyDown = (e: KeyboardEvent, idx: number) => {
    const opts = props.options;
    if (!opts.length || props.disabled) return;
    let nextIdx = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      nextIdx = (idx + 1) % opts.length;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      nextIdx = (idx - 1 + opts.length) % opts.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = opts.length - 1;
    }
    if (nextIdx >= 0) {
      e.preventDefault();
      const target = opts[nextIdx];
      if (target.disabled) return;
      props.onChange(target.id);
      const btn = groupEl?.querySelector<HTMLButtonElement>(
        `.pretty-choice[data-value="${CSS.escape(target.id)}"]`
      );
      btn?.focus();
    }
  };

  return (
    <fieldset
      ref={groupEl}
      aria-label={props.ariaLabel ?? tr('Options', 'Opciones')}
      class={`pretty-choice-group ${props.compact ? 'is-compact' : ''} ${props.class ?? ''}`}
      style={{ border: 'none', margin: 0 }}
    >
      <For each={props.options}>
        {(opt, idx) => {
          const selected = () => props.value === opt.id;
          return (
            <button
              type="button"
              disabled={props.disabled || opt.disabled}
              data-value={opt.id}
              aria-pressed={selected() ? 'true' : 'false'}
              onClick={() => props.onChange(opt.id)}
              onKeyDown={(e) => handleChoiceKeyDown(e, idx())}
              class={`pretty-choice ${selected() ? 'is-selected' : ''}`}
              style={opt.accent ? { '--choice-accent': opt.accent } : undefined}
            >
              <Show when={opt.accent}>
                <span class="pretty-choice__dot" aria-hidden="true" />
              </Show>
              <Show when={opt.icon}>{(renderIcon) => renderIcon()()}</Show>
              <span>{opt.label}</span>
              <Show when={opt.desc}>
                <span class="pretty-choice__desc body-small">{opt.desc}</span>
              </Show>
            </button>
          );
        }}
      </For>
    </fieldset>
  );
}

/* ---------- 3. RollingNumber (anim.rolling-number — zero eager boot JS, lazy odometer on updates) ---------- */
export interface DuRollingNumberProps {
  value: number;
  prefix?: string;
  suffix?: string;
  class?: string;
}

export function DuRollingNumber(props: DuRollingNumberProps) {
  let el: HTMLSpanElement | undefined;
  let lastVal: number | undefined;
  let disposed = false;

  onCleanup(() => {
    disposed = true;
  });

  createEffect(() => {
    const val = props.value;
    if (!el) return;
    if (lastVal === undefined) {
      lastVal = val;
      el.textContent = String(val);
      return;
    }
    if (lastVal === val) return;
    lastVal = val;
    const node = el;
    void loadDevandUiLazy().then((du) => {
      if (!disposed && node.isConnected) {
        du.setRollingNumber(node, val);
      }
    });
  });

  return (
    <Show
      when={props.prefix || props.suffix}
      fallback={<span ref={el} class={`rolling-number tabular-nums ${props.class ?? ''}`} />}
    >
      <span class={`inline-flex items-baseline tabular-nums ${props.class ?? ''}`}>
        <Show when={props.prefix}>
          <span class="whitespace-pre">{props.prefix}</span>
        </Show>
        <span ref={el} class="rolling-number tabular-nums" />
        <Show when={props.suffix}>
          <span class="whitespace-pre">{props.suffix}</span>
        </Show>
      </span>
    </Show>
  );
}

/* ---------- 4. SlotText (anim.slot-text — lazy character roll on updates) ---------- */
export interface DuSlotTextProps {
  text: string;
  direction?: 'up' | 'down';
  class?: string;
}

export function DuSlotText(props: DuSlotTextProps) {
  let el: HTMLSpanElement | undefined;
  let lastText: string | undefined;
  let disposed = false;

  onCleanup(() => {
    disposed = true;
  });

  createEffect(() => {
    const txt = props.text;
    const dir = props.direction ?? 'up';
    if (!el) return;
    if (lastText === undefined) {
      lastText = txt;
      el.textContent = txt;
      return;
    }
    if (lastText === txt) return;
    lastText = txt;
    const node = el;
    void loadDevandUiLazy().then((du) => {
      if (!disposed && node.isConnected) {
        du.setSlotText(node, txt, dir);
      }
    });
  });

  return <span ref={el} class={`slot-text ${props.class ?? ''}`} />;
}

/* ---------- 5. TiltCard (anim.hover-tilt-glare — lazy tilt wiring on first fine-pointer hover) ---------- */
export interface DuTiltCardProps {
  class?: string;
  children: JSX.Element;
  onClick?: (e: MouseEvent) => void;
}

export function DuTiltCard(props: DuTiltCardProps) {
  let el: HTMLElement | undefined;
  let stopTilt: (() => void) | undefined;
  let wired = false;
  let disposed = false;

  const ensureTilt = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || wired || disposed || !el) return;
    wired = true;
    const node = el;
    void loadDevandUiLazy().then((du) => {
      if (!disposed && node.isConnected) {
        stopTilt = du.initTiltCard(node);
      }
    });
  };

  onCleanup(() => {
    disposed = true;
    try {
      stopTilt?.();
    } catch {
      // ignore
    }
  });

  return (
    <Show
      when={props.onClick}
      fallback={
        <div
          ref={(node) => (el = node)}
          onPointerEnter={ensureTilt}
          class={`du-tilt-card ${props.class ?? ''}`}
        >
          {props.children}
        </div>
      }
    >
      {(handler) => (
        <button
          type="button"
          ref={(node) => (el = node)}
          onPointerEnter={ensureTilt}
          class={`du-tilt-card text-left w-full ${props.class ?? ''}`}
          style={{ border: 'none' }}
          onClick={(e) => handler()(e)}
        >
          {props.children}
        </button>
      )}
    </Show>
  );
}

/* ---------- 6. Switch Nativo + Fallback táctil (comp.switch — zero runtime import) ---------- */
export interface DuSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  ariaLabel?: string;
  id?: string;
  disabled?: boolean;
  class?: string;
}

export function DuSwitch(props: DuSwitchProps) {
  let inputEl: HTMLInputElement | undefined;

  onMount(() => {
    if (!inputEl) return;
    const supportsNativeSwitch =
      typeof HTMLInputElement !== 'undefined' && 'switch' in HTMLInputElement.prototype;
    if (!supportsNativeSwitch) {
      inputEl.classList.add('du-switch-fallback');
      inputEl.setAttribute('role', 'switch');
    }
  });

  return (
    <label class={`du-switch ${props.disabled ? 'opacity-50 pointer-events-none' : ''} ${props.class ?? ''}`}>
      <input
        ref={inputEl}
        id={props.id}
        type="checkbox"
        disabled={props.disabled}
        {...({ switch: '' } as Record<string, string>)}
        class="du-switch__input"
        aria-label={props.label ? undefined : props.ariaLabel}
        checked={props.checked}
        onChange={(e) => props.onChange(e.currentTarget.checked)}
      />
      <Show when={props.label}>
        <span class="body-medium">{props.label}</span>
      </Show>
    </label>
  );
}

/* ---------- 7. Magnetic Snap Slider (comp.magnetic-slider — 1:1 pointer capture + detents) ---------- */
export interface DuMagneticSliderProps {
  label?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  valueText?: string;
  formatValue?: (value: number) => string;
  snapPoints?: readonly number[];
  ariaLabel?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
  class?: string;
  accentColor?: string;
}

export function DuMagneticSlider(props: DuMagneticSliderProps) {
  let trackEl: HTMLDivElement | undefined;
  let activeAc: AbortController | null = null;
  const [dragging, setDragging] = createSignal(false);

  onCleanup(() => {
    activeAc?.abort();
    activeAc = null;
  });

  const span = () => Math.max(0.0001, props.max - props.min);

  const pct = () => Math.max(0, Math.min(100, ((props.value - props.min) / span()) * 100));

  const displayValue = () => {
    if (props.valueText !== undefined) return props.valueText;
    if (props.formatValue) return props.formatValue(props.value);
    return `${props.value}${props.unit ? ` ${props.unit}` : ''}`;
  };

  const commitFromPct = (rawPct: number) => {
    if (props.disabled) return;
    const clampedPct = Math.max(0, Math.min(100, rawPct));
    const step = props.step ?? 1;
    let candidate = props.min + (clampedPct / 100) * span();

    // Magnetic snap within 3.2% of range to any explicit snap point
    const snaps = props.snapPoints;
    if (snaps?.length) {
      const snapRadius = span() * 0.032;
      let nearest: number | null = null;
      let nearestDist = snapRadius;
      for (const sp of snaps) {
        const d = Math.abs(candidate - sp);
        if (d <= nearestDist) {
          nearest = sp;
          nearestDist = d;
        }
      }
      if (nearest !== null) {
        candidate = nearest;
      } else {
        candidate = Math.round(candidate / step) * step;
      }
    } else {
      candidate = Math.round(candidate / step) * step;
    }

    const decimals = String(step).includes('.') ? String(step).split('.')[1].length : 0;
    const bounded = Math.max(props.min, Math.min(props.max, Number(candidate.toFixed(decimals))));
    if (bounded !== props.value) props.onChange(bounded);
  };

  const handlePointer = (e: PointerEvent) => {
    if (!trackEl) return;
    const rect = trackEl.getBoundingClientRect();
    commitFromPct(((e.clientX - rect.left) / Math.max(1, rect.width)) * 100);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (props.disabled) return;
    activeAc?.abort();
    setDragging(true);
    try {
      trackEl?.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events
    }
    handlePointer(e);
    const ac = new AbortController();
    activeAc = ac;
    const stop = () => {
      setDragging(false);
      ac.abort();
      if (activeAc === ac) activeAc = null;
    };
    window.addEventListener('pointermove', handlePointer, { signal: ac.signal });
    window.addEventListener('pointerup', stop, { signal: ac.signal });
    window.addEventListener('pointercancel', stop, { signal: ac.signal });
  };

  return (
    <div
      class={`du-slider ${props.disabled ? 'opacity-50 pointer-events-none' : ''} ${props.class ?? ''}`}
      data-dragging={dragging() ? 'true' : 'false'}
      style={{
        '--slider-pct': `${pct().toFixed(2)}%`,
        'max-inline-size': '100%',
      }}
    >
      <Show when={props.label || props.valueText || props.formatValue}>
        <div class="du-slider__header">
          <span class="on-surface-variant-text">{props.label}</span>
          <strong class="tabular-nums" style={props.accentColor ? { color: props.accentColor } : undefined}>
            {displayValue()}
          </strong>
        </div>
      </Show>
      <div
        ref={trackEl}
        role="slider"
        tabIndex={props.disabled ? -1 : 0}
        aria-label={props.ariaLabel ?? props.label ?? tr('Slider', 'Deslizador')}
        aria-valuemin={props.min}
        aria-valuemax={props.max}
        aria-valuenow={props.value}
        aria-valuetext={displayValue()}
        aria-disabled={props.disabled ? 'true' : undefined}
        class="du-slider__track-wrap"
        onPointerDown={onPointerDown}
        onKeyDown={(e) => {
          if (props.disabled) return;
          const s = props.step ?? 1;
          const big = s * 5;
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            props.onChange(Math.min(props.max, Number((props.value + s).toFixed(4))));
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            props.onChange(Math.max(props.min, Number((props.value - s).toFixed(4))));
          } else if (e.key === 'PageUp') {
            e.preventDefault();
            props.onChange(Math.min(props.max, Number((props.value + big).toFixed(4))));
          } else if (e.key === 'PageDown') {
            e.preventDefault();
            props.onChange(Math.max(props.min, Number((props.value - big).toFixed(4))));
          } else if (e.key === 'Home') {
            e.preventDefault();
            props.onChange(props.min);
          } else if (e.key === 'End') {
            e.preventDefault();
            props.onChange(props.max);
          }
        }}
      >
        <div class="du-slider__rail">
          <div
            class="du-slider__fill"
            style={props.accentColor ? { background: props.accentColor } : undefined}
          />
          <Show when={props.snapPoints?.length}>
            <For each={props.snapPoints}>
              {(sp) => {
                const tickPct = Math.max(0, Math.min(100, ((sp - props.min) / span()) * 100));
                return (
                  <span
                    class="du-slider__tick"
                    style={{ 'inset-inline-start': `${tickPct.toFixed(2)}%` }}
                    aria-hidden="true"
                  />
                );
              }}
            </For>
          </Show>
        </div>
        <div
          class="du-slider__thumb"
          style={
            props.accentColor
              ? { 'box-shadow': `0 0 0 2px ${props.accentColor}, 0 3px 10px rgba(0, 0, 0, .2)` }
              : undefined
          }
        />
      </div>
    </div>
  );
}

/* ---------- 8. Tactile Numeric Stepper (comp.stepper — - / value / + with rolling digits) ---------- */
export interface DuStepperProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  label?: string;
  unit?: string;
  formatValue?: (value: number) => string;
  ariaLabel?: string;
  compact?: boolean;
  rolling?: boolean;
  disabled?: boolean;
  class?: string;
}

export function DuStepper(props: DuStepperProps) {
  const step = () => props.step ?? 1;
  const canDec = () => !props.disabled && props.value > props.min;
  const canInc = () => !props.disabled && props.value < props.max;

  const commit = (next: number) => {
    const decimals = String(step()).includes('.') ? String(step()).split('.')[1].length : 0;
    const clamped = Math.max(props.min, Math.min(props.max, Number(next.toFixed(decimals))));
    if (clamped !== props.value) props.onChange(clamped);
  };

  const useRolling = () => props.rolling !== false && !props.formatValue && Number.isInteger(props.value);

  return (
    <fieldset
      class={`dc-stepper ${props.compact ? 'is-compact' : ''} ${props.disabled ? 'opacity-50' : ''} ${
        props.class ?? ''
      }`}
      aria-label={props.ariaLabel ?? props.label ?? tr('Numeric stepper', 'Selector numérico')}
      style={{ border: 'none', padding: 0, margin: 0 }}
    >
      <Show when={props.label}>
        <span class="dc-stepper__label">{props.label}</span>
      </Show>
      <div class="dc-stepper__controls">
        <button
          type="button"
          class="dc-stepper__btn"
          disabled={!canDec()}
          aria-label={tr(`Decrease ${props.label ?? 'value'}`, `Disminuir ${props.label ?? 'valor'}`)}
          onClick={() => commit(props.value - step())}
        >
          <Minus class="h-3 w-3" aria-hidden="true" />
        </button>

        <span
          class="dc-stepper__val tabular-nums"
          role="spinbutton"
          tabIndex={props.disabled ? -1 : 0}
          aria-label={props.ariaLabel ?? props.label ?? tr('Value', 'Valor')}
          aria-valuemin={props.min}
          aria-valuemax={props.max}
          aria-valuenow={props.value}
          onKeyDown={(e) => {
            if (props.disabled) return;
            if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
              e.preventDefault();
              commit(props.value + step());
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
              e.preventDefault();
              commit(props.value - step());
            } else if (e.key === 'Home') {
              e.preventDefault();
              commit(props.min);
            } else if (e.key === 'End') {
              e.preventDefault();
              commit(props.max);
            }
          }}
        >
          <Show
            when={useRolling()}
            fallback={
              <span>
                {props.formatValue
                  ? props.formatValue(props.value)
                  : `${props.value}${props.unit ? ` ${props.unit}` : ''}`}
              </span>
            }
          >
            <DuRollingNumber value={props.value} suffix={props.unit ? ` ${props.unit}` : undefined} />
          </Show>
        </span>

        <button
          type="button"
          class="dc-stepper__btn"
          disabled={!canInc()}
          aria-label={tr(`Increase ${props.label ?? 'value'}`, `Aumentar ${props.label ?? 'valor'}`)}
          onClick={() => commit(props.value + step())}
        >
          <Plus class="h-3 w-3" aria-hidden="true" />
        </button>
      </div>
    </fieldset>
  );
}

/* ---------- 9. FlowGroup (anim.flow-in-blur stagger on mount, lazy loaded) ---------- */
export interface DuFlowGroupProps {
  class?: string;
  stagger?: number;
  duration?: number;
  y?: number;
  blur?: number;
  animationStyle?: 1 | 2;
  children: JSX.Element;
}

export function DuFlowGroup(props: DuFlowGroupProps) {
  let el: HTMLDivElement | undefined;
  let disposed = false;

  onMount(() => {
    if (!el) return;
    const node = el;
    const reduced =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;
    void loadDevandUiLazy().then((du) => {
      if (!disposed && node.isConnected) {
        du.flowIn(node, {
          duration: props.duration ?? 320,
          stagger: props.stagger ?? 36,
          y: props.y ?? 12,
          blur: props.blur ?? 6,
          animationStyle: props.animationStyle ?? 1,
        });
      }
    });
  });

  onCleanup(() => {
    disposed = true;
  });

  return (
    <div ref={el} class={props.class}>
      {props.children}
    </div>
  );
}

/* ---------- 10. Modal Top-Layer 1:1 (liquid-goo, radial-origin, flip-morph, flow-in-blur, danger-pop, sheet-slide, instant-kbd) ---------- */
export interface DuModalProps {
  open: boolean;
  onClose: () => void;
  originEl?: HTMLElement | null;
  variant?: ModalAnimationVariant;
  size?: 'mini' | 'slim' | 'default' | 'increased';
  title?: string;
  ariaLabel?: string;
  class?: string;
  children: JSX.Element;
}

export function DuModal(props: DuModalProps) {
  let dialogEl: HTMLDialogElement | undefined;
  let disposed = false;

  onMount(() => {
    if (!dialogEl) return;
    const stop = wireAccessibleDialogLazy(dialogEl);
    onCleanup(() => {
      disposed = true;
      stop();
    });
  });

  createEffect(() => {
    const isOpen = props.open;
    const dlg = dialogEl;
    if (!dlg) return;
    if (isOpen && !dlg.open) {
      const variant = props.variant ?? 'liquid-goo';
      const originEl = props.originEl ?? null;
      void openModalLazy(dlg, { variant, originEl }).then(() => {
        if (disposed && dlg.open) dlg.close();
      });
    } else if (!isOpen && dlg.open) {
      void closeModalLazy(dlg);
    }
  });

  const sizeClass = () => {
    if (props.size === 'mini') return 'd2-modal--mini';
    if (props.size === 'slim') return 'd2-modal--slim';
    if (props.size === 'increased') return 'd2-modal--increased';
    return '';
  };

  const isSheet = () => props.variant === 'sheet-slide' || props.variant === 'anim.sheet-slide';

  return (
    <dialog
      ref={dialogEl}
      class={`du-dialog du-dialog--stage d2-universal-dialog ${isSheet() ? 'd2-dialog--sheet' : ''} ${
        props.class ?? ''
      }`}
      aria-label={props.ariaLabel ?? props.title ?? tr('Dialog', 'Diálogo')}
      {...({ closedby: 'any' } as Record<string, string>)}
      onClose={() => props.onClose()}
    >
      <div class="modal-window-container">
        <div class={`modal-window d2-modal-surface ${sizeClass()}`}>{props.children}</div>
      </div>
    </dialog>
  );
}

/* ---------- 11. Matrix AI Loader (du-matrix-loader + du-ai-thinking) ---------- */
export interface DuMatrixThinkingProps {
  label?: string;
  class?: string;
}

export function DuMatrixThinking(props: DuMatrixThinkingProps) {
  return (
    <div class={`simple-container align-center gap-12 ${props.class ?? ''}`}>
      <div class="du-matrix-loader" aria-hidden="true">
        <span class="du-matrix-dot" />
        <span class="du-matrix-dot" />
        <span class="du-matrix-dot" />
        <span class="du-matrix-dot" />
        <span class="du-matrix-dot" />
        <span class="du-matrix-dot" />
        <span class="du-matrix-dot" />
        <span class="du-matrix-dot" />
        <span class="du-matrix-dot" />
      </div>
      <Show when={props.label}>
        <span class="du-ai-thinking body-medium">{props.label}</span>
      </Show>
    </div>
  );
}

/* ---------- 12. Split Button 1:1 (btn.split + popover="auto" + lazy focusgroup) ---------- */
export interface DuSplitOption {
  id: string;
  label: string;
  icon?: () => JSX.Element;
  onSelect: (originEl: HTMLElement) => void;
}

export interface DuSplitButtonProps {
  label: string;
  icon?: () => JSX.Element;
  onPrimaryClick: (originEl: HTMLElement) => void;
  options: readonly DuSplitOption[];
  compact?: boolean;
  disabled?: boolean;
  class?: string;
  ariaMenuLabel?: string;
}

export function DuSplitButton(props: DuSplitButtonProps) {
  const menuId = `du-split-menu-${createUniqueId()}`;
  let rootEl: HTMLDivElement | undefined;
  let toggleEl: HTMLButtonElement | undefined;
  let menuEl: HTMLDivElement | undefined;
  const [expanded, setExpanded] = createSignal(false);
  let stopFocusgroup: (() => void) | undefined;
  let focusWired = false;
  let disposed = false;

  const positionMenu = () => {
    if (!toggleEl || !menuEl) return;
    const toggleNode = toggleEl;
    const menuNode = menuEl;
    void loadDevandUiLazy().then((du) => {
      if (disposed || !menuNode.isConnected) return;
      if (!focusWired) {
        focusWired = true;
        stopFocusgroup = du.initFocusgroupMenuFallback(menuNode);
      }
      du.positionPopoverFallback(toggleNode, menuNode, { align: 'end' });
    });
  };

  onMount(() => {
    if (!menuEl) return;
    const ac = new AbortController();
    const menuNode = menuEl;

    menuNode.addEventListener(
      'toggle',
      (e) => {
        const isOpen = (e as ToggleEvent).newState === 'open';
        setExpanded(isOpen);
        if (isOpen) positionMenu();
      },
      { signal: ac.signal }
    );

    onCleanup(() => {
      disposed = true;
      ac.abort();
      try {
        stopFocusgroup?.();
      } catch {
        // ignore
      }
    });
  });

  const supportsNativePopover =
    typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');

  const toggleMenuFallback = () => {
    if (supportsNativePopover || props.disabled || !menuEl || !toggleEl) return;
    const next = !expanded();
    setExpanded(next);
    menuEl.style.display = next ? 'block' : 'none';
    if (next) positionMenu();
  };

  return (
    <div ref={rootEl} class={`btn-split ${props.compact ? 'is-compact' : ''} ${props.class ?? ''}`}>
      <button
        type="button"
        disabled={props.disabled}
        class="btn-split__main anim-ripple"
        onClick={(e) => props.onPrimaryClick(e.currentTarget)}
      >
        <Show when={props.icon}>{(renderIcon) => renderIcon()()}</Show>
        <span>{props.label}</span>
      </button>
      <button
        ref={toggleEl}
        type="button"
        disabled={props.disabled}
        class="btn-split__toggle"
        aria-haspopup="menu"
        aria-controls={menuId}
        aria-expanded={expanded() ? 'true' : 'false'}
        aria-label={props.ariaMenuLabel ?? `${tr('More options for', 'Más opciones para')} ${props.label}`}
        {...(supportsNativePopover
          ? ({ popovertarget: menuId, popovertargetaction: 'toggle' } as Record<string, string>)
          : {})}
        onPointerEnter={() => void loadDevandUiLazy()}
        onClick={toggleMenuFallback}
      >
        <ChevronDown class="h-3.5 w-3.5" />
      </button>
      <div ref={menuEl} id={menuId} popover="auto" class="btn-split__menu">
        <div {...({ focusgroup: 'menu' } as Record<string, string>)}>
          <For each={props.options}>
            {(opt) => (
              <button
                type="button"
                class="btn-split__option"
                onClick={(e) => {
                  try {
                    menuEl?.hidePopover();
                  } catch {
                    if (menuEl) menuEl.style.display = 'none';
                    setExpanded(false);
                  }
                  opt.onSelect(e.currentTarget);
                }}
              >
                <Show when={opt.icon}>{(renderIcon) => renderIcon()()}</Show>
                <span>{opt.label}</span>
              </button>
            )}
          </For>
        </div>
      </div>
    </div>
  );
}

/* ---------- 13. Icon-Swap Button 1:1 (btn.icon-swap — morph suave a check) ---------- */
export interface DuIconSwapButtonProps {
  label?: string;
  swappedLabel?: string;
  icon: () => JSX.Element;
  onClick: () => void | Promise<void>;
  class?: string;
  title?: string;
  ariaLabel?: string;
  iconOnly?: boolean;
  disabled?: boolean;
  interestFor?: string;
}

export function DuIconSwapButton(props: DuIconSwapButtonProps) {
  const [swapping, setSwapping] = createSignal(false);
  const [swapped, setSwapped] = createSignal(false);
  let t1: number | undefined;
  let t2: number | undefined;
  let t3: number | undefined;

  onCleanup(() => {
    window.clearTimeout(t1);
    window.clearTimeout(t2);
    window.clearTimeout(t3);
  });

  const handleClick = () => {
    if (props.disabled) return;
    void props.onClick();
    window.clearTimeout(t1);
    window.clearTimeout(t2);
    window.clearTimeout(t3);
    setSwapping(true);
    t1 = window.setTimeout(() => {
      setSwapped(true);
      setSwapping(false);
      t2 = window.setTimeout(() => {
        setSwapping(true);
        t3 = window.setTimeout(() => {
          setSwapped(false);
          setSwapping(false);
        }, 120);
      }, 1350);
    }, 115);
  };

  return (
    <button
      type="button"
      disabled={props.disabled}
      onClick={handleClick}
      title={props.title}
      aria-label={props.ariaLabel ?? props.label ?? props.title}
      {...(props.interestFor ? ({ interestfor: props.interestFor } as Record<string, string>) : {})}
      class={`btn-icon-swap ${swapping() ? 'is-swapping' : ''} ${
        props.class ?? 'style-7 slim rounded surface-container anim-ripple'
      }`}
    >
      <span class="swap-icon inline-flex items-center justify-center">
        <Show when={swapped()} fallback={props.icon()}>
          <Check class="h-3.5 w-3.5" style={{ color: 'var(--md-sys-color-success)' }} />
        </Show>
      </span>
      <Show when={!props.iconOnly && props.label}>
        <span class="swap-label">
          {swapped() ? (props.swappedLabel ?? tr('Copied', 'Copiado')) : props.label}
        </span>
      </Show>
    </button>
  );
}

/* ---------- 14. Async Morph Button 1:1 (btn.async — idle -> loading -> success) ---------- */
export interface DuAsyncButtonProps {
  label: string;
  loadingLabel?: string;
  successLabel?: string;
  icon?: () => JSX.Element;
  onAction: () => Promise<boolean | undefined> | Promise<void> | boolean | void;
  disabled?: boolean;
  compact?: boolean;
  errorShake?: boolean;
  title?: string;
  ariaLabel?: string;
  class?: string;
}

export function DuAsyncButton(props: DuAsyncButtonProps) {
  let btnEl: HTMLButtonElement | undefined;
  const [state, setState] = createSignal<'idle' | 'loading' | 'success'>('idle');
  let resetTimer: number | undefined;

  onCleanup(() => {
    window.clearTimeout(resetTimer);
  });

  const handleClick = async () => {
    if (state() === 'loading' || props.disabled) return;
    setState('loading');
    try {
      const ok = await props.onAction();
      if (ok === false) {
        setState('idle');
        if (props.errorShake !== false) triggerErrorShake(btnEl);
        return;
      }
      setState('success');
      resetTimer = window.setTimeout(() => {
        setState('idle');
      }, 1450);
    } catch {
      setState('idle');
      if (props.errorShake !== false) triggerErrorShake(btnEl);
    }
  };

  return (
    <button
      ref={btnEl}
      type="button"
      disabled={props.disabled || state() === 'loading'}
      data-state={state()}
      title={props.title}
      aria-label={props.ariaLabel}
      onClick={() => void handleClick()}
      class={`btn-async ${props.compact ? 'is-compact' : ''} ${
        props.class ??
        'style-7 slim rounded primary-container on-primary-container-text variant-bright anim-ripple'
      }`}
    >
      <Show when={state() === 'loading'}>
        <span class="btn-async__spinner" aria-hidden="true" />
        <span>{props.loadingLabel ?? tr('Saving…', 'Guardando…')}</span>
      </Show>
      <Show when={state() === 'success'}>
        <Check class="h-3.5 w-3.5" />
        <span>{props.successLabel ?? tr('Done', 'Listo')}</span>
      </Show>
      <Show when={state() === 'idle'}>
        <Show when={props.icon}>{(renderIcon) => renderIcon()()}</Show>
        <span>{props.label}</span>
      </Show>
    </button>
  );
}

/* ---------- 15. Hold-to-Confirm Destructivo 1:1 (btn.hold-confirm) ---------- */
export interface DuHoldConfirmButtonProps {
  label: string;
  confirmedLabel?: string;
  icon?: () => JSX.Element;
  holdDurationMs?: number;
  onConfirm: () => void;
  disabled?: boolean;
  compact?: boolean;
  class?: string;
  title?: string;
}

export function DuHoldConfirmButton(props: DuHoldConfirmButtonProps) {
  let btnEl: HTMLButtonElement | undefined;
  const [holding, setHolding] = createSignal(false);
  const [confirmed, setConfirmed] = createSignal(false);
  let rafId = 0;
  let resetTimer: number | undefined;
  let startAt = 0;

  const stopHold = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    setHolding(false);
    btnEl?.style.setProperty('--hold-pct', '0%');
  };

  const startHold = () => {
    if (props.disabled || confirmed() || rafId) return;
    startAt = performance.now();
    setHolding(true);
    const scale = Math.max(0.5, getMotionScaleFast());
    const duration = (props.holdDurationMs ?? 850) * scale;

    const tick = (now: number) => {
      const p = Math.min(1, (now - startAt) / duration);
      btnEl?.style.setProperty('--hold-pct', `${(p * 100).toFixed(1)}%`);
      if (p >= 1) {
        rafId = 0;
        setHolding(false);
        setConfirmed(true);
        props.onConfirm();
        resetTimer = window.setTimeout(() => {
          setConfirmed(false);
          btnEl?.style.setProperty('--hold-pct', '0%');
        }, 1400);
        return;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  };

  onCleanup(() => {
    stopHold();
    window.clearTimeout(resetTimer);
  });

  return (
    <button
      ref={btnEl}
      type="button"
      disabled={props.disabled}
      title={props.title ?? tr('Hold to confirm', 'Mantén presionado para confirmar')}
      class={`btn-hold-confirm ${props.compact ? 'is-compact' : ''} ${holding() ? 'is-holding' : ''} ${
        confirmed() ? 'is-confirmed' : ''
      } ${props.class ?? ''}`}
      onPointerDown={startHold}
      onPointerUp={stopHold}
      onPointerLeave={stopHold}
      onPointerCancel={stopHold}
      onBlur={stopHold}
      onKeyDown={(e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault();
          startHold();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' || e.key === 'Enter') stopHold();
      }}
    >
      <span class="btn-hold-confirm__fill" aria-hidden="true" />
      <Show when={props.icon}>{(renderIcon) => renderIcon()()}</Show>
      <span class="btn-hold-confirm__label">
        {confirmed() ? (props.confirmedLabel ?? tr('Confirmed', 'Confirmado')) : props.label}
      </span>
    </button>
  );
}

/** Alias matching `DuHoldButton` naming across feature modules. */
export const DuHoldButton = DuHoldConfirmButton;
export type DuHoldButtonProps = DuHoldConfirmButtonProps;

/* ---------- 16. PrettyDetails (comp.pretty-details — ::details-content + accordion name fallback) ---------- */
export interface DuPrettyDetailsProps {
  summary: JSX.Element;
  icon?: () => JSX.Element;
  meta?: JSX.Element | string;
  badge?: string | number;
  name?: string;
  open?: boolean;
  onToggle?: (open: boolean) => void;
  class?: string;
  children: JSX.Element;
}

export function DuPrettyDetails(props: DuPrettyDetailsProps) {
  let detailsEl: HTMLDetailsElement | undefined;
  let stopNameFallback: (() => void) | undefined;
  let disposed = false;

  onMount(() => {
    if (!detailsEl || !props.name) return;
    const parent = detailsEl.parentElement ?? document;
    void loadDevandUiLazy().then((du) => {
      if (!disposed) {
        stopNameFallback = du.initDetailsNameFallback(parent);
      }
    });
    onCleanup(() => {
      disposed = true;
      try {
        stopNameFallback?.();
      } catch {
        // ignore
      }
    });
  });

  return (
    <details
      ref={detailsEl}
      name={props.name}
      class={`pretty-details ${props.class ?? ''}`}
      open={props.open}
      onToggle={(e) => props.onToggle?.(e.currentTarget.open)}
    >
      <summary>
        <Show when={props.icon}>{(renderIcon) => renderIcon()()}</Show>
        <span class="min-w-0 flex-1 truncate">{props.summary}</span>
        <Show when={props.meta}>
          <span class="body-small outline-text shrink-0">{props.meta}</span>
        </Show>
        <Show when={props.badge !== undefined}>
          <span class="dc-badge dc-badge--xs" data-tone="neutral">
            {props.badge}
          </span>
        </Show>
        <ChevronDown class="pretty-details__chevron" aria-hidden="true" />
      </summary>
      <div class="pretty-details__panel">{props.children}</div>
    </details>
  );
}

/* ---------- 17. Context Menu 1:1 (popover="auto" + cursor anchor + lazy focusgroup) ---------- */
export interface DuContextMenuItem {
  id: string;
  label: string;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  dividerBefore?: boolean;
  icon?: () => JSX.Element;
  onSelect: () => void;
}

export interface DuContextMenuController {
  openAt: (x: number, y: number) => void;
  close: () => void;
}

export interface DuContextMenuProps {
  items: readonly DuContextMenuItem[];
  onReady?: (ctrl: DuContextMenuController) => void;
  ariaLabel?: string;
}

export function DuContextMenu(props: DuContextMenuProps) {
  let anchorEl: HTMLDivElement | undefined;
  let menuEl: HTMLDivElement | undefined;
  let stopFocus: (() => void) | undefined;
  let focusWired = false;
  let disposed = false;

  const closeMenu = () => {
    if (!menuEl) return;
    try {
      if (menuEl.matches(':popover-open')) menuEl.hidePopover();
    } catch {
      menuEl.style.display = 'none';
    }
  };

  const openAt = (x: number, y: number) => {
    if (!menuEl) return;
    if (!focusWired) {
      focusWired = true;
      const node = menuEl;
      void loadDevandUiLazy().then((du) => {
        if (!disposed && node.isConnected) {
          stopFocus = du.initFocusgroupMenuFallback(node);
        }
      });
    }
    const supportsAnchor = typeof CSS !== 'undefined' && CSS.supports('position-area: block-end');
    if (supportsAnchor && anchorEl) {
      anchorEl.style.left = `${x}px`;
      anchorEl.style.top = `${y}px`;
      try {
        (menuEl as HTMLElement & { showPopover: (opts?: { source?: Element }) => void }).showPopover({
          source: anchorEl,
        });
      } catch {
        try {
          menuEl.showPopover();
        } catch {
          menuEl.style.display = 'block';
        }
      }
    } else {
      try {
        menuEl.showPopover();
      } catch {
        menuEl.style.display = 'block';
      }
      const mw = menuEl.offsetWidth || 216;
      const mh = menuEl.offsetHeight || 180;
      menuEl.style.left = `${Math.max(8, Math.min(window.innerWidth - mw - 8, x))}px`;
      menuEl.style.top = `${Math.max(8, Math.min(window.innerHeight - mh - 8, y))}px`;
    }
    menuEl
      .querySelector<HTMLElement>('.du-context-menu__item:not(:disabled)')
      ?.focus({ preventScroll: true });
  };

  onMount(() => {
    if (!menuEl) return;
    props.onReady?.({ openAt, close: closeMenu });
    onCleanup(() => {
      disposed = true;
      try {
        stopFocus?.();
      } catch {
        // ignore
      }
    });
  });

  return (
    <>
      <div ref={anchorEl} class="menu-anchor" aria-hidden="true" />
      <div ref={menuEl} popover="auto" class="du-context-menu">
        <div
          role="menu"
          aria-label={props.ariaLabel ?? tr('Context menu', 'Menú contextual')}
          {...({ focusgroup: 'menu' } as Record<string, string>)}
        >
          <For each={props.items}>
            {(item) => (
              <>
                <Show when={item.dividerBefore}>
                  <hr class="du-context-menu__divider" />
                </Show>
                <button
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  class={`du-context-menu__item ${item.danger ? 'is-danger' : ''}`}
                  onClick={() => {
                    closeMenu();
                    item.onSelect();
                  }}
                >
                  <Show when={item.icon}>{(renderIcon) => renderIcon()()}</Show>
                  <span class="flex-1 truncate">{item.label}</span>
                  <Show when={item.shortcut}>
                    <kbd class="dc-kbd">{item.shortcut}</kbd>
                  </Show>
                </button>
              </>
            )}
          </For>
        </div>
      </div>
    </>
  );
}

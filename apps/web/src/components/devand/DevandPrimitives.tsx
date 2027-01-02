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
  ensureLiquidGooFilterDom,
  isReducedMotionPreferred,
  loadDevandUiLazy,
  openModalLazy,
} from '../../lib/devandRuntime';
import { tr } from '../../lib/i18n';
import { triggerErrorShake } from './DuShellPrimitives';

function getMotionScaleFast(): number {
  if (typeof document === 'undefined' || isReducedMotionPreferred()) return 0;
  const raw = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--motion-scale')
  );
  return Number.isFinite(raw) && raw >= 0 ? raw : 1;
}

function isElementVisibleFast(el: HTMLElement | undefined): boolean {
  if (!el || typeof document === 'undefined' || document.hidden || !el.isConnected) return false;
  const withCheck = el as HTMLElement & {
    checkVisibility?: (opts?: { checkOpacity?: boolean; checkVisibilityCSS?: boolean }) => boolean;
  };
  if (typeof withCheck.checkVisibility === 'function') {
    return withCheck.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true });
  }
  return el.getClientRects().length > 0;
}

function normalizeSearch(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

function countDecimals(step: number): number {
  const s = String(step);
  if (!s.includes('.')) return 0;
  return s.split('.')[1]?.length ?? 0;
}

const SUPPORTS_ANCHOR_POS =
  typeof CSS !== 'undefined' &&
  typeof CSS.supports === 'function' &&
  CSS.supports('position-area: block-end');

function resetPopoverClamp(popoverEl: HTMLElement | undefined): void {
  if (!popoverEl) return;
  popoverEl.style.removeProperty('position');
  popoverEl.style.removeProperty('position-area');
  popoverEl.style.removeProperty('inset');
  popoverEl.style.removeProperty('margin');
  popoverEl.style.removeProperty('top');
  popoverEl.style.removeProperty('left');
  popoverEl.style.removeProperty('min-inline-size');
  popoverEl.style.removeProperty('max-inline-size');
  popoverEl.style.removeProperty('max-block-size');
  popoverEl.style.removeProperty('transform-origin');
}

/**
 * Viewport-safe popover placement & edge clamping for both Desktop (`1440x900`) and Mobile (`390x844`).
 * Preserves native CSS Anchor Positioning when it fits cleanly, and clamps seamlessly when any edge
 * would clip (narrow screens, scrolled containers, or non-anchor browsers), always setting an
 * origin-aware `transform-origin`.
 */
function clampPopoverToViewport(
  triggerEl: HTMLElement,
  popoverEl: HTMLElement,
  opts: { align?: 'start' | 'end'; gap?: number; minWidth?: number; pad?: number } = {}
): void {
  const pad = opts.pad ?? 8;
  const gap = opts.gap ?? 6;
  const align = opts.align ?? 'start';
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const trig = triggerEl.getBoundingClientRect();
  const maxW = Math.max(120, vw - pad * 2);

  if (opts.minWidth !== undefined) {
    popoverEl.style.minInlineSize = `${Math.min(opts.minWidth, maxW)}px`;
  }
  popoverEl.style.maxInlineSize = `${maxW}px`;

  if (SUPPORTS_ANCHOR_POS) {
    // Let native CSS Anchor Positioning lay out first; only override if any edge clips.
    popoverEl.style.removeProperty('position');
    popoverEl.style.removeProperty('position-area');
    popoverEl.style.removeProperty('inset');
    popoverEl.style.removeProperty('margin');
    popoverEl.style.removeProperty('top');
    popoverEl.style.removeProperty('left');
    popoverEl.style.removeProperty('max-block-size');

    const mRect = popoverEl.getBoundingClientRect();
    const isDetached = mRect.width === 0 && mRect.height === 0;
    const clipsEdge =
      !isDetached &&
      (mRect.left < pad - 0.5 ||
        mRect.right > vw - pad + 0.5 ||
        mRect.top < pad - 0.5 ||
        mRect.bottom > vh - pad + 0.5);

    if (!isDetached && !clipsEdge) {
      const openedAbove = mRect.bottom <= trig.top + 4;
      const alignedRight =
        align === 'end' || Math.abs(mRect.right - trig.right) < Math.abs(mRect.left - trig.left);
      popoverEl.style.transformOrigin = `${openedAbove ? 'bottom' : 'top'} ${alignedRight ? 'right' : 'left'}`;
      return;
    }
  }

  // Deterministic fixed viewport-clamped placement (fallback or edge-collision rescue)
  popoverEl.style.position = 'fixed';
  popoverEl.style.setProperty('position-area', 'none');
  popoverEl.style.inset = 'auto';
  popoverEl.style.margin = '0';

  const mw = Math.min(maxW, Math.max(popoverEl.offsetWidth || 0, opts.minWidth ?? trig.width, 144));
  const rawHeight = popoverEl.offsetHeight || 220;
  const spaceBelow = Math.max(0, vh - trig.bottom - gap - pad);
  const spaceAbove = Math.max(0, trig.top - gap - pad);
  const openUp = spaceBelow < Math.min(rawHeight, 240) && spaceAbove > spaceBelow;
  const availH = Math.max(112, openUp ? spaceAbove : spaceBelow);
  const effectiveH = Math.min(rawHeight, availH);

  popoverEl.style.maxBlockSize = `${Math.floor(Math.min(vh - pad * 2, availH))}px`;

  const rawTop = openUp ? trig.top - effectiveH - gap : trig.bottom + gap;
  const top = Math.max(pad, Math.min(vh - effectiveH - pad, rawTop));
  const preferredLeft = align === 'end' ? trig.right - mw : trig.left;
  const left = Math.max(pad, Math.min(vw - mw - pad, preferredLeft));

  popoverEl.style.top = `${Math.round(top)}px`;
  popoverEl.style.left = `${Math.round(left)}px`;
  popoverEl.style.transformOrigin = `${openUp ? 'bottom' : 'top'} ${align === 'end' ? 'right' : 'left'}`;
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
  let focusRafId = 0;
  let clampRafId = 0;
  let lastPtrX = Number.NaN;
  let lastPtrY = Number.NaN;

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

  const findPageTarget = (fromIdx: number, delta: 1 | -1): number => {
    const list = filteredOptions();
    if (!list.length) return -1;
    const target = Math.max(0, Math.min(list.length - 1, fromIdx + delta * 5));
    if (!list[target]?.disabled) return target;
    return findNextEnabled(target, delta);
  };

  const scrollHighlightedIntoView = (idx: number) => {
    const opts = menuEl?.querySelectorAll<HTMLButtonElement>('.option');
    opts?.[idx]?.scrollIntoView({ block: 'nearest' });
  };

  const moveHighlight = (nextIdx: number, focusOption: boolean) => {
    if (nextIdx < 0) return;
    setHighlightIdx(nextIdx);
    scrollHighlightedIntoView(nextIdx);
    if (focusOption && !props.searchable) {
      menuEl?.querySelectorAll<HTMLButtonElement>('.option')[nextIdx]?.focus({ preventScroll: true });
    }
  };

  const applyViewportClamp = () => {
    if (!triggerEl || !menuEl || disposed) return;
    const trigRect = triggerEl.getBoundingClientRect();
    const minWidth = Math.max(trigRect.width, props.compact ? 148 : 188);
    clampPopoverToViewport(triggerEl, menuEl, {
      align: props.align ?? 'start',
      gap: 5,
      minWidth,
      pad: 8,
    });
  };

  const scheduleClamp = () => {
    if (clampRafId) cancelAnimationFrame(clampRafId);
    clampRafId = requestAnimationFrame(() => {
      clampRafId = 0;
      if (!disposed && open()) applyViewportClamp();
    });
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
      resetPopoverClamp(menuEl);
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
    applyViewportClamp();
    if (focusRafId) cancelAnimationFrame(focusRafId);
    focusRafId = requestAnimationFrame(() => {
      focusRafId = 0;
      if (disposed) return;
      applyViewportClamp();
      if (props.searchable && searchEl) {
        searchEl.focus({ preventScroll: true });
      } else {
        const optionButtons = menuEl?.querySelectorAll<HTMLButtonElement>('.option');
        const targetBtn =
          optionButtons?.[nextIdx] ??
          menuEl?.querySelector<HTMLButtonElement>('.option[aria-selected="true"]:not(:disabled)') ??
          menuEl?.querySelector<HTMLButtonElement>('.option:not(:disabled)');
        targetBtn?.focus({ preventScroll: true });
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

  const findTypeaheadMatch = (list: readonly DuSelectOption<T>[], key: string): number => {
    const ch = normalizeSearch(key);
    const sameCharRepeat = typeBuffer.length === 1 && typeBuffer === ch;
    typeBuffer = sameCharRepeat ? ch : typeBuffer + ch;
    window.clearTimeout(typeTimer);
    typeTimer = window.setTimeout(() => {
      typeBuffer = '';
    }, 550);

    const len = list.length;
    const start = sameCharRepeat ? (highlightIdx() + 1) % len : Math.max(0, highlightIdx());
    for (let offset = 0; offset < len; offset++) {
      const idx = (start + offset) % len;
      const opt = list[idx];
      if (!opt?.disabled && normalizeSearch(opt.label).startsWith(typeBuffer)) {
        return idx;
      }
    }
    if (typeBuffer.length > 1) {
      typeBuffer = ch;
      for (let offset = 1; offset <= len; offset++) {
        const idx = (highlightIdx() + offset) % len;
        const opt = list[idx];
        if (!opt?.disabled && normalizeSearch(opt.label).startsWith(ch)) {
          return idx;
        }
      }
    }
    return -1;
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
      moveHighlight(findNextEnabled(highlightIdx(), 1), true);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveHighlight(findNextEnabled(highlightIdx(), -1), true);
    } else if (e.key === 'Home') {
      e.preventDefault();
      moveHighlight(findNextEnabled(-1, 1), true);
    } else if (e.key === 'End') {
      e.preventDefault();
      moveHighlight(findNextEnabled(0, -1), true);
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      moveHighlight(findPageTarget(highlightIdx(), 1), true);
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      moveHighlight(findPageTarget(highlightIdx(), -1), true);
    } else if (e.key === 'Enter' || (e.key === ' ' && !props.searchable)) {
      if (e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      const chosen = list[highlightIdx()];
      if (chosen) commitOption(chosen);
    } else if (!props.searchable && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const matchIdx = findTypeaheadMatch(list, e.key);
      if (matchIdx >= 0) {
        e.preventDefault();
        moveHighlight(matchIdx, true);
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
            resetPopoverClamp(menuEl);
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
        if (open()) scheduleClamp();
      },
      { passive: true, signal }
    );

    window.addEventListener(
      'scroll',
      (e) => {
        if (!open()) return;
        const target = e.target as Node | null;
        if (target && menuEl?.contains(target)) return;
        scheduleClamp();
      },
      { passive: true, capture: true, signal }
    );

    onCleanup(() => {
      disposed = true;
      window.clearTimeout(typeTimer);
      if (focusRafId) cancelAnimationFrame(focusRafId);
      if (clampRafId) cancelAnimationFrame(clampRafId);
      ac.abort();
      if (open()) closeMenu(false);
    });
  });

  const activeDescendantId = () => {
    if (!open()) return undefined;
    const list = filteredOptions();
    const idx = highlightIdx();
    return idx >= 0 && idx < list.length ? `${menuId}-opt-${idx}` : undefined;
  };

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
          if (e.key === 'Escape' && open()) {
            e.preventDefault();
            e.stopPropagation();
            closeMenu(true);
            return;
          }
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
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
              aria-controls={menuId}
              aria-activedescendant={activeDescendantId()}
              placeholder={props.searchPlaceholder ?? tr('Filter…', 'Filtrar…')}
              aria-label={props.searchPlaceholder ?? tr('Filter options', 'Filtrar opciones')}
              class="pretty-select__search"
              onInput={(e) => {
                setQuery(e.currentTarget.value);
                const firstEnabled = findNextEnabled(-1, 1);
                setHighlightIdx(Math.max(firstEnabled, 0));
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
                    id={`${menuId}-opt-${idx()}`}
                    type="button"
                    role="option"
                    disabled={opt.disabled}
                    data-value={opt.value}
                    aria-selected={isSelected() ? 'true' : 'false'}
                    class={`option ${isHighlighted() ? 'is-highlighted' : ''}`}
                    onPointerMove={(e) => {
                      if (e.clientX === lastPtrX && e.clientY === lastPtrY) return;
                      lastPtrX = e.clientX;
                      lastPtrY = e.clientY;
                      if (!opt.disabled && highlightIdx() !== idx()) {
                        setHighlightIdx(idx());
                      }
                    }}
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
                    <span
                      class="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center primary-text"
                      aria-hidden="true"
                      style={{
                        opacity: isSelected() ? '1' : '0',
                        transform: isSelected() ? 'scale(1)' : 'scale(0.76)',
                        transition:
                          'opacity calc(140ms * var(--motion-scale, 1)) var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1)), transform calc(160ms * var(--motion-scale, 1)) var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1))',
                      }}
                    >
                      <Check class="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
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

  const firstEnabledId = createMemo(() => props.options.find((o) => !o.disabled)?.id);
  const hasSelectedEnabled = createMemo(() => props.options.some((o) => o.id === props.value && !o.disabled));

  const findEnabledStep = (startIdx: number, delta: 1 | -1): number => {
    const opts = props.options;
    if (!opts.length) return -1;
    let idx = startIdx;
    for (let step = 0; step < opts.length; step++) {
      idx = (idx + delta + opts.length) % opts.length;
      if (!opts[idx]?.disabled) return idx;
    }
    return -1;
  };

  const handleChoiceKeyDown = (e: KeyboardEvent, idx: number) => {
    const opts = props.options;
    if (!opts.length || props.disabled) return;
    let nextIdx = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      nextIdx = findEnabledStep(idx, 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      nextIdx = findEnabledStep(idx, -1);
    } else if (e.key === 'Home') {
      nextIdx = findEnabledStep(-1, 1);
    } else if (e.key === 'End') {
      nextIdx = findEnabledStep(0, -1);
    }
    if (nextIdx >= 0) {
      e.preventDefault();
      const target = opts[nextIdx];
      if (!target || target.disabled) return;
      props.onChange(target.id);
      const btn = groupEl?.querySelector<HTMLButtonElement>(
        `.pretty-choice[data-value="${CSS.escape(target.id)}"]`
      );
      btn?.focus({ preventScroll: true });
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
          const isTabbable = () =>
            !props.disabled &&
            !opt.disabled &&
            (selected() || (!hasSelectedEnabled() && firstEnabledId() === opt.id));
          return (
            <button
              type="button"
              disabled={props.disabled || opt.disabled}
              tabIndex={isTabbable() ? 0 : -1}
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

/* ---------- 3. RollingNumber (anim.rolling-number — zero eager boot JS, lazy odometer on visible updates) ---------- */
export interface DuRollingNumberProps {
  value: number;
  prefix?: string;
  suffix?: string;
  class?: string;
}

export function DuRollingNumber(props: DuRollingNumberProps) {
  let el: HTMLSpanElement | undefined;
  let lastVal: number | undefined;
  let updateSeq = 0;
  let disposed = false;

  const bindRef = (node: HTMLSpanElement) => {
    if (el !== node) {
      el = node;
      lastVal = undefined;
    }
  };

  onCleanup(() => {
    disposed = true;
    updateSeq++;
  });

  createEffect(() => {
    const val = props.value;
    const node = el;
    if (!node) return;
    if (lastVal === undefined) {
      lastVal = val;
      node.textContent = String(val);
      node.dataset.value = String(val);
      return;
    }
    if (Object.is(lastVal, val)) return;
    lastVal = val;
    const seq = ++updateSeq;

    if (getMotionScaleFast() === 0 || !isElementVisibleFast(node)) {
      node.textContent = String(val);
      node.dataset.value = String(val);
      return;
    }

    void loadDevandUiLazy().then((du) => {
      if (disposed || seq !== updateSeq || !node.isConnected) return;
      if (getMotionScaleFast() === 0 || !isElementVisibleFast(node)) {
        node.textContent = String(val);
        node.dataset.value = String(val);
        return;
      }
      du.setRollingNumber(node, val);
    });
  });

  return (
    <Show
      when={props.prefix || props.suffix}
      fallback={<span ref={bindRef} class={`rolling-number tabular-nums ${props.class ?? ''}`} />}
    >
      <span class={`inline-flex items-baseline tabular-nums ${props.class ?? ''}`}>
        <Show when={props.prefix}>
          <span class="whitespace-pre">{props.prefix}</span>
        </Show>
        <span ref={bindRef} class="rolling-number tabular-nums" />
        <Show when={props.suffix}>
          <span class="whitespace-pre">{props.suffix}</span>
        </Show>
      </span>
    </Show>
  );
}

/* ---------- 4. SlotText (anim.slot-text — lazy character roll on visible updates) ---------- */
export interface DuSlotTextProps {
  text: string;
  direction?: 'up' | 'down';
  class?: string;
}

export function DuSlotText(props: DuSlotTextProps) {
  let el: HTMLSpanElement | undefined;
  let lastText: string | undefined;
  let updateSeq = 0;
  let disposed = false;

  onCleanup(() => {
    disposed = true;
    updateSeq++;
  });

  createEffect(() => {
    const txt = props.text;
    const dir = props.direction ?? 'up';
    const node = el;
    if (!node) return;
    if (lastText === undefined) {
      lastText = txt;
      node.textContent = txt;
      node.dataset.text = txt;
      return;
    }
    if (lastText === txt) return;
    lastText = txt;
    const seq = ++updateSeq;

    if (getMotionScaleFast() === 0 || !isElementVisibleFast(node)) {
      node.textContent = txt;
      node.dataset.text = txt;
      return;
    }

    void loadDevandUiLazy().then((du) => {
      if (disposed || seq !== updateSeq || !node.isConnected) return;
      if (getMotionScaleFast() === 0 || !isElementVisibleFast(node)) {
        node.textContent = txt;
        node.dataset.text = txt;
        return;
      }
      du.setSlotText(node, txt, dir);
    });
  });

  return <span ref={el} class={`slot-text ${props.class ?? ''}`} />;
}

/* ---------- 5. TiltCard (anim.hover-tilt-glare — rAF-throttled 3D tilt + glare, zero work on touch/reduced-motion) ---------- */
export interface DuTiltCardProps {
  class?: string;
  children: JSX.Element;
  onClick?: (e: MouseEvent) => void;
}

export function DuTiltCard(props: DuTiltCardProps) {
  let el: HTMLElement | undefined;
  let rafId = 0;
  let hovering = false;
  let disposed = false;
  let cachedRect: DOMRect | null = null;
  let pendingX = 0;
  let pendingY = 0;
  let hasPendingCoords = false;
  let curRx = 0;
  let curRy = 0;
  let targetRx = 0;
  let targetRy = 0;

  const isTiltDisabled = (pointerType?: string): boolean => {
    if (disposed || pointerType === 'touch') return true;
    return getMotionScaleFast() === 0;
  };

  const resetVisuals = () => {
    if (!el) return;
    el.style.transform = '';
    el.style.removeProperty('--gx');
    el.style.removeProperty('--gy');
    el.style.removeProperty('--glare-opacity');
  };

  const tick = () => {
    rafId = 0;
    if (disposed || !el || !el.isConnected) return;

    if (hovering && hasPendingCoords) {
      hasPendingCoords = false;
      const rect = cachedRect ?? el.getBoundingClientRect();
      cachedRect = rect;
      if (rect.width > 0 && rect.height > 0) {
        const px = Math.max(0, Math.min(1, (pendingX - rect.left) / rect.width));
        const py = Math.max(0, Math.min(1, (pendingY - rect.top) / rect.height));
        targetRx = (0.5 - py) * 10;
        targetRy = (px - 0.5) * 10;
        el.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`);
        el.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`);
        el.style.setProperty('--glare-opacity', '1');
      }
    }

    curRx += (targetRx - curRx) * 0.16;
    curRy += (targetRy - curRy) * 0.16;

    const settled = Math.abs(targetRx - curRx) <= 0.02 && Math.abs(targetRy - curRy) <= 0.02;
    if (settled && !hovering) {
      curRx = 0;
      curRy = 0;
      el.style.transform = '';
      el.style.removeProperty('--glare-opacity');
      return;
    }

    el.style.transform = `perspective(800px) rotateX(${curRx.toFixed(2)}deg) rotateY(${curRy.toFixed(2)}deg)`;
    if (!settled || hasPendingCoords) {
      rafId = requestAnimationFrame(tick);
    }
  };

  const ensureLoop = () => {
    if (!rafId && !disposed) {
      rafId = requestAnimationFrame(tick);
    }
  };

  const handlePointerEnter = (e: PointerEvent) => {
    if (isTiltDisabled(e.pointerType) || !el) return;
    hovering = true;
    cachedRect = el.getBoundingClientRect();
    pendingX = e.clientX;
    pendingY = e.clientY;
    hasPendingCoords = true;
    ensureLoop();
  };

  const handlePointerMove = (e: PointerEvent) => {
    if (isTiltDisabled(e.pointerType) || !el) return;
    hovering = true;
    pendingX = e.clientX;
    pendingY = e.clientY;
    hasPendingCoords = true;
    ensureLoop();
  };

  const handlePointerLeave = () => {
    if (!hovering && !rafId) return;
    hovering = false;
    hasPendingCoords = false;
    cachedRect = null;
    targetRx = 0;
    targetRy = 0;
    el?.style.setProperty('--glare-opacity', '0');
    if (getMotionScaleFast() === 0) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      curRx = 0;
      curRy = 0;
      resetVisuals();
      return;
    }
    ensureLoop();
  };

  onCleanup(() => {
    disposed = true;
    hovering = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    resetVisuals();
  });

  return (
    <Show
      when={props.onClick}
      fallback={
        <div
          ref={(node) => (el = node)}
          onPointerEnter={handlePointerEnter}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          onPointerCancel={handlePointerLeave}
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
          onPointerEnter={handlePointerEnter}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          onPointerCancel={handlePointerLeave}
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

/* ---------- 7. Magnetic Snap Slider (comp.magnetic-slider — rAF pointer capture + detents + tactile pulse) ---------- */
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
  let thumbEl: HTMLDivElement | undefined;
  let activeAc: AbortController | null = null;
  let activePointerId: number | null = null;
  let cachedRect: DOMRect | null = null;
  let pendingClientX = 0;
  let dragRafId = 0;
  let lastSnappedPoint: number | null = null;
  let pulseAnim: Animation | null = null;
  const [dragging, setDragging] = createSignal(false);

  const stopDragSession = () => {
    if (dragRafId) {
      cancelAnimationFrame(dragRafId);
      dragRafId = 0;
    }
    if (activePointerId !== null) {
      try {
        trackEl?.releasePointerCapture(activePointerId);
      } catch {
        // ignore synthetic events
      }
      activePointerId = null;
    }
    cachedRect = null;
    activeAc?.abort();
    activeAc = null;
    setDragging(false);
  };

  onCleanup(() => {
    stopDragSession();
    pulseAnim?.cancel();
    pulseAnim = null;
  });

  const span = () => Math.max(0.0001, props.max - props.min);

  const pct = () => Math.max(0, Math.min(100, ((props.value - props.min) / span()) * 100));

  const isAtSnapPoint = () => Boolean(props.snapPoints?.some((sp) => Math.abs(sp - props.value) < 1e-6));

  const displayValue = () => {
    if (props.valueText !== undefined) return props.valueText;
    if (props.formatValue) return props.formatValue(props.value);
    return `${props.value}${props.unit ? ` ${props.unit}` : ''}`;
  };

  const pulseDetent = (isDraggingNow: boolean) => {
    const scale = getMotionScaleFast();
    if (!thumbEl || scale === 0 || typeof thumbEl.animate !== 'function') return;
    pulseAnim?.cancel();
    const base = isDraggingNow ? 1.22 : 1;
    const peak = isDraggingNow ? 1.38 : 1.24;
    pulseAnim = thumbEl.animate(
      [
        { transform: `translateX(-50%) scale(${base})` },
        { transform: `translateX(-50%) scale(${peak})`, offset: 0.42 },
        { transform: `translateX(-50%) scale(${base})` },
      ],
      {
        duration: Math.max(90, Math.round(170 * scale)),
        easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
      }
    );
  };

  const roundClamped = (raw: number): number => {
    const step = props.step ?? 1;
    let decimals = countDecimals(step);
    if (props.snapPoints?.length) {
      for (const sp of props.snapPoints) {
        decimals = Math.max(decimals, countDecimals(sp));
      }
    }
    return Math.max(props.min, Math.min(props.max, Number(raw.toFixed(decimals))));
  };

  const commitFromPct = (rawPct: number) => {
    if (props.disabled) return;
    const clampedPct = Math.max(0, Math.min(100, rawPct));
    const step = props.step ?? 1;
    let candidate = props.min + (clampedPct / 100) * span();
    let snappedTo: number | null = null;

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
        snappedTo = nearest;
      } else {
        candidate = Math.round(candidate / step) * step;
      }
    } else {
      candidate = Math.round(candidate / step) * step;
    }

    const bounded = roundClamped(candidate);
    if (snappedTo !== null) {
      if (lastSnappedPoint !== snappedTo) {
        lastSnappedPoint = snappedTo;
        pulseDetent(dragging());
      }
    } else {
      lastSnappedPoint = null;
    }

    if (bounded !== props.value) props.onChange(bounded);
  };

  const commitClientX = (clientX: number) => {
    if (!trackEl) return;
    const rect = cachedRect ?? trackEl.getBoundingClientRect();
    cachedRect = rect;
    commitFromPct(((clientX - rect.left) / Math.max(1, rect.width)) * 100);
  };

  const schedulePointerCommit = (clientX: number) => {
    pendingClientX = clientX;
    if (dragRafId) return;
    dragRafId = requestAnimationFrame(() => {
      dragRafId = 0;
      if (activePointerId !== null) commitClientX(pendingClientX);
    });
  };

  const commitKeyboardValue = (nextRaw: number) => {
    const bounded = roundClamped(nextRaw);
    if (bounded === props.value) return;
    const hitSnap = props.snapPoints?.find((sp) => Math.abs(sp - bounded) < 1e-6) ?? null;
    if (hitSnap !== null) {
      lastSnappedPoint = hitSnap;
      pulseDetent(false);
    } else {
      lastSnappedPoint = null;
    }
    props.onChange(bounded);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (props.disabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (activePointerId !== null) return; // Multi-touch guard
    stopDragSession();

    activePointerId = e.pointerId;
    cachedRect = trackEl?.getBoundingClientRect() ?? null;
    setDragging(true);
    try {
      trackEl?.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events
    }
    commitClientX(e.clientX);

    const ac = new AbortController();
    activeAc = ac;
    const { signal } = ac;

    window.addEventListener(
      'pointermove',
      (ev) => {
        if (ev.pointerId !== activePointerId) return;
        schedulePointerCommit(ev.clientX);
      },
      { passive: true, signal }
    );
    window.addEventListener(
      'resize',
      () => {
        cachedRect = trackEl?.getBoundingClientRect() ?? null;
      },
      { passive: true, signal }
    );
    const finish = (ev: PointerEvent) => {
      if (ev.pointerId !== activePointerId) return;
      if (dragRafId) {
        cancelAnimationFrame(dragRafId);
        dragRafId = 0;
        commitClientX(ev.clientX);
      }
      stopDragSession();
    };
    window.addEventListener('pointerup', finish, { signal });
    window.addEventListener('pointercancel', finish, { signal });
  };

  const coarseStep = () => {
    const s = props.step ?? 1;
    const target = Math.min(s * 5, Math.max(s * 2, span() * 0.1));
    return Math.max(s, Math.round(target / s) * s);
  };

  return (
    <div
      class={`du-slider ${props.disabled ? 'opacity-50 pointer-events-none' : ''} ${props.class ?? ''}`}
      data-dragging={dragging() ? 'true' : 'false'}
      data-snapped={isAtSnapPoint() ? 'true' : 'false'}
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
          const fine = props.step ?? 1;
          const delta = e.shiftKey ? coarseStep() : fine;
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            commitKeyboardValue(props.value + delta);
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            commitKeyboardValue(props.value - delta);
          } else if (e.key === 'PageUp') {
            e.preventDefault();
            commitKeyboardValue(props.value + coarseStep());
          } else if (e.key === 'PageDown') {
            e.preventDefault();
            commitKeyboardValue(props.value - coarseStep());
          } else if (e.key === 'Home') {
            e.preventDefault();
            commitKeyboardValue(props.min);
          } else if (e.key === 'End') {
            e.preventDefault();
            commitKeyboardValue(props.max);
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
                const active = () => Math.abs(sp - props.value) < 1e-6;
                return (
                  <span
                    class="du-slider__tick"
                    data-active={active() ? 'true' : 'false'}
                    style={{
                      'inset-inline-start': `${tickPct.toFixed(2)}%`,
                      ...(active()
                        ? {
                            background: props.accentColor ?? 'var(--md-sys-color-primary)',
                            transform: 'translate(-50%, -50%) scale(1.45)',
                          }
                        : {}),
                    }}
                    aria-hidden="true"
                  />
                );
              }}
            </For>
          </Show>
        </div>
        <div
          ref={thumbEl}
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
    const decimals = countDecimals(step());
    const clamped = Math.max(props.min, Math.min(props.max, Number(next.toFixed(decimals))));
    if (clamped !== props.value) props.onChange(clamped);
  };

  const formattedVal = () =>
    props.formatValue
      ? props.formatValue(props.value)
      : `${props.value}${props.unit ? ` ${props.unit}` : ''}`;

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
          class="dc-stepper__val tabular-nums whitespace-nowrap"
          role="spinbutton"
          tabIndex={props.disabled ? -1 : 0}
          aria-label={props.ariaLabel ?? props.label ?? tr('Value', 'Valor')}
          aria-valuemin={props.min}
          aria-valuemax={props.max}
          aria-valuenow={props.value}
          aria-valuetext={formattedVal()}
          aria-disabled={props.disabled ? 'true' : undefined}
          onKeyDown={(e) => {
            if (props.disabled) return;
            const s = step();
            const delta = e.shiftKey ? s * 5 : s;
            if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
              e.preventDefault();
              commit(props.value + delta);
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
              e.preventDefault();
              commit(props.value - delta);
            } else if (e.key === 'PageUp') {
              e.preventDefault();
              commit(props.value + s * 5);
            } else if (e.key === 'PageDown') {
              e.preventDefault();
              commit(props.value - s * 5);
            } else if (e.key === 'Home') {
              e.preventDefault();
              commit(props.min);
            } else if (e.key === 'End') {
              e.preventDefault();
              commit(props.max);
            }
          }}
        >
          <Show when={useRolling()} fallback={<span>{formattedVal()}</span>}>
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
    if (!el || getMotionScaleFast() === 0) return;
    const node = el;
    void loadDevandUiLazy().then((du) => {
      if (!disposed && node.isConnected && getMotionScaleFast() > 0) {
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
  ariaLabelledBy?: string;
  class?: string;
  children: JSX.Element;
}

const LIQUID_VARIANTS = new Set<string>(['liquid-goo', 'anim.liquid-goo', 'danger-pop', 'anim.danger-pop']);
const INSTANT_KBD_VARIANTS = new Set<string>(['instant-kbd', 'anim.instant-kbd']);

export function DuModal(props: DuModalProps) {
  let dialogEl: HTMLDialogElement | undefined;
  let disposed = false;
  let syncSeq = 0;
  let closingInFlight = false;
  let pressedBackdrop = false;
  let lastOriginEl: HTMLElement | null = null;
  let returnFocusEl: HTMLElement | null = null;
  let focusRestoreRafId = 0;

  const restoreOriginOpacity = () => {
    if (lastOriginEl?.isConnected && lastOriginEl.style.opacity === '0') {
      lastOriginEl.style.opacity = '';
    }
  };

  const restoreFocusIfNeeded = (dlg: HTMLDialogElement) => {
    const target = returnFocusEl;
    returnFocusEl = null;
    if (!target?.isConnected) return;
    if (focusRestoreRafId) cancelAnimationFrame(focusRestoreRafId);
    focusRestoreRafId = requestAnimationFrame(() => {
      focusRestoreRafId = 0;
      if (disposed || dlg.open || !target.isConnected) return;
      const active = document.activeElement;
      const focusDropped = !active || active === document.body || dlg.contains(active);
      if (focusDropped && !target.hasAttribute('disabled')) {
        target.focus({ preventScroll: true });
      }
    });
  };

  const requestCloseAnimated = (dlg: HTMLDialogElement) => {
    if (!dlg.open || closingInFlight) return;
    if (dlg.dataset.trigger === 'keyboard' || INSTANT_KBD_VARIANTS.has(props.variant ?? '')) {
      dlg.close();
      return;
    }
    closingInFlight = true;
    void closeModalLazy(dlg)
      .then(() => {
        if (dlg.open && !dlg.hasAttribute('data-liquid-closing')) {
          dlg.close();
        }
      })
      .finally(() => {
        closingInFlight = false;
      });
  };

  onMount(() => {
    const dlg = dialogEl;
    if (!dlg) return;
    const ac = new AbortController();
    const { signal } = ac;

    // Require BOTH pointerdown & pointerup on the empty stage backdrop so text-selection drags never dismiss.
    dlg.addEventListener(
      'pointerdown',
      (e) => {
        pressedBackdrop = e.target === dlg;
      },
      { signal }
    );
    dlg.addEventListener(
      'pointerup',
      (e) => {
        const shouldDismiss = pressedBackdrop && e.target === dlg;
        pressedBackdrop = false;
        if (shouldDismiss && dlg.open) {
          requestCloseAnimated(dlg);
        }
      },
      { signal }
    );

    // Prevent backdrop wheel/touch gestures from scrolling underlying containers without mutating body overflow.
    const blockBackdropScroll = (e: Event) => {
      if (e.target === dlg) e.preventDefault();
    };
    dlg.addEventListener('wheel', blockBackdropScroll, { passive: false, signal });
    dlg.addEventListener('touchmove', blockBackdropScroll, { passive: false, signal });

    onCleanup(() => {
      disposed = true;
      syncSeq++;
      if (focusRestoreRafId) cancelAnimationFrame(focusRestoreRafId);
      ac.abort();
      restoreOriginOpacity();
      if (dlg.open) dlg.close();
    });
  });

  createEffect(() => {
    const isOpen = props.open;
    const dlg = dialogEl;
    if (!dlg) return;
    const seq = ++syncSeq;

    if (isOpen) {
      if (dlg.open && !dlg.hasAttribute('data-closing') && !dlg.hasAttribute('data-liquid-closing')) {
        return;
      }
      closingInFlight = false;
      const variant = props.variant ?? 'liquid-goo';
      const originEl = props.originEl?.isConnected ? props.originEl : null;
      lastOriginEl = originEl;
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      returnFocusEl = originEl ?? (active && !dlg.contains(active) ? active : null);

      if (INSTANT_KBD_VARIANTS.has(variant)) {
        dlg.removeAttribute('data-closing');
        dlg.dataset.trigger = 'keyboard';
        dlg.dataset.modalAnim = 'instant-kbd';
        if (!dlg.open) dlg.showModal();
        return;
      }

      delete dlg.dataset.trigger;
      if (LIQUID_VARIANTS.has(variant)) {
        ensureLiquidGooFilterDom();
      }

      void openModalLazy(dlg, { variant, originEl }).then(() => {
        if ((disposed || seq !== syncSeq) && dlg.open) {
          restoreOriginOpacity();
          dlg.close();
        }
      });
    } else if (dlg.open) {
      requestCloseAnimated(dlg);
    }
  });

  const sizeClass = () => {
    if (props.size === 'mini') return 'd2-modal--mini';
    if (props.size === 'slim') return 'd2-modal--slim';
    if (props.size === 'increased') return 'd2-modal--increased';
    return '';
  };

  const isSheet = () => props.variant === 'sheet-slide' || props.variant === 'anim.sheet-slide';
  const isInstantKbd = () => INSTANT_KBD_VARIANTS.has(props.variant ?? '');

  return (
    <dialog
      ref={dialogEl}
      class={`du-dialog du-dialog--stage d2-universal-dialog ${isSheet() ? 'd2-dialog--sheet' : ''} ${
        props.class ?? ''
      }`}
      data-trigger={isInstantKbd() ? 'keyboard' : undefined}
      aria-labelledby={props.ariaLabelledBy}
      aria-label={
        props.ariaLabelledBy ? undefined : (props.ariaLabel ?? props.title ?? tr('Dialog', 'Diálogo'))
      }
      {...({ closedby: 'any' } as Record<string, string>)}
      onCancel={(e) => {
        const dlg = e.currentTarget;
        if (!dlg.open) return;
        e.preventDefault();
        requestCloseAnimated(dlg);
      }}
      onClose={(e) => {
        const dlg = e.currentTarget;
        closingInFlight = false;
        pressedBackdrop = false;
        dlg.removeAttribute('data-closing');
        dlg.returnValue = '';
        restoreOriginOpacity();
        restoreFocusIfNeeded(dlg);
        props.onClose();
      }}
    >
      <div class="modal-window-container">
        <div
          class={`modal-window d2-modal-surface ${sizeClass()}`}
          style={{ 'overscroll-behavior': 'contain' }}
        >
          {props.children}
        </div>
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
    <div role="status" aria-live="polite" class={`simple-container align-center gap-12 ${props.class ?? ''}`}>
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

/* ---------- 12. Split Button 1:1 (btn.split + popover="auto" + viewport clamp + lazy focusgroup) ---------- */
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
  let clampRafId = 0;

  const positionMenu = () => {
    if (!toggleEl || !menuEl || disposed) return;
    const toggleNode = toggleEl;
    const menuNode = menuEl;
    clampPopoverToViewport(toggleNode, menuNode, { align: 'end', gap: 6, pad: 8 });
    if (clampRafId) cancelAnimationFrame(clampRafId);
    clampRafId = requestAnimationFrame(() => {
      clampRafId = 0;
      if (!disposed && expanded() && toggleNode.isConnected && menuNode.isConnected) {
        clampPopoverToViewport(toggleNode, menuNode, { align: 'end', gap: 6, pad: 8 });
      }
    });
    if (!focusWired) {
      focusWired = true;
      void loadDevandUiLazy().then((du) => {
        if (!disposed && menuNode.isConnected) {
          stopFocusgroup = du.initFocusgroupMenuFallback(menuNode);
        }
      });
    }
  };

  onMount(() => {
    if (!menuEl) return;
    const ac = new AbortController();
    const { signal } = ac;
    const menuNode = menuEl;

    menuNode.addEventListener(
      'toggle',
      (e) => {
        const isOpen = (e as ToggleEvent).newState === 'open';
        setExpanded(isOpen);
        if (isOpen) {
          positionMenu();
        } else {
          resetPopoverClamp(menuNode);
        }
      },
      { signal }
    );

    window.addEventListener(
      'resize',
      () => {
        if (expanded()) positionMenu();
      },
      { passive: true, signal }
    );

    onCleanup(() => {
      disposed = true;
      if (clampRafId) cancelAnimationFrame(clampRafId);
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

  const closeFallback = () => {
    try {
      menuEl?.hidePopover();
    } catch {
      if (menuEl) {
        menuEl.style.display = 'none';
        resetPopoverClamp(menuEl);
      }
      setExpanded(false);
    }
  };

  const toggleMenuFallback = () => {
    if (supportsNativePopover || props.disabled || !menuEl || !toggleEl) return;
    const next = !expanded();
    setExpanded(next);
    menuEl.style.display = next ? 'block' : 'none';
    if (next) positionMenu();
    else resetPopoverClamp(menuEl);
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
        <ChevronDown class="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <div ref={menuEl} id={menuId} popover="auto" class="btn-split__menu">
        <div
          role="menu"
          {...({ focusgroup: 'menu' } as Record<string, string>)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              closeFallback();
              toggleEl?.focus({ preventScroll: true });
            }
          }}
        >
          <For each={props.options}>
            {(opt) => (
              <button
                type="button"
                role="menuitem"
                class="btn-split__option"
                onClick={(e) => {
                  closeFallback();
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

/* ---------- 13. Icon-Swap Button 1:1 (btn.icon-swap — morph suave a check con ancho estable) ---------- */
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
  let btnEl: HTMLButtonElement | undefined;
  const [swapping, setSwapping] = createSignal(false);
  const [swapped, setSwapped] = createSignal(false);
  const [lockedMinWidth, setLockedMinWidth] = createSignal<string | undefined>(undefined);
  let t1: number | undefined;
  let t2: number | undefined;
  let t3: number | undefined;

  const clearTimers = () => {
    window.clearTimeout(t1);
    window.clearTimeout(t2);
    window.clearTimeout(t3);
  };

  onCleanup(clearTimers);

  const handleClick = () => {
    if (props.disabled) return;
    if (!swapped() && !swapping() && btnEl && !props.iconOnly && props.label) {
      const w = Math.ceil(btnEl.getBoundingClientRect().width);
      if (w > 0) setLockedMinWidth(`${w}px`);
    }
    void props.onClick();
    clearTimers();
    const scale = getMotionScaleFast();
    if (scale === 0) {
      setSwapped(true);
      setSwapping(false);
      t2 = window.setTimeout(() => {
        setSwapped(false);
        setLockedMinWidth(undefined);
      }, 1350);
      return;
    }
    const swapMs = Math.max(70, Math.round(115 * scale));
    setSwapping(true);
    t1 = window.setTimeout(() => {
      setSwapped(true);
      setSwapping(false);
      t2 = window.setTimeout(() => {
        setSwapping(true);
        t3 = window.setTimeout(() => {
          setSwapped(false);
          setSwapping(false);
          setLockedMinWidth(undefined);
        }, swapMs);
      }, 1350);
    }, swapMs);
  };

  return (
    <button
      ref={btnEl}
      type="button"
      disabled={props.disabled}
      onClick={handleClick}
      title={props.title}
      aria-label={props.ariaLabel ?? props.label ?? props.title}
      {...(props.interestFor ? ({ interestfor: props.interestFor } as Record<string, string>) : {})}
      style={lockedMinWidth() ? { 'min-inline-size': lockedMinWidth() } : undefined}
      class={`btn-icon-swap ${swapping() ? 'is-swapping' : ''} ${
        props.class ?? 'style-7 slim rounded surface-container anim-ripple'
      }`}
    >
      <span class="swap-icon inline-flex items-center justify-center">
        <Show when={swapped()} fallback={props.icon()}>
          <Check class="h-3.5 w-3.5" style={{ color: 'var(--md-sys-color-success)' }} aria-hidden="true" />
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

/* ---------- 14. Async Morph Button 1:1 (btn.async — zero-jump width lock + aria-busy + clean reset) ---------- */
export interface DuAsyncButtonProps {
  label: string;
  loadingLabel?: string;
  successLabel?: string;
  icon?: () => JSX.Element;
  onAction: () => Promise<boolean | undefined> | Promise<void> | boolean | void;
  disabled?: boolean;
  compact?: boolean;
  errorShake?: boolean;
  resetDelayMs?: number;
  title?: string;
  ariaLabel?: string;
  class?: string;
}

export function DuAsyncButton(props: DuAsyncButtonProps) {
  let btnEl: HTMLButtonElement | undefined;
  const [state, setState] = createSignal<'idle' | 'loading' | 'success'>('idle');
  const [lockedMinWidth, setLockedMinWidth] = createSignal<string | undefined>(undefined);
  let resetTimer: number | undefined;
  let measureRafId = 0;
  let actionSeq = 0;
  let disposed = false;

  const lockCurrentWidth = () => {
    if (!btnEl) return;
    const measured = Math.ceil(btnEl.getBoundingClientRect().width);
    if (measured <= 0) return;
    const prev = lockedMinWidth() ? Number.parseFloat(lockedMinWidth() ?? '0') : 0;
    if (measured > prev) setLockedMinWidth(`${measured}px`);
  };

  onCleanup(() => {
    disposed = true;
    actionSeq++;
    window.clearTimeout(resetTimer);
    if (measureRafId) cancelAnimationFrame(measureRafId);
  });

  const handleClick = async () => {
    if (state() === 'loading' || props.disabled) return;
    window.clearTimeout(resetTimer);
    if (measureRafId) cancelAnimationFrame(measureRafId);
    const seq = ++actionSeq;

    // Lock idle inline width before swapping into loading state to prevent horizontal jump.
    lockCurrentWidth();
    setState('loading');
    measureRafId = requestAnimationFrame(() => {
      measureRafId = 0;
      if (!disposed && seq === actionSeq && state() === 'loading') {
        lockCurrentWidth();
      }
    });

    try {
      const ok = await props.onAction();
      if (disposed || seq !== actionSeq) return;
      if (ok === false) {
        setState('idle');
        setLockedMinWidth(undefined);
        if (props.errorShake !== false) triggerErrorShake(btnEl);
        return;
      }
      setState('success');
      const delay = props.resetDelayMs ?? 1450;
      resetTimer = window.setTimeout(() => {
        if (disposed || seq !== actionSeq) return;
        setState('idle');
        setLockedMinWidth(undefined);
      }, delay);
    } catch {
      if (disposed || seq !== actionSeq) return;
      setState('idle');
      setLockedMinWidth(undefined);
      if (props.errorShake !== false) triggerErrorShake(btnEl);
    }
  };

  return (
    <button
      ref={btnEl}
      type="button"
      disabled={props.disabled || state() === 'loading'}
      data-state={state()}
      aria-busy={state() === 'loading' ? 'true' : 'false'}
      aria-live="polite"
      title={props.title}
      aria-label={props.ariaLabel}
      style={lockedMinWidth() ? { 'min-inline-size': lockedMinWidth() } : undefined}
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
        <Check class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{props.successLabel ?? tr('Done', 'Listo')}</span>
      </Show>
      <Show when={state() === 'idle'}>
        <Show when={props.icon}>{(renderIcon) => renderIcon()()}</Show>
        <span>{props.label}</span>
      </Show>
    </button>
  );
}

/* ---------- 15. Hold-to-Confirm Destructivo 1:1 (btn.hold-confirm — GPU scaleX + Space/Enter + release spring) ---------- */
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
  let fillEl: HTMLSpanElement | undefined;
  const [holding, setHolding] = createSignal(false);
  const [confirmed, setConfirmed] = createSignal(false);
  let holdTimer: number | undefined;
  let resetTimer: number | undefined;
  let fillAnim: Animation | null = null;
  let springAnim: Animation | null = null;
  let startAt = 0;
  let activeDuration = 850;
  let disposed = false;

  const cancelFillAnim = () => {
    fillAnim?.cancel();
    fillAnim = null;
  };

  const setFillScale = (val: number) => {
    if (!fillEl) return;
    fillEl.style.transform = `scaleX(${val})`;
  };

  const animateFillBack = (fromProgress: number) => {
    if (!fillEl) return;
    cancelFillAnim();
    const scale = getMotionScaleFast();
    if (scale === 0 || fromProgress <= 0.01 || typeof fillEl.animate !== 'function') {
      setFillScale(0);
      return;
    }
    fillAnim = fillEl.animate([{ transform: `scaleX(${fromProgress})` }, { transform: 'scaleX(0)' }], {
      duration: Math.max(110, Math.round(180 * scale)),
      easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
      fill: 'forwards',
    });
    fillAnim.onfinish = () => {
      if (!disposed && !holding() && !confirmed()) {
        setFillScale(0);
        cancelFillAnim();
      }
    };
  };

  const playHapticSpring = (kind: 'cancel' | 'confirm') => {
    const scale = getMotionScaleFast();
    if (!btnEl || scale === 0 || typeof btnEl.animate !== 'function') return;
    springAnim?.cancel();
    const frames =
      kind === 'confirm'
        ? [
            { transform: 'scale(0.96)' },
            { transform: 'scale(1.035)', offset: 0.42 },
            { transform: 'scale(1)' },
          ]
        : [
            { transform: 'scale(0.96)' },
            { transform: 'scale(1.024)', offset: 0.45 },
            { transform: 'scale(0.992)', offset: 0.76 },
            { transform: 'scale(1)' },
          ];
    springAnim = btnEl.animate(frames, {
      duration: Math.max(130, Math.round((kind === 'confirm' ? 220 : 240) * scale)),
      easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
    });
  };

  const stopHold = (withSpring = false) => {
    if (!holding() && holdTimer === undefined) return;
    window.clearTimeout(holdTimer);
    holdTimer = undefined;
    const progress = Math.max(0, Math.min(1, (performance.now() - startAt) / Math.max(1, activeDuration)));
    setHolding(false);
    animateFillBack(progress);
    if (withSpring && progress > 0.06) {
      playHapticSpring('cancel');
    }
  };

  const startHold = () => {
    if (props.disabled || confirmed() || holding()) return;
    window.clearTimeout(holdTimer);
    cancelFillAnim();
    setFillScale(0);

    const motionScale = getMotionScaleFast();
    const durationFactor = motionScale === 0 ? 1 : Math.max(0.5, motionScale);
    activeDuration = Math.max(250, Math.round((props.holdDurationMs ?? 850) * durationFactor));
    startAt = performance.now();
    setHolding(true);

    if (fillEl && typeof fillEl.animate === 'function') {
      fillAnim = fillEl.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
        duration: activeDuration,
        easing: 'linear',
        fill: 'forwards',
      });
    } else {
      setFillScale(1);
    }

    holdTimer = window.setTimeout(() => {
      holdTimer = undefined;
      if (disposed || !holding()) return;
      setHolding(false);
      setConfirmed(true);
      cancelFillAnim();
      setFillScale(1);
      playHapticSpring('confirm');
      props.onConfirm();
      resetTimer = window.setTimeout(() => {
        if (disposed) return;
        setConfirmed(false);
        animateFillBack(1);
      }, 1400);
    }, activeDuration);
  };

  onCleanup(() => {
    disposed = true;
    window.clearTimeout(holdTimer);
    window.clearTimeout(resetTimer);
    cancelFillAnim();
    springAnim?.cancel();
    springAnim = null;
  });

  return (
    <button
      ref={btnEl}
      type="button"
      disabled={props.disabled}
      aria-pressed={holding() || confirmed() ? 'true' : 'false'}
      aria-live="polite"
      title={props.title ?? tr('Hold to confirm', 'Mantén presionado para confirmar')}
      class={`btn-hold-confirm ${props.compact ? 'is-compact' : ''} ${holding() ? 'is-holding' : ''} ${
        confirmed() ? 'is-confirmed' : ''
      } ${props.class ?? ''}`}
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        startHold();
      }}
      onPointerUp={() => stopHold(true)}
      onPointerLeave={() => stopHold(true)}
      onPointerCancel={() => stopHold(false)}
      onBlur={() => stopHold(false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && holding()) {
          e.preventDefault();
          stopHold(true);
          return;
        }
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault();
          startHold();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' || e.key === 'Enter') stopHold(true);
      }}
    >
      <span
        ref={fillEl}
        class="btn-hold-confirm__fill"
        aria-hidden="true"
        style={{
          'clip-path': 'none',
          'transform-origin': 'left center',
          transform: 'scaleX(0)',
          'will-change': 'transform',
        }}
      />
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
  const [isOpen, setIsOpen] = createSignal(Boolean(props.open));

  createEffect(() => {
    if (props.open !== undefined) setIsOpen(props.open);
  });

  onMount(() => {
    if (!detailsEl || !props.name) return;
    const parent = detailsEl.parentElement ?? document;
    void loadDevandUiLazy().then((du) => {
      if (!disposed) {
        stopNameFallback = du.initDetailsNameFallback(parent);
      }
    });
  });

  onCleanup(() => {
    disposed = true;
    try {
      stopNameFallback?.();
    } catch {
      // ignore
    }
  });

  return (
    <details
      ref={detailsEl}
      name={props.name}
      data-open={isOpen() ? 'true' : 'false'}
      class={`pretty-details ${props.class ?? ''}`}
      open={props.open}
      onToggle={(e) => {
        const nextOpen = e.currentTarget.open;
        setIsOpen(nextOpen);
        props.onToggle?.(nextOpen);
      }}
    >
      <summary>
        <Show when={props.icon}>{(renderIcon) => renderIcon()()}</Show>
        <span class="min-w-0 flex-1 truncate">{props.summary}</span>
        <Show when={props.meta}>
          <span class="body-small outline-text shrink-0">{props.meta}</span>
        </Show>
        <Show when={props.badge !== undefined}>
          <span class="dc-badge dc-badge--xs tabular-nums" data-tone="neutral">
            {props.badge}
          </span>
        </Show>
        <ChevronDown class="pretty-details__chevron" aria-hidden="true" />
      </summary>
      <div class="pretty-details__panel">{props.children}</div>
    </details>
  );
}

/* ---------- 17. Context Menu 1:1 (popover="auto" + cursor anchor + viewport clamp + lazy focusgroup) ---------- */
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
  let clampRafId = 0;

  const closeMenu = () => {
    if (!menuEl) return;
    try {
      if (menuEl.matches(':popover-open')) menuEl.hidePopover();
    } catch {
      menuEl.style.display = 'none';
      resetPopoverClamp(menuEl);
    }
  };

  const clampContextToPoint = (x: number, y: number) => {
    if (!menuEl || disposed) return;
    const pad = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const mRect = menuEl.getBoundingClientRect();
    const mw = mRect.width || menuEl.offsetWidth || 216;
    const mh = mRect.height || menuEl.offsetHeight || 180;
    const clips =
      !SUPPORTS_ANCHOR_POS ||
      mRect.left < pad - 0.5 ||
      mRect.right > vw - pad + 0.5 ||
      mRect.top < pad - 0.5 ||
      mRect.bottom > vh - pad + 0.5;
    if (!clips) return;

    menuEl.style.position = 'fixed';
    menuEl.style.setProperty('position-area', 'none');
    menuEl.style.inset = 'auto';
    menuEl.style.margin = '0';
    const left = Math.max(pad, Math.min(vw - mw - pad, x));
    const top = Math.max(pad, Math.min(vh - mh - pad, y));
    menuEl.style.left = `${Math.round(left)}px`;
    menuEl.style.top = `${Math.round(top)}px`;
    menuEl.style.transformOrigin = `${top < y ? 'bottom' : 'top'} ${left < x ? 'right' : 'left'}`;
  };

  const openAt = (x: number, y: number) => {
    if (!menuEl) return;
    resetPopoverClamp(menuEl);
    if (!focusWired) {
      focusWired = true;
      const node = menuEl;
      void loadDevandUiLazy().then((du) => {
        if (!disposed && node.isConnected) {
          stopFocus = du.initFocusgroupMenuFallback(node);
        }
      });
    }
    if (SUPPORTS_ANCHOR_POS && anchorEl) {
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
      clampContextToPoint(x, y);
    }

    if (clampRafId) cancelAnimationFrame(clampRafId);
    clampRafId = requestAnimationFrame(() => {
      clampRafId = 0;
      clampContextToPoint(x, y);
    });

    menuEl
      .querySelector<HTMLElement>('.du-context-menu__item:not(:disabled)')
      ?.focus({ preventScroll: true });
  };

  onMount(() => {
    if (!menuEl) return;
    const ac = new AbortController();
    menuEl.addEventListener(
      'toggle',
      (e) => {
        if ((e as ToggleEvent).newState !== 'open') {
          resetPopoverClamp(menuEl);
        }
      },
      { signal: ac.signal }
    );
    props.onReady?.({ openAt, close: closeMenu });
    onCleanup(() => {
      disposed = true;
      if (clampRafId) cancelAnimationFrame(clampRafId);
      ac.abort();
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
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              closeMenu();
            }
          }}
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

/* ---------- 18. Kinetic Chess-Tile Wave Loader (DuChessLoader — GPU transform+opacity, 19 themes) ---------- */
export interface DuChessLoaderProps {
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  inline?: boolean;
  class?: string;
}

const CHESS_LOADER_CELLS = [
  { parity: 'a', diag: 0 },
  { parity: 'b', diag: 1 },
  { parity: 'a', diag: 2 },
  { parity: 'b', diag: 1 },
  { parity: 'a', diag: 2 },
  { parity: 'b', diag: 3 },
  { parity: 'a', diag: 2 },
  { parity: 'b', diag: 3 },
  { parity: 'a', diag: 4 },
] as const;

export function DuChessLoader(props: DuChessLoaderProps) {
  const size = () => props.size ?? 'md';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={props.label ? undefined : tr('Loading…', 'Cargando…')}
      class={`du-chess-loader du-chess-loader--${size()} ${
        props.inline ? 'du-chess-loader--inline' : ''
      } ${props.class ?? ''}`}
    >
      <div class="du-chess-loader__grid" aria-hidden="true">
        <For each={CHESS_LOADER_CELLS}>
          {(cell) => (
            <span
              class={`du-chess-loader__sq du-chess-loader__sq--${cell.parity} du-chess-loader__d${cell.diag}`}
            />
          )}
        </For>
      </div>
      <Show when={props.label}>{(text) => <span class="du-chess-loader__label">{text()}</span>}</Show>
    </div>
  );
}

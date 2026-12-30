import type { ModalAnimationVariant } from 'devand-ui';
import { Check, ChevronDown } from 'lucide-solid';
import {
  createEffect,
  createSignal,
  createUniqueId,
  For,
  type JSX,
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

function getMotionScaleFast(): number {
  if (typeof document === 'undefined') return 1;
  const raw = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--motion-scale')
  );
  return Number.isFinite(raw) && raw > 0 ? raw : 1;
}

export {
  DuPrettyTabs,
  type DuPrettyTabsProps,
  DuTooltip,
  type DuTooltipProps,
  type PrettyTabOption,
} from './DuShellPrimitives';

/* ---------- 2. PrettyChoice (comp.pretty-choice — spring-padding + roving focus) ---------- */
export interface PrettyChoiceOption<T extends string = string> {
  id: T;
  label: string;
  desc?: string;
  accent?: string;
}

export interface DuPrettyChoiceProps<T extends string = string> {
  options: readonly PrettyChoiceOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  class?: string;
}

export function DuPrettyChoice<T extends string = string>(props: DuPrettyChoiceProps<T>) {
  let groupEl: HTMLFieldSetElement | undefined;

  const handleChoiceKeyDown = (e: KeyboardEvent, idx: number) => {
    const opts = props.options;
    if (!opts.length) return;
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
      class={`pretty-choice-group ${props.class ?? ''}`}
      style={{ border: 'none', margin: 0 }}
    >
      <For each={props.options}>
        {(opt, idx) => {
          const selected = () => props.value === opt.id;
          return (
            <button
              type="button"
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
              <span>{opt.label}</span>
              <Show when={opt.desc}>
                <span class="body-small outline-text">{opt.desc}</span>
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

  return <span ref={el} class={`rolling-number ${props.class ?? ''}`} />;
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

/* ---------- 5. TiltCard (anim.hover-tilt-glare — lazy tilt wiring on first pointer hover) ---------- */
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

  const ensureTilt = () => {
    if (wired || disposed || !el) return;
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
    <label class={`du-switch ${props.class ?? ''}`}>
      <input
        ref={inputEl}
        type="checkbox"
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

/* ---------- 7. Magnetic Snap Slider (comp.magnetic-slider) ---------- */
export interface DuMagneticSliderProps {
  label?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  valueText?: string;
  onChange: (value: number) => void;
  class?: string;
  accentColor?: string;
}

export function DuMagneticSlider(props: DuMagneticSliderProps) {
  let trackEl: HTMLDivElement | undefined;
  let activeAc: AbortController | null = null;

  onCleanup(() => {
    activeAc?.abort();
    activeAc = null;
  });

  const pct = () => {
    const span = Math.max(1, props.max - props.min);
    return Math.max(0, Math.min(100, ((props.value - props.min) / span) * 100));
  };

  const commitFromPct = (rawPct: number) => {
    const clampedPct = Math.max(0, Math.min(100, rawPct));
    const step = props.step ?? 1;
    const raw = props.min + (clampedPct / 100) * (props.max - props.min);
    const stepped = Math.round(raw / step) * step;
    const bounded = Math.max(props.min, Math.min(props.max, stepped));
    props.onChange(bounded);
  };

  const handlePointer = (e: PointerEvent) => {
    if (!trackEl) return;
    const rect = trackEl.getBoundingClientRect();
    commitFromPct(((e.clientX - rect.left) / Math.max(1, rect.width)) * 100);
  };

  const onPointerDown = (e: PointerEvent) => {
    activeAc?.abort();
    handlePointer(e);
    const ac = new AbortController();
    activeAc = ac;
    const stop = () => {
      ac.abort();
      if (activeAc === ac) activeAc = null;
    };
    window.addEventListener('pointermove', handlePointer, { signal: ac.signal });
    window.addEventListener('pointerup', stop, { signal: ac.signal });
    window.addEventListener('pointercancel', stop, { signal: ac.signal });
  };

  return (
    <div
      class={`du-slider ${props.class ?? ''}`}
      style={{
        '--slider-pct': `${pct().toFixed(2)}%`,
        'max-inline-size': '100%',
      }}
    >
      <Show when={props.label || props.valueText}>
        <div class="du-slider__header">
          <span class="on-surface-variant-text">{props.label}</span>
          <strong class="tabular-nums" style={props.accentColor ? { color: props.accentColor } : undefined}>
            {props.valueText ?? `${props.value}${props.unit ? ` ${props.unit}` : ''}`}
          </strong>
        </div>
      </Show>
      <div
        ref={trackEl}
        role="slider"
        tabIndex={0}
        aria-label={props.label ?? tr('Slider', 'Deslizador')}
        aria-valuemin={props.min}
        aria-valuemax={props.max}
        aria-valuenow={props.value}
        class="du-slider__track-wrap"
        onPointerDown={onPointerDown}
        onKeyDown={(e) => {
          const s = props.step ?? 1;
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            props.onChange(Math.min(props.max, props.value + s));
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            props.onChange(Math.max(props.min, props.value - s));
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

/* ---------- 8. FlowGroup (anim.flow-in-blur stagger on mount, lazy loaded) ---------- */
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

/* ---------- 9. Modal Top-Layer 1:1 (dynamically imports devand-ui modal helpers on first open) ---------- */
export interface DuModalProps {
  open: boolean;
  onClose: () => void;
  originEl?: HTMLElement | null;
  variant?: ModalAnimationVariant;
  size?: 'mini' | 'slim' | 'default' | 'increased';
  title?: string;
  ariaLabel?: string;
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

  return (
    <dialog
      ref={dialogEl}
      class="du-dialog du-dialog--stage d2-universal-dialog"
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

/* ---------- 10. Matrix AI Loader (du-matrix-loader + du-ai-thinking) ---------- */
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

/* ---------- 11. Split Button 1:1 (btn.split + popover="auto" + lazy focusgroup) ---------- */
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

  const toggleMenu = () => {
    if (!menuEl || !toggleEl) return;
    try {
      if (menuEl.matches(':popover-open')) {
        menuEl.hidePopover();
      } else {
        menuEl.showPopover();
        positionMenu();
      }
    } catch {
      const next = !expanded();
      setExpanded(next);
      menuEl.style.display = next ? 'block' : 'none';
      if (next) positionMenu();
    }
  };

  return (
    <div ref={rootEl} class={`btn-split ${props.compact ? 'is-compact' : ''} ${props.class ?? ''}`}>
      <button
        type="button"
        class="btn-split__main anim-ripple"
        onClick={(e) => props.onPrimaryClick(e.currentTarget)}
      >
        <Show when={props.icon}>{(renderIcon) => renderIcon()()}</Show>
        <span>{props.label}</span>
      </button>
      <button
        ref={toggleEl}
        type="button"
        class="btn-split__toggle"
        aria-haspopup="menu"
        aria-expanded={expanded() ? 'true' : 'false'}
        aria-label={props.ariaMenuLabel ?? `${tr('More options for', 'Más opciones para')} ${props.label}`}
        onPointerEnter={() => void loadDevandUiLazy()}
        onClick={toggleMenu}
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

/* ---------- 12. Icon-Swap Button 1:1 (btn.icon-swap — morph suave a check) ---------- */
export interface DuIconSwapButtonProps {
  label?: string;
  swappedLabel?: string;
  icon: () => JSX.Element;
  onClick: () => void | Promise<void>;
  class?: string;
  title?: string;
  ariaLabel?: string;
  iconOnly?: boolean;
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
      onClick={handleClick}
      title={props.title}
      aria-label={props.ariaLabel ?? props.label ?? props.title}
      {...(props.interestFor ? ({ interestfor: props.interestFor } as Record<string, string>) : {})}
      class={`btn-icon-swap ${swapping() ? 'is-swapping' : ''} ${props.class ?? 'style-7 slim rounded surface-container anim-ripple'}`}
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

/* ---------- 13. Async Morph Button 1:1 (btn.async — idle -> loading -> success) ---------- */
export interface DuAsyncButtonProps {
  label: string;
  loadingLabel?: string;
  successLabel?: string;
  icon?: () => JSX.Element;
  onAction: () => Promise<boolean | undefined> | Promise<void>;
  disabled?: boolean;
  class?: string;
}

export function DuAsyncButton(props: DuAsyncButtonProps) {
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
        return;
      }
      setState('success');
      resetTimer = window.setTimeout(() => {
        setState('idle');
      }, 1450);
    } catch {
      setState('idle');
    }
  };

  return (
    <button
      type="button"
      disabled={props.disabled || state() === 'loading'}
      data-state={state()}
      onClick={() => void handleClick()}
      class={`btn-async ${props.class ?? 'style-7 slim rounded primary-container on-primary-container-text variant-bright anim-ripple'}`}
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

/* ---------- 14. Hold-to-Confirm Destructivo 1:1 (btn.hold-confirm) ---------- */
export interface DuHoldConfirmButtonProps {
  label: string;
  confirmedLabel?: string;
  icon?: () => JSX.Element;
  holdDurationMs?: number;
  onConfirm: () => void;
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
    if (confirmed() || rafId) return;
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
      title={props.title ?? tr('Hold to confirm', 'Mantén presionado para confirmar')}
      class={`btn-hold-confirm ${holding() ? 'is-holding' : ''} ${confirmed() ? 'is-confirmed' : ''} ${props.class ?? ''}`}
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

/* ---------- 16. PrettyDetails (comp.pretty-details) ---------- */
export interface DuPrettyDetailsProps {
  summary: JSX.Element;
  open?: boolean;
  class?: string;
  children: JSX.Element;
}

export function DuPrettyDetails(props: DuPrettyDetailsProps) {
  return (
    <details class={`pretty-details ${props.class ?? ''}`} open={props.open}>
      <summary>
        <span>{props.summary}</span>
        <span class="pretty-details__chevron" aria-hidden="true">
          ▾
        </span>
      </summary>
      <div class="pretty-details__panel">{props.children}</div>
    </details>
  );
}

/* ---------- 17. Context Menu 1:1 (popover="auto" + cursor anchor + lazy focusgroup) ---------- */
export interface DuContextMenuItem {
  id: string;
  label: string;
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
                  <span>{item.label}</span>
                </button>
              </>
            )}
          </For>
        </div>
      </div>
    </>
  );
}

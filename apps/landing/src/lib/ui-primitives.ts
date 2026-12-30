import type { ColorScheme, ResolvedScheme, ThemeId } from 'devand-ui';

export interface ThemeMeta {
  readonly id: ThemeId;
  readonly label: string;
  readonly swatch: string;
  readonly order: number;
  readonly lightBg: string;
  readonly darkBg: string;
}

const RAW_THEMES: readonly (readonly [ThemeId, string, string, string, string])[] = [
  ['graphite', 'Graphite', '#b5b5b5', '#fcf8f8', '#141313'],
  ['obsidian', 'Obsidian', '#000000', '#fbf9fc', '#000000'],
  ['crimson', 'Crimson', '#db3331', '#fff8f7', '#1e0f0e'],
  ['amber', 'Amber', '#f7830f', '#fff8f5', '#1b110a'],
  ['mint', 'Mint', '#00f46b', '#f1fded', '#0c160d'],
  ['cobalt', 'Cobalt', '#005eeb', '#faf8ff', '#10131c'],
  ['indigo', 'Indigo', '#344df6', '#fbf8ff', '#12131c'],
  ['violet', 'Violet', '#6e00f1', '#fef7ff', '#15121d'],
  ['orchid', 'Orchid', '#c400e8', '#fff7fa', '#1a101b'],
  ['blush', 'Blush', '#D97CB9', '#FFF9FB', '#1D171C'],
  ['slate', 'Slate', '#000000', '#fbf9fc', '#131316'],
  ['emerald', 'Emerald', '#4bd97b', '#f4fcf0', '#0e150f'],
  ['tangerine', 'Tangerine', '#F47700', '#FFF9F0', '#1A1A1A'],
  ['glacier', 'Glacier', '#00aef5', '#f6faff', '#0f1418'],
  ['sapphire', 'Sapphire', '#005eeb', '#faf8ff', '#10131c'],
  ['aurora', 'Aurora', '#004f58', '#f8fcff', '#01121a'],
  ['mocha', 'Mocha', '#A7856B', '#FAF5F0', '#211A15'],
  ['clover', 'Clover', '#00D434', '#F0FAF5', '#0A120D'],
  ['forest', 'Forest', '#002605', '#f9faf3', '#111410'],
];

/**
 * Compact 19-theme metadata matching vendor/devand-ui/src/css/02-themes-19.css.
 * Replaces eager import of devand-ui's 84 KB JS token map on initial load.
 */
export const ORDERED_THEMES: readonly ThemeMeta[] = RAW_THEMES.map(
  ([id, label, swatch, lightBg, darkBg], idx) => ({
    id,
    label,
    swatch,
    order: idx + 1,
    lightBg,
    darkBg,
  })
);

const THEME_BY_ID = new Map<ThemeId, ThemeMeta>(ORDERED_THEMES.map((t) => [t.id, t]));
const VALID_SCHEMES = new Set<ColorScheme>(['light', 'dark', 'system']);

type LandingIconName = 'check_circle' | 'error' | 'info' | 'close';

const LANDING_ICONS: Record<LandingIconName, string> = {
  check_circle: '<circle class="du-fill" cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 4.8-5"/>',
  error: '<circle class="du-fill" cx="12" cy="12" r="9"/><path d="M12 8v4.5M12 16h.01"/>',
  info: '<circle class="du-fill" cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
};

export function renderLandingIcon(
  name: LandingIconName,
  opts: { size?: number; filled?: boolean; className?: string } = {}
): string {
  const { size, filled = false, className = '' } = opts;
  const classes = ['du-icon'];
  if (filled) classes.push('filled');
  if (className) classes.push(className);
  const styleAttr = size ? ` style="--md-icon-size:${size}px"` : '';
  return `<svg class="${classes.join(' ')}" viewBox="0 0 24 24" aria-hidden="true"${styleAttr}>${LANDING_ICONS[name]}</svg>`;
}

function isReducedMotion(): boolean {
  return (
    document.documentElement.dataset.reducedMotion === 'true' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function getMotionScale(): number {
  if (isReducedMotion()) return 0;
  const raw = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--motion-scale')
  );
  return Number.isFinite(raw) && raw > 0 ? raw : 1;
}

export function runViewTransition(updateFn: () => void): void {
  if (isReducedMotion() || typeof document.startViewTransition !== 'function') {
    updateFn();
    return;
  }
  const vt = document.startViewTransition(updateFn);
  vt.ready?.catch(() => {});
  vt.updateCallbackDone?.catch(() => {});
  vt.finished?.catch(() => {});
}

export interface LandingThemeController {
  getTheme(): ThemeId;
  getScheme(): ColorScheme;
  getResolvedScheme(): ResolvedScheme;
  setTheme(theme: ThemeId, opts?: { transition?: boolean; persist?: boolean }): void;
  setScheme(scheme: ColorScheme, opts?: { transition?: boolean; persist?: boolean }): void;
  setBoth(theme: ThemeId, scheme: ColorScheme, opts?: { transition?: boolean; persist?: boolean }): void;
  cleanup(): void;
}

interface ThemeChangeEvent {
  theme: ThemeId;
  scheme: ColorScheme;
  resolvedScheme: ResolvedScheme;
}

export function initLandingTheme(options: {
  storageKey: string;
  defaultTheme: ThemeId;
  defaultScheme: ColorScheme;
  onChange?: (next: ThemeChangeEvent) => void;
}): LandingThemeController {
  const { storageKey, defaultTheme, defaultScheme, onChange } = options;
  const root = document.documentElement;
  const media =
    typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const controller = new AbortController();
  const { signal } = controller;

  function readStored(): { theme: ThemeId; scheme: ColorScheme } {
    let theme: ThemeId = defaultTheme;
    let scheme: ColorScheme = defaultScheme;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        if (raw.startsWith('{')) {
          const parsed = JSON.parse(raw) as { theme?: string; scheme?: string } | null;
          if (parsed?.theme && THEME_BY_ID.has(parsed.theme as ThemeId)) {
            theme = parsed.theme as ThemeId;
          }
          if (parsed?.scheme && VALID_SCHEMES.has(parsed.scheme as ColorScheme)) {
            scheme = parsed.scheme as ColorScheme;
          }
        } else if (THEME_BY_ID.has(raw as ThemeId)) {
          theme = raw as ThemeId;
        }
      }
    } catch {
      // Ignore private browsing / sandbox storage errors
    }
    return { theme, scheme };
  }

  let current = readStored();

  const getResolvedScheme = (): ResolvedScheme => {
    if (current.scheme === 'light' || current.scheme === 'dark') return current.scheme;
    return media?.matches ? 'dark' : 'light';
  };

  const syncMeta = (): void => {
    const resolved = getResolvedScheme();
    const def = THEME_BY_ID.get(current.theme) ?? ORDERED_THEMES[1];

    let csMeta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    if (!csMeta) {
      csMeta = document.createElement('meta');
      csMeta.name = 'color-scheme';
      document.head.appendChild(csMeta);
    }
    csMeta.content = current.scheme === 'system' ? 'light dark' : current.scheme;

    const themeColorMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]:not([media])');
    if (themeColorMeta) {
      themeColorMeta.content = resolved === 'light' ? def.lightBg : def.darkBg;
    }
  };

  const applyDOM = (): void => {
    root.dataset.theme = current.theme;
    root.dataset.scheme = current.scheme;
    root.dataset.resolvedScheme = getResolvedScheme();
    syncMeta();
  };

  const emitChange = (): void => {
    onChange?.({
      theme: current.theme,
      scheme: current.scheme,
      resolvedScheme: getResolvedScheme(),
    });
  };

  applyDOM();

  const update = (
    next: { theme?: ThemeId; scheme?: ColorScheme },
    opts: { transition?: boolean; persist?: boolean } = {}
  ): void => {
    const { transition = false, persist = true } = opts;
    const nextTheme = next.theme && THEME_BY_ID.has(next.theme) ? next.theme : current.theme;
    const nextScheme = next.scheme && VALID_SCHEMES.has(next.scheme) ? next.scheme : current.scheme;
    if (nextTheme === current.theme && nextScheme === current.scheme) return;

    const commit = () => {
      current = { theme: nextTheme, scheme: nextScheme };
      applyDOM();
      if (persist) {
        try {
          window.localStorage.setItem(storageKey, JSON.stringify(current));
        } catch {
          // Ignore storage quota / privacy errors
        }
      }
      emitChange();
    };

    if (transition) runViewTransition(commit);
    else commit();
  };

  media?.addEventListener(
    'change',
    () => {
      if (current.scheme === 'system') {
        applyDOM();
        emitChange();
      }
    },
    { signal }
  );

  window.addEventListener(
    'storage',
    (event) => {
      if (event.key !== storageKey) return;
      update(readStored(), { persist: false });
    },
    { signal }
  );

  return {
    getTheme: () => current.theme,
    getScheme: () => current.scheme,
    getResolvedScheme,
    setTheme: (theme, opts) => update({ theme }, opts),
    setScheme: (scheme, opts) => update({ scheme }, opts),
    setBoth: (theme, scheme, opts) => update({ theme, scheme }, opts),
    cleanup: () => controller.abort(),
  };
}

export function initPrettyChoice(
  rootEl: HTMLElement | null,
  opts: { onChange?: (value: string, el: HTMLButtonElement) => void } = {}
): () => void {
  if (!rootEl) return () => {};
  const choices = Array.from(rootEl.querySelectorAll<HTMLButtonElement>('.pretty-choice'));
  if (!choices.length) return () => {};

  const controller = new AbortController();
  const { signal } = controller;

  const activate = (target: HTMLButtonElement): void => {
    choices.forEach((btn) => {
      const selected = btn === target;
      btn.classList.toggle('is-selected', selected);
      btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
      btn.tabIndex = selected ? 0 : -1;
    });
    const value = target.dataset.value ?? '';
    opts.onChange?.(value, target);
  };

  choices.forEach((btn, idx) => {
    const isInitial = btn.classList.contains('is-selected') || btn.getAttribute('aria-pressed') === 'true';
    btn.tabIndex = isInitial ? 0 : -1;
    btn.addEventListener('click', () => activate(btn), { signal });
    btn.addEventListener(
      'keydown',
      (event) => {
        let nextIdx = -1;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') nextIdx = (idx + 1) % choices.length;
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
          nextIdx = (idx - 1 + choices.length) % choices.length;
        }
        if (nextIdx >= 0) {
          event.preventDefault();
          choices[nextIdx]?.focus();
          activate(choices[nextIdx]);
        }
      },
      { signal }
    );
  });

  if (!choices.some((b) => b.tabIndex === 0)) {
    choices[0].tabIndex = 0;
  }

  return () => controller.abort();
}

export function positionPopoverFallback(
  triggerEl: HTMLElement,
  popoverEl: HTMLElement,
  opts: { align?: 'start' | 'end'; gap?: number } = {}
): void {
  if (CSS.supports('position-area: block-end')) return;
  const { align = 'start', gap = 6 } = opts;
  const tr = triggerEl.getBoundingClientRect();
  const pr = popoverEl.getBoundingClientRect();
  const pw = pr.width || popoverEl.offsetWidth || 220;
  const ph = pr.height || popoverEl.offsetHeight || 160;

  let top = tr.bottom + gap;
  if (top + ph > window.innerHeight - 8 && tr.top - ph - gap >= 8) {
    top = tr.top - ph - gap;
  }
  let left = align === 'end' ? tr.right - pw : tr.left;
  left = Math.max(8, Math.min(window.innerWidth - pw - 8, left));

  popoverEl.style.left = `${left}px`;
  popoverEl.style.top = `${top}px`;
}

export interface ToastHost {
  show(opts: { message: string; variant?: 'info' | 'success' | 'error'; duration?: number }): void;
}

const TOAST_ICONS: Record<'info' | 'success' | 'error', LandingIconName> = {
  info: 'info',
  success: 'check_circle',
  error: 'error',
};

export function createToastHost(opts: { maxToasts?: number } = {}): ToastHost {
  const maxToasts = opts.maxToasts ?? 3;
  let layer = document.getElementById('du-toast-layer');
  let stack = document.getElementById('du-toast-stack');
  let announcer = document.getElementById('du-toast-announcer');

  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'du-toast-layer';
    layer.className = 'dut-layer';
    layer.setAttribute('popover', 'manual');
    layer.setAttribute('role', 'region');
    layer.setAttribute('aria-label', 'Notifications');
    stack = document.createElement('div');
    stack.id = 'du-toast-stack';
    stack.className = 'dut-stack';
    layer.appendChild(stack);
    document.body.appendChild(layer);
  }

  if (!announcer) {
    announcer = document.createElement('div');
    announcer.id = 'du-toast-announcer';
    announcer.className = 'sr-only';
    announcer.setAttribute('role', 'status');
    announcer.setAttribute('aria-live', 'polite');
    announcer.setAttribute('aria-atomic', 'true');
    document.body.appendChild(announcer);
  }

  const stackEl = stack!;
  const layerEl = layer;
  const announcerEl = announcer;
  const queued: Array<{ message: string; variant: 'info' | 'success' | 'error'; duration: number }> = [];

  const hasOpenModal = (): boolean => Boolean(document.querySelector('dialog:modal'));

  const syncPopover = (): void => {
    const count = stackEl.children.length;
    try {
      if (count > 0 && !layerEl.matches(':popover-open')) layerEl.showPopover();
      else if (count === 0 && layerEl.matches(':popover-open')) layerEl.hidePopover();
    } catch {
      // Popover API fallback
    }
  };

  document.addEventListener(
    'close',
    (event) => {
      if (event.target instanceof HTMLDialogElement && queued.length && !hasOpenModal()) {
        for (const item of queued.splice(0, queued.length)) {
          show(item);
        }
      }
    },
    { capture: true }
  );

  function show(showOpts: {
    message: string;
    variant?: 'info' | 'success' | 'error';
    duration?: number;
  }): void {
    const variant = showOpts.variant ?? 'info';
    const duration = showOpts.duration ?? 2200;
    const message = showOpts.message;

    if (hasOpenModal()) {
      queued.push({ message, variant, duration });
      return;
    }

    while (stackEl.children.length >= maxToasts) {
      stackEl.firstElementChild?.remove();
    }

    const toast = document.createElement('div');
    toast.className = 'dut-toast';
    toast.innerHTML = `
      <div class="dut-shell dut-variant-${variant}">
        <div class="dut-body">
          <div class="dut-content">
            ${renderLandingIcon(TOAST_ICONS[variant], { size: 18, filled: true, className: 'dut-icon' })}
            <span class="dut-message"></span>
          </div>
          <button class="dut-close" type="button" aria-label="Close notification">
            ${renderLandingIcon('close', { size: 16 })}
          </button>
        </div>
      </div>
    `;
    const msgEl = toast.querySelector('.dut-message');
    if (msgEl) msgEl.textContent = message;

    stackEl.appendChild(toast);
    syncPopover();

    const nav = navigator as Navigator & { ariaNotify?: (text: string) => void };
    if (typeof nav.ariaNotify === 'function') {
      nav.ariaNotify(message);
    } else {
      announcerEl.textContent = '';
      requestAnimationFrame(() => {
        announcerEl.textContent = message;
      });
    }

    const scale = getMotionScale();
    if (scale > 0) {
      toast.animate(
        [
          { opacity: 0, transform: 'translateY(14px) scale(0.92)', filter: 'blur(6px)' },
          { opacity: 1, transform: 'translateY(0) scale(1)', filter: 'blur(0px)' },
        ],
        { duration: 260 * scale, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }
      );
    }

    let timer: number | null = null;
    const dismiss = (): void => {
      if (!toast.isConnected) return;
      if (timer !== null) window.clearTimeout(timer);
      const s = getMotionScale();
      if (s === 0) {
        toast.remove();
        syncPopover();
        return;
      }
      const exit = toast.animate(
        [
          { opacity: 1, transform: 'translateY(0) scale(1)' },
          { opacity: 0, transform: 'translateY(10px) scale(0.95)' },
        ],
        { duration: 170 * s, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' }
      );
      exit.finished
        .catch(() => {})
        .finally(() => {
          toast.remove();
          syncPopover();
        });
    };

    toast.querySelector('.dut-close')?.addEventListener('click', dismiss);
    timer = window.setTimeout(dismiss, duration * Math.max(1, scale || 1));
  }

  return { show };
}

import type { ColorScheme, ResolvedScheme, ThemeId } from 'devand-ui';

export interface ThemeMeta {
  readonly id: ThemeId;
  readonly label: string;
  readonly swatch: string;
  readonly swatchPair: string;
  readonly lightBg: string;
  readonly darkBg: string;
}

const RAW_THEMES: readonly (readonly [ThemeId, string, string, string, string, string])[] = [
  ['graphite', 'Graphite', '#b5b5b5', '#141313', '#fcf8f8', '#141313'],
  ['obsidian', 'Obsidian', '#18181b', '#f4f4f5', '#fbf9fc', '#000000'],
  ['crimson', 'Crimson', '#db3331', '#fff8f7', '#fff8f7', '#1e0f0e'],
  ['amber', 'Amber', '#f7830f', '#1b110a', '#fff8f5', '#1b110a'],
  ['mint', 'Mint', '#00f46b', '#0c160d', '#f1fded', '#0c160d'],
  ['cobalt', 'Cobalt', '#005eeb', '#faf8ff', '#faf8ff', '#10131c'],
  ['indigo', 'Indigo', '#344df6', '#fbf8ff', '#fbf8ff', '#12131c'],
  ['violet', 'Violet', '#6e00f1', '#fef7ff', '#fef7ff', '#15121d'],
  ['orchid', 'Orchid', '#c400e8', '#fff7fa', '#fff7fa', '#1a101b'],
  ['blush', 'Blush', '#D97CB9', '#1D171C', '#FFF9FB', '#1D171C'],
  ['slate', 'Slate', '#475569', '#f1f5f9', '#fbf9fc', '#131316'],
  ['emerald', 'Emerald', '#4bd97b', '#0e150f', '#f4fcf0', '#0e150f'],
  ['tangerine', 'Tangerine', '#F47700', '#1A1A1A', '#FFF9F0', '#1A1A1A'],
  ['glacier', 'Glacier', '#00aef5', '#0f1418', '#f6faff', '#0f1418'],
  ['sapphire', 'Sapphire', '#1d70d8', '#faf8ff', '#faf8ff', '#10131c'],
  ['aurora', 'Aurora', '#004f58', '#e6f7f9', '#f8fcff', '#01121a'],
  ['mocha', 'Mocha', '#A7856B', '#211A15', '#FAF5F0', '#211A15'],
  ['clover', 'Clover', '#00D434', '#0A120D', '#F0FAF5', '#0A120D'],
  ['forest', 'Forest', '#14532d', '#f4f8f2', '#f9faf3', '#111410'],
];

export const ORDERED_THEMES: readonly ThemeMeta[] = RAW_THEMES.map(
  ([id, label, swatch, swatchPair, lightBg, darkBg]) => ({
    id,
    label,
    swatch,
    swatchPair,
    lightBg,
    darkBg,
  })
);

const THEME_BY_ID = new Map<ThemeId, ThemeMeta>(ORDERED_THEMES.map((t) => [t.id, t]));
const VALID_SCHEMES = new Set<ColorScheme>(['light', 'dark', 'system']);

function runViewTransition(updateFn: () => void): void {
  const reduced =
    document.documentElement.dataset.reducedMotion === 'true' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced || typeof document.startViewTransition !== 'function') {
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

export function initLandingTheme(options: {
  storageKey: string;
  defaultTheme: ThemeId;
  defaultScheme: ColorScheme;
  onChange?: (next: { theme: ThemeId; scheme: ColorScheme; resolvedScheme: ResolvedScheme }) => void;
}): LandingThemeController {
  const { storageKey, defaultTheme, defaultScheme, onChange } = options;
  const root = document.documentElement;
  const media =
    typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const controller = new AbortController();
  const { signal } = controller;

  const readStored = (): { theme: ThemeId; scheme: ColorScheme } => {
    let theme: ThemeId = defaultTheme;
    let scheme: ColorScheme = defaultScheme;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw?.startsWith('{')) {
        const parsed = JSON.parse(raw) as { theme?: string; scheme?: string } | null;
        if (parsed?.theme && THEME_BY_ID.has(parsed.theme as ThemeId)) theme = parsed.theme as ThemeId;
        if (parsed?.scheme && VALID_SCHEMES.has(parsed.scheme as ColorScheme)) {
          scheme = parsed.scheme as ColorScheme;
        }
      } else if (raw && THEME_BY_ID.has(raw as ThemeId)) {
        theme = raw as ThemeId;
      }
    } catch {
      // Ignore storage access errors
    }
    return { theme, scheme };
  };

  let current = readStored();

  const getResolvedScheme = (): ResolvedScheme =>
    current.scheme === 'system' ? (media?.matches ? 'dark' : 'light') : current.scheme;

  const applyDOM = (): void => {
    const resolved = getResolvedScheme();
    const def = THEME_BY_ID.get(current.theme) ?? ORDERED_THEMES[1];
    root.dataset.theme = current.theme;
    root.dataset.scheme = current.scheme;
    root.dataset.resolvedScheme = resolved;
    const csMeta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    if (csMeta) csMeta.content = current.scheme === 'system' ? 'light dark' : current.scheme;
    const tcMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]:not([media])');
    if (tcMeta) tcMeta.content = resolved === 'light' ? def.lightBg : def.darkBg;
  };

  const emitChange = (): void =>
    onChange?.({ theme: current.theme, scheme: current.scheme, resolvedScheme: getResolvedScheme() });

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
          // Ignore storage quota errors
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
      if (event.key === storageKey) update(readStored(), { persist: false });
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

export function initChoiceGroup(
  rootEl: HTMLElement | null,
  opts: { mode?: 'choice' | 'tab'; onChange?: (value: string, el: HTMLButtonElement) => void } = {}
): () => void {
  if (!rootEl) return () => {};
  const isTab = opts.mode === 'tab';
  const items = Array.from(
    rootEl.querySelectorAll<HTMLButtonElement>(isTab ? '[role="tab"]' : '.pretty-choice')
  );
  if (!items.length) return () => {};

  const controller = new AbortController();
  const { signal } = controller;
  const attr = isTab ? 'aria-selected' : 'aria-pressed';

  const activate = (target: HTMLButtonElement): void => {
    items.forEach((btn) => {
      const selected = btn === target;
      if (!isTab) btn.classList.toggle('is-selected', selected);
      btn.setAttribute(attr, selected ? 'true' : 'false');
      btn.tabIndex = selected ? 0 : -1;
    });
    opts.onChange?.((isTab ? target.dataset.tab : target.dataset.value) ?? '', target);
  };

  items.forEach((btn, idx) => {
    btn.tabIndex = btn.getAttribute(attr) === 'true' ? 0 : -1;
    btn.addEventListener('click', () => activate(btn), { signal });
    btn.addEventListener(
      'keydown',
      (event) => {
        let nextIdx = -1;
        if (event.key === 'ArrowRight' || (!isTab && event.key === 'ArrowDown')) {
          nextIdx = (idx + 1) % items.length;
        } else if (event.key === 'ArrowLeft' || (!isTab && event.key === 'ArrowUp')) {
          nextIdx = (idx - 1 + items.length) % items.length;
        } else if (event.key === 'Home') {
          nextIdx = 0;
        } else if (event.key === 'End') {
          nextIdx = items.length - 1;
        }
        if (nextIdx >= 0) {
          event.preventDefault();
          items[nextIdx]?.focus();
          activate(items[nextIdx]);
        }
      },
      { signal }
    );
  });

  if (!items.some((b) => b.tabIndex === 0)) items[0].tabIndex = 0;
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
  const pw = popoverEl.offsetWidth || 220;
  const ph = popoverEl.offsetHeight || 160;
  let top = tr.bottom + gap;
  if (top + ph > window.innerHeight - 8 && tr.top - ph - gap >= 8) top = tr.top - ph - gap;
  const rawLeft = align === 'end' ? tr.right - pw : tr.left;
  popoverEl.style.left = `${Math.max(8, Math.min(window.innerWidth - pw - 8, rawLeft))}px`;
  popoverEl.style.top = `${top}px`;
}

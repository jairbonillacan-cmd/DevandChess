import type {
  ColorScheme,
  NavStyleId,
  OpenModalOptions,
  ResolvedScheme,
  ThemeId,
  ToastHost,
  ToastOptions,
} from 'devand-ui';
import type { DevandModalHelpers } from './devandUiLazy';

export interface DevandThemeMeta {
  readonly id: ThemeId;
  readonly label: string;
  readonly swatch: string;
  readonly order: number;
  readonly lightBg: string;
  readonly darkBg: string;
}

/**
 * Compact (< 1.5 KB) static metadata for all 19 devand-ui themes.
 * Replaces eager imports of the 84.5 KB `themes-data.js` full CSS-token catalog on cold boot,
 * while CSS tokens continue to be served natively from `devand-ui/themes.css`.
 */
export const THEME_META_LIST: readonly DevandThemeMeta[] = [
  { id: 'graphite', label: 'Graphite', swatch: '#b5b5b5', order: 1, lightBg: '#fcf8f8', darkBg: '#141313' },
  { id: 'obsidian', label: 'Obsidian', swatch: '#000000', order: 2, lightBg: '#fbf9fc', darkBg: '#000000' },
  { id: 'crimson', label: 'Crimson', swatch: '#db3331', order: 3, lightBg: '#fff8f7', darkBg: '#1e0f0e' },
  { id: 'amber', label: 'Amber', swatch: '#f7830f', order: 4, lightBg: '#fff8f5', darkBg: '#1b110a' },
  { id: 'mint', label: 'Mint', swatch: '#00f46b', order: 5, lightBg: '#f1fded', darkBg: '#0c160d' },
  { id: 'cobalt', label: 'Cobalt', swatch: '#005eeb', order: 6, lightBg: '#faf8ff', darkBg: '#10131c' },
  { id: 'indigo', label: 'Indigo', swatch: '#344df6', order: 7, lightBg: '#fbf8ff', darkBg: '#12131c' },
  { id: 'violet', label: 'Violet', swatch: '#6e00f1', order: 8, lightBg: '#fef7ff', darkBg: '#15121d' },
  { id: 'orchid', label: 'Orchid', swatch: '#c400e8', order: 9, lightBg: '#fff7fa', darkBg: '#1a101b' },
  { id: 'blush', label: 'Blush', swatch: '#D97CB9', order: 10, lightBg: '#FFF9FB', darkBg: '#1D171C' },
  { id: 'slate', label: 'Slate', swatch: '#000000', order: 11, lightBg: '#fbf9fc', darkBg: '#131316' },
  { id: 'emerald', label: 'Emerald', swatch: '#4bd97b', order: 12, lightBg: '#f4fcf0', darkBg: '#0e150f' },
  {
    id: 'tangerine',
    label: 'Tangerine',
    swatch: '#F47700',
    order: 13,
    lightBg: '#FFF9F0',
    darkBg: '#1A1A1A',
  },
  { id: 'glacier', label: 'Glacier', swatch: '#00aef5', order: 14, lightBg: '#f6faff', darkBg: '#0f1418' },
  { id: 'sapphire', label: 'Sapphire', swatch: '#005eeb', order: 15, lightBg: '#faf8ff', darkBg: '#10131c' },
  { id: 'aurora', label: 'Aurora', swatch: '#004f58', order: 16, lightBg: '#f8fcff', darkBg: '#01121a' },
  { id: 'mocha', label: 'Mocha', swatch: '#A7856B', order: 17, lightBg: '#FAF5F0', darkBg: '#211A15' },
  { id: 'clover', label: 'Clover', swatch: '#00D434', order: 18, lightBg: '#F0FAF5', darkBg: '#0A120D' },
  { id: 'forest', label: 'Forest', swatch: '#002605', order: 19, lightBg: '#f9faf3', darkBg: '#111410' },
] as const;

const THEME_META_MAP: Readonly<Record<ThemeId, DevandThemeMeta>> = Object.freeze(
  Object.fromEntries(THEME_META_LIST.map((t) => [t.id, t])) as Record<ThemeId, DevandThemeMeta>
);

/** Tiny 19-theme ID -> representative swatch hex map for the top-bar swatch dot. */
export const THEME_SWATCH_MAP: Readonly<Record<ThemeId, string>> = Object.freeze(
  Object.fromEntries(THEME_META_LIST.map((t) => [t.id, t.swatch])) as Record<ThemeId, string>
);

export const NAV_STYLE_IDS: readonly NavStyleId[] = [
  'style-1',
  'style-2',
  'style-3',
  'style-4',
  'style-5',
  'style-6',
  'style-7',
] as const;

export const VALID_THEME_IDS: ReadonlySet<string> = new Set(THEME_META_LIST.map((t) => t.id));
export const VALID_NAV_STYLE_IDS: ReadonlySet<string> = new Set(NAV_STYLE_IDS);
const VALID_SCHEMES: ReadonlySet<string> = new Set(['light', 'dark', 'system']);

export function getThemeMeta(themeId: ThemeId): DevandThemeMeta {
  return THEME_META_MAP[themeId] ?? THEME_META_LIST[1];
}

export function getThemeSwatch(themeId: ThemeId): string {
  return THEME_SWATCH_MAP[themeId] ?? '#000000';
}

export function isReducedMotionPreferred(): boolean {
  if (typeof document !== 'undefined' && document.documentElement.dataset.reducedMotion === 'true') {
    return true;
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
}

/**
 * Lightweight View Transition helper matching `devand-ui`'s `runViewTransition`
 * without eagerly bundling `motion-engine.js` (92 KB) on cold Home load.
 */
export function runSafeViewTransition(commit: () => void, opts?: { onFinished?: (() => void) | null }): void {
  const doc =
    typeof document !== 'undefined'
      ? (document as Document & {
          startViewTransition?: (cb: () => void) => { finished?: Promise<unknown> };
        })
      : null;

  if (!doc || typeof doc.startViewTransition !== 'function' || isReducedMotionPreferred()) {
    commit();
    opts?.onFinished?.();
    return;
  }

  try {
    const vt = doc.startViewTransition(commit) as {
      ready?: Promise<unknown>;
      updateCallbackDone?: Promise<unknown>;
      finished?: Promise<unknown>;
    };
    vt?.ready?.catch(() => {});
    vt?.updateCallbackDone?.catch(() => {});
    if (vt?.finished) {
      vt.finished
        .catch(() => {})
        .finally(() => {
          opts?.onFinished?.();
        });
    } else {
      opts?.onFinished?.();
    }
  } catch {
    commit();
    opts?.onFinished?.();
  }
}

export interface LightThemeControllerOptions {
  storageKey?: string;
  defaultTheme?: ThemeId;
  defaultScheme?: ColorScheme;
  root?: HTMLElement | null;
  syncMeta?: boolean;
  onChange?: (state: {
    theme: ThemeId;
    scheme: ColorScheme;
    resolvedScheme: ResolvedScheme;
    source: 'api' | 'system' | 'storage';
  }) => void;
}

export interface LightThemeController {
  getTheme(): ThemeId;
  getScheme(): ColorScheme;
  getResolvedScheme(): ResolvedScheme;
  setTheme(themeId: ThemeId, opts?: { transition?: boolean; persist?: boolean }): void;
  setScheme(scheme: ColorScheme, opts?: { transition?: boolean; persist?: boolean }): void;
  cleanup(): void;
}

function readStoredThemeState(
  storageKey: string,
  defaultTheme: ThemeId,
  defaultScheme: ColorScheme
): { theme: ThemeId; scheme: ColorScheme } {
  let theme: ThemeId = defaultTheme;
  let scheme: ColorScheme = defaultScheme;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw) {
      if (raw.startsWith('{')) {
        const parsed = JSON.parse(raw) as { theme?: unknown; scheme?: unknown };
        if (typeof parsed.theme === 'string' && VALID_THEME_IDS.has(parsed.theme)) {
          theme = parsed.theme as ThemeId;
        }
        if (typeof parsed.scheme === 'string' && VALID_SCHEMES.has(parsed.scheme)) {
          scheme = parsed.scheme as ColorScheme;
        }
      } else if (VALID_THEME_IDS.has(raw)) {
        theme = raw as ThemeId;
      }
    }
  } catch {
    // ignore private browsing / storage restrictions
  }
  return { theme, scheme };
}

function writeStoredThemeState(storageKey: string, theme: ThemeId, scheme: ColorScheme): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify({ theme, scheme }));
  } catch {
    // ignore storage quota errors
  }
}

function syncThemeDocumentMeta(meta: DevandThemeMeta, scheme: ColorScheme): void {
  if (typeof document === 'undefined' || !document.head) return;

  const nextColorScheme = scheme === 'system' ? 'light dark' : scheme;
  let csMeta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (!csMeta) {
    csMeta = document.createElement('meta');
    csMeta.name = 'color-scheme';
    document.head.appendChild(csMeta);
  }
  if (csMeta.content !== nextColorScheme) {
    csMeta.content = nextColorScheme;
  }

  let lightMeta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"][media="(prefers-color-scheme: light)"]'
  );
  let darkMeta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"][media="(prefers-color-scheme: dark)"]'
  );

  if (!lightMeta) {
    lightMeta = document.createElement('meta');
    lightMeta.name = 'theme-color';
    lightMeta.media = '(prefers-color-scheme: light)';
    document.head.appendChild(lightMeta);
  }
  if (!darkMeta) {
    darkMeta = document.createElement('meta');
    darkMeta.name = 'theme-color';
    darkMeta.media = '(prefers-color-scheme: dark)';
    document.head.appendChild(darkMeta);
  }

  const nextLight = scheme === 'dark' ? meta.darkBg : meta.lightBg;
  const nextDark = scheme === 'light' ? meta.lightBg : meta.darkBg;
  if (lightMeta.content !== nextLight) lightMeta.content = nextLight;
  if (darkMeta.content !== nextDark) darkMeta.content = nextDark;
}

/**
 * Lightweight 1:1 DOM theme & color-scheme controller (0 bytes of `themes-data.js` / `motion-engine.js`).
 */
export function createLightThemeController(options: LightThemeControllerOptions = {}): LightThemeController {
  const storageKey = options.storageKey ?? 'escaque-devand-theme';
  const defaultTheme = options.defaultTheme ?? 'obsidian';
  const defaultScheme = options.defaultScheme ?? 'dark';
  const root = options.root ?? (typeof document !== 'undefined' ? document.documentElement : null);
  const syncMeta = options.syncMeta ?? true;
  const onChange = options.onChange ?? null;

  const ac = new AbortController();
  const media =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;

  let state = readStoredThemeState(storageKey, defaultTheme, defaultScheme);

  const getResolvedScheme = (): ResolvedScheme => {
    if (state.scheme === 'light' || state.scheme === 'dark') return state.scheme;
    return media?.matches ? 'dark' : 'light';
  };

  const applyDOM = () => {
    if (!root) return;
    if (root.dataset.theme !== state.theme) root.dataset.theme = state.theme;
    if (root.dataset.scheme !== state.scheme) root.dataset.scheme = state.scheme;
    if (syncMeta) {
      syncThemeDocumentMeta(getThemeMeta(state.theme), state.scheme);
    }
  };

  const emitChange = (source: 'api' | 'system' | 'storage') => {
    onChange?.({
      theme: state.theme,
      scheme: state.scheme,
      resolvedScheme: getResolvedScheme(),
      source,
    });
  };

  applyDOM();

  const updateState = (
    next: { theme?: ThemeId; scheme?: ColorScheme },
    opts: { transition?: boolean; persist?: boolean; source?: 'api' | 'system' | 'storage' } = {}
  ) => {
    const nextTheme = next.theme && VALID_THEME_IDS.has(next.theme) ? (next.theme as ThemeId) : state.theme;
    const nextScheme =
      next.scheme && VALID_SCHEMES.has(next.scheme) ? (next.scheme as ColorScheme) : state.scheme;
    if (nextTheme === state.theme && nextScheme === state.scheme) return;

    const persist = opts.persist ?? true;
    const source = opts.source ?? 'api';
    const commit = () => {
      state = { theme: nextTheme, scheme: nextScheme };
      applyDOM();
      if (persist) writeStoredThemeState(storageKey, state.theme, state.scheme);
      emitChange(source);
    };

    if (opts.transition) {
      runSafeViewTransition(commit);
    } else {
      commit();
    }
  };

  media?.addEventListener(
    'change',
    () => {
      if (state.scheme === 'system') {
        applyDOM();
        emitChange('system');
      }
    },
    { signal: ac.signal }
  );

  if (typeof window !== 'undefined') {
    window.addEventListener(
      'storage',
      (event) => {
        if (event.key !== storageKey) return;
        const synced = readStoredThemeState(storageKey, defaultTheme, defaultScheme);
        updateState(synced, { persist: false, source: 'storage' });
      },
      { signal: ac.signal }
    );
  }

  return {
    getTheme: () => state.theme,
    getScheme: () => state.scheme,
    getResolvedScheme,
    setTheme: (themeId, opts) => updateState({ theme: themeId }, opts),
    setScheme: (scheme, opts) => updateState({ scheme }, opts),
    cleanup: () => ac.abort(),
  };
}

let cachedLiquidGooFilter: SVGFilterElement | null = null;

/**
 * Injects the exact 1:1 `#liquidModalGoo` SVG filter into `document.body` without pulling
 * `motion-engine.js` into the cold initial bundle. Caches the connected filter node for O(1) lookups.
 */
export function ensureLiquidGooFilterDom(): SVGFilterElement | null {
  if (typeof document === 'undefined' || !document.body) return null;
  if (cachedLiquidGooFilter?.isConnected) return cachedLiquidGooFilter;

  const existing = document.getElementById('liquidModalGoo');
  if (existing instanceof SVGFilterElement) {
    cachedLiquidGooFilter = existing;
    return existing;
  }

  const svgNs = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNs, 'svg');
  svg.id = 'devand-ui-liquid-goo-svg';
  svg.setAttribute('class', 'liquid-goo-defs');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.cssText = 'position:fixed;width:0;height:0;overflow:hidden;pointer-events:none;';

  const defs = document.createElementNS(svgNs, 'defs');
  const filter = document.createElementNS(svgNs, 'filter');
  filter.id = 'liquidModalGoo';
  filter.setAttribute('x', '-50%');
  filter.setAttribute('y', '-50%');
  filter.setAttribute('width', '200%');
  filter.setAttribute('height', '200%');

  const blur = document.createElementNS(svgNs, 'feGaussianBlur');
  blur.setAttribute('in', 'SourceGraphic');
  blur.setAttribute('stdDeviation', '20');

  const matrix = document.createElementNS(svgNs, 'feColorMatrix');
  matrix.setAttribute('type', 'matrix');
  matrix.setAttribute('values', '1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 19 -9');

  filter.append(blur, matrix);
  defs.appendChild(filter);
  svg.appendChild(defs);
  document.body.appendChild(svg);
  cachedLiquidGooFilter = filter;
  return filter;
}

/* ---------- Lazy devand-ui dynamic loaders (singleton deduplication + cached helpers) ---------- */

type DevandUiLazyModule = typeof import('./devandUiLazy');

let devandUiLazyPromise: Promise<DevandUiLazyModule> | null = null;
let devandUiLazyResolved: DevandUiLazyModule | null = null;
let cachedModalHelpers: DevandModalHelpers | null = null;
let modalHelpersPromise: Promise<DevandModalHelpers> | null = null;
const fullDialogCleanups = new WeakMap<HTMLDialogElement, () => void>();

/**
 * Shared singleton dynamic loader over the tree-shakable `devandUiLazy` surface.
 * Deduplicates concurrent calls, caches the resolved module + modal helpers synchronously,
 * and clears cached promises on transient load failure so callers can retry cleanly.
 */
export function loadDevandUiLazy(): Promise<DevandUiLazyModule> {
  if (!devandUiLazyPromise) {
    devandUiLazyPromise = import('./devandUiLazy')
      .then((mod) => {
        devandUiLazyResolved = mod;
        cachedModalHelpers = mod.MODAL_HELPERS;
        return mod;
      })
      .catch((err) => {
        devandUiLazyPromise = null;
        devandUiLazyResolved = null;
        cachedModalHelpers = null;
        modalHelpersPromise = null;
        throw err;
      });
  }
  return devandUiLazyPromise;
}

/** Synchronous accessor for the lazy `devand-ui` module once loaded (zero microtask overhead). */
export function getDevandUiLazySync(): DevandUiLazyModule | null {
  return devandUiLazyResolved;
}

/** Speculatively warms the lazy `devand-ui` chunk using the shared singleton promise. */
export function preloadDevandUiLazy(): void {
  if (devandUiLazyResolved || devandUiLazyPromise) return;
  void loadDevandUiLazy().catch(() => {
    // Speculative warmup errors are ignored; interactive callers retry cleanly.
  });
}

/**
 * Returns the cached modal helper bundle (`openModal`, `closeModal`, `wireAccessibleDialog`),
 * sharing the singleton `loadDevandUiLazy()` promise to avoid redundant module resolutions.
 */
export function loadModalHelpersLazy(): Promise<DevandModalHelpers> {
  if (cachedModalHelpers) return Promise.resolve(cachedModalHelpers);
  if (!modalHelpersPromise) {
    modalHelpersPromise = loadDevandUiLazy()
      .then((mod) => {
        cachedModalHelpers = mod.MODAL_HELPERS;
        return mod.MODAL_HELPERS;
      })
      .catch((err) => {
        modalHelpersPromise = null;
        throw err;
      });
  }
  return modalHelpersPromise;
}

function ensureDialogWiredWithHelpers(dialogEl: HTMLDialogElement, helpers: DevandModalHelpers): void {
  if (fullDialogCleanups.has(dialogEl)) return;
  const cleanup = helpers.wireAccessibleDialog(dialogEl);
  if (typeof cleanup === 'function') {
    fullDialogCleanups.set(dialogEl, cleanup);
  }
}

let lazyToastHost: ToastHost | null = null;
let lazyToastHostPromise: Promise<ToastHost | null> | null = null;
let toastDisposed = false;

async function ensureLazyToastHost(): Promise<ToastHost | null> {
  if (typeof document === 'undefined') return null;
  if (lazyToastHost) return lazyToastHost;
  if (devandUiLazyResolved) {
    if (toastDisposed) return null;
    lazyToastHost = devandUiLazyResolved.createToastHost({ maxToasts: 3 });
    return lazyToastHost;
  }
  if (!lazyToastHostPromise) {
    lazyToastHostPromise = loadDevandUiLazy()
      .then(({ createToastHost }) => {
        if (toastDisposed) {
          lazyToastHostPromise = null;
          return null;
        }
        lazyToastHost = createToastHost({ maxToasts: 3 });
        return lazyToastHost;
      })
      .catch(() => {
        lazyToastHostPromise = null;
        return null;
      });
  }
  return lazyToastHostPromise;
}

/** Lazily boots devand-ui's toast stack on the first notification (0 bytes on cold Home boot). */
export function showToastLazy(opts: ToastOptions): void {
  toastDisposed = false;
  if (lazyToastHost) {
    lazyToastHost.show(opts);
    return;
  }
  void ensureLazyToastHost().then((host) => {
    if (!toastDisposed) {
      host?.show(opts);
    }
  });
}

export function cleanupToastHostLazy(): void {
  toastDisposed = true;
  lazyToastHost?.cleanup();
  lazyToastHost = null;
  lazyToastHostPromise = null;
}

/**
 * Lazily loads & caches `openModal` + `wireAccessibleDialog` from `devand-ui` on first modal
 * interaction, executing synchronously on subsequent opens with zero duplicate dialog wiring.
 */
export async function openModalLazy(dialogEl: HTMLDialogElement, opts?: OpenModalOptions): Promise<void> {
  ensureLiquidGooFilterDom();
  if (cachedModalHelpers) {
    if (!dialogEl.isConnected) return;
    ensureDialogWiredWithHelpers(dialogEl, cachedModalHelpers);
    cachedModalHelpers.openModal(dialogEl, opts);
    return;
  }
  try {
    const helpers = await loadModalHelpersLazy();
    if (!dialogEl.isConnected) return;
    ensureDialogWiredWithHelpers(dialogEl, helpers);
    helpers.openModal(dialogEl, opts);
  } catch {
    if (dialogEl.isConnected && !dialogEl.open) dialogEl.showModal();
  }
}

/** Lazily closes a `<dialog>` using cached `devand-ui` `closeModal` animation. */
export async function closeModalLazy(dialogEl: HTMLDialogElement): Promise<void> {
  if (!dialogEl.open) return;
  if (cachedModalHelpers) {
    await cachedModalHelpers.closeModal(dialogEl);
    return;
  }
  try {
    const helpers = await loadModalHelpersLazy();
    if (dialogEl.open) {
      await helpers.closeModal(dialogEl);
    }
  } catch {
    if (dialogEl.open) dialogEl.close();
  }
}

/**
 * Lightweight accessible dialog wiring before full `devand-ui` modal runtime is loaded.
 * Avoids duplicate backdrop closes once full `wireAccessibleDialog` upgrades the node, and
 * cleans up both lightweight and full listeners deterministically via `AbortController`.
 */
export function wireAccessibleDialogLazy(dialogEl: HTMLDialogElement | null): () => void {
  if (!dialogEl) return () => {};
  const ac = new AbortController();
  dialogEl.addEventListener(
    'close',
    () => {
      dialogEl.removeAttribute('data-closing');
      dialogEl.returnValue = '';
    },
    { signal: ac.signal }
  );
  dialogEl.addEventListener(
    'click',
    (e) => {
      if (dialogEl.dataset.wired === 'true') return;
      if (e.target === dialogEl && dialogEl.open) {
        void closeModalLazy(dialogEl);
      }
    },
    { signal: ac.signal }
  );
  return () => {
    ac.abort();
    const fullCleanup = fullDialogCleanups.get(dialogEl);
    if (fullCleanup) {
      fullDialogCleanups.delete(dialogEl);
      try {
        fullCleanup();
      } catch {
        // ignore cleanup errors
      }
    }
  };
}

/**
 * Progressive shell enhancement bootstrapper that keeps boot main-thread idle through first paint
 * (`double-rAF`), avoiding eager imports of `motion-engine.js` or `components-new.js` during cold
 * Home hydration/LCP, and hydrating tooltips/focusgroup/fallbacks lazily on the first pointer hover
 * or keyboard focus after paint (inside an idle slice when available).
 */
export function initShellProgressivesLazy(rootEl: ParentNode | null): () => void {
  if (!rootEl || typeof document === 'undefined') return () => {};
  let disposed = false;
  let hydrated = false;
  let raf1 = 0;
  let raf2 = 0;
  let idleId = 0;
  let idleTimer = 0;
  const cleanups: Array<() => void> = [];
  const ac = new AbortController();

  const applyProgressives = (mod: DevandUiLazyModule) => {
    if (disposed) return;
    const helpers = mod.SHELL_PROGRESSIVE_HELPERS;
    cleanups.push(
      helpers.installInvokerCommandsFallback(rootEl),
      helpers.initDetailsNameFallback(rootEl),
      helpers.initFocusgroupMenuFallback(rootEl),
      helpers.initScrollProgressFallback(rootEl),
      helpers.initTooltipsAndToggletips(rootEl)
    );
  };

  const scheduleApply = (mod: DevandUiLazyModule) => {
    if (disposed) return;
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(
        () => {
          idleId = 0;
          applyProgressives(mod);
        },
        { timeout: 350 }
      );
    } else if (typeof window !== 'undefined') {
      idleTimer = window.setTimeout(() => {
        idleTimer = 0;
        applyProgressives(mod);
      }, 0);
    } else {
      applyProgressives(mod);
    }
  };

  const hydrate = () => {
    if (hydrated || disposed) return;
    hydrated = true;
    ac.abort();
    if (devandUiLazyResolved) {
      applyProgressives(devandUiLazyResolved);
      return;
    }
    void loadDevandUiLazy()
      .then(scheduleApply)
      .catch(() => {
        // ignore dynamic import errors
      });
  };

  const attachListeners = () => {
    if (disposed || hydrated) return;
    const target = rootEl as EventTarget;
    target.addEventListener('pointerover', hydrate, { passive: true, once: true, signal: ac.signal });
    target.addEventListener('focusin', hydrate, { passive: true, once: true, signal: ac.signal });
  };

  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    raf1 = window.requestAnimationFrame(() => {
      raf1 = 0;
      if (disposed) return;
      raf2 = window.requestAnimationFrame(() => {
        raf2 = 0;
        attachListeners();
      });
    });
  } else {
    attachListeners();
  }

  return () => {
    disposed = true;
    ac.abort();
    if (typeof window !== 'undefined') {
      if (raf1 && typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(raf1);
      if (raf2 && typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(raf2);
      if (idleId && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idleId);
      if (idleTimer) window.clearTimeout(idleTimer);
    }
    raf1 = 0;
    raf2 = 0;
    idleId = 0;
    idleTimer = 0;
    for (const fn of cleanups) {
      try {
        fn();
      } catch {
        // ignore cleanup errors
      }
    }
    cleanups.length = 0;
  };
}

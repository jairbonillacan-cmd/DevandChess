import type { Component } from 'solid-js';
import type { NavDestination } from '../store/appStore';

type ModuleDefault = { default: Component };
type RouteLoader = () => Promise<ModuleDefault>;

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

const ROUTE_LOADERS: Record<NavDestination, RouteLoader> = {
  home: () => import('../modules/dashboard/DashboardModule').then((m) => ({ default: m.DashboardModule })),
  analyze: () => import('../modules/analysis/AnalysisModule').then((m) => ({ default: m.AnalysisModule })),
  play: () => import('../modules/play/PlayModule').then((m) => ({ default: m.PlayModule })),
  train: () => import('../modules/train/TrainHubModule').then((m) => ({ default: m.TrainHubModule })),
  library: () => import('../modules/library/LibraryHubModule').then((m) => ({ default: m.LibraryHubModule })),
  customize: () => import('../modules/settings/SettingsModule').then((m) => ({ default: m.SettingsModule })),
};

/** Most-visited workspaces warmed in idle time after first paint for 0ms navigation. */
export const IDLE_PREFETCH_ROUTES: readonly NavDestination[] = ['analyze', 'play'] as const;

const routePromiseCache = new Map<NavDestination, Promise<ModuleDefault>>();
let autoIdlePrefetchArmed = false;

function shouldSkipSpeculativePrefetch(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  return conn.effectiveType === '2g' || conn.effectiveType === 'slow-2g';
}

function scheduleIdleSlice(callback: () => void, timeoutMs: number): () => void {
  if (typeof window === 'undefined') return () => {};
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(() => callback(), { timeout: timeoutMs });
    return () => {
      if (typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(id);
      }
    };
  }
  const timer = window.setTimeout(callback, Math.min(timeoutMs, 900));
  return () => {
    window.clearTimeout(timer);
  };
}

/**
 * Schedules sequential idle-time prefetching for high-traffic destinations (`analyze`, `play`)
 * strictly AFTER first paint (double `requestAnimationFrame` + `requestIdleCallback` with safe
 * `setTimeout` fallback). Respects Data Saver / 2G connections and skips already-cached chunks.
 */
export function scheduleIdleRoutePrefetch(
  routes: readonly NavDestination[] = IDLE_PREFETCH_ROUTES
): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};
  if (shouldSkipSpeculativePrefetch()) return () => {};

  const queue = routes.filter((dest) => !routePromiseCache.has(dest));
  if (queue.length === 0) return () => {};

  let cancelled = false;
  let raf1 = 0;
  let raf2 = 0;
  let cancelIdle: (() => void) | null = null;

  const prefetchNext = (index: number) => {
    if (cancelled || index >= queue.length) return;
    const dest = queue[index];
    if (routePromiseCache.has(dest)) {
      prefetchNext(index + 1);
      return;
    }

    cancelIdle = scheduleIdleSlice(() => {
      cancelIdle = null;
      if (cancelled) return;
      void loadDestination(dest)
        .catch(() => {
          // Speculative idle prefetch failures are swallowed; actual navigation retries cleanly.
        })
        .finally(() => {
          if (!cancelled && index + 1 < queue.length) {
            prefetchNext(index + 1);
          }
        });
    }, 2500);
  };

  const armAfterFirstPaint = () => {
    if (cancelled) return;
    if (typeof window.requestAnimationFrame === 'function') {
      raf1 = window.requestAnimationFrame(() => {
        if (cancelled) return;
        raf2 = window.requestAnimationFrame(() => {
          if (!cancelled) prefetchNext(0);
        });
      });
    } else {
      prefetchNext(0);
    }
  };

  if (document.readyState === 'complete') {
    armAfterFirstPaint();
  } else {
    window.addEventListener('load', armAfterFirstPaint, { once: true });
  }

  return () => {
    cancelled = true;
    window.removeEventListener('load', armAfterFirstPaint);
    if (raf1 && typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(raf1);
    if (raf2 && typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(raf2);
    cancelIdle?.();
    cancelIdle = null;
  };
}

/**
 * Loads and caches a top-level destination chunk.
 * Deduplicates concurrent calls, clears cache on transient load failure, and automatically arms
 * one-time idle-time prefetching of `analyze` & `play` once the initial destination resolves.
 */
export function loadDestination(dest: NavDestination): Promise<ModuleDefault> {
  const existing = routePromiseCache.get(dest);
  if (existing) return existing;

  const pending = ROUTE_LOADERS[dest]()
    .then((mod) => {
      if (!autoIdlePrefetchArmed && typeof window !== 'undefined' && typeof document !== 'undefined') {
        autoIdlePrefetchArmed = true;
        scheduleIdleRoutePrefetch();
      }
      return mod;
    })
    .catch((err) => {
      routePromiseCache.delete(dest);
      throw err;
    });
  routePromiseCache.set(dest, pending);
  return pending;
}

/**
 * Speculatively preloads a route chunk on nav hover/focus for instant 0ms switches.
 */
export function prefetchDestination(dest: NavDestination): void {
  if (routePromiseCache.has(dest)) return;
  void loadDestination(dest).catch(() => {
    // Speculative prefetch errors are ignored; actual navigation retries cleanly.
  });
}

/** Returns true if a destination chunk is already queued or resolved in memory. */
export function isDestinationCached(dest: NavDestination): boolean {
  return routePromiseCache.has(dest);
}

/** Clears cached route promises and idle-prefetch state (for deterministic tests). */
export function resetRoutePrefetchState(): void {
  routePromiseCache.clear();
  autoIdlePrefetchArmed = false;
}

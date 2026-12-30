import type { Component } from 'solid-js';
import type { NavDestination } from '../store/appStore';

type ModuleDefault = { default: Component };
type RouteLoader = () => Promise<ModuleDefault>;

const ROUTE_LOADERS: Record<NavDestination, RouteLoader> = {
  home: () => import('../modules/dashboard/DashboardModule').then((m) => ({ default: m.DashboardModule })),
  analyze: () => import('../modules/analysis/AnalysisModule').then((m) => ({ default: m.AnalysisModule })),
  play: () => import('../modules/play/PlayModule').then((m) => ({ default: m.PlayModule })),
  train: () => import('../modules/train/TrainHubModule').then((m) => ({ default: m.TrainHubModule })),
  library: () => import('../modules/library/LibraryHubModule').then((m) => ({ default: m.LibraryHubModule })),
  customize: () => import('../modules/settings/SettingsModule').then((m) => ({ default: m.SettingsModule })),
};

const routePromiseCache = new Map<NavDestination, Promise<ModuleDefault>>();

/**
 * Loads and caches a top-level destination chunk.
 * Deduplicates concurrent calls and clears cache on transient load failure.
 */
export function loadDestination(dest: NavDestination): Promise<ModuleDefault> {
  const existing = routePromiseCache.get(dest);
  if (existing) return existing;

  const pending = ROUTE_LOADERS[dest]().catch((err) => {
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

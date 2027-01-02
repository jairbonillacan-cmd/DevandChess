import { type EcoOpening, fenToEpd, type OpeningExplorerResult } from '@escaque/shared';

type FetchInitWithPriority = RequestInit & { priority?: 'high' | 'low' | 'auto' };

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface ApiGetOptions {
  /** Optional external AbortSignal to cancel this request. */
  signal?: AbortSignal;
  /** Enable or disable the client in-memory LRU cache (auto-enabled for common read endpoints). */
  cache?: boolean;
  /** Fresh cache TTL in milliseconds when caching is active. */
  ttlMs?: number;
  /** Extra stale-while-revalidate window (ms) served instantaneously while refreshing in the background. */
  staleWhileRevalidateMs?: number;
  /** Optional callback fired when a background SWR revalidation fetches fresh data. */
  onRevalidate?: (freshData: unknown) => void;
  /** Bypass cached entries and fetch fresh data from the server (still updates cache). */
  forceRefresh?: boolean;
  /** Logical lane key for superseding/cancelling older in-flight requests (e.g. `'explorer'`). */
  dedupeKey?: string;
  /** When true (default when `dedupeKey` is set), aborts any older in-flight request in the same lane. */
  abortPrevious?: boolean;
  /** Optional Fetch API priority hint (`'high'`, `'low'`, `'auto'`). */
  priority?: 'high' | 'low' | 'auto';
}

export interface ApiSwrOptions<T = unknown> extends Omit<ApiGetOptions, 'cache' | 'onRevalidate'> {
  /** Callback invoked if a background SWR revalidation completes with fresh data. */
  onRevalidate?: (freshData: T) => void;
}

export interface EcoLookupResponse {
  opening: EcoOpening | null;
  queryMs: number;
}

interface LruEntry<V> {
  value: V;
  expiresAt: number;
}

interface SwrCacheEntry {
  value: unknown;
  freshUntil: number;
  staleUntil: number;
}

interface AutoCacheRule {
  cache: boolean;
  ttlMs: number;
  swrMs: number;
  defaultLane?: string;
}

/** Lightweight O(1) Map-backed LRU cache with optional per-entry TTL. */
export class LruCache<K, V> {
  private readonly store = new Map<K, LruEntry<V>>();
  readonly maxSize: number;
  readonly defaultTtlMs: number;

  constructor(maxSize: number, defaultTtlMs = 0) {
    this.maxSize = Math.max(1, maxSize);
    this.defaultTtlMs = defaultTtlMs;
  }

  get size(): number {
    return this.store.size;
  }

  get(key: K): V | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt > 0 && entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  has(key: K): boolean {
    return this.get(key) !== undefined;
  }

  set(key: K, value: V, ttlMs = this.defaultTtlMs): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxSize) {
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) {
        this.store.delete(oldest);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: ttlMs > 0 ? Date.now() + ttlMs : 0,
    });
  }

  delete(key: K): boolean {
    return this.store.delete(key);
  }

  deleteWhere(predicate: (key: K, value: V) => boolean): number {
    let removed = 0;
    for (const [key, entry] of this.store) {
      if (predicate(key, entry.value)) {
        this.store.delete(key);
        removed++;
      }
    }
    return removed;
  }

  clear(): void {
    this.store.clear();
  }
}

const EXPLORER_CACHE_MAX = 256;
const EXPLORER_LIVE_TTL_MS = 10 * 60_000;
const EXPLORER_OFFLINE_TTL_MS = 30_000;

const ECO_CACHE_MAX = 512;
const ECO_TTL_MS = 30 * 60_000;

const GENERIC_GET_CACHE_MAX = 256;
const GENERIC_GET_TTL_MS = 5 * 60_000;
const SHORT_SWR_TTL_MS = 15_000;
const DEFAULT_SWR_MS = 60_000;

const explorerCache = new LruCache<string, OpeningExplorerResult>(EXPLORER_CACHE_MAX, EXPLORER_LIVE_TTL_MS);
const ecoLookupCache = new LruCache<string, EcoLookupResponse>(ECO_CACHE_MAX, ECO_TTL_MS);
const genericGetCache = new LruCache<string, SwrCacheEntry>(GENERIC_GET_CACHE_MAX, GENERIC_GET_TTL_MS);

interface ActiveLaneEntry {
  url: string;
  controller: AbortController;
}

interface InFlightGetEntry {
  promise: Promise<unknown>;
  controller: AbortController;
  subscribers: number;
  invalidated: boolean;
  allowCache: boolean;
  ttlMs: number;
  swrMs: number;
  cacheKey: string;
}

const activeLanes = new Map<string, ActiveLaneEntry>();
const inFlightGets = new Map<string, InFlightGetEntry>();

export function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: unknown }).name;
  return name === 'AbortError';
}

function makeAbortError(): Error {
  if (typeof DOMException !== 'undefined') {
    return new DOMException('The operation was aborted.', 'AbortError');
  }
  const err = new Error('The operation was aborted.');
  err.name = 'AbortError';
  return err;
}

function getUrlPathname(url: string): string {
  const qIdx = url.indexOf('?');
  const hIdx = url.indexOf('#');
  let end = url.length;
  if (qIdx !== -1 && qIdx < end) end = qIdx;
  if (hIdx !== -1 && hIdx < end) end = hIdx;
  return url.slice(0, end);
}

function hasForceRefreshParam(url: string): boolean {
  const qIdx = url.indexOf('?');
  if (qIdx === -1) return false;
  const hashIdx = url.indexOf('#', qIdx);
  const query = hashIdx === -1 ? url.slice(qIdx + 1) : url.slice(qIdx + 1, hashIdx);
  const params = new URLSearchParams(query);
  return params.get('refresh') === '1' || params.get('force') === '1' || params.get('nocache') === '1';
}

function stripForceRefreshParams(url: string): string {
  const qIdx = url.indexOf('?');
  if (qIdx === -1) return url;
  const base = url.slice(0, qIdx);
  const hashIdx = url.indexOf('#', qIdx);
  const query = hashIdx === -1 ? url.slice(qIdx + 1) : url.slice(qIdx + 1, hashIdx);
  const params = new URLSearchParams(query);
  params.delete('refresh');
  params.delete('force');
  params.delete('nocache');
  const rest = params.toString();
  return rest ? `${base}?${rest}` : base;
}

function matchesCachePrefix(cachedUrl: string, prefix: string): boolean {
  if (!cachedUrl.startsWith(prefix)) return false;
  if (cachedUrl.length === prefix.length) return true;
  if (prefix.endsWith('/')) return true;
  const nextChar = cachedUrl.charCodeAt(prefix.length);
  return nextChar === 47 /* '/' */ || nextChar === 63 /* '?' */ || nextChar === 35 /* '#' */;
}

function resolveAutoCacheRule(url: string): AutoCacheRule {
  const path = getUrlPathname(url);

  // Dynamic/random endpoints must never be served from cache
  if (path === '/api/puzzles/next' || path === '/api/calculation/hanging-position') {
    return { cache: false, ttlMs: 0, swrMs: 0 };
  }

  // Long-lived static / reference endpoints
  if (path === '/api/openings/eco/lookup') {
    return { cache: true, ttlMs: ECO_TTL_MS, swrMs: 0, defaultLane: 'eco-lookup' };
  }
  if (path === '/api/openings/eco/search') {
    return { cache: true, ttlMs: ECO_TTL_MS, swrMs: 0 };
  }
  if (path === '/api/explorer' || path === '/api/openings/explorer') {
    return { cache: true, ttlMs: EXPLORER_LIVE_TTL_MS, swrMs: 0, defaultLane: 'explorer' };
  }
  if (path === '/api/endgames/syzygy') {
    return { cache: true, ttlMs: EXPLORER_LIVE_TTL_MS, swrMs: 0 };
  }
  if (path === '/api/classics' || path.startsWith('/api/classics/')) {
    return { cache: true, ttlMs: 5 * 60_000, swrMs: 5 * 60_000 };
  }
  if (path === '/api/blood/status' || path === '/api/diagnostic') {
    return { cache: true, ttlMs: 60_000, swrMs: 5 * 60_000 };
  }

  // Short-TTL SWR tab views (instant Home/Analyze/Play/Train/Library/Customize switches)
  if (path === '/api/dashboard') {
    return { cache: true, ttlMs: 10_000, swrMs: 60_000 };
  }
  if (path === '/api/profile') {
    return { cache: true, ttlMs: 15_000, swrMs: 90_000 };
  }
  if (path === '/api/games' || path.startsWith('/api/games/')) {
    return { cache: true, ttlMs: 15_000, swrMs: 90_000 };
  }
  if (path === '/api/curriculum') {
    return { cache: true, ttlMs: 30_000, swrMs: 180_000 };
  }
  if (path === '/api/puzzles/stats') {
    return { cache: true, ttlMs: 15_000, swrMs: 90_000 };
  }
  if (path === '/api/puzzles/woodpecker' || path.startsWith('/api/puzzles/woodpecker/')) {
    return { cache: true, ttlMs: 20_000, swrMs: 120_000 };
  }
  if (path === '/api/fsrs' || path.startsWith('/api/fsrs/')) {
    return { cache: true, ttlMs: 10_000, swrMs: 60_000 };
  }
  if (path === '/api/repertoires' || path.startsWith('/api/repertoires/')) {
    return { cache: true, ttlMs: 20_000, swrMs: 120_000 };
  }
  if (path === '/api/endgames' || path.startsWith('/api/endgames/')) {
    return { cache: true, ttlMs: 30_000, swrMs: 180_000 };
  }
  if (path === '/api/tournaments' || path.startsWith('/api/tournaments/')) {
    return { cache: true, ttlMs: 15_000, swrMs: 90_000 };
  }
  if (path === '/api/studies' || path.startsWith('/api/studies/')) {
    return { cache: true, ttlMs: 20_000, swrMs: 120_000 };
  }
  if (path === '/api/books' || path.startsWith('/api/books/')) {
    return { cache: true, ttlMs: 20_000, swrMs: 120_000 };
  }
  if (path === '/api/broadcasts' || path.startsWith('/api/broadcasts/')) {
    return { cache: true, ttlMs: 20_000, swrMs: 90_000 };
  }
  if (path === '/api/engines' || path === '/api/coach/llm-status') {
    return { cache: true, ttlMs: 30_000, swrMs: 180_000 };
  }

  return { cache: false, ttlMs: 0, swrMs: 0 };
}

const MUTATION_INVALIDATION_MAP: Readonly<Record<string, readonly string[]>> = {
  '/api/profile': ['/api/profile', '/api/dashboard'],
  '/api/games': ['/api/games', '/api/dashboard'],
  '/api/puzzles': ['/api/puzzles', '/api/dashboard', '/api/profile', '/api/fsrs'],
  '/api/fsrs': ['/api/fsrs', '/api/dashboard', '/api/repertoires', '/api/puzzles/stats'],
  '/api/endgames': ['/api/endgames', '/api/dashboard'],
  '/api/curriculum': ['/api/curriculum', '/api/dashboard'],
  '/api/diagnostic': ['/api/diagnostic', '/api/dashboard', '/api/profile'],
  '/api/calculation': ['/api/calculation', '/api/dashboard'],
  '/api/repertoires': ['/api/repertoires', '/api/fsrs', '/api/dashboard'],
  '/api/tournaments': ['/api/tournaments', '/api/games', '/api/dashboard'],
  '/api/studies': ['/api/studies'],
  '/api/books': ['/api/books'],
  '/api/vision': ['/api/books'],
  '/api/engines': ['/api/engines'],
  '/api/coach': ['/api/coach/llm-status'],
};

function getInvalidationPrefixesForMutation(url: string): readonly string[] {
  const path = getUrlPathname(url);

  // Read-only compute POSTs do not mutate cached domain state
  if (
    path === '/api/engines/threat' ||
    path === '/api/engines/evaluate' ||
    path === '/api/sparring/move' ||
    path === '/api/sparring/coach-check' ||
    path === '/api/coach/explain' ||
    path === '/api/opponents/scout' ||
    path.startsWith('/api/blood/')
  ) {
    return [];
  }

  const segments = path.split('/').filter(Boolean);
  if (segments.length >= 2 && segments[0] === 'api') {
    const root = `/api/${segments[1]}`;
    const mapped = MUTATION_INVALIDATION_MAP[root];
    if (mapped) return mapped;
    return [root, '/api/dashboard'];
  }
  return [path];
}

/**
 * Invalidates cached GET/SWR entries matching one or more URL prefixes (or all generic GET
 * entries when called without arguments) and marks matching in-flight GETs stale so they
 * cannot repopulate the cache with pre-mutation data.
 */
export function invalidateApiCache(prefixOrPrefixes?: string | readonly string[]): number {
  if (!prefixOrPrefixes) {
    const count = genericGetCache.size;
    genericGetCache.clear();
    for (const entry of inFlightGets.values()) {
      entry.invalidated = true;
    }
    inFlightGets.clear();
    return count;
  }

  const prefixes = typeof prefixOrPrefixes === 'string' ? [prefixOrPrefixes] : prefixOrPrefixes;
  if (prefixes.length === 0) return 0;

  const matchesAny = (key: string): boolean => prefixes.some((p) => matchesCachePrefix(key, p));

  const removed = genericGetCache.deleteWhere((key) => matchesAny(key));
  for (const [key, entry] of inFlightGets) {
    if (matchesAny(key) || matchesAny(entry.cacheKey)) {
      entry.invalidated = true;
      inFlightGets.delete(key);
    }
  }
  return removed;
}

function storeSwrEntry(cacheKey: string, data: unknown, ttlMs: number, swrMs: number): void {
  const now = Date.now();
  const safeSwr = Math.max(0, swrMs);
  const totalTtl = ttlMs > 0 ? ttlMs + safeSwr : 0;
  genericGetCache.set(
    cacheKey,
    {
      value: data,
      freshUntil: ttlMs > 0 ? now + ttlMs : 0,
      staleUntil: totalTtl > 0 ? now + totalTtl : 0,
    },
    totalTtl
  );
}

function createLinkedSignal(
  externalSignal: AbortSignal | undefined,
  laneController: AbortController | undefined
): { signal: AbortSignal | undefined; cleanup: () => void } {
  if (!externalSignal && !laneController) {
    return { signal: undefined, cleanup: () => {} };
  }
  if (!externalSignal) {
    return { signal: laneController?.signal, cleanup: () => {} };
  }
  if (!laneController) {
    return { signal: externalSignal, cleanup: () => {} };
  }

  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.any === 'function') {
    return {
      signal: AbortSignal.any([externalSignal, laneController.signal]),
      cleanup: () => {},
    };
  }

  const combined = new AbortController();
  const abortCombined = () => combined.abort();

  if (externalSignal.aborted || laneController.signal.aborted) {
    combined.abort();
    return { signal: combined.signal, cleanup: () => {} };
  }

  externalSignal.addEventListener('abort', abortCombined, { once: true });
  laneController.signal.addEventListener('abort', abortCombined, { once: true });

  return {
    signal: combined.signal,
    cleanup: () => {
      externalSignal.removeEventListener('abort', abortCombined);
      laneController.signal.removeEventListener('abort', abortCombined);
    },
  };
}

async function rawFetchJson<T>(url: string, options?: FetchInitWithPriority): Promise<T> {
  const headers: Record<string, string> = {};
  if (options?.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, {
    ...options,
    headers: {
      ...headers,
      ...(options?.headers as Record<string, string> | undefined),
    },
  } as RequestInit);

  if (!res.ok) {
    let msg = `Error HTTP ${res.status}`;
    let code: string | undefined;
    try {
      const data = (await res.json()) as {
        error?: string | { code?: string; message?: string };
        message?: string;
      };
      if (typeof data.error === 'string') {
        msg = data.error;
      } else if (data.error && typeof data.error === 'object') {
        msg = data.error.message || msg;
        code = data.error.code;
      } else if (data.message) {
        msg = data.message;
      }
    } catch {
      // keep fallback
    }
    throw new ApiError(res.status, msg, code);
  }

  return (await res.json()) as T;
}

function abortLaneIfActive(laneKey: string): void {
  const active = activeLanes.get(laneKey);
  if (active) {
    activeLanes.delete(laneKey);
    active.controller.abort();
  }
}

function startOrJoinInFlightGet(
  url: string,
  opts: {
    allowCache: boolean;
    cacheKey: string;
    ttlMs: number;
    swrMs: number;
    priority?: 'high' | 'low' | 'auto';
  }
): InFlightGetEntry {
  const existing = inFlightGets.get(url);
  if (existing && !existing.invalidated) {
    if (opts.allowCache && !existing.allowCache) {
      existing.allowCache = true;
      existing.ttlMs = opts.ttlMs;
      existing.swrMs = opts.swrMs;
      existing.cacheKey = opts.cacheKey;
    }
    return existing;
  }

  const controller = new AbortController();
  const fetchInit: FetchInitWithPriority = { signal: controller.signal };
  if (opts.priority) {
    fetchInit.priority = opts.priority;
  }

  const entry: InFlightGetEntry = {
    promise: Promise.resolve(undefined),
    controller,
    subscribers: 0,
    invalidated: false,
    allowCache: opts.allowCache,
    ttlMs: opts.ttlMs,
    swrMs: opts.swrMs,
    cacheKey: opts.cacheKey,
  };

  entry.promise = rawFetchJson<unknown>(url, fetchInit)
    .then((data) => {
      if (!entry.invalidated && entry.allowCache) {
        storeSwrEntry(entry.cacheKey, data, entry.ttlMs, entry.swrMs);
      }
      return data;
    })
    .finally(() => {
      if (inFlightGets.get(url) === entry) {
        inFlightGets.delete(url);
      }
    });

  // Prevent unhandled rejection when every caller aborts before the shared fetch rejects
  entry.promise.catch(() => {});
  inFlightGets.set(url, entry);
  return entry;
}

function attachCallerToInFlight<T>(
  url: string,
  entry: InFlightGetEntry,
  callerSignal: AbortSignal | undefined,
  onFinally?: () => void
): Promise<T> {
  entry.subscribers += 1;

  const releaseSubscriber = (abortIfEmpty: boolean): void => {
    entry.subscribers = Math.max(0, entry.subscribers - 1);
    if (abortIfEmpty && entry.subscribers === 0 && !entry.controller.signal.aborted) {
      if (inFlightGets.get(url) === entry) {
        inFlightGets.delete(url);
      }
      entry.controller.abort();
    }
    onFinally?.();
  };

  if (!callerSignal) {
    return (entry.promise as Promise<T>).finally(() => {
      releaseSubscriber(false);
    });
  }

  if (callerSignal.aborted) {
    releaseSubscriber(true);
    return Promise.reject(makeAbortError());
  }

  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      releaseSubscriber(true);
      reject(makeAbortError());
    };
    callerSignal.addEventListener('abort', onAbort, { once: true });
    (entry.promise as Promise<T>).then(
      (val) => {
        if (settled) return;
        settled = true;
        callerSignal.removeEventListener('abort', onAbort);
        releaseSubscriber(false);
        resolve(val);
      },
      (err) => {
        if (settled) return;
        settled = true;
        callerSignal.removeEventListener('abort', onAbort);
        releaseSubscriber(false);
        reject(err);
      }
    );
  });
}

function revalidateInBackground(
  url: string,
  cacheKey: string,
  ttlMs: number,
  swrMs: number,
  onRevalidate?: (freshData: unknown) => void
): void {
  const entry = startOrJoinInFlightGet(url, {
    allowCache: true,
    cacheKey,
    ttlMs,
    swrMs,
    priority: 'low',
  });
  void attachCallerToInFlight<unknown>(url, entry, undefined)
    .then((fresh) => {
      if (!entry.invalidated && onRevalidate) {
        onRevalidate(fresh);
      }
    })
    .catch(() => {
      // Background SWR refresh errors are silent; cached stale data was already delivered
    });
}

async function cachedGet<T>(url: string, options?: ApiGetOptions): Promise<T> {
  const autoRule = resolveAutoCacheRule(url);
  const urlForcesRefresh = hasForceRefreshParam(url);
  const forceRefresh = Boolean(options?.forceRefresh || urlForcesRefresh);
  const useCache = options?.cache ?? autoRule.cache;
  const ttlMs = options?.ttlMs ?? (autoRule.ttlMs || GENERIC_GET_TTL_MS);
  const swrMs = options?.staleWhileRevalidateMs ?? (options?.cache === true ? 0 : autoRule.swrMs);
  const cacheKey = urlForcesRefresh ? stripForceRefreshParams(url) : url;
  const laneKey = options?.dedupeKey ?? (options?.abortPrevious ? autoRule.defaultLane : undefined);
  const abortPrevious = options?.abortPrevious ?? Boolean(laneKey);

  if (options?.signal?.aborted) {
    throw makeAbortError();
  }

  // Explicit ?refresh=1 / forceRefresh clears stale cached siblings before fetching live data
  if (forceRefresh && useCache) {
    invalidateApiCache(cacheKey);
  }

  // 1. Instant 0.00ms LRU/SWR cache hit — also aborts any superseded in-flight lane request
  if (useCache && !forceRefresh) {
    const hit = genericGetCache.get(cacheKey);
    if (hit !== undefined) {
      if (laneKey && abortPrevious) {
        abortLaneIfActive(laneKey);
      }
      const now = Date.now();
      const isStale = hit.freshUntil > 0 && now >= hit.freshUntil;
      if (isStale && (hit.staleUntil === 0 || now < hit.staleUntil)) {
        revalidateInBackground(url, cacheKey, ttlMs, swrMs, options?.onRevalidate);
      }
      return hit.value as T;
    }
  }

  // 2. Abort any older request for a DIFFERENT URL in the same logical lane
  let laneController: AbortController | undefined;
  if (laneKey && abortPrevious) {
    const prev = activeLanes.get(laneKey);
    if (prev && prev.url !== url) {
      prev.controller.abort();
      activeLanes.delete(laneKey);
    }
    laneController = new AbortController();
    activeLanes.set(laneKey, { url, controller: laneController });
  }

  // 3. Coalesce identical concurrent GET requests across callers (even with per-caller AbortSignals)
  const { signal, cleanup } = createLinkedSignal(options?.signal, laneController);
  const entry = startOrJoinInFlightGet(url, {
    allowCache: useCache,
    cacheKey,
    ttlMs,
    swrMs,
    priority: options?.priority,
  });

  return attachCallerToInFlight<T>(url, entry, signal, () => {
    cleanup();
    if (laneKey && laneController) {
      const cur = activeLanes.get(laneKey);
      if (cur?.controller === laneController) {
        activeLanes.delete(laneKey);
      }
    }
  });
}

export async function apiRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const method = (options?.method ?? 'GET').toUpperCase();

  // Route standard GET requests through coalesced in-flight deduplication + short-TTL SWR cache
  if (
    method === 'GET' &&
    !options?.body &&
    !options?.headers &&
    options?.cache !== 'no-store' &&
    options?.cache !== 'reload'
  ) {
    return cachedGet<T>(url, { signal: options?.signal ?? undefined });
  }

  // Automatically invalidate related cached GETs on mutating requests
  if (method === 'POST' || method === 'PATCH' || method === 'PUT' || method === 'DELETE') {
    const prefixes = getInvalidationPrefixesForMutation(url);
    if (prefixes.length > 0) {
      invalidateApiCache(prefixes);
    }
    const result = await rawFetchJson<T>(url, options);
    if (prefixes.length > 0) {
      invalidateApiCache(prefixes);
    }
    return result;
  }

  return rawFetchJson<T>(url, options);
}

/**
 * Short-TTL Stale-While-Revalidate GET helper for tab views and panels.
 * Serves fresh/stale data in 0.00ms, refreshes stale entries in the background with low priority,
 * and deduplicates concurrent in-flight callers.
 */
export function fetchSwr<T>(url: string, options?: ApiSwrOptions<T>): Promise<T> {
  return cachedGet<T>(url, {
    ...options,
    cache: true,
    ttlMs: options?.ttlMs ?? SHORT_SWR_TTL_MS,
    staleWhileRevalidateMs: options?.staleWhileRevalidateMs ?? DEFAULT_SWR_MS,
    onRevalidate: options?.onRevalidate as ((freshData: unknown) => void) | undefined,
  });
}

function makeExplorerCacheKey(fen: string, source: 'masters' | 'lichess'): string {
  return `${source}|${fenToEpd(fen.trim())}`;
}

/** Synchronous 0.00ms peek into the client Opening Explorer LRU cache. */
export function getCachedExplorer(
  fen: string,
  source: 'masters' | 'lichess' = 'masters'
): OpeningExplorerResult | undefined {
  const trimmed = fen.trim();
  if (!trimmed) return undefined;
  return explorerCache.get(makeExplorerCacheKey(trimmed, source));
}

/**
 * Fetches `/api/explorer` with 256-entry LRU memoization keyed by `(source, EPD)` and
 * automatic `AbortController` cancellation of superseded rapid-scrubbing requests.
 */
export async function fetchExplorerCached(
  fen: string,
  source: 'masters' | 'lichess' = 'masters',
  opts?: { signal?: AbortSignal; laneKey?: string; forceRefresh?: boolean }
): Promise<OpeningExplorerResult> {
  const trimmed = fen.trim();
  const key = makeExplorerCacheKey(trimmed, source);
  const laneKey = opts?.laneKey ?? 'explorer';

  if (opts?.signal?.aborted) {
    throw makeAbortError();
  }

  if (!opts?.forceRefresh) {
    const hit = explorerCache.get(key);
    if (hit) {
      abortLaneIfActive(laneKey);
      return hit;
    }
  }

  const url = `/api/explorer?fen=${encodeURIComponent(trimmed)}&source=${source}`;
  const result = await cachedGet<OpeningExplorerResult>(url, {
    signal: opts?.signal,
    cache: false,
    dedupeKey: laneKey,
    abortPrevious: true,
  });

  const ttl = result.offlineFallback ? EXPLORER_OFFLINE_TTL_MS : EXPLORER_LIVE_TTL_MS;
  explorerCache.set(key, result, ttl);
  return result;
}

/** Synchronous 0.00ms peek into the client ECO lookup LRU cache. */
export function getCachedEco(fenOrEpd: string): EcoLookupResponse | undefined {
  const epd = fenToEpd(fenOrEpd.trim());
  if (!epd) return undefined;
  return ecoLookupCache.get(epd);
}

/**
 * Fetches `/api/openings/eco/lookup` with 512-entry LRU memoization keyed by EPD and
 * automatic `AbortController` cancellation of superseded rapid-scrubbing requests.
 */
export async function lookupEcoCached(
  fen: string,
  opts?: { signal?: AbortSignal; laneKey?: string }
): Promise<EcoLookupResponse> {
  const trimmed = fen.trim();
  const epd = fenToEpd(trimmed);
  const laneKey = opts?.laneKey ?? 'eco-lookup';

  if (!epd) {
    return { opening: null, queryMs: 0 };
  }
  if (opts?.signal?.aborted) {
    throw makeAbortError();
  }

  const hit = ecoLookupCache.get(epd);
  if (hit) {
    abortLaneIfActive(laneKey);
    return hit;
  }

  const url = `/api/openings/eco/lookup?fen=${encodeURIComponent(trimmed)}`;
  const res = await cachedGet<EcoLookupResponse>(url, {
    signal: opts?.signal,
    cache: false,
    dedupeKey: laneKey,
    abortPrevious: true,
  });
  ecoLookupCache.set(epd, res, ECO_TTL_MS);
  return res;
}

/**
 * Helper for UI modules to cancel any previous request in a local lane on rapid tab/item changes.
 */
export function createAbortableLane(): {
  nextSignal: () => AbortSignal;
  abort: () => void;
} {
  let current: AbortController | null = null;
  return {
    nextSignal() {
      current?.abort();
      current = new AbortController();
      return current.signal;
    },
    abort() {
      current?.abort();
      current = null;
    },
  };
}

export function clearApiCache(): void {
  explorerCache.clear();
  ecoLookupCache.clear();
  genericGetCache.clear();
  for (const lane of activeLanes.values()) {
    lane.controller.abort();
  }
  activeLanes.clear();
  for (const entry of inFlightGets.values()) {
    entry.invalidated = true;
    entry.controller.abort();
  }
  inFlightGets.clear();
}

export function getApiCacheStats(): {
  explorerEntries: number;
  ecoEntries: number;
  genericEntries: number;
  inFlightLanes: number;
  inFlightGets: number;
} {
  return {
    explorerEntries: explorerCache.size,
    ecoEntries: ecoLookupCache.size,
    genericEntries: genericGetCache.size,
    inFlightLanes: activeLanes.size,
    inFlightGets: inFlightGets.size,
  };
}

/** Core read endpoints warmed in parallel during browser boot before lazy routes finish mounting. */
export const BOOT_PREFETCH_URLS = ['/api/profile', '/api/dashboard', '/api/games?limit=5'] as const;

/**
 * Synchronous 0.00ms peek into the generic GET/SWR LRU cache.
 * Returns fresh or still-valid stale data if available, otherwise `undefined`.
 */
export function getCachedApiGet<T>(url: string): T | undefined {
  const cacheKey = hasForceRefreshParam(url) ? stripForceRefreshParams(url) : url;
  const hit = genericGetCache.get(cacheKey);
  if (hit === undefined) return undefined;
  const now = Date.now();
  if (hit.staleUntil > 0 && now >= hit.staleUntil) {
    return undefined;
  }
  return hit.value as T;
}

/**
 * Pre-seeds a GET request into the shared in-flight coalescing map & SWR cache without
 * blocking the caller. Subsequent `api.get(url)` calls join the already in-flight promise
 * (or receive an instant 0.00ms cache hit if it has already resolved).
 */
export function prefetchApiGet(
  url: string,
  options?: Pick<ApiGetOptions, 'priority' | 'ttlMs' | 'staleWhileRevalidateMs'>
): void {
  if (typeof fetch !== 'function') return;
  const autoRule = resolveAutoCacheRule(url);
  const cacheKey = hasForceRefreshParam(url) ? stripForceRefreshParams(url) : url;
  const ttlMs = options?.ttlMs ?? (autoRule.ttlMs || SHORT_SWR_TTL_MS);
  const swrMs = options?.staleWhileRevalidateMs ?? (autoRule.swrMs || DEFAULT_SWR_MS);

  const hit = genericGetCache.get(cacheKey);
  if (hit !== undefined) {
    const now = Date.now();
    if (hit.freshUntil === 0 || now < hit.freshUntil) {
      return;
    }
  }

  const existing = inFlightGets.get(url);
  if (existing && !existing.invalidated) {
    return;
  }

  startOrJoinInFlightGet(url, {
    allowCache: true,
    cacheKey,
    ttlMs,
    swrMs,
    priority: options?.priority,
  });
}

/**
 * Fires critical boot read endpoints in parallel via the shared in-flight coalescing map
 * so `App` and `DashboardModule` join already-in-flight promises instead of cascading.
 */
export function prefetchBootEndpoints(
  urls: readonly string[] = BOOT_PREFETCH_URLS,
  priority: 'high' | 'low' | 'auto' = 'auto'
): void {
  if (typeof fetch !== 'function') return;
  for (const url of urls) {
    prefetchApiGet(url, { priority });
  }
}

export const api = {
  get: <T>(url: string, options?: ApiGetOptions) => cachedGet<T>(url, options),
  getCached: <T>(url: string, ttlMs = GENERIC_GET_TTL_MS, options?: Omit<ApiGetOptions, 'cache' | 'ttlMs'>) =>
    cachedGet<T>(url, { ...options, cache: true, ttlMs }),
  getSwr: <T>(url: string, options?: ApiSwrOptions<T>) => fetchSwr<T>(url, options),
  peekCached: <T>(url: string) => getCachedApiGet<T>(url),
  prefetch: (url: string, options?: Pick<ApiGetOptions, 'priority' | 'ttlMs' | 'staleWhileRevalidateMs'>) =>
    prefetchApiGet(url, options),
  prefetchBoot: (urls?: readonly string[], priority?: 'high' | 'low' | 'auto') =>
    prefetchBootEndpoints(urls, priority),
  invalidate: (prefixOrPrefixes?: string | readonly string[]) => invalidateApiCache(prefixOrPrefixes),
  post: <T>(url: string, body?: unknown, options?: { signal?: AbortSignal }) =>
    apiRequest<T>(url, {
      method: 'POST',
      signal: options?.signal,
      body: body instanceof FormData ? body : JSON.stringify(body ?? {}),
    }),
  patch: <T>(url: string, body?: unknown, options?: { signal?: AbortSignal }) =>
    apiRequest<T>(url, {
      method: 'PATCH',
      signal: options?.signal,
      body: JSON.stringify(body ?? {}),
    }),
  delete: <T>(url: string, options?: { signal?: AbortSignal }) =>
    apiRequest<T>(url, { method: 'DELETE', signal: options?.signal }),
};

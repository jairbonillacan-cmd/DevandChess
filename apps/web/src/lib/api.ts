import { type EcoOpening, fenToEpd, type OpeningExplorerResult } from '@escaque/shared';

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
  /** Enable or disable the client in-memory LRU cache (auto-enabled for explorer & ECO endpoints). */
  cache?: boolean;
  /** Cache TTL in milliseconds when caching is active. */
  ttlMs?: number;
  /** Logical lane key for superseding/cancelling older in-flight requests (e.g. `'explorer'`). */
  dedupeKey?: string;
  /** When true (default when `dedupeKey` is set), aborts any older in-flight request in the same lane. */
  abortPrevious?: boolean;
}

export interface EcoLookupResponse {
  opening: EcoOpening | null;
  queryMs: number;
}

interface LruEntry<V> {
  value: V;
  expiresAt: number;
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

const explorerCache = new LruCache<string, OpeningExplorerResult>(EXPLORER_CACHE_MAX, EXPLORER_LIVE_TTL_MS);
const ecoLookupCache = new LruCache<string, EcoLookupResponse>(ECO_CACHE_MAX, ECO_TTL_MS);
const genericGetCache = new LruCache<string, unknown>(GENERIC_GET_CACHE_MAX, GENERIC_GET_TTL_MS);

interface ActiveLaneEntry {
  url: string;
  controller: AbortController;
}

const activeLanes = new Map<string, ActiveLaneEntry>();
const inFlightGets = new Map<string, Promise<unknown>>();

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

function resolveAutoCacheRule(url: string): { cache: boolean; ttlMs: number; defaultLane?: string } {
  if (url.startsWith('/api/openings/eco/lookup')) {
    return { cache: true, ttlMs: ECO_TTL_MS, defaultLane: 'eco-lookup' };
  }
  if (url.startsWith('/api/openings/eco/search')) {
    return { cache: true, ttlMs: ECO_TTL_MS };
  }
  if (url.startsWith('/api/explorer') || url.startsWith('/api/openings/explorer')) {
    return { cache: true, ttlMs: EXPLORER_LIVE_TTL_MS, defaultLane: 'explorer' };
  }
  return { cache: false, ttlMs: 0 };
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

export async function apiRequest<T>(url: string, options?: RequestInit): Promise<T> {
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
  });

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

async function cachedGet<T>(url: string, options?: ApiGetOptions): Promise<T> {
  const autoRule = resolveAutoCacheRule(url);
  const useCache = options?.cache ?? autoRule.cache;
  const ttlMs = options?.ttlMs ?? (autoRule.ttlMs || GENERIC_GET_TTL_MS);
  const laneKey = options?.dedupeKey ?? (options?.abortPrevious ? autoRule.defaultLane : undefined);
  const abortPrevious = options?.abortPrevious ?? Boolean(laneKey);

  if (options?.signal?.aborted) {
    throw makeAbortError();
  }

  // 1. Instant 0.00ms LRU cache hit — also aborts any superseded in-flight lane request
  if (useCache) {
    const hit = genericGetCache.get(url);
    if (hit !== undefined) {
      if (laneKey && abortPrevious) {
        abortLaneIfActive(laneKey);
      }
      return hit as T;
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

  // 3. Deduplicate concurrent identical GETs when no caller-specific abort lane conflicts
  if (!laneController && !options?.signal) {
    const existing = inFlightGets.get(url);
    if (existing) {
      return existing as Promise<T>;
    }
  }

  const { signal, cleanup } = createLinkedSignal(options?.signal, laneController);
  const requestPromise = apiRequest<T>(url, signal ? { signal } : undefined)
    .then((data) => {
      if (useCache) {
        genericGetCache.set(url, data, ttlMs);
      }
      return data;
    })
    .finally(() => {
      cleanup();
      if (laneKey && laneController) {
        const cur = activeLanes.get(laneKey);
        if (cur?.controller === laneController) {
          activeLanes.delete(laneKey);
        }
      }
      if (inFlightGets.get(url) === requestPromise) {
        inFlightGets.delete(url);
      }
    });

  if (!laneController && !options?.signal) {
    inFlightGets.set(url, requestPromise);
  }

  return requestPromise;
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
  inFlightGets.clear();
}

export function getApiCacheStats(): {
  explorerEntries: number;
  ecoEntries: number;
  genericEntries: number;
  inFlightLanes: number;
} {
  return {
    explorerEntries: explorerCache.size,
    ecoEntries: ecoLookupCache.size,
    genericEntries: genericGetCache.size,
    inFlightLanes: activeLanes.size,
  };
}

export const api = {
  get: <T>(url: string, options?: ApiGetOptions) => cachedGet<T>(url, options),
  getCached: <T>(url: string, ttlMs = GENERIC_GET_TTL_MS, options?: Omit<ApiGetOptions, 'cache' | 'ttlMs'>) =>
    cachedGet<T>(url, { ...options, cache: true, ttlMs }),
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

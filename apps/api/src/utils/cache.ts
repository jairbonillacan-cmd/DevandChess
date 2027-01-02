import type { GameRecord, UserProfile } from '@escaque/shared';

export interface BoundedLruOptions {
  maxEntries: number;
  /** Optional time-to-live in milliseconds. Omit or <= 0 for non-expiring entries. */
  ttlMs?: number;
  /** Optional extra window (ms) after `ttlMs` where `getWithState` may still serve stale values (SWR). */
  staleTtlMs?: number;
}

export interface LruLookupState<V> {
  value: V;
  stale: boolean;
}

export interface BoundedLruStats {
  size: number;
  maxEntries: number;
  hits: number;
  misses: number;
  evictions: number;
}

interface LruEntry<V> {
  value: V;
  expiresAt: number;
  staleExpiresAt: number;
}

/**
 * O(1) Map-backed bounded LRU cache with optional TTL and stale-while-revalidate (SWR) window.
 * Preserves `null` values as valid cached entries (`undefined` signals a cache miss).
 */
export class BoundedLruCache<K, V> {
  private readonly maxEntries: number;
  private readonly defaultTtlMs: number | undefined;
  private readonly staleTtlMs: number;
  private readonly map = new Map<K, LruEntry<V>>();
  private hits = 0;
  private misses = 0;
  private evictions = 0;

  constructor(options: number | BoundedLruOptions) {
    if (typeof options === 'number') {
      this.maxEntries = Math.max(1, Math.trunc(options));
      this.defaultTtlMs = undefined;
      this.staleTtlMs = 0;
    } else {
      this.maxEntries = Math.max(1, Math.trunc(options.maxEntries));
      this.defaultTtlMs =
        options.ttlMs !== undefined && Number.isFinite(options.ttlMs) && options.ttlMs > 0
          ? options.ttlMs
          : undefined;
      this.staleTtlMs =
        options.staleTtlMs !== undefined && Number.isFinite(options.staleTtlMs) && options.staleTtlMs > 0
          ? options.staleTtlMs
          : 0;
    }
  }

  get size(): number {
    return this.map.size;
  }

  get(key: K, now = Date.now()): V | undefined {
    const entry = this.map.get(key);
    if (!entry) {
      this.misses++;
      return undefined;
    }
    if (now >= entry.staleExpiresAt) {
      this.map.delete(key);
      this.misses++;
      return undefined;
    }
    if (now >= entry.expiresAt) {
      this.misses++;
      return undefined;
    }
    // Promote to most-recently-used
    this.map.delete(key);
    this.map.set(key, entry);
    this.hits++;
    return entry.value;
  }

  /**
   * Stale-aware lookup for SWR callers. Returns `{ value, stale }` while within `ttlMs + staleTtlMs`,
   * or `null` when absent or completely expired.
   */
  getWithState(key: K, now = Date.now()): LruLookupState<V> | null {
    const entry = this.map.get(key);
    if (!entry) {
      this.misses++;
      return null;
    }
    if (now >= entry.staleExpiresAt) {
      this.map.delete(key);
      this.misses++;
      return null;
    }
    this.map.delete(key);
    this.map.set(key, entry);
    this.hits++;
    return {
      value: entry.value,
      stale: now >= entry.expiresAt,
    };
  }

  has(key: K, now = Date.now()): boolean {
    const entry = this.map.get(key);
    if (!entry) return false;
    if (now >= entry.staleExpiresAt) {
      this.map.delete(key);
      return false;
    }
    return now < entry.expiresAt;
  }

  peek(key: K, now = Date.now()): V | undefined {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (now >= entry.staleExpiresAt) {
      this.map.delete(key);
      return undefined;
    }
    if (now >= entry.expiresAt) return undefined;
    return entry.value;
  }

  set(key: K, value: V, ttlMsOverride?: number, now = Date.now()): void {
    const ttl =
      ttlMsOverride !== undefined
        ? Number.isFinite(ttlMsOverride) && ttlMsOverride > 0
          ? ttlMsOverride
          : undefined
        : this.defaultTtlMs;
    const expiresAt = ttl !== undefined ? now + ttl : Number.POSITIVE_INFINITY;
    const staleExpiresAt = Number.isFinite(expiresAt)
      ? expiresAt + this.staleTtlMs
      : Number.POSITIVE_INFINITY;

    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) {
        this.map.delete(oldestKey);
        this.evictions++;
      }
    }

    this.map.set(key, { value, expiresAt, staleExpiresAt });
  }

  delete(key: K): boolean {
    return this.map.delete(key);
  }

  clear(): void {
    this.map.clear();
  }

  *values(): IterableIterator<V> {
    for (const entry of this.map.values()) {
      yield entry.value;
    }
  }

  prune(now = Date.now()): number {
    let removed = 0;
    for (const [key, entry] of this.map) {
      if (now >= entry.staleExpiresAt) {
        this.map.delete(key);
        removed++;
      }
    }
    return removed;
  }

  getStats(): BoundedLruStats {
    return {
      size: this.map.size,
      maxEntries: this.maxEntries,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
    };
  }
}

export function createLruCache<K, V>(options: number | BoundedLruOptions): BoundedLruCache<K, V> {
  return new BoundedLruCache<K, V>(options);
}

/**
 * Deduplicates concurrent async operations sharing the same key.
 * Automatically clears the key once the promise settles (resolve or reject).
 */
export class InFlightCoalescer {
  private readonly pending = new Map<string, Promise<unknown>>();

  run<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
    const existing = this.pending.get(key);
    if (existing) {
      return existing as Promise<T>;
    }

    let raw: Promise<T>;
    try {
      raw = Promise.resolve(fetcher());
    } catch (err) {
      return Promise.reject(err);
    }

    const tracked = raw.finally(() => {
      if (this.pending.get(key) === tracked) {
        this.pending.delete(key);
      }
    });
    this.pending.set(key, tracked);
    return tracked;
  }

  has(key: string): boolean {
    return this.pending.has(key);
  }

  get size(): number {
    return this.pending.size;
  }

  delete(key: string): boolean {
    return this.pending.delete(key);
  }

  clear(): void {
    this.pending.clear();
  }
}

export function createInFlightCoalescer(): InFlightCoalescer {
  return new InFlightCoalescer();
}

const defaultInFlight = new InFlightCoalescer();

/**
 * Coalesces concurrent async requests under `key` so only one `fetcher()` runs in flight.
 */
export function coalesceInFlight<T>(
  key: string,
  fetcher: () => Promise<T>,
  coalescer: InFlightCoalescer = defaultInFlight
): Promise<T> {
  return coalescer.run(key, fetcher);
}

export interface PuzzleStatsSnapshot {
  totalInParquet: number;
  minRating: number;
  maxRating: number;
  solvedToday: number;
  accuracy7d: number;
  tacticalRating: number;
  ratingBuckets: Array<{ band: string; min: number; max: number; count: number }>;
}

interface ProfileCacheEntry {
  dbPath: string;
  value: UserProfile;
}

export interface GamesListCacheEntry {
  games: GameRecord[];
  serialized: string;
  etag: string;
}

const PUZZLE_STATS_TTL_MS = 15_000;
const GAMES_LIST_CACHE_MAX = 32;

let profileCache: ProfileCacheEntry | null = null;
const puzzleStatsCache = new BoundedLruCache<string, PuzzleStatsSnapshot>({
  maxEntries: 8,
  ttlMs: PUZZLE_STATS_TTL_MS,
});
let gamesCacheDbPath = '';
const gamesListCache = new BoundedLruCache<string, GamesListCacheEntry>({
  maxEntries: GAMES_LIST_CACHE_MAX,
});

export function getCachedProfile(dbPath: string): UserProfile | null {
  if (profileCache && profileCache.dbPath === dbPath) {
    return profileCache.value;
  }
  return null;
}

export function setCachedProfile(dbPath: string, value: UserProfile): void {
  profileCache = { dbPath, value };
}

export function invalidateProfileCache(): void {
  profileCache = null;
}

export function getCachedPuzzleStats(dbPath: string, dayKey: string): PuzzleStatsSnapshot | null {
  return puzzleStatsCache.get(`${dbPath}|${dayKey}`) ?? null;
}

export function setCachedPuzzleStats(dbPath: string, dayKey: string, value: PuzzleStatsSnapshot): void {
  puzzleStatsCache.set(`${dbPath}|${dayKey}`, value, PUZZLE_STATS_TTL_MS);
}

export function invalidatePuzzleStatsCache(): void {
  puzzleStatsCache.clear();
}

export function getCachedGamesList(dbPath: string, queryKey: string): GamesListCacheEntry | null {
  if (gamesCacheDbPath !== dbPath) {
    gamesListCache.clear();
    gamesCacheDbPath = dbPath;
    return null;
  }
  return gamesListCache.get(queryKey) ?? null;
}

export function setCachedGamesList(dbPath: string, queryKey: string, entry: GamesListCacheEntry): void {
  if (gamesCacheDbPath !== dbPath) {
    gamesListCache.clear();
    gamesCacheDbPath = dbPath;
  }
  gamesListCache.set(queryKey, entry);
}

export function invalidateGamesCache(): void {
  gamesListCache.clear();
}

export function invalidateAllApiCaches(): void {
  profileCache = null;
  puzzleStatsCache.clear();
  gamesListCache.clear();
  defaultInFlight.clear();
}

import { Chess } from 'chess.js';
import type { Key } from 'chessground/types';

export const CHESS_CACHE_MAX = 512;

export interface CachedPositionInfo {
  readonly fen: string;
  readonly valid: boolean;
  readonly turnColor: 'white' | 'black';
  readonly inCheck: boolean;
  readonly dests: ReadonlyMap<Key, Key[]>;
  readonly promotionPairs: ReadonlySet<string>;
}

const positionCache = new Map<string, CachedPositionInfo>();
let cacheHits = 0;
let cacheMisses = 0;

function computePositionInfo(fen: string): CachedPositionInfo {
  const dests = new Map<Key, Key[]>();
  const promotionPairs = new Set<string>();
  let valid = false;
  let inCheck = false;
  let turnColor: 'white' | 'black' = fen.split(' ')[1] === 'b' ? 'black' : 'white';

  try {
    const chess = new Chess(fen);
    valid = true;
    inCheck = chess.inCheck();
    turnColor = chess.turn() === 'w' ? 'white' : 'black';

    for (const m of chess.moves({ verbose: true })) {
      const from = m.from as Key;
      const to = m.to as Key;
      let list = dests.get(from);
      if (!list) {
        list = [];
        dests.set(from, list);
      }
      if (!list.includes(to)) {
        list.push(to);
      }
      if (m.promotion) {
        promotionPairs.add(`${from}:${to}`);
      }
    }
  } catch {
    // Partial or invalid FEN while editing a board setup
  }

  return {
    fen,
    valid,
    turnColor,
    inCheck,
    dests,
    promotionPairs,
  };
}

/**
 * Returns LRU-memoized position metadata (`turnColor`, `inCheck`, legal `dests`,
 * and promotion pairs) from a single `new Chess(fen)` parse. Cache holds 512 FENs.
 */
export function getCachedPositionInfo(fen: string): CachedPositionInfo {
  const key = fen.trim();
  const cached = positionCache.get(key);
  if (cached) {
    cacheHits++;
    // Promote to most-recently-used
    positionCache.delete(key);
    positionCache.set(key, cached);
    return cached;
  }

  cacheMisses++;
  const computed = computePositionInfo(key);
  if (positionCache.size >= CHESS_CACHE_MAX) {
    const oldest = positionCache.keys().next().value;
    if (oldest !== undefined) {
      positionCache.delete(oldest);
    }
  }
  positionCache.set(key, computed);
  return computed;
}

/**
 * Returns a fresh shallow `Map<Key, Key[]>` of legal Chessground destination squares
 * backed by the 512-FEN LRU cache. Shallow-cloning the Map protects the cached entry
 * from Chessground's internal `!rookCastle` dest mutation while skipping 100% of
 * `new Chess(fen)` parsing and move generation.
 */
export function computeLegalDests(fen: string): Map<Key, Key[]> {
  return new Map(getCachedPositionInfo(fen).dests);
}

/**
 * O(1) cached promotion check backed by the same 512-FEN LRU cache.
 */
export function isPromotionMoveCached(fen: string, from: string, to: string): boolean {
  return getCachedPositionInfo(fen).promotionPairs.has(`${from}:${to}`);
}

export function clearChessCache(): void {
  positionCache.clear();
  cacheHits = 0;
  cacheMisses = 0;
}

export function getChessCacheStats(): {
  size: number;
  maxSize: number;
  hits: number;
  misses: number;
} {
  return {
    size: positionCache.size,
    maxSize: CHESS_CACHE_MAX,
    hits: cacheHits,
    misses: cacheMisses,
  };
}

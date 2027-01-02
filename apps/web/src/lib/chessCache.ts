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

interface PositionCore {
  readonly valid: boolean;
  readonly turnColor: 'white' | 'black';
  readonly inCheck: boolean;
  readonly dests: ReadonlyMap<Key, Key[]>;
  readonly promotionPairs: ReadonlySet<string>;
}

const EMPTY_DESTS: ReadonlyMap<Key, Key[]> = new Map();
const EMPTY_PROMOTIONS: ReadonlySet<string> = new Set();

const positionCache = new Map<string, CachedPositionInfo>();
// Shares immutable legal-move graphs across transpositions / repetitions that share the same
// 4-field EPD (board, turn, castling, en-passant) while `positionCache` preserves the strict
// 512-FEN LRU boundary.
const epdCoreCache = new Map<string, PositionCore>();
const scratchChess = new Chess();

// Single-slot L1 hot-hit register avoids `.trim()`, `Map.get`, and redundant `delete`/`set`
// when consecutive calls (`getCachedPositionInfo` -> `computeLegalDests` -> `isPromotionMoveCached`)
// query the same active board FEN.
let lastRawFen = '';
let lastKey = '';
let lastInfo: CachedPositionInfo | undefined;

let cacheHits = 0;
let cacheMisses = 0;

function parseTurnFallback(fen: string): 'white' | 'black' {
  const spaceIdx = fen.indexOf(' ');
  return spaceIdx !== -1 && fen.charCodeAt(spaceIdx + 1) === 98 /* 'b' */ ? 'black' : 'white';
}

function isUnsignedIntRange(str: string, start: number, end: number, allowZero: boolean): boolean {
  if (start >= end) return false;
  let value = 0;
  for (let i = start; i < end; i++) {
    const code = str.charCodeAt(i);
    if (code < 48 || code > 57) return false;
    value = value * 10 + (code - 48);
  }
  return allowZero ? value >= 0 : value >= 1;
}

/**
 * Extracts the 4-field EPD prefix (`board turn castling ep`) without allocating a `.split()` array,
 * returning `null` unless fields 5 & 6 are valid integer clocks so invalid FENs still go through
 * `chess.js` validation verbatim.
 */
function extractValidatedEpd(fen: string): string | null {
  const len = fen.length;
  let spaces = 0;
  let fourthSpace = -1;
  let fifthSpace = -1;

  for (let i = 0; i < len; i++) {
    if (fen.charCodeAt(i) === 32 /* ' ' */) {
      spaces++;
      if (spaces === 4) fourthSpace = i;
      else if (spaces === 5) fifthSpace = i;
      else if (spaces > 5) return null;
    }
  }

  if (spaces !== 5 || fourthSpace === -1 || fifthSpace === -1) return null;
  if (!isUnsignedIntRange(fen, fourthSpace + 1, fifthSpace, true)) return null;
  if (!isUnsignedIntRange(fen, fifthSpace + 1, len, false)) return null;
  return fen.slice(0, fourthSpace);
}

function getOrComputeCore(fen: string): PositionCore {
  const epd = extractValidatedEpd(fen);
  if (epd !== null) {
    const shared = epdCoreCache.get(epd);
    if (shared !== undefined) {
      epdCoreCache.delete(epd);
      epdCoreCache.set(epd, shared);
      return shared;
    }
  }

  let valid = false;
  let inCheck = false;
  let turnColor: 'white' | 'black' = parseTurnFallback(fen);
  let dests: Map<Key, Key[]> | null = null;
  let promotionPairs: Set<string> | null = null;

  if (fen.length > 0) {
    try {
      scratchChess.load(fen);
      valid = true;
      inCheck = scratchChess.inCheck();
      turnColor = scratchChess.turn() === 'w' ? 'white' : 'black';

      const moves = scratchChess.moves({ verbose: true });
      if (moves.length > 0) {
        dests = new Map<Key, Key[]>();
        for (let i = 0; i < moves.length; i++) {
          const m = moves[i];
          const from = m.from as Key;
          const to = m.to as Key;
          let list = dests.get(from);
          if (list === undefined) {
            list = [to];
            dests.set(from, list);
          } else if (!m.promotion || !list.includes(to)) {
            list.push(to);
          }
          if (m.promotion) {
            if (promotionPairs === null) {
              promotionPairs = new Set<string>();
            }
            promotionPairs.add(`${from}:${to}`);
          }
        }
      }
    } catch {
      // Partial or invalid FEN while editing a board setup
    }
  }

  const core: PositionCore = {
    valid,
    turnColor,
    inCheck,
    dests: dests ?? EMPTY_DESTS,
    promotionPairs: promotionPairs ?? EMPTY_PROMOTIONS,
  };

  if (epd !== null && valid) {
    if (epdCoreCache.size >= CHESS_CACHE_MAX) {
      const oldestEpd = epdCoreCache.keys().next().value;
      if (oldestEpd !== undefined) {
        epdCoreCache.delete(oldestEpd);
      }
    }
    epdCoreCache.set(epd, core);
  }

  return core;
}

function computePositionInfo(fen: string): CachedPositionInfo {
  const core = getOrComputeCore(fen);
  return {
    fen,
    valid: core.valid,
    turnColor: core.turnColor,
    inCheck: core.inCheck,
    dests: core.dests,
    promotionPairs: core.promotionPairs,
  };
}

/**
 * Returns LRU-memoized position metadata (`turnColor`, `inCheck`, legal `dests`,
 * and promotion pairs) from a single `scratchChess.load(fen)` parse. Cache holds 512 FENs.
 */
export function getCachedPositionInfo(fen: string): CachedPositionInfo {
  if (lastInfo !== undefined && (fen === lastRawFen || fen === lastKey)) {
    cacheHits++;
    return lastInfo;
  }

  const key = fen.trim();
  if (lastInfo !== undefined && key === lastKey) {
    cacheHits++;
    lastRawFen = fen;
    return lastInfo;
  }

  const cached = positionCache.get(key);
  if (cached !== undefined) {
    cacheHits++;
    // Promote to most-recently-used (only runs when entry wasn't already the L1 tail)
    positionCache.delete(key);
    positionCache.set(key, cached);
    lastRawFen = fen;
    lastKey = key;
    lastInfo = cached;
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
  lastRawFen = fen;
  lastKey = key;
  lastInfo = computed;
  return computed;
}

/**
 * Returns a fresh `Map<Key, Key[]>` of legal Chessground destination squares
 * backed by the 512-FEN LRU cache. Clones both the Map and target arrays to protect
 * cached entries from Chessground's internal dest mutations while skipping 100% of
 * `chess.js` parsing and move generation.
 */
export function computeLegalDests(fen: string): Map<Key, Key[]> {
  const src = getCachedPositionInfo(fen).dests;
  const out = new Map<Key, Key[]>();
  for (const [from, targets] of src) {
    out.set(from, targets.slice());
  }
  return out;
}

/**
 * O(1) cached promotion check backed by the same 512-FEN LRU cache.
 */
export function isPromotionMoveCached(fen: string, from: string, to: string): boolean {
  const promos = getCachedPositionInfo(fen).promotionPairs;
  return promos.size > 0 && promos.has(`${from}:${to}`);
}

export function clearChessCache(): void {
  positionCache.clear();
  epdCoreCache.clear();
  lastRawFen = '';
  lastKey = '';
  lastInfo = undefined;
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

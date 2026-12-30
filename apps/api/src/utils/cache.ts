import type { UserProfile } from '@escaque/shared';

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

interface PuzzleStatsCacheEntry {
  dbPath: string;
  dayKey: string;
  expiresAt: number;
  value: PuzzleStatsSnapshot;
}

const PUZZLE_STATS_TTL_MS = 15_000;

let profileCache: ProfileCacheEntry | null = null;
let puzzleStatsCache: PuzzleStatsCacheEntry | null = null;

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
  if (
    puzzleStatsCache &&
    puzzleStatsCache.dbPath === dbPath &&
    puzzleStatsCache.dayKey === dayKey &&
    puzzleStatsCache.expiresAt > Date.now()
  ) {
    return puzzleStatsCache.value;
  }
  return null;
}

export function setCachedPuzzleStats(dbPath: string, dayKey: string, value: PuzzleStatsSnapshot): void {
  puzzleStatsCache = {
    dbPath,
    dayKey,
    expiresAt: Date.now() + PUZZLE_STATS_TTL_MS,
    value,
  };
}

export function invalidatePuzzleStatsCache(): void {
  puzzleStatsCache = null;
}

export function invalidateAllApiCaches(): void {
  profileCache = null;
  puzzleStatsCache = null;
}

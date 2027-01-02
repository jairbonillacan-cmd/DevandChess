import fs from 'node:fs';
import type { DuckDBConnection, DuckDBInstance } from '@duckdb/node-api';
import { type EcoOpening, type PuzzleRecord, translateTheme } from '@escaque/shared';
import { ECO_PARQUET_PATH, PUZZLES_PARQUET_PATH } from '../paths.js';
import { BoundedLruCache, InFlightCoalescer } from '../utils/cache.js';

let duckdbModulePromise: Promise<typeof import('@duckdb/node-api')> | null = null;

function loadDuckDbModule(): Promise<typeof import('@duckdb/node-api')> {
  if (!duckdbModulePromise) {
    duckdbModulePromise = import('@duckdb/node-api').catch((err) => {
      duckdbModulePromise = null;
      throw err;
    });
  }
  return duckdbModulePromise;
}

function escapeSqlLiteralPath(filePath: string): string {
  return filePath.replace(/\\/g, '/').replace(/'/g, "''");
}

function mapPuzzleRow(row: Record<string, unknown>): PuzzleRecord {
  return {
    id: String(row.id),
    fen: String(row.fen),
    movesUci: String(row.moves_uci || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean),
    rating: Number(row.rating),
    ratingDeviation: row.rating_deviation !== undefined ? Number(row.rating_deviation) : undefined,
    popularity: Number(row.popularity ?? 0),
    nbPlays: row.nb_plays !== undefined ? Number(row.nb_plays) : undefined,
    themes: String(row.themes || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean),
    openingTags: String(row.opening_tags || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean),
    gameUrl: row.game_url ? String(row.game_url) : undefined,
  };
}

interface EcoCatalogEntry {
  opening: EcoOpening;
  nameLc: string;
  nameEsLc: string;
  ecoLc: string;
  ecoUc: string;
}

export interface PuzzleMetadataResult {
  totalInParquet: number;
  minRating: number;
  maxRating: number;
  ratingBuckets: Array<{ band: string; min: number; max: number; count: number }>;
}

export interface PuzzleSliceStats {
  count: number;
  minRating: number;
  maxRating: number;
  avgRating: number;
  queryMs: number;
}

class DuckDbAnalytics {
  private instance: DuckDBInstance | null = null;
  private conn: DuckDBConnection | null = null;
  private initPromise: Promise<void> | null = null;
  private prewarmPromise: Promise<void> | null = null;
  private puzzlesReady = false;
  private ecoReady = false;
  private warmed = false;
  private initMs = 0;

  private ecoByEpd = new Map<string, EcoOpening>();
  private ecoCatalog: EcoCatalogEntry[] = [];

  private readonly ecoLookupCache = new BoundedLruCache<string, EcoOpening | null>({
    maxEntries: 1024,
  });
  private readonly ecoSearchCache = new BoundedLruCache<
    string,
    { openings: EcoOpening[]; totalCount: number }
  >({
    maxEntries: 512,
  });
  private readonly ecoBatchCache = new BoundedLruCache<string, Array<[string, EcoOpening]>>({
    maxEntries: 256,
  });
  private readonly puzzleStatsCache = new BoundedLruCache<string, unknown>({
    maxEntries: 256,
  });
  private readonly puzzleByIdCache = new BoundedLruCache<string, PuzzleRecord>({
    maxEntries: 2048,
  });
  private readonly inFlight = new InFlightCoalescer();

  async ensureReady(): Promise<DuckDBConnection> {
    if (this.conn) return this.conn;
    if (!this.initPromise) {
      this.initPromise = this.initialize().catch((err) => {
        this.initPromise = null;
        throw err;
      });
    }
    await this.initPromise;
    return this.conn!;
  }

  private async initialize(): Promise<void> {
    const t0 = performance.now();
    // Lazy-load the native @duckdb/node-api binding on first initialization so importing
    // the API server module never stalls cold HTTP port binding.
    const { DuckDBInstance: DuckDbCtor } = await loadDuckDbModule();

    // Single-threaded in-memory DuckDB minimizes thread-sync latency on 50k-row tables
    // and leaves CPU cores free for Stockfish 19 / Maia-3 inference.
    this.instance = await DuckDbCtor.create(':memory:', {
      memory_limit: '512MB',
      threads: '1',
    });
    this.conn = await this.instance.connect();

    // Materialize the small 3,865-row ECO catalog FIRST (~70ms) so opening lookups
    // become instant in RAM even while the 50,000-row puzzles table finishes loading.
    if (fs.existsSync(ECO_PARQUET_PATH)) {
      const ePath = escapeSqlLiteralPath(ECO_PARQUET_PATH);
      await this.conn.run(`
        CREATE OR REPLACE TABLE eco_v AS
        SELECT eco, name, name_es, pgn, uci, epd
        FROM read_parquet('${ePath}')
        ORDER BY eco ASC, LENGTH(uci) ASC
      `);

      // Columnar read avoids allocating 3,865 intermediate JS row objects across N-API
      const ecoReader = await this.conn.runAndReadAll('SELECT eco, name, name_es, pgn, uci, epd FROM eco_v');
      const cols = ecoReader.getColumns();
      const ecoCol = cols[0] ?? [];
      const nameCol = cols[1] ?? [];
      const nameEsCol = cols[2] ?? [];
      const pgnCol = cols[3] ?? [];
      const uciCol = cols[4] ?? [];
      const epdCol = cols[5] ?? [];
      const rowCount = ecoCol.length;

      const byEpd = new Map<string, EcoOpening>();
      const catalog: EcoCatalogEntry[] = new Array(rowCount);
      for (let i = 0; i < rowCount; i++) {
        const eco = String(ecoCol[i] ?? '');
        const name = String(nameCol[i] ?? '');
        const nameEs = String(nameEsCol[i] ?? '');
        const pgn = String(pgnCol[i] ?? '');
        const uci = String(uciCol[i] ?? '');
        const epd = String(epdCol[i] ?? '');
        const opening: EcoOpening = { eco, name, nameEs, pgn, uci, epd };
        if (!byEpd.has(epd)) {
          byEpd.set(epd, opening);
        }
        catalog[i] = {
          opening,
          nameLc: name.toLowerCase(),
          nameEsLc: nameEs.toLowerCase(),
          ecoLc: eco.toLowerCase(),
          ecoUc: eco.toUpperCase(),
        };
      }
      this.ecoByEpd = byEpd;
      this.ecoCatalog = catalog;
      this.puzzleStatsCache.set('eco:count', catalog.length);
      this.ecoReady = true;
    }

    if (fs.existsSync(PUZZLES_PARQUET_PATH)) {
      const pPath = escapeSqlLiteralPath(PUZZLES_PARQUET_PATH);
      await this.conn.run(`
        CREATE OR REPLACE TABLE puzzles_v AS
        WITH raw AS (
          SELECT
            id,
            fen,
            moves_uci,
            rating,
            rating_deviation,
            popularity,
            nb_plays,
            themes,
            game_url,
            opening_tags,
            string_split(COALESCE(themes, ''), ' ') AS themes_list
          FROM read_parquet('${pPath}')
        )
        SELECT
          *,
          (
            list_contains(themes_list, 'short')
            OR list_contains(themes_list, 'oneMove')
            OR list_contains(themes_list, 'mateIn1')
            OR list_contains(themes_list, 'mateIn2')
          ) AS is_blindfold
        FROM raw
        ORDER BY rating ASC
      `);
      await this.conn.run('CREATE INDEX idx_puzzles_id ON puzzles_v(id)');
      this.puzzlesReady = true;
    }

    this.initMs = Number((performance.now() - t0).toFixed(2));
  }

  /**
   * Background pre-warmer: materializes DuckDB RAM tables and primes puzzle metadata,
   * theme aggregates, and ECO indexes so even the VERY FIRST request is sub-millisecond.
   */
  prewarm(): Promise<void> {
    if (this.warmed) return Promise.resolve();
    if (!this.prewarmPromise) {
      this.prewarmPromise = (async () => {
        try {
          await this.ensureReady();
          if (!this.conn) return;
          await Promise.all([
            this.puzzlesReady ? this.getPuzzleMetadata() : Promise.resolve(),
            this.puzzlesReady ? this.getPuzzleThemes() : Promise.resolve(),
            this.ecoReady ? this.getEcoCount() : Promise.resolve(),
          ]);
          this.warmed = true;
        } catch {
          // Safe during rapid shutdown in tests or missing optional datasets
        } finally {
          this.prewarmPromise = null;
        }
      })();
    }
    return this.prewarmPromise;
  }

  isReady(): boolean {
    return this.puzzlesReady && this.ecoReady;
  }

  getStatus() {
    return {
      ready: this.puzzlesReady && this.ecoReady,
      materialized: this.puzzlesReady || this.ecoReady,
      warmed: this.warmed,
      initMs: this.initMs,
      puzzlesReady: this.puzzlesReady,
      ecoReady: this.ecoReady,
      puzzlesPath: PUZZLES_PARQUET_PATH,
      ecoPath: ECO_PARQUET_PATH,
    };
  }

  getCacheStats() {
    return {
      ecoLookup: this.ecoLookupCache.getStats(),
      ecoSearch: this.ecoSearchCache.getStats(),
      ecoBatch: this.ecoBatchCache.getStats(),
      puzzleStats: this.puzzleStatsCache.getStats(),
      puzzleById: this.puzzleByIdCache.getStats(),
    };
  }

  async inspectTables(): Promise<Array<{ tableName: string; tableType: string }>> {
    await this.ensureReady();
    const rows = await this.queryAll(
      "SELECT table_name, table_type FROM information_schema.tables WHERE table_name IN ('puzzles_v', 'eco_v') ORDER BY table_name"
    );
    return rows.map((r) => ({
      tableName: String(r.table_name),
      tableType: String(r.table_type),
    }));
  }

  private async queryAll(
    sql: string,
    values?: Array<string | number>
  ): Promise<Array<Record<string, unknown>>> {
    const conn = await this.ensureReady();
    const reader =
      values && values.length > 0 ? await conn.runAndReadAll(sql, values) : await conn.runAndReadAll(sql);
    return reader.getRowObjects() as Array<Record<string, unknown>>;
  }

  async getPuzzleMetadata(): Promise<PuzzleMetadataResult> {
    if (this.puzzlesReady) {
      const cached = this.puzzleStatsCache.get('puzzle:meta') as PuzzleMetadataResult | undefined;
      if (cached) return cached;
    }

    await this.ensureReady();
    if (!this.puzzlesReady) {
      return {
        totalInParquet: 0,
        minRating: 0,
        maxRating: 0,
        ratingBuckets: [],
      };
    }

    const cached = this.puzzleStatsCache.get('puzzle:meta') as PuzzleMetadataResult | undefined;
    if (cached) return cached;

    return this.inFlight.run('puzzle:meta', async () => {
      const recheck = this.puzzleStatsCache.get('puzzle:meta') as PuzzleMetadataResult | undefined;
      if (recheck) return recheck;

      // Single pass over puzzles_v computes total, min/max, and all 5 rating buckets at once
      const rows = await this.queryAll(`
        SELECT
          COUNT(*)::INTEGER AS total,
          COALESCE(MIN(rating), 0)::INTEGER AS min_rating,
          COALESCE(MAX(rating), 0)::INTEGER AS max_rating,
          COUNT(*) FILTER (WHERE rating <= 900)::INTEGER AS b1,
          COUNT(*) FILTER (WHERE rating > 900 AND rating <= 1300)::INTEGER AS b2,
          COUNT(*) FILTER (WHERE rating > 1300 AND rating <= 1700)::INTEGER AS b3,
          COUNT(*) FILTER (WHERE rating > 1700 AND rating <= 2100)::INTEGER AS b4,
          COUNT(*) FILTER (WHERE rating > 2100)::INTEGER AS b5
        FROM puzzles_v
      `);
      const s = rows[0] ?? {
        total: 0,
        min_rating: 0,
        max_rating: 0,
        b1: 0,
        b2: 0,
        b3: 0,
        b4: 0,
        b5: 0,
      };

      const meta: PuzzleMetadataResult = {
        totalInParquet: Number(s.total),
        minRating: Number(s.min_rating),
        maxRating: Number(s.max_rating),
        ratingBuckets: [
          { band: '500-900', min: 500, max: 900, count: Number(s.b1) },
          { band: '901-1300', min: 901, max: 1300, count: Number(s.b2) },
          { band: '1301-1700', min: 1301, max: 1700, count: Number(s.b3) },
          { band: '1701-2100', min: 1701, max: 2100, count: Number(s.b4) },
          { band: '2101-2700', min: 2101, max: 2700, count: Number(s.b5) },
        ],
      };
      this.puzzleStatsCache.set('puzzle:meta', meta);
      return meta;
    });
  }

  async getPuzzleThemes(): Promise<Array<{ id: string; labelEs: string; count: number }>> {
    if (this.puzzlesReady) {
      const cached = this.puzzleStatsCache.get('puzzle:themes') as
        | Array<{ id: string; labelEs: string; count: number }>
        | undefined;
      if (cached) return cached;
    }

    await this.ensureReady();
    if (!this.puzzlesReady) return [];

    const cached = this.puzzleStatsCache.get('puzzle:themes') as
      | Array<{ id: string; labelEs: string; count: number }>
      | undefined;
    if (cached) return cached;

    return this.inFlight.run('puzzle:themes', async () => {
      const recheck = this.puzzleStatsCache.get('puzzle:themes') as
        | Array<{ id: string; labelEs: string; count: number }>
        | undefined;
      if (recheck) return recheck;

      const rows = await this.queryAll(`
        SELECT theme, COUNT(*)::INTEGER AS cnt
        FROM (
          SELECT unnest(themes_list) AS theme
          FROM puzzles_v
          WHERE themes IS NOT NULL AND themes <> ''
        )
        WHERE theme <> ''
        GROUP BY theme
        ORDER BY cnt DESC
        LIMIT 80
      `);

      const themes = rows.map((r) => {
        const id = String(r.theme);
        return {
          id,
          labelEs: translateTheme(id),
          count: Number(r.cnt),
        };
      });
      this.puzzleStatsCache.set('puzzle:themes', themes);
      return themes;
    });
  }

  /**
   * Bounded LRU-cached aggregate stats for filtered puzzle slices (rating band, theme, mode).
   * Repeated queries hit RAM in <0.1ms with zero Parquet/table re-scans.
   */
  async getPuzzleSliceStats(params: {
    minRating?: number;
    maxRating?: number;
    theme?: string;
    mode?: string;
  }): Promise<PuzzleSliceStats> {
    const t0 = performance.now();
    const minRating = Math.trunc(params.minRating ?? 400);
    const maxRating = Math.trunc(params.maxRating ?? 2800);
    const theme = (params.theme ?? '').trim();
    const mode = (params.mode ?? '').trim();
    const cacheKey = `puzzle:slice:${minRating}|${maxRating}|${theme}|${mode}`;

    if (this.puzzlesReady) {
      const cached = this.puzzleStatsCache.get(cacheKey) as Omit<PuzzleSliceStats, 'queryMs'> | undefined;
      if (cached) {
        return { ...cached, queryMs: 0 };
      }
    }

    await this.ensureReady();
    if (!this.puzzlesReady) {
      return { count: 0, minRating: 0, maxRating: 0, avgRating: 0, queryMs: 0 };
    }

    const cached = this.puzzleStatsCache.get(cacheKey) as Omit<PuzzleSliceStats, 'queryMs'> | undefined;
    if (cached) {
      return { ...cached, queryMs: 0 };
    }

    const computed = await this.inFlight.run(cacheKey, async () => {
      const recheck = this.puzzleStatsCache.get(cacheKey) as Omit<PuzzleSliceStats, 'queryMs'> | undefined;
      if (recheck) return recheck;

      const where: string[] = ['rating >= $1', 'rating <= $2'];
      const values: Array<string | number> = [minRating, maxRating];
      if (theme.length > 0) {
        where.push('list_contains(themes_list, $3)');
        values.push(theme);
      }
      if (mode === 'blindfold') {
        where.push('is_blindfold');
      }

      const rows = await this.queryAll(
        `
        SELECT
          COUNT(*)::INTEGER AS cnt,
          COALESCE(MIN(rating), 0)::INTEGER AS min_rating,
          COALESCE(MAX(rating), 0)::INTEGER AS max_rating,
          COALESCE(ROUND(AVG(rating)), 0)::INTEGER AS avg_rating
        FROM puzzles_v
        WHERE ${where.join(' AND ')}
      `,
        values
      );
      const r = rows[0] ?? { cnt: 0, min_rating: 0, max_rating: 0, avg_rating: 0 };
      const stats = {
        count: Number(r.cnt),
        minRating: Number(r.min_rating),
        maxRating: Number(r.max_rating),
        avgRating: Number(r.avg_rating),
      };
      this.puzzleStatsCache.set(cacheKey, stats);
      return stats;
    });

    return {
      ...computed,
      queryMs: Number((performance.now() - t0).toFixed(2)),
    };
  }

  async queryNextPuzzles(params: {
    mode?: string;
    minRating: number;
    maxRating: number;
    theme?: string;
    excludeIds?: string[];
    limit?: number;
  }): Promise<{ puzzles: PuzzleRecord[]; queryMs: number }> {
    const t0 = performance.now();
    await this.ensureReady();
    if (!this.puzzlesReady) {
      return { puzzles: [], queryMs: 0 };
    }

    const limit = Math.max(1, Math.min(50, Math.trunc(params.limit ?? 1)));
    const where: string[] = ['rating >= $1', 'rating <= $2'];
    const values: Array<string | number> = [params.minRating, params.maxRating];
    let idx = 3;

    if (params.theme && params.theme.trim().length > 0) {
      where.push(`list_contains(themes_list, $${idx})`);
      values.push(params.theme.trim());
      idx++;
    }

    if (params.mode === 'blindfold') {
      where.push('is_blindfold');
    }

    const cleanExcludes = (params.excludeIds ?? []).filter(Boolean).slice(0, 100);
    if (cleanExcludes.length > 0) {
      const placeholders = cleanExcludes.map(() => `$${idx++}`).join(', ');
      where.push(`id NOT IN (${placeholders})`);
      values.push(...cleanExcludes);
    }

    const orderBy = params.mode === 'storm' ? 'rating ASC, random()' : 'random()';
    values.push(limit);

    const sql = `
      SELECT id, fen, moves_uci, rating, rating_deviation, popularity, nb_plays, themes, game_url, opening_tags
      FROM puzzles_v
      WHERE ${where.join(' AND ')}
      ORDER BY ${orderBy}
      LIMIT $${idx}
    `;

    let rows = await this.queryAll(sql, values);

    // Relax bounds gracefully if exact slice returned 0
    if (rows.length === 0) {
      rows = await this.queryAll(
        `
        SELECT id, fen, moves_uci, rating, rating_deviation, popularity, nb_plays, themes, game_url, opening_tags
        FROM puzzles_v
        WHERE rating >= $1 AND rating <= $2
        ORDER BY random()
        LIMIT $3
      `,
        [Math.max(400, params.minRating - 300), Math.min(2800, params.maxRating + 300), limit]
      );
    }

    const puzzles = rows.map(mapPuzzleRow);
    for (const p of puzzles) {
      this.puzzleByIdCache.set(p.id, p);
    }

    return {
      puzzles,
      queryMs: Number((performance.now() - t0).toFixed(2)),
    };
  }

  async sampleWoodpeckerPuzzles(params: {
    count: number;
    minRating: number;
    maxRating: number;
    themes?: string[];
  }): Promise<PuzzleRecord[]> {
    await this.ensureReady();
    if (!this.puzzlesReady) return [];

    const count = Math.max(5, Math.min(300, Math.trunc(params.count)));
    const where: string[] = ['rating >= $1', 'rating <= $2'];
    const values: Array<string | number> = [params.minRating, params.maxRating];
    let idx = 3;

    const cleanThemes = (params.themes ?? [])
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 12);
    if (cleanThemes.length > 0) {
      const checks = cleanThemes.map(() => `list_contains(themes_list, $${idx++})`);
      where.push(`(${checks.join(' OR ')})`);
      values.push(...cleanThemes);
    }

    values.push(count);
    const rows = await this.queryAll(
      `
      SELECT id, fen, moves_uci, rating, rating_deviation, popularity, nb_plays, themes, game_url, opening_tags
      FROM puzzles_v
      WHERE ${where.join(' AND ')}
      ORDER BY random()
      LIMIT $${idx}
    `,
      values
    );

    const puzzles = rows.map(mapPuzzleRow);
    for (const p of puzzles) {
      this.puzzleByIdCache.set(p.id, p);
    }
    return puzzles;
  }

  async getPuzzlesByIds(ids: string[]): Promise<PuzzleRecord[]> {
    if (ids.length === 0) return [];
    const cleanIds = ids.slice(0, 400);

    const resolved = new Map<string, PuzzleRecord>();
    const missingIds: string[] = [];
    for (const id of cleanIds) {
      const cached = this.puzzleByIdCache.get(id);
      if (cached) {
        resolved.set(id, cached);
      } else {
        missingIds.push(id);
      }
    }

    if (missingIds.length > 0) {
      if (!this.puzzlesReady) {
        await this.ensureReady();
      }
      if (this.puzzlesReady) {
        const uniqueMissing = [...new Set(missingIds)];
        const placeholders = uniqueMissing.map((_, i) => `$${i + 1}`).join(', ');
        const rows = await this.queryAll(
          `
          SELECT id, fen, moves_uci, rating, rating_deviation, popularity, nb_plays, themes, game_url, opening_tags
          FROM puzzles_v
          WHERE id IN (${placeholders})
        `,
          uniqueMissing
        );
        for (const r of rows) {
          const puzzle = mapPuzzleRow(r);
          this.puzzleByIdCache.set(puzzle.id, puzzle);
          resolved.set(puzzle.id, puzzle);
        }
      }
    }

    return cleanIds.map((id) => resolved.get(id)).filter((p): p is PuzzleRecord => Boolean(p));
  }

  async getEcoCount(): Promise<number> {
    if (this.ecoReady) {
      const cached = this.puzzleStatsCache.get('eco:count') as number | undefined;
      if (cached !== undefined) return cached;
    }

    await this.ensureReady();
    if (!this.ecoReady) return 0;

    const cached = this.puzzleStatsCache.get('eco:count') as number | undefined;
    if (cached !== undefined) return cached;

    return this.inFlight.run('eco:count', async () => {
      const rows = await this.queryAll('SELECT COUNT(*)::INTEGER AS cnt FROM eco_v');
      const count = Number(rows[0]?.cnt ?? 0);
      this.puzzleStatsCache.set('eco:count', count);
      return count;
    });
  }

  async lookupEcoByEpd(epd: string): Promise<{ opening: EcoOpening | null; queryMs: number }> {
    const t0 = performance.now();
    const key = epd.trim();
    if (!key) {
      return { opening: null, queryMs: 0 };
    }

    const cached = this.ecoLookupCache.get(key);
    if (cached !== undefined) {
      return { opening: cached, queryMs: 0 };
    }

    if (!this.ecoReady) {
      await this.ensureReady();
    }
    if (!this.ecoReady) {
      return { opening: null, queryMs: 0 };
    }

    const opening = this.ecoByEpd.get(key) ?? null;
    this.ecoLookupCache.set(key, opening);
    return {
      opening,
      queryMs: Number((performance.now() - t0).toFixed(2)),
    };
  }

  async lookupEcoBatchByEpds(epds: string[]): Promise<Map<string, EcoOpening>> {
    const map = new Map<string, EcoOpening>();
    if (epds.length === 0) return map;

    const unique = [...new Set(epds)].slice(0, 60);
    const cacheKey = unique.join('\n');
    const cachedPairs = this.ecoBatchCache.get(cacheKey);
    if (cachedPairs) {
      return new Map(cachedPairs);
    }

    if (!this.ecoReady) {
      await this.ensureReady();
    }
    if (!this.ecoReady) return map;

    const pairs: Array<[string, EcoOpening]> = [];
    for (const epd of unique) {
      const match = this.ecoByEpd.get(epd);
      if (match) {
        map.set(epd, match);
        pairs.push([epd, match]);
      }
    }
    this.ecoBatchCache.set(cacheKey, pairs);
    return map;
  }

  async searchEco(params: {
    q?: string;
    eco?: string;
    limit?: number;
  }): Promise<{ openings: EcoOpening[]; totalCount: number; queryMs: number }> {
    const t0 = performance.now();
    const limit = Math.max(1, Math.min(100, Math.trunc(params.limit ?? 30)));
    const qNorm = (params.q ?? '').trim().toLowerCase();
    const ecoNorm = (params.eco ?? '').trim().toUpperCase();
    const cacheKey = `${qNorm}|${ecoNorm}|${limit}`;

    const cached = this.ecoSearchCache.get(cacheKey);
    if (cached) {
      return {
        openings: cached.openings,
        totalCount: cached.totalCount,
        queryMs: 0,
      };
    }

    if (!this.ecoReady) {
      await this.ensureReady();
    }
    if (!this.ecoReady) {
      return { openings: [], totalCount: 0, queryMs: 0 };
    }

    const openings: EcoOpening[] = [];
    let totalCount = 0;

    for (let i = 0; i < this.ecoCatalog.length; i++) {
      const entry = this.ecoCatalog[i];
      if (ecoNorm.length > 0 && !entry.ecoUc.startsWith(ecoNorm)) {
        continue;
      }
      if (
        qNorm.length > 0 &&
        !entry.nameEsLc.includes(qNorm) &&
        !entry.nameLc.includes(qNorm) &&
        !entry.ecoLc.includes(qNorm)
      ) {
        continue;
      }
      totalCount++;
      if (openings.length < limit) {
        openings.push(entry.opening);
      }
    }

    this.ecoSearchCache.set(cacheKey, { openings, totalCount });

    return {
      openings,
      totalCount,
      queryMs: Number((performance.now() - t0).toFixed(2)),
    };
  }

  async close(): Promise<void> {
    this.ecoLookupCache.clear();
    this.ecoSearchCache.clear();
    this.ecoBatchCache.clear();
    this.puzzleStatsCache.clear();
    this.puzzleByIdCache.clear();
    this.inFlight.clear();
    this.ecoByEpd.clear();
    this.ecoCatalog = [];
    this.puzzlesReady = false;
    this.ecoReady = false;
    this.warmed = false;
    this.initMs = 0;
    if (this.conn) {
      this.conn.closeSync();
      this.conn = null;
    }
    if (this.instance) {
      this.instance.closeSync();
      this.instance = null;
    }
    this.initPromise = null;
    this.prewarmPromise = null;
  }
}

export const duckdb = new DuckDbAnalytics();
export const analyticsDb = duckdb;

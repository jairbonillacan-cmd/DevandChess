import fs from 'node:fs';
import { type DuckDBConnection, DuckDBInstance } from '@duckdb/node-api';
import { type EcoOpening, type PuzzleRecord, translateTheme } from '@escaque/shared';
import { ECO_PARQUET_PATH, PUZZLES_PARQUET_PATH } from '../paths.js';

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

function mapEcoRow(row: Record<string, unknown>): EcoOpening {
  return {
    eco: String(row.eco),
    name: String(row.name),
    nameEs: String(row.name_es),
    pgn: String(row.pgn),
    uci: String(row.uci),
    epd: String(row.epd),
  };
}

interface EcoCatalogEntry {
  opening: EcoOpening;
  nameLc: string;
  nameEsLc: string;
  ecoLc: string;
  ecoUc: string;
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

  private cachedThemes: Array<{ id: string; labelEs: string; count: number }> | null = null;
  private cachedPuzzleMeta: {
    totalInParquet: number;
    minRating: number;
    maxRating: number;
    ratingBuckets: Array<{ band: string; min: number; max: number; count: number }>;
  } | null = null;
  private cachedEcoCount: number | null = null;

  private ecoByEpd = new Map<string, EcoOpening>();
  private ecoCatalog: EcoCatalogEntry[] = [];
  private ecoLookupCache = new Map<string, EcoOpening | null>();
  private ecoSearchCache = new Map<string, { openings: EcoOpening[]; totalCount: number }>();

  private static readonly ECO_LOOKUP_CACHE_MAX = 500;
  private static readonly ECO_SEARCH_CACHE_MAX = 300;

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
    // Single-threaded in-memory DuckDB minimizes thread-sync latency on 50k-row tables
    // and leaves CPU cores free for Stockfish 19 / Maia-3 inference.
    this.instance = await DuckDBInstance.create(':memory:', {
      memory_limit: '512MB',
      threads: '1',
    });
    this.conn = await this.instance.connect();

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

    if (fs.existsSync(ECO_PARQUET_PATH)) {
      const ePath = escapeSqlLiteralPath(ECO_PARQUET_PATH);
      await this.conn.run(`
        CREATE OR REPLACE TABLE eco_v AS
        SELECT
          eco,
          name,
          name_es,
          pgn,
          uci,
          epd,
          LOWER(name) AS name_lc,
          LOWER(name_es) AS name_es_lc,
          LOWER(eco) AS eco_lc,
          UPPER(eco) AS eco_uc,
          LENGTH(uci) AS uci_len
        FROM read_parquet('${ePath}')
        ORDER BY eco ASC, LENGTH(uci) ASC
      `);
      await this.conn.run('CREATE INDEX idx_eco_epd ON eco_v(epd)');

      // Build O(1) EPD hash map & sorted in-memory catalog directly from the materialized RAM table
      const ecoReader = await this.conn.runAndReadAll(
        'SELECT eco, name, name_es, pgn, uci, epd, name_lc, name_es_lc, eco_lc, eco_uc FROM eco_v'
      );
      const rows = ecoReader.getRowObjects() as Array<Record<string, unknown>>;
      const byEpd = new Map<string, EcoOpening>();
      const catalog: EcoCatalogEntry[] = new Array(rows.length);
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const opening = mapEcoRow(row);
        if (!byEpd.has(opening.epd)) {
          byEpd.set(opening.epd, opening);
        }
        catalog[i] = {
          opening,
          nameLc: String(row.name_lc ?? ''),
          nameEsLc: String(row.name_es_lc ?? ''),
          ecoLc: String(row.eco_lc ?? ''),
          ecoUc: String(row.eco_uc ?? ''),
        };
      }
      this.ecoByEpd = byEpd;
      this.ecoCatalog = catalog;
      this.cachedEcoCount = catalog.length;
      this.ecoReady = true;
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

  async getPuzzleMetadata() {
    await this.ensureReady();
    if (!this.puzzlesReady) {
      return {
        totalInParquet: 0,
        minRating: 0,
        maxRating: 0,
        ratingBuckets: [],
      };
    }
    if (this.cachedPuzzleMeta) return this.cachedPuzzleMeta;

    const summaryRows = await this.queryAll(`
      SELECT
        COUNT(*)::INTEGER AS total,
        COALESCE(MIN(rating), 0)::INTEGER AS min_rating,
        COALESCE(MAX(rating), 0)::INTEGER AS max_rating
      FROM puzzles_v
    `);
    const s = summaryRows[0] ?? { total: 0, min_rating: 0, max_rating: 0 };

    const bucketRows = await this.queryAll(`
      SELECT
        CASE
          WHEN rating <= 900 THEN '500-900'
          WHEN rating <= 1300 THEN '901-1300'
          WHEN rating <= 1700 THEN '1301-1700'
          WHEN rating <= 2100 THEN '1701-2100'
          ELSE '2101-2700'
        END AS band,
        COUNT(*)::INTEGER AS cnt
      FROM puzzles_v
      GROUP BY band
    `);

    const countMap = new Map(bucketRows.map((r) => [String(r.band), Number(r.cnt)]));
    const defs = [
      { band: '500-900', min: 500, max: 900 },
      { band: '901-1300', min: 901, max: 1300 },
      { band: '1301-1700', min: 1301, max: 1700 },
      { band: '1701-2100', min: 1701, max: 2100 },
      { band: '2101-2700', min: 2101, max: 2700 },
    ];

    this.cachedPuzzleMeta = {
      totalInParquet: Number(s.total),
      minRating: Number(s.min_rating),
      maxRating: Number(s.max_rating),
      ratingBuckets: defs.map((d) => ({ ...d, count: countMap.get(d.band) ?? 0 })),
    };
    return this.cachedPuzzleMeta;
  }

  async getPuzzleThemes(): Promise<Array<{ id: string; labelEs: string; count: number }>> {
    await this.ensureReady();
    if (!this.puzzlesReady) return [];
    if (this.cachedThemes) return this.cachedThemes;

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

    this.cachedThemes = rows.map((r) => {
      const id = String(r.theme);
      return {
        id,
        labelEs: translateTheme(id),
        count: Number(r.cnt),
      };
    });
    return this.cachedThemes;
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

    return {
      puzzles: rows.map(mapPuzzleRow),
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

    return rows.map(mapPuzzleRow);
  }

  async getPuzzlesByIds(ids: string[]): Promise<PuzzleRecord[]> {
    await this.ensureReady();
    if (!this.puzzlesReady || ids.length === 0) return [];

    const cleanIds = ids.slice(0, 400);
    const placeholders = cleanIds.map((_, i) => `$${i + 1}`).join(', ');
    const rows = await this.queryAll(
      `
      SELECT id, fen, moves_uci, rating, rating_deviation, popularity, nb_plays, themes, game_url, opening_tags
      FROM puzzles_v
      WHERE id IN (${placeholders})
    `,
      cleanIds
    );

    const byId = new Map(rows.map((r) => [String(r.id), mapPuzzleRow(r)]));
    return cleanIds.map((id) => byId.get(id)).filter((p): p is PuzzleRecord => Boolean(p));
  }

  async getEcoCount(): Promise<number> {
    await this.ensureReady();
    if (!this.ecoReady) return 0;
    if (this.cachedEcoCount !== null) return this.cachedEcoCount;
    const rows = await this.queryAll('SELECT COUNT(*)::INTEGER AS cnt FROM eco_v');
    this.cachedEcoCount = Number(rows[0]?.cnt ?? 0);
    return this.cachedEcoCount;
  }

  async lookupEcoByEpd(epd: string): Promise<{ opening: EcoOpening | null; queryMs: number }> {
    const t0 = performance.now();
    const key = epd.trim();
    if (!key) {
      return { opening: null, queryMs: 0 };
    }
    if (this.ecoLookupCache.has(key)) {
      const hit = this.ecoLookupCache.get(key) ?? null;
      // Promote to most-recently-used
      this.ecoLookupCache.delete(key);
      this.ecoLookupCache.set(key, hit);
      return { opening: hit, queryMs: 0 };
    }

    await this.ensureReady();
    if (!this.ecoReady) {
      return { opening: null, queryMs: 0 };
    }

    const opening = this.ecoByEpd.get(key) ?? null;
    if (this.ecoLookupCache.size >= DuckDbAnalytics.ECO_LOOKUP_CACHE_MAX) {
      const oldest = this.ecoLookupCache.keys().next().value;
      if (oldest !== undefined) this.ecoLookupCache.delete(oldest);
    }
    this.ecoLookupCache.set(key, opening);
    return {
      opening,
      queryMs: Number((performance.now() - t0).toFixed(2)),
    };
  }

  async lookupEcoBatchByEpds(epds: string[]): Promise<Map<string, EcoOpening>> {
    await this.ensureReady();
    const map = new Map<string, EcoOpening>();
    if (!this.ecoReady || epds.length === 0) return map;

    const unique = [...new Set(epds)].slice(0, 60);
    for (const epd of unique) {
      const match = this.ecoByEpd.get(epd);
      if (match) {
        map.set(epd, match);
      }
    }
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
      this.ecoSearchCache.delete(cacheKey);
      this.ecoSearchCache.set(cacheKey, cached);
      return {
        openings: cached.openings,
        totalCount: cached.totalCount,
        queryMs: 0,
      };
    }

    await this.ensureReady();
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

    if (this.ecoSearchCache.size >= DuckDbAnalytics.ECO_SEARCH_CACHE_MAX) {
      const oldest = this.ecoSearchCache.keys().next().value;
      if (oldest !== undefined) this.ecoSearchCache.delete(oldest);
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
    this.ecoByEpd.clear();
    this.ecoCatalog = [];
    this.cachedThemes = null;
    this.cachedPuzzleMeta = null;
    this.cachedEcoCount = null;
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

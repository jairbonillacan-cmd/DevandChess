import {
  createInitialFsrsState,
  type ExplorerMove,
  type ExplorerTopGame,
  fenToEpd,
  type OpeningExplorerResult,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { duckdb } from '../db/duckdb.js';
import { getMasterTheoryFallback, normalizeExplorerFenKey } from '../db/seeds/explorer-fallback.js';
import {
  localizeRepertoireFsrsCard,
  localizeRepertoireMeta,
  localizeRepertoireNodeText,
} from '../db/seeds/repertoires.js';
import { getDb } from '../db/sqlite.js';
import { getCachedProfile } from '../utils/cache.js';
import { computeWeakEtag, isIfNoneMatchHit, sendApiError } from '../utils/http.js';

const UCI_MOVE_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

function resolveRequestLang(rawLang?: string): 'en' | 'es' {
  if (rawLang === 'en' || rawLang === 'es') return rawLang;
  try {
    const db = getDb();
    const cachedProfile = getCachedProfile(db.dbPath);
    if (cachedProfile?.language === 'es' || cachedProfile?.language === 'en') {
      return cachedProfile.language;
    }
    const row = db.prepare('SELECT board_prefs_json FROM user_profile WHERE id = 1').get() as
      | { board_prefs_json?: string }
      | undefined;
    if (row?.board_prefs_json) {
      const parsed = JSON.parse(row.board_prefs_json) as { language?: string };
      if (parsed.language === 'es' || parsed.language === 'en') return parsed.language;
    }
  } catch {
    // fallback to default English
  }
  return 'en';
}

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const EXPLORER_CACHE_TTL_MS = 5 * 60_000;
const EXPLORER_STALE_MS = 25 * 60_000;
const EXPLORER_FALLBACK_TTL_MS = 15_000;
const EXPLORER_CACHE_MAX = 512;
const EXPLORER_LIVE_CACHE_CONTROL = 'public, max-age=300, stale-while-revalidate=1500';
const EXPLORER_FALLBACK_CACHE_CONTROL = 'public, max-age=30';

interface ExplorerCacheEntry {
  value: OpeningExplorerResult;
  serialized: string;
  etag: string;
  expiresAt: number;
  staleUntil: number;
  isFallback: boolean;
}

let explorerGeneration = 0;
const explorerCache = new Map<string, ExplorerCacheEntry>();
const explorerInFlight = new Map<string, Promise<ExplorerCacheEntry>>();

export function clearExplorerCache(): void {
  explorerGeneration++;
  explorerCache.clear();
  explorerInFlight.clear();
}

function getExplorerCacheEntry(key: string): ExplorerCacheEntry | undefined {
  const hit = explorerCache.get(key);
  if (!hit) return undefined;
  // Promote to MRU
  explorerCache.delete(key);
  explorerCache.set(key, hit);
  return hit;
}

function setExplorerCacheEntry(key: string, entry: ExplorerCacheEntry): void {
  if (explorerCache.has(key)) {
    explorerCache.delete(key);
  } else if (explorerCache.size >= EXPLORER_CACHE_MAX) {
    const oldestKey = explorerCache.keys().next().value;
    if (oldestKey !== undefined) explorerCache.delete(oldestKey);
  }
  explorerCache.set(key, entry);
}

function sendExplorerEntry(req: FastifyRequest, reply: FastifyReply, entry: ExplorerCacheEntry) {
  reply.header('ETag', entry.etag);
  reply.header(
    'Cache-Control',
    entry.isFallback ? EXPLORER_FALLBACK_CACHE_CONTROL : EXPLORER_LIVE_CACHE_CONTROL
  );
  if (isIfNoneMatchHit(req.headers['if-none-match'], entry.etag)) {
    return reply.code(304).send();
  }
  return reply.type('application/json; charset=utf-8').send(entry.serialized);
}

function normalizeExplorerMoves(rawMoves: unknown): ExplorerMove[] {
  if (!Array.isArray(rawMoves)) return [];
  const moves: ExplorerMove[] = [];
  for (const item of rawMoves) {
    if (!item || typeof item !== 'object') continue;
    const m = item as Record<string, unknown>;
    if (typeof m.uci !== 'string' || typeof m.san !== 'string') continue;
    const avg =
      m.averageRating !== undefined && m.averageRating !== null ? Number(m.averageRating) : undefined;
    moves.push({
      uci: m.uci,
      san: m.san,
      white: Number(m.white ?? 0),
      draws: Number(m.draws ?? 0),
      black: Number(m.black ?? 0),
      ...(avg !== undefined && Number.isFinite(avg) ? { averageRating: Math.round(avg) } : {}),
    });
  }
  return moves;
}

function normalizeExplorerTopGames(rawGames: unknown): ExplorerTopGame[] {
  if (!Array.isArray(rawGames)) return [];
  const games: ExplorerTopGame[] = [];
  for (const item of rawGames.slice(0, 8)) {
    if (!item || typeof item !== 'object') continue;
    const g = item as Record<string, unknown>;
    const whiteRaw = (g.white && typeof g.white === 'object' ? g.white : {}) as Record<string, unknown>;
    const blackRaw = (g.black && typeof g.black === 'object' ? g.black : {}) as Record<string, unknown>;
    const wRating =
      whiteRaw.rating !== undefined && whiteRaw.rating !== null && Number.isFinite(Number(whiteRaw.rating))
        ? Math.round(Number(whiteRaw.rating))
        : null;
    const bRating =
      blackRaw.rating !== undefined && blackRaw.rating !== null && Number.isFinite(Number(blackRaw.rating))
        ? Math.round(Number(blackRaw.rating))
        : null;
    const winner = g.winner === 'white' || g.winner === 'black' ? g.winner : null;
    const year =
      g.year !== undefined && g.year !== null && Number.isFinite(Number(g.year)) ? Number(g.year) : null;
    const month = typeof g.month === 'string' ? g.month : null;
    const pgn = typeof g.pgn === 'string' ? g.pgn : undefined;

    games.push({
      id: String(g.id ?? `game-${games.length + 1}`),
      white: {
        name: String(whiteRaw.name ?? 'Blancas'),
        rating: wRating,
      },
      black: {
        name: String(blackRaw.name ?? 'Negras'),
        rating: bRating,
      },
      winner,
      year,
      month,
      ...(pgn ? { pgn } : {}),
    });
  }
  return games;
}

function fetchExplorerCoalesced(params: {
  cacheKey: string;
  fen: string;
  source: 'masters' | 'lichess';
  ratings: string;
  speeds: string;
  preserveStaleOnError: boolean;
}): Promise<ExplorerCacheEntry> {
  const { cacheKey, fen, source, ratings, speeds, preserveStaleOnError } = params;
  const existing = explorerInFlight.get(cacheKey);
  if (existing) return existing;

  const gen = explorerGeneration;
  const promise = (async (): Promise<ExplorerCacheEntry> => {
    const url = new URL(`https://explorer.lichess.ovh/${source}`);
    url.searchParams.set('fen', fen);
    if (source === 'lichess') {
      url.searchParams.set('ratings', ratings);
      url.searchParams.set('speeds', speeds);
    }

    const buildFallbackEntry = (): ExplorerCacheEntry => {
      const fb = getMasterTheoryFallback(fen, source);
      const serialized = JSON.stringify(fb);
      const now = Date.now();
      return {
        value: fb,
        serialized,
        etag: computeWeakEtag(serialized),
        expiresAt: now + EXPLORER_FALLBACK_TTL_MS,
        staleUntil: now + EXPLORER_FALLBACK_TTL_MS,
        isFallback: true,
      };
    };

    try {
      const res = await fetch(url.toString(), {
        headers: { 'User-Agent': 'DevandChess/1.0' },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) {
        const fbEntry = buildFallbackEntry();
        if (gen === explorerGeneration && !preserveStaleOnError) {
          setExplorerCacheEntry(cacheKey, fbEntry);
        }
        return fbEntry;
      }

      const data = (await res.json()) as Record<string, unknown>;
      const result: OpeningExplorerResult = {
        source,
        white: Number(data.white ?? 0),
        draws: Number(data.draws ?? 0),
        black: Number(data.black ?? 0),
        moves: normalizeExplorerMoves(data.moves),
        topGames: normalizeExplorerTopGames(data.topGames ?? data.recentGames),
        offlineFallback: false,
      };

      const serialized = JSON.stringify(result);
      const now = Date.now();
      const entry: ExplorerCacheEntry = {
        value: result,
        serialized,
        etag: computeWeakEtag(serialized),
        expiresAt: now + EXPLORER_CACHE_TTL_MS,
        staleUntil: now + EXPLORER_CACHE_TTL_MS + EXPLORER_STALE_MS,
        isFallback: false,
      };
      if (gen === explorerGeneration) {
        setExplorerCacheEntry(cacheKey, entry);
      }
      return entry;
    } catch {
      const fbEntry = buildFallbackEntry();
      if (gen === explorerGeneration && !preserveStaleOnError) {
        setExplorerCacheEntry(cacheKey, fbEntry);
      }
      return fbEntry;
    }
  })().finally(() => {
    if (explorerInFlight.get(cacheKey) === promise) {
      explorerInFlight.delete(cacheKey);
    }
  });

  explorerInFlight.set(cacheKey, promise);
  return promise;
}

async function handleExplorerRequest(req: FastifyRequest, reply: FastifyReply) {
  const q = (req.query ?? {}) as {
    fen?: string;
    source?: string;
    ratings?: string;
    speeds?: string;
  };
  const source: 'masters' | 'lichess' = q.source === 'lichess' ? 'lichess' : 'masters';
  const rawFen = typeof q.fen === 'string' ? q.fen.trim() : '';
  const fen = rawFen && rawFen.length <= 128 ? rawFen : START_FEN;
  const ratings =
    typeof q.ratings === 'string' && q.ratings.trim() && q.ratings.length <= 64
      ? q.ratings.trim()
      : '1000,1200,1400,1600,1800,2000';
  const speeds =
    typeof q.speeds === 'string' && q.speeds.trim() && q.speeds.length <= 64
      ? q.speeds.trim()
      : 'rapid,classical';

  const cacheKey = `${source}|${normalizeExplorerFenKey(fen)}|${source === 'lichess' ? `${ratings}|${speeds}` : 'm'}`;
  const now = Date.now();
  const cached = getExplorerCacheEntry(cacheKey);

  if (cached) {
    if (cached.expiresAt > now) {
      return sendExplorerEntry(req, reply, cached);
    }
    if (!cached.isFallback && cached.staleUntil > now) {
      // Stale-while-revalidate: serve immediately (<1ms) and deduplicate background refresh
      void fetchExplorerCoalesced({
        cacheKey,
        fen,
        source,
        ratings,
        speeds,
        preserveStaleOnError: true,
      }).catch(() => {});
      return sendExplorerEntry(req, reply, cached);
    }
  }

  const entry = await fetchExplorerCoalesced({
    cacheKey,
    fen,
    source,
    ratings,
    speeds,
    preserveStaleOnError: false,
  });
  return sendExplorerEntry(req, reply, entry);
}

export async function registerOpeningRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/openings/eco/lookup', async (req, reply) => {
    const q = (req.query ?? {}) as { epd?: string; fen?: string };
    const rawEpd = typeof q.epd === 'string' ? q.epd.trim() : '';
    const rawFen = typeof q.fen === 'string' ? q.fen.trim() : '';
    const epd =
      rawEpd && rawEpd.length <= 128 ? rawEpd : rawFen && rawFen.length <= 128 ? fenToEpd(rawFen) : '';
    reply.header('Cache-Control', 'public, max-age=3600');
    if (!epd) return { opening: null, queryMs: 0 };
    return duckdb.lookupEcoByEpd(epd);
  });

  app.get('/api/openings/eco/search', async (req, reply) => {
    const q = (req.query ?? {}) as { q?: string; eco?: string; limit?: string };
    const parsedLimit = q.limit !== undefined ? Number(q.limit) : 30;
    const limit = Number.isFinite(parsedLimit) ? Math.max(1, Math.min(100, Math.trunc(parsedLimit))) : 30;
    reply.header('Cache-Control', 'public, max-age=3600');
    return duckdb.searchEco({
      q: typeof q.q === 'string' ? q.q.slice(0, 80) : undefined,
      eco: typeof q.eco === 'string' ? q.eco.slice(0, 12) : undefined,
      limit,
    });
  });

  app.get('/api/explorer', handleExplorerRequest);
  app.get('/api/openings/explorer', handleExplorerRequest);

  app.get('/api/repertoires', async (req) => {
    const db = getDb();
    const { lang: rawLang } = (req.query ?? {}) as { lang?: string };
    const lang = resolveRequestLang(rawLang);
    const nowIso = new Date().toISOString();
    // Single aggregated query eliminates 1 + 2N SQLite round-trips
    const reps = db
      .prepare(`
        SELECT
          r.id, r.name, r.color, r.description, r.stage_min, r.created_at,
          COALESCE(n.cnt, 0) AS node_count,
          COALESCE(f.cnt, 0) AS due_count
        FROM repertoires r
        LEFT JOIN (
          SELECT repertoire_id, COUNT(*) AS cnt FROM repertoire_nodes GROUP BY repertoire_id
        ) n ON n.repertoire_id = r.id
        LEFT JOIN (
          SELECT ref_id, COUNT(*) AS cnt FROM fsrs_cards WHERE card_type = 'repertoire' AND due <= ? GROUP BY ref_id
        ) f ON f.ref_id = r.id
        ORDER BY r.color DESC, r.created_at ASC
      `)
      .all(nowIso);

    return {
      repertoires: reps.map((r) => {
        const id = String(r.id);
        const loc = localizeRepertoireMeta(id, String(r.name), String(r.description ?? ''), lang);
        return {
          id,
          name: loc.name,
          color: String(r.color),
          description: loc.description,
          stageMin: Number(r.stage_min ?? 1),
          createdAt: String(r.created_at),
          nodeCount: Number(r.node_count ?? 0),
          dueCount: Number(r.due_count ?? 0),
        };
      }),
    };
  });

  app.post('/api/repertoires', async (req, reply) => {
    const db = getDb();
    const body = (req.body ?? {}) as {
      name?: string;
      color?: 'white' | 'black';
      description?: string;
      stageMin?: number;
    };
    const trimmedName = typeof body.name === 'string' ? body.name.trim() : '';
    if (!trimmedName || trimmedName.length > 120) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'El nombre del repertorio es obligatorio.');
    }

    const id = `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const rootId = `${id}:root`;
    const color = body.color === 'black' ? 'black' : 'white';
    const rawStage = Number(body.stageMin ?? 1);
    const stageMin = Number.isFinite(rawStage) ? Math.max(1, Math.min(4, Math.trunc(rawStage))) : 1;
    const description = typeof body.description === 'string' ? body.description.trim().slice(0, 600) : '';

    db.prepare(
      'INSERT INTO repertoires (id, name, color, description, stage_min) VALUES (?, ?, ?, ?, ?)'
    ).run(id, trimmedName, color, description, stageMin);

    db.prepare(`
      INSERT INTO repertoire_nodes (id, repertoire_id, parent_id, fen, move_uci, move_san, ply, comment, plan_tags, is_mainline)
      VALUES (?, ?, NULL, ?, NULL, NULL, 0, ?, '[]', 1)
    `).run(rootId, id, START_FEN, description);

    const row = db
      .prepare('SELECT id, name, color, description, stage_min, created_at FROM repertoires WHERE id = ?')
      .get(id)!;
    return {
      id: String(row.id),
      rootId,
      name: String(row.name),
      color: String(row.color),
      description: String(row.description ?? ''),
      stageMin: Number(row.stage_min),
      createdAt: String(row.created_at),
      nodeCount: 1,
      dueCount: 0,
    };
  });

  app.get('/api/repertoires/:id', async (req, reply) => {
    const db = getDb();
    const { id } = req.params as { id: string };
    const { lang: rawLang } = (req.query ?? {}) as { lang?: string };
    const lang = resolveRequestLang(rawLang);
    const rep = db
      .prepare('SELECT id, name, color, description, stage_min, created_at FROM repertoires WHERE id = ?')
      .get(id);
    if (!rep) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Repertorio no encontrado.');
    }

    const nodes = db
      .prepare(
        'SELECT id, repertoire_id, parent_id, fen, move_uci, move_san, ply, comment, plan_tags, is_mainline FROM repertoire_nodes WHERE repertoire_id = ? ORDER BY ply ASC, id ASC'
      )
      .all(id);
    const repId = String(rep.id);
    const locMeta = localizeRepertoireMeta(repId, String(rep.name), String(rep.description ?? ''), lang);

    return {
      repertoire: {
        id: repId,
        name: locMeta.name,
        color: String(rep.color),
        description: locMeta.description,
        stageMin: Number(rep.stage_min ?? 1),
        createdAt: String(rep.created_at),
      },
      nodes: nodes.map((n) => {
        const rawTags = JSON.parse(String(n.plan_tags || '[]')) as string[];
        const locNode = localizeRepertoireNodeText(repId, String(n.comment ?? ''), rawTags, lang);
        return {
          id: String(n.id),
          repertoireId: String(n.repertoire_id),
          parentId: n.parent_id ? String(n.parent_id) : null,
          fen: String(n.fen),
          moveUci: n.move_uci ? String(n.move_uci) : null,
          moveSan: n.move_san ? String(n.move_san) : null,
          ply: Number(n.ply),
          comment: locNode.comment,
          planTags: locNode.planTags,
          isMainline: Boolean(n.is_mainline),
        };
      }),
    };
  });

  app.post('/api/repertoires/:id/nodes', async (req, reply) => {
    const db = getDb();
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as {
      parentId?: string;
      fen?: string;
      moveUci?: string;
      moveSan?: string;
      ply?: number;
      comment?: string;
      planTags?: string[];
      isMainline?: boolean;
      createFsrsCard?: boolean;
    };

    const moveUci = typeof body.moveUci === 'string' ? body.moveUci.trim().toLowerCase() : '';
    if (!UCI_MOVE_RE.test(moveUci)) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'moveUci es obligatorio.');
    }

    const rep = db.prepare('SELECT id, name, color FROM repertoires WHERE id = ?').get(id);
    if (!rep) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Repertorio no encontrado.');
    }

    const parent = body.parentId
      ? db
          .prepare('SELECT id, fen, ply FROM repertoire_nodes WHERE id = ? AND repertoire_id = ?')
          .get(body.parentId, id)
      : db
          .prepare(
            'SELECT id, fen, ply FROM repertoire_nodes WHERE repertoire_id = ? AND parent_id IS NULL LIMIT 1'
          )
          .get(id);

    if (!parent) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Nodo padre no encontrado en este repertorio.');
    }

    const fenBefore = String(parent.fen);
    const chess = new Chess(fenBefore);
    let move: ReturnType<Chess['move']> | null = null;
    try {
      move = chess.move({
        from: moveUci.slice(0, 2),
        to: moveUci.slice(2, 4),
        promotion: moveUci[4],
      });
    } catch {
      move = null;
    }
    if (!move) {
      return sendApiError(reply, 400, 'ILLEGAL_MOVE', 'Jugada ilegal en esta posición.');
    }

    const parentId = String(parent.id);
    const existing = db
      .prepare(
        'SELECT id, fen, move_uci, move_san, ply, comment, plan_tags, is_mainline FROM repertoire_nodes WHERE repertoire_id = ? AND parent_id = ? AND move_uci = ?'
      )
      .get(id, parentId, moveUci);

    if (existing) {
      if (body.comment !== undefined) {
        db.prepare('UPDATE repertoire_nodes SET comment = ? WHERE id = ?').run(
          body.comment,
          String(existing.id)
        );
      }
      return {
        id: String(existing.id),
        repertoireId: id,
        parentId,
        fen: String(existing.fen),
        moveUci: String(existing.move_uci),
        moveSan: String(existing.move_san),
        ply: Number(existing.ply),
        comment: body.comment ?? String(existing.comment ?? ''),
        planTags: JSON.parse(String(existing.plan_tags || '[]')) as string[],
        isMainline: Boolean(existing.is_mainline),
        existed: true,
      };
    }

    const nodeId = `${id}:n${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const ply = Number(parent.ply) + 1;
    const nextFen = chess.fen();
    const planTags = Array.isArray(body.planTags) ? body.planTags : [];
    const isMainline = body.isMainline !== false;

    db.prepare(`
      INSERT INTO repertoire_nodes (id, repertoire_id, parent_id, fen, move_uci, move_san, ply, comment, plan_tags, is_mainline)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      nodeId,
      id,
      parentId,
      nextFen,
      moveUci,
      move.san,
      ply,
      body.comment ?? '',
      JSON.stringify(planTags),
      isMainline ? 1 : 0
    );

    const isUserMove =
      (rep.color === 'white' && move.color === 'w') || (rep.color === 'black' && move.color === 'b');
    if (body.createFsrsCard !== false && isUserMove) {
      const init = createInitialFsrsState();
      db.prepare(`
        INSERT OR IGNORE INTO fsrs_cards
          (id, card_type, ref_id, title, fen, solution_uci, prompt_note, due, stability, difficulty, elapsed_days, scheduled_days, reps, lapses, state, last_review)
        VALUES (?, 'repertoire', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        `fsrs-rep-${nodeId}`,
        id,
        `${String(rep.name)} · Jugada ${Math.ceil(ply / 2)}`,
        fenBefore,
        JSON.stringify([moveUci]),
        body.comment || `Línea de ${String(rep.name)}`,
        init.due,
        init.stability,
        init.difficulty,
        init.elapsedDays,
        init.scheduledDays,
        init.reps,
        init.lapses,
        init.state,
        init.lastReview
      );
    }

    return {
      id: nodeId,
      repertoireId: id,
      parentId,
      fen: nextFen,
      moveUci,
      moveSan: move.san,
      ply,
      comment: body.comment ?? '',
      planTags,
      isMainline,
    };
  });

  app.delete('/api/repertoires/nodes/:nodeId', async (req) => {
    const db = getDb();
    const { nodeId } = req.params as { nodeId: string };
    // Recursively remove descendants as well
    const toDelete: string[] = [nodeId];
    const findChildren = db.prepare('SELECT id FROM repertoire_nodes WHERE parent_id = ?');
    for (let i = 0; i < toDelete.length; i++) {
      const kids = findChildren.all(toDelete[i]);
      for (const k of kids) toDelete.push(String(k.id));
    }
    const delNode = db.prepare('DELETE FROM repertoire_nodes WHERE id = ?');
    const delCard = db.prepare('DELETE FROM fsrs_cards WHERE id = ?');
    for (const nid of toDelete) {
      delNode.run(nid);
      delCard.run(`fsrs-rep-${nid}`);
    }
    return { deleted: true, removedCount: toDelete.length };
  });

  app.get('/api/repertoires/:id/drill', async (req) => {
    const db = getDb();
    const { id } = req.params as { id: string };
    const { all, lang: rawLang } = (req.query ?? {}) as { all?: string; lang?: string };
    const lang = resolveRequestLang(rawLang);
    const nowIso = new Date().toISOString();

    const rows =
      all === '1'
        ? db
            .prepare(
              "SELECT id, card_type, ref_id, title, fen, solution_uci, prompt_note, due, stability, difficulty, elapsed_days, scheduled_days, reps, lapses, state, last_review FROM fsrs_cards WHERE card_type = 'repertoire' AND ref_id = ? ORDER BY due ASC"
            )
            .all(id)
        : db
            .prepare(
              "SELECT id, card_type, ref_id, title, fen, solution_uci, prompt_note, due, stability, difficulty, elapsed_days, scheduled_days, reps, lapses, state, last_review FROM fsrs_cards WHERE card_type = 'repertoire' AND ref_id = ? AND due <= ? ORDER BY due ASC"
            )
            .all(id, nowIso);

    const nodes = db
      .prepare(
        'SELECT id, repertoire_id, parent_id, fen, move_uci, move_san, ply, comment, plan_tags, is_mainline FROM repertoire_nodes WHERE repertoire_id = ? ORDER BY ply ASC'
      )
      .all(id)
      .map((n) => {
        const rawTags = JSON.parse(String(n.plan_tags || '[]')) as string[];
        const locNode = localizeRepertoireNodeText(id, String(n.comment ?? ''), rawTags, lang);
        return {
          id: String(n.id),
          repertoireId: String(n.repertoire_id),
          parentId: n.parent_id ? String(n.parent_id) : null,
          fen: String(n.fen),
          moveUci: n.move_uci ? String(n.move_uci) : null,
          moveSan: n.move_san ? String(n.move_san) : null,
          ply: Number(n.ply),
          comment: locNode.comment,
          planTags: locNode.planTags,
          isMainline: Boolean(n.is_mainline),
        };
      });

    return {
      cards: rows.map((row) => {
        const locCard = localizeRepertoireFsrsCard(
          id,
          String(row.title),
          String(row.prompt_note ?? ''),
          lang
        );
        return {
          id: String(row.id),
          cardType: String(row.card_type),
          refId: String(row.ref_id),
          title: locCard.title,
          fen: String(row.fen),
          solutionUci: JSON.parse(String(row.solution_uci || '[]')) as string[],
          promptNote: locCard.promptNote,
          due: String(row.due),
          stability: Number(row.stability),
          difficulty: Number(row.difficulty),
          elapsedDays: Number(row.elapsed_days),
          scheduledDays: Number(row.scheduled_days),
          reps: Number(row.reps),
          lapses: Number(row.lapses),
          state: Number(row.state),
          lastReview: row.last_review ? String(row.last_review) : null,
        };
      }),
      nodes,
    };
  });

  app.delete('/api/repertoires/:id', async (req) => {
    const db = getDb();
    const { id } = req.params as { id: string };
    db.prepare('DELETE FROM repertoires WHERE id = ?').run(id);
    db.prepare("DELETE FROM fsrs_cards WHERE card_type = 'repertoire' AND ref_id = ?").run(id);
    return { deleted: true };
  });
}

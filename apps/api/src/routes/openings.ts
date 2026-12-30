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
import { sendApiError } from '../utils/http.js';

function resolveRequestLang(rawLang?: string): 'en' | 'es' {
  if (rawLang === 'en' || rawLang === 'es') return rawLang;
  try {
    const row = getDb().prepare('SELECT board_prefs_json FROM user_profile WHERE id = 1').get() as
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
const EXPLORER_CACHE_MAX = 200;

interface ExplorerCacheEntry {
  value: OpeningExplorerResult;
  expiresAt: number;
}

const explorerCache = new Map<string, ExplorerCacheEntry>();

export function clearExplorerCache(): void {
  explorerCache.clear();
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

async function handleExplorerRequest(
  req: FastifyRequest,
  reply: FastifyReply
): Promise<OpeningExplorerResult> {
  const q = (req.query ?? {}) as {
    fen?: string;
    source?: string;
    ratings?: string;
    speeds?: string;
  };
  const source: 'masters' | 'lichess' = q.source === 'lichess' ? 'lichess' : 'masters';
  const fen = q.fen?.trim() || START_FEN;
  const ratings = q.ratings?.trim() || '1000,1200,1400,1600,1800,2000';
  const speeds = q.speeds?.trim() || 'rapid,classical';

  const cacheKey = `${source}|${normalizeExplorerFenKey(fen)}|${source === 'lichess' ? `${ratings}|${speeds}` : 'm'}`;
  const now = Date.now();
  const cached = explorerCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    reply.header('Cache-Control', 'public, max-age=300');
    return cached.value;
  }

  const url = new URL(`https://explorer.lichess.ovh/${source}`);
  url.searchParams.set('fen', fen);
  if (source === 'lichess') {
    url.searchParams.set('ratings', ratings);
    url.searchParams.set('speeds', speeds);
  }

  try {
    const res = await fetch(url.toString(), {
      headers: { 'User-Agent': 'DevandChess/1.0' },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      reply.header('Cache-Control', 'public, max-age=30');
      return getMasterTheoryFallback(fen, source);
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

    if (explorerCache.size >= EXPLORER_CACHE_MAX) {
      const oldestKey = explorerCache.keys().next().value;
      if (oldestKey) explorerCache.delete(oldestKey);
    }
    explorerCache.set(cacheKey, { value: result, expiresAt: now + EXPLORER_CACHE_TTL_MS });
    reply.header('Cache-Control', 'public, max-age=300');
    return result;
  } catch {
    reply.header('Cache-Control', 'public, max-age=30');
    return getMasterTheoryFallback(fen, source);
  }
}

export async function registerOpeningRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/openings/eco/lookup', async (req, reply) => {
    const q = (req.query ?? {}) as { epd?: string; fen?: string };
    const epd = q.epd?.trim() || (q.fen ? fenToEpd(q.fen) : '');
    reply.header('Cache-Control', 'public, max-age=3600');
    if (!epd) return { opening: null, queryMs: 0 };
    return duckdb.lookupEcoByEpd(epd);
  });

  app.get('/api/openings/eco/search', async (req, reply) => {
    const q = (req.query ?? {}) as { q?: string; eco?: string; limit?: string };
    reply.header('Cache-Control', 'public, max-age=3600');
    return duckdb.searchEco({
      q: q.q,
      eco: q.eco,
      limit: q.limit ? Number(q.limit) : 30,
    });
  });

  app.get('/api/explorer', handleExplorerRequest);
  app.get('/api/openings/explorer', handleExplorerRequest);

  app.get('/api/repertoires', async (req) => {
    const db = getDb();
    const { lang: rawLang } = (req.query ?? {}) as { lang?: string };
    const lang = resolveRequestLang(rawLang);
    const nowIso = new Date().toISOString();
    const reps = db.prepare('SELECT * FROM repertoires ORDER BY color DESC, created_at ASC').all();
    const countNodes = db.prepare('SELECT COUNT(*) AS cnt FROM repertoire_nodes WHERE repertoire_id = ?');
    const countDue = db.prepare(
      "SELECT COUNT(*) AS cnt FROM fsrs_cards WHERE card_type = 'repertoire' AND ref_id = ? AND due <= ?"
    );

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
          nodeCount: Number((countNodes.get(id) as { cnt: number }).cnt),
          dueCount: Number((countDue.get(id, nowIso) as { cnt: number }).cnt),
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
    if (!body.name?.trim()) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'El nombre del repertorio es obligatorio.');
    }

    const id = `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const rootId = `${id}:root`;
    const color = body.color === 'black' ? 'black' : 'white';
    const stageMin = Math.max(1, Math.min(4, Number(body.stageMin ?? 1)));

    db.prepare(
      'INSERT INTO repertoires (id, name, color, description, stage_min) VALUES (?, ?, ?, ?, ?)'
    ).run(id, body.name.trim(), color, body.description?.trim() ?? '', stageMin);

    db.prepare(`
      INSERT INTO repertoire_nodes (id, repertoire_id, parent_id, fen, move_uci, move_san, ply, comment, plan_tags, is_mainline)
      VALUES (?, ?, NULL, ?, NULL, NULL, 0, ?, '[]', 1)
    `).run(rootId, id, new Chess().fen(), body.description?.trim() ?? '');

    const row = db.prepare('SELECT * FROM repertoires WHERE id = ?').get(id)!;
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
    const rep = db.prepare('SELECT * FROM repertoires WHERE id = ?').get(id);
    if (!rep) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Repertorio no encontrado.');
    }

    const nodes = db
      .prepare('SELECT * FROM repertoire_nodes WHERE repertoire_id = ? ORDER BY ply ASC, id ASC')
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

    const rep = db.prepare('SELECT * FROM repertoires WHERE id = ?').get(id);
    if (!rep) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Repertorio no encontrado.');
    }

    const parent = body.parentId
      ? db.prepare('SELECT * FROM repertoire_nodes WHERE id = ? AND repertoire_id = ?').get(body.parentId, id)
      : db
          .prepare('SELECT * FROM repertoire_nodes WHERE repertoire_id = ? AND parent_id IS NULL LIMIT 1')
          .get(id);

    if (!parent) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Nodo padre no encontrado en este repertorio.');
    }
    if (!body.moveUci || body.moveUci.length < 4) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'moveUci es obligatorio.');
    }

    const fenBefore = String(parent.fen);
    const chess = new Chess(fenBefore);
    const move = chess.move({
      from: body.moveUci.slice(0, 2),
      to: body.moveUci.slice(2, 4),
      promotion: body.moveUci[4],
    });
    if (!move) {
      return sendApiError(reply, 400, 'ILLEGAL_MOVE', 'Jugada ilegal en esta posición.');
    }

    const parentId = String(parent.id);
    const existing = db
      .prepare('SELECT * FROM repertoire_nodes WHERE repertoire_id = ? AND parent_id = ? AND move_uci = ?')
      .get(id, parentId, body.moveUci);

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
      body.moveUci,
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
        JSON.stringify([body.moveUci]),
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
      moveUci: body.moveUci,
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
              "SELECT * FROM fsrs_cards WHERE card_type = 'repertoire' AND ref_id = ? ORDER BY due ASC"
            )
            .all(id)
        : db
            .prepare(
              "SELECT * FROM fsrs_cards WHERE card_type = 'repertoire' AND ref_id = ? AND due <= ? ORDER BY due ASC"
            )
            .all(id, nowIso);

    const nodes = db
      .prepare('SELECT * FROM repertoire_nodes WHERE repertoire_id = ? ORDER BY ply ASC')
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

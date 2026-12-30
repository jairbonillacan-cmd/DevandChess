import {
  fenToEpd,
  type GameRecord,
  type OpeningStat,
  type OpponentMoveNode,
  type OpponentOpeningBreakdownItem,
  type OpponentPrepReport,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import type { FastifyInstance } from 'fastify';
import { duckdb } from '../db/duckdb.js';
import { getDb, touchDailyActivity } from '../db/sqlite.js';
import { reviewPgnGame } from '../engines/game-reviewer.js';
import {
  getCachedGamesList,
  invalidateGamesCache,
  invalidateProfileCache,
  setCachedGamesList,
} from '../utils/cache.js';
import { computeWeakEtag, isIfNoneMatchHit, sendApiError } from '../utils/http.js';

const USER_AGENT = 'DevandChess/1.0';
const SCOUT_TREE_MAX_PLIES = 4;
const SCOUT_TREE_MAX_CHILDREN = 6;

interface ScoutMoveStep {
  san: string;
  uci: string;
}

interface ScoutGameSample {
  eco: string;
  name: string;
  outcome: 'win' | 'draw' | 'loss';
  opponentElo: number | null;
  moves: ScoutMoveStep[];
}

interface MoveTreeAccumulator {
  san: string;
  uci: string;
  ply: number;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  eloSum: number;
  eloCount: number;
  ecoCounts: Map<string, { eco: string; name: string; count: number }>;
  children: Map<string, MoveTreeAccumulator>;
}

async function detectEcoFromPgn(pgn: string): Promise<{ eco: string | null; openingName: string | null }> {
  try {
    const loader = new Chess();
    loader.loadPgn(pgn);
    const hist = loader.history();
    const replay = new Chess();
    const epds: string[] = [];
    for (let i = 0; i < Math.min(hist.length, 24); i++) {
      replay.move(hist[i]);
      epds.push(fenToEpd(replay.fen()));
    }
    const map = await duckdb.lookupEcoBatchByEpds(epds);
    let eco: string | null = null;
    let openingName: string | null = null;
    for (const epd of epds) {
      const match = map.get(epd);
      if (match) {
        eco = match.eco;
        openingName = match.nameEs || match.name;
      }
    }
    return { eco, openingName };
  } catch {
    return { eco: null, openingName: null };
  }
}

function mapGame(row: Record<string, unknown>): GameRecord {
  return {
    id: String(row.id),
    source: String(row.source) as GameRecord['source'],
    externalId: row.external_id ? String(row.external_id) : null,
    white: String(row.white),
    black: String(row.black),
    whiteElo: row.white_elo !== null && row.white_elo !== undefined ? Number(row.white_elo) : null,
    blackElo: row.black_elo !== null && row.black_elo !== undefined ? Number(row.black_elo) : null,
    result: String(row.result) as GameRecord['result'],
    date: String(row.date),
    event: String(row.event ?? ''),
    timeControl: String(row.time_control ?? ''),
    eco: row.eco ? String(row.eco) : null,
    openingName: row.opening_name ? String(row.opening_name) : null,
    pgn: String(row.pgn),
    accuracyWhite:
      row.accuracy_white !== null && row.accuracy_white !== undefined ? Number(row.accuracy_white) : null,
    accuracyBlack:
      row.accuracy_black !== null && row.accuracy_black !== undefined ? Number(row.accuracy_black) : null,
    reviewJson: row.review_json ? String(row.review_json) : null,
    tags: JSON.parse(String(row.tags || '[]')) as string[],
    createdAt: String(row.created_at),
  };
}

function extractOpeningMovesFromSanString(movesText: string | undefined): ScoutMoveStep[] {
  if (!movesText?.trim()) return [];
  const tokens = movesText.trim().split(/\s+/).slice(0, SCOUT_TREE_MAX_PLIES);
  const chess = new Chess();
  const steps: ScoutMoveStep[] = [];
  for (const token of tokens) {
    try {
      const mv = chess.move(token);
      if (!mv) break;
      steps.push({ san: mv.san, uci: `${mv.from}${mv.to}${mv.promotion ?? ''}` });
    } catch {
      break;
    }
  }
  return steps;
}

function extractOpeningMovesFromPgn(pgn: string | undefined): ScoutMoveStep[] {
  if (!pgn?.trim()) return [];
  try {
    const loader = new Chess();
    loader.loadPgn(pgn);
    const verbose = loader.history({ verbose: true }).slice(0, SCOUT_TREE_MAX_PLIES);
    return verbose.map((mv) => ({
      san: mv.san,
      uci: `${mv.from}${mv.to}${mv.promotion ?? ''}`,
    }));
  } catch {
    return [];
  }
}

function computeOutcomePercentages(wins: number, draws: number, games: number) {
  if (games <= 0) {
    return { winPct: 0, drawPct: 0, lossPct: 0, scorePct: 0 };
  }
  const winPct = Math.round((wins / games) * 100);
  const drawPct = Math.round((draws / games) * 100);
  const lossPct = Math.max(0, 100 - winPct - drawPct);
  const scorePct = Math.round(((wins + draws * 0.5) / games) * 100);
  return { winPct, drawPct, lossPct, scorePct };
}

function buildOpeningBreakdown(items: ScoutGameSample[]): OpponentOpeningBreakdownItem[] {
  const totalGames = items.length;
  const map = new Map<
    string,
    {
      eco: string;
      name: string;
      games: number;
      wins: number;
      draws: number;
      losses: number;
      eloSum: number;
      eloCount: number;
      firstMoveCounts: Map<string, number>;
    }
  >();

  for (const item of items) {
    const key = `${item.eco}|${item.name}`;
    const curr = map.get(key) ?? {
      eco: item.eco,
      name: item.name,
      games: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      eloSum: 0,
      eloCount: 0,
      firstMoveCounts: new Map<string, number>(),
    };
    curr.games++;
    if (item.outcome === 'win') curr.wins++;
    else if (item.outcome === 'draw') curr.draws++;
    else curr.losses++;

    if (item.opponentElo !== null && Number.isFinite(item.opponentElo) && item.opponentElo > 0) {
      curr.eloSum += item.opponentElo;
      curr.eloCount++;
    }
    const firstSan = item.moves[0]?.san;
    if (firstSan) {
      curr.firstMoveCounts.set(firstSan, (curr.firstMoveCounts.get(firstSan) ?? 0) + 1);
    }
    map.set(key, curr);
  }

  return [...map.values()]
    .sort((a, b) => b.games - a.games)
    .map((entry) => {
      const pcts = computeOutcomePercentages(entry.wins, entry.draws, entry.games);
      let topFirstMove: string | null = null;
      let topFirstCount = 0;
      for (const [san, cnt] of entry.firstMoveCounts.entries()) {
        if (cnt > topFirstCount) {
          topFirstMove = san;
          topFirstCount = cnt;
        }
      }
      return {
        eco: entry.eco,
        name: entry.name,
        firstMove: topFirstMove,
        games: entry.games,
        sharePct: totalGames > 0 ? Math.round((entry.games / totalGames) * 100) : 0,
        wins: entry.wins,
        draws: entry.draws,
        losses: entry.losses,
        winPct: pcts.winPct,
        drawPct: pcts.drawPct,
        lossPct: pcts.lossPct,
        scorePct: pcts.scorePct,
        averageElo: entry.eloCount > 0 ? Math.round(entry.eloSum / entry.eloCount) : null,
      };
    });
}

function buildOpeningStats(breakdown: OpponentOpeningBreakdownItem[]): OpeningStat[] {
  return breakdown.map((item) => ({
    eco: item.eco,
    name: item.name,
    games: item.games,
    wins: item.wins,
    draws: item.draws,
    losses: item.losses,
    scorePct: item.scorePct,
    winPct: item.winPct,
    drawPct: item.drawPct,
    lossPct: item.lossPct,
    averageElo: item.averageElo,
    firstMove: item.firstMove,
  }));
}

function buildMoveTree(items: ScoutGameSample[]): OpponentMoveNode[] {
  const roots = new Map<string, MoveTreeAccumulator>();

  for (const item of items) {
    if (item.moves.length === 0) continue;
    let level = roots;
    for (let idx = 0; idx < item.moves.length; idx++) {
      const step = item.moves[idx];
      const key = step.uci;
      let node = level.get(key);
      if (!node) {
        node = {
          san: step.san,
          uci: step.uci,
          ply: idx + 1,
          games: 0,
          wins: 0,
          draws: 0,
          losses: 0,
          eloSum: 0,
          eloCount: 0,
          ecoCounts: new Map(),
          children: new Map(),
        };
        level.set(key, node);
      }
      node.games++;
      if (item.outcome === 'win') node.wins++;
      else if (item.outcome === 'draw') node.draws++;
      else node.losses++;
      if (item.opponentElo !== null && Number.isFinite(item.opponentElo) && item.opponentElo > 0) {
        node.eloSum += item.opponentElo;
        node.eloCount++;
      }
      if (item.eco && item.eco !== '---') {
        const ecoKey = `${item.eco}|${item.name}`;
        const existingEco = node.ecoCounts.get(ecoKey);
        if (existingEco) existingEco.count++;
        else node.ecoCounts.set(ecoKey, { eco: item.eco, name: item.name, count: 1 });
      }
      level = node.children;
    }
  }

  const finalize = (accMap: Map<string, MoveTreeAccumulator>): OpponentMoveNode[] => {
    return [...accMap.values()]
      .sort((a, b) => b.games - a.games)
      .slice(0, SCOUT_TREE_MAX_CHILDREN)
      .map((node) => {
        const pcts = computeOutcomePercentages(node.wins, node.draws, node.games);
        let topEco: { eco: string; name: string; count: number } | null = null;
        for (const candidate of node.ecoCounts.values()) {
          if (!topEco || candidate.count > topEco.count) topEco = candidate;
        }
        return {
          san: node.san,
          uci: node.uci,
          ply: node.ply,
          games: node.games,
          wins: node.wins,
          draws: node.draws,
          losses: node.losses,
          winPct: pcts.winPct,
          drawPct: pcts.drawPct,
          lossPct: pcts.lossPct,
          scorePct: pcts.scorePct,
          averageElo: node.eloCount > 0 ? Math.round(node.eloSum / node.eloCount) : null,
          eco: topEco?.eco ?? null,
          openingName: topEco?.name ?? null,
          children: finalize(node.children),
        };
      });
  };

  return finalize(roots);
}

async function scoutOpponent(params: {
  username: string;
  platform: 'lichess' | 'chesscom';
  max: number;
}): Promise<OpponentPrepReport> {
  const { username, platform, max } = params;
  const whiteItems: ScoutGameSample[] = [];
  const blackItems: ScoutGameSample[] = [];
  const lowerUser = username.toLowerCase();
  let source: 'lichess' | 'chesscom' | 'local-db' = platform;

  try {
    if (platform === 'lichess') {
      const url = `https://lichess.org/api/games/user/${encodeURIComponent(username)}?max=${max}&opening=true&moves=true`;
      const res = await fetch(url, {
        headers: { Accept: 'application/x-ndjson', 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(12000),
      });
      if (res.ok) {
        const text = await res.text();
        for (const line of text.split(/\r?\n/).filter(Boolean)) {
          try {
            const g = JSON.parse(line) as {
              winner?: 'white' | 'black';
              moves?: string;
              opening?: { eco?: string; name?: string };
              players?: {
                white?: { user?: { name?: string }; rating?: number };
                black?: { user?: { name?: string }; rating?: number };
              };
            };
            const isWhite = (g.players?.white?.user?.name ?? '').toLowerCase() === lowerUser;
            const outcome: 'win' | 'draw' | 'loss' = !g.winner
              ? 'draw'
              : (isWhite && g.winner === 'white') || (!isWhite && g.winner === 'black')
                ? 'win'
                : 'loss';
            const oppRatingRaw = isWhite ? g.players?.black?.rating : g.players?.white?.rating;
            const opponentElo =
              oppRatingRaw !== undefined && Number.isFinite(Number(oppRatingRaw))
                ? Math.round(Number(oppRatingRaw))
                : null;
            const entry: ScoutGameSample = {
              eco: g.opening?.eco ?? '---',
              name: g.opening?.name ?? 'Sin clasificar',
              outcome,
              opponentElo,
              moves: extractOpeningMovesFromSanString(g.moves),
            };
            if (isWhite) whiteItems.push(entry);
            else blackItems.push(entry);
          } catch {
            // skip malformed NDJSON line
          }
        }
      }
    } else {
      const archRes = await fetch(
        `https://api.chess.com/pub/player/${encodeURIComponent(lowerUser)}/games/archives`,
        {
          headers: { 'User-Agent': USER_AGENT },
          signal: AbortSignal.timeout(10000),
        }
      );
      if (archRes.ok) {
        const { archives = [] } = (await archRes.json()) as { archives?: string[] };
        let count = 0;
        for (const archUrl of archives.slice(-2).reverse()) {
          if (count >= max) break;
          const gRes = await fetch(archUrl, {
            headers: { 'User-Agent': USER_AGENT },
            signal: AbortSignal.timeout(10000),
          });
          if (!gRes.ok) continue;
          const { games = [] } = (await gRes.json()) as {
            games?: Array<{
              pgn?: string;
              white: { username: string; rating?: number; result: string };
              black: { username: string; rating?: number; result: string };
            }>;
          };
          for (const g of games.reverse()) {
            if (count >= max) break;
            count++;
            const isWhite = g.white.username.toLowerCase() === lowerUser;
            const outcome: 'win' | 'draw' | 'loss' =
              (isWhite && g.white.result === 'win') || (!isWhite && g.black.result === 'win')
                ? 'win'
                : g.white.result === 'win' || g.black.result === 'win'
                  ? 'loss'
                  : 'draw';
            const detected = g.pgn ? await detectEcoFromPgn(g.pgn) : { eco: null, openingName: null };
            const oppRatingRaw = isWhite ? g.black.rating : g.white.rating;
            const opponentElo =
              oppRatingRaw !== undefined && Number.isFinite(Number(oppRatingRaw))
                ? Math.round(Number(oppRatingRaw))
                : null;
            const entry: ScoutGameSample = {
              eco: detected.eco ?? '---',
              name: detected.openingName ?? 'Sin clasificar',
              outcome,
              opponentElo,
              moves: extractOpeningMovesFromPgn(g.pgn),
            };
            if (isWhite) whiteItems.push(entry);
            else blackItems.push(entry);
          }
        }
      }
    }
  } catch {
    // Fallback to locally stored games matching this opponent
  }

  // Fallback to local SQLite games if network unavailable or 0 games fetched
  if (whiteItems.length + blackItems.length === 0) {
    source = 'local-db';
    const db = getDb();
    const localRows = db
      .prepare(
        'SELECT white, black, white_elo, black_elo, result, eco, opening_name, pgn FROM games WHERE LOWER(white) LIKE ? OR LOWER(black) LIKE ? ORDER BY date DESC LIMIT ?'
      )
      .all(`%${lowerUser}%`, `%${lowerUser}%`, max);
    for (const r of localRows) {
      const isWhite = String(r.white).toLowerCase().includes(lowerUser);
      const resStr = String(r.result);
      const outcome: 'win' | 'draw' | 'loss' =
        resStr === '1/2-1/2' || resStr === '*'
          ? 'draw'
          : (isWhite && resStr === '1-0') || (!isWhite && resStr === '0-1')
            ? 'win'
            : 'loss';
      const oppEloRaw = isWhite ? r.black_elo : r.white_elo;
      const opponentElo =
        oppEloRaw !== null && oppEloRaw !== undefined && Number.isFinite(Number(oppEloRaw))
          ? Math.round(Number(oppEloRaw))
          : null;
      const entry: ScoutGameSample = {
        eco: String(r.eco || '---'),
        name: String(r.opening_name || 'Sin clasificar'),
        outcome,
        opponentElo,
        moves: extractOpeningMovesFromPgn(r.pgn ? String(r.pgn) : undefined),
      };
      if (isWhite) whiteItems.push(entry);
      else blackItems.push(entry);
    }
  }

  const breakdownWhite = buildOpeningBreakdown(whiteItems).slice(0, 10);
  const breakdownBlack = buildOpeningBreakdown(blackItems).slice(0, 10);
  const asWhite = buildOpeningStats(breakdownWhite);
  const asBlack = buildOpeningStats(breakdownBlack);
  const moveTreeWhite = buildMoveTree(whiteItems);
  const moveTreeBlack = buildMoveTree(blackItems);
  const gamesAnalyzed = whiteItems.length + blackItems.length;

  const recommendations: string[] = [];
  const weakWhite = asWhite.find((o) => o.games >= 2 && o.scorePct < 50);
  const topWhite = asWhite[0];
  const weakBlack = asBlack.find((o) => o.games >= 2 && o.scorePct < 50);
  const topBlack = asBlack[0];

  if (topWhite) {
    recommendations.push(
      `Con Blancas suele jugar ${topWhite.name} (${topWhite.eco}, ${topWhite.games} partidas, ${topWhite.scorePct}%). Prepara tu línea con Negras contra este esquema.`
    );
  }
  if (weakWhite) {
    recommendations.push(
      `Muestra vulnerabilidad con Blancas en ${weakWhite.name} (${weakWhite.scorePct}%): dirígelo hacia esa estructura.`
    );
  }
  if (topBlack) {
    recommendations.push(
      `Con Negras prefiere ${topBlack.name} (${topBlack.eco}, ${topBlack.games} partidas, ${topBlack.scorePct}%).`
    );
  }
  if (weakBlack) {
    recommendations.push(
      `Punto objetivo con Blancas: rinde por debajo del 50% con Negras en ${weakBlack.name} (${weakBlack.scorePct}%).`
    );
  }
  if (recommendations.length === 0) {
    recommendations.push(
      'No se encontraron suficientes partidas recientes para detectar un patrón fuerte; sincroniza más partidas o verifica el usuario.'
    );
  }

  return {
    username,
    platform,
    gamesAnalyzed,
    asWhite,
    asBlack,
    openingBreakdown: {
      asWhite: breakdownWhite,
      asBlack: breakdownBlack,
    },
    moveTree: {
      asWhite: moveTreeWhite,
      asBlack: moveTreeBlack,
    },
    recommendations,
    source,
  };
}

export async function registerGameRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/games', async (req, reply) => {
    const db = getDb();
    const q = (req.query ?? {}) as {
      q?: string;
      search?: string;
      source?: string;
      eco?: string;
      limit?: string;
    };
    const searchText = (q.q ?? q.search ?? '').trim();
    const sourceFilter = q.source && q.source !== 'all' ? q.source : '';
    const ecoFilter = (q.eco ?? '').trim();
    const limit = Math.max(1, Math.min(200, Number(q.limit ?? 100)));
    const cacheKey = `${searchText}|${sourceFilter}|${ecoFilter}|${limit}`;

    let entry = getCachedGamesList(db.dbPath, cacheKey);
    if (!entry) {
      const where: string[] = [];
      const params: Array<string | number> = [];

      if (searchText) {
        const term = `%${searchText}%`;
        where.push('(white LIKE ? OR black LIKE ? OR opening_name LIKE ? OR event LIKE ?)');
        params.push(term, term, term, term);
      }
      if (sourceFilter) {
        where.push('source = ?');
        params.push(sourceFilter);
      }
      if (ecoFilter) {
        where.push('eco LIKE ?');
        params.push(`${ecoFilter}%`);
      }

      const sql = `SELECT * FROM games ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY date DESC, created_at DESC LIMIT ?`;
      const rows = db.prepare(sql).all(...params, limit);
      const games = rows.map(mapGame);
      const serialized = JSON.stringify({ games });
      entry = {
        games,
        serialized,
        etag: computeWeakEtag(serialized),
      };
      setCachedGamesList(db.dbPath, cacheKey, entry);
    }

    reply.header('ETag', entry.etag);
    reply.header('Cache-Control', 'private, no-cache');
    if (isIfNoneMatchHit(req.headers['if-none-match'], entry.etag)) {
      return reply.code(304).send();
    }
    return reply.type('application/json; charset=utf-8').send(entry.serialized);
  });

  app.get('/api/games/report', async (req) => {
    const db = getDb();
    const q = (req.query ?? {}) as { username?: string; player?: string };
    const targetUser = (q.username ?? q.player ?? '').trim();
    const profile = db
      .prepare('SELECT display_name, lichess_username, chesscom_username FROM user_profile WHERE id = 1')
      .get() as { display_name: string; lichess_username: string; chesscom_username: string };

    const targetNames = (
      targetUser
        ? [targetUser]
        : [profile.display_name, profile.lichess_username, profile.chesscom_username, 'Tú', 'Jugador']
    )
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    const rows = db.prepare('SELECT * FROM games ORDER BY date DESC LIMIT 500').all();

    const openingStats = new Map<
      string,
      {
        eco: string;
        name: string;
        color: 'white' | 'black';
        games: number;
        wins: number;
        draws: number;
        losses: number;
      }
    >();

    let whiteW = 0;
    let whiteD = 0;
    let whiteL = 0;
    let blackW = 0;
    let blackD = 0;
    let blackL = 0;
    let accSum = 0;
    let accCount = 0;
    let matchedGames = 0;
    const blunderTrend: Array<{ date: string; blunders: number; accuracy: number | null }> = [];

    for (const r of rows) {
      const wName = String(r.white).toLowerCase();
      const bName = String(r.black).toLowerCase();
      const isWhite = targetNames.some((t) => wName.includes(t));
      const isBlack = !isWhite && targetNames.some((t) => bName.includes(t));
      if (!isWhite && !isBlack) continue;

      matchedGames++;
      const res = String(r.result);
      const color: 'white' | 'black' = isWhite ? 'white' : 'black';
      const outcome =
        res === '1/2-1/2'
          ? 'draw'
          : (color === 'white' && res === '1-0') || (color === 'black' && res === '0-1')
            ? 'win'
            : res === '*'
              ? 'draw'
              : 'loss';

      let acc: number | null = null;
      if (color === 'white') {
        if (outcome === 'win') whiteW++;
        else if (outcome === 'draw') whiteD++;
        else whiteL++;
        if (r.accuracy_white !== null && r.accuracy_white !== undefined) {
          acc = Number(r.accuracy_white);
          accSum += acc;
          accCount++;
        }
      } else {
        if (outcome === 'win') blackW++;
        else if (outcome === 'draw') blackD++;
        else blackL++;
        if (r.accuracy_black !== null && r.accuracy_black !== undefined) {
          acc = Number(r.accuracy_black);
          accSum += acc;
          accCount++;
        }
      }

      if (r.review_json && blunderTrend.length < 20) {
        try {
          const rev = JSON.parse(String(r.review_json)) as {
            summaryWhite?: { blunder?: number };
            summaryBlack?: { blunder?: number };
          };
          const blunders =
            color === 'white'
              ? Number(rev.summaryWhite?.blunder ?? 0)
              : Number(rev.summaryBlack?.blunder ?? 0);
          blunderTrend.push({ date: String(r.date), blunders, accuracy: acc });
        } catch {
          // ignore
        }
      }

      const eco = String(r.eco || '---');
      const opName = String(r.opening_name || 'Sin clasificar');
      const key = `${color}|${eco}|${opName}`;
      const curr = openingStats.get(key) ?? {
        eco,
        name: opName,
        color,
        games: 0,
        wins: 0,
        draws: 0,
        losses: 0,
      };
      curr.games++;
      if (outcome === 'win') curr.wins++;
      else if (outcome === 'draw') curr.draws++;
      else curr.losses++;
      openingStats.set(key, curr);
    }

    const totalWins = whiteW + blackW;
    const totalDraws = whiteD + blackD;
    const winRate = matchedGames > 0 ? Math.round(((totalWins + totalDraws * 0.5) / matchedGames) * 100) : 0;

    const topOpenings = [...openingStats.values()]
      .map((o) => ({
        ...o,
        scorePct: Math.round(((o.wins + o.draws * 0.5) / o.games) * 100),
      }))
      .sort((a, b) => b.games - a.games);

    const avgAccuracy = accCount > 0 ? Number((accSum / accCount).toFixed(1)) : null;

    return {
      playerLabel: targetUser || profile.display_name || 'Tu Perfil',
      totalGames: matchedGames,
      winRate,
      byColor: {
        white: { wins: whiteW, draws: whiteD, losses: whiteL },
        black: { wins: blackW, draws: blackD, losses: blackL },
      },
      asWhite: { wins: whiteW, draws: whiteD, losses: whiteL },
      asBlack: { wins: blackW, draws: blackD, losses: blackL },
      topOpenings: topOpenings.slice(0, 20),
      openings: topOpenings.slice(0, 20),
      weakestOpenings: topOpenings.filter((o) => o.games >= 2 && o.scorePct < 45).slice(0, 5),
      avgAccuracy,
      averageAccuracy: avgAccuracy,
      blunderTrend: blunderTrend.reverse(),
    };
  });

  app.get('/api/games/opponent-prep', async (req, reply) => {
    const q = (req.query ?? {}) as { username?: string; platform?: 'lichess' | 'chesscom'; max?: string };
    const username = q.username?.trim();
    if (!username) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'username es obligatorio para preparación de rival.');
    }
    const platform = q.platform === 'chesscom' ? 'chesscom' : 'lichess';
    const max = Math.max(5, Math.min(60, Number(q.max ?? 40)));
    return scoutOpponent({ username, platform, max });
  });

  app.post('/api/opponents/scout', async (req, reply) => {
    const body = (req.body ?? {}) as { username?: string; platform?: 'lichess' | 'chesscom'; max?: number };
    const username = body.username?.trim();
    if (!username) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'username es obligatorio para scouting de rival.');
    }
    const platform = body.platform === 'chesscom' ? 'chesscom' : 'lichess';
    const max = Math.max(5, Math.min(60, Number(body.max ?? 40)));
    return scoutOpponent({ username, platform, max });
  });

  app.get('/api/games/:id', async (req, reply) => {
    const db = getDb();
    const { id } = req.params as { id: string };
    const row = db.prepare('SELECT * FROM games WHERE id = ?').get(id);
    if (!row) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Partida no encontrada.');
    }
    return mapGame(row);
  });

  app.post('/api/games', async (req, reply) => {
    const db = getDb();
    const body = (req.body ?? {}) as {
      source?: string;
      white?: string;
      black?: string;
      whiteElo?: number;
      blackElo?: number;
      result?: string;
      date?: string;
      event?: string;
      timeControl?: string;
      pgn?: string;
      tags?: string[];
    };

    if (!body.pgn) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'PGN requerido.');
    }

    const chess = new Chess();
    try {
      chess.loadPgn(body.pgn);
    } catch {
      return sendApiError(reply, 400, 'INVALID_PGN', 'PGN inválido: revisa la sintaxis de las jugadas.');
    }

    const headers = chess.header();
    const detected = await detectEcoFromPgn(body.pgn);
    const id = `game-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    db.prepare(`
      INSERT INTO games (id, source, white, black, white_elo, black_elo, result, date, event, time_control, eco, opening_name, pgn, tags)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      body.source || 'local',
      body.white || headers.White || 'Blancas',
      body.black || headers.Black || 'Negras',
      body.whiteElo ?? (headers.WhiteElo ? Number(headers.WhiteElo) : null),
      body.blackElo ?? (headers.BlackElo ? Number(headers.BlackElo) : null),
      body.result || headers.Result || '*',
      body.date || headers.Date || new Date().toISOString().slice(0, 10),
      body.event || headers.Event || 'Partida Local',
      body.timeControl || headers.TimeControl || '',
      headers.ECO || detected.eco,
      headers.Opening || detected.openingName,
      body.pgn,
      JSON.stringify(body.tags ?? [])
    );

    invalidateGamesCache();
    if (body.source === 'sparring') {
      touchDailyActivity(db, { sparring_games: 1, study_minutes: 15 });
    }

    const row = db.prepare('SELECT * FROM games WHERE id = ?').get(id)!;
    return mapGame(row);
  });

  app.delete('/api/games/:id', async (req) => {
    const db = getDb();
    const { id } = req.params as { id: string };
    db.prepare('DELETE FROM games WHERE id = ?').run(id);
    invalidateGamesCache();
    return { deleted: true };
  });

  app.post('/api/games/:id/review', async (req, reply) => {
    const db = getDb();
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { depth?: number };
    const row = db.prepare('SELECT * FROM games WHERE id = ?').get(id);
    if (!row) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Partida no encontrada.');
    }

    const report = await reviewPgnGame(String(row.pgn), { depth: body.depth ?? 13, gameId: id });
    db.prepare(`
      UPDATE games
      SET accuracy_white = ?, accuracy_black = ?, review_json = ?,
          eco = COALESCE(eco, ?), opening_name = COALESCE(opening_name, ?)
      WHERE id = ?
    `).run(
      report.accuracyWhite,
      report.accuracyBlack,
      JSON.stringify(report),
      report.ecoCode ?? null,
      report.openingName ?? null,
      id
    );

    invalidateGamesCache();
    touchDailyActivity(db, { games_reviewed: 1, study_minutes: 10 });
    return report;
  });

  app.post('/api/games/review-pgn', async (req, reply) => {
    const db = getDb();
    const body = (req.body ?? {}) as { pgn?: string; depth?: number };
    if (!body.pgn) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'PGN requerido.');
    }
    try {
      const report = await reviewPgnGame(body.pgn, { depth: body.depth ?? 13 });
      touchDailyActivity(db, { games_reviewed: 1, study_minutes: 8 });
      return report;
    } catch (err) {
      return sendApiError(
        reply,
        400,
        'REVIEW_ERROR',
        err instanceof Error ? err.message : 'No se pudo revisar el PGN.'
      );
    }
  });

  app.post('/api/games/sync/lichess', async (req, reply) => {
    const db = getDb();
    const body = (req.body ?? {}) as { username?: string; max?: number; tagAsOpponent?: boolean };
    const username = body.username?.trim();
    if (!username) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'Usuario de Lichess requerido.');
    }

    const max = Math.min(50, Math.max(5, Number(body.max ?? 30)));
    const url = `https://lichess.org/api/games/user/${encodeURIComponent(username)}?max=${max}&pgnInJson=true&opening=true&clocks=false`;

    const res = await fetch(url, {
      headers: {
        Accept: 'application/x-ndjson',
        'User-Agent': USER_AGENT,
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      return sendApiError(
        reply,
        res.status,
        'LICHESS_HTTP_ERROR',
        `Lichess respondió HTTP ${res.status} para "${username}".`
      );
    }

    const text = await res.text();
    const lines = text.split(/\r?\n/).filter(Boolean);
    const insert = db.prepare(`
      INSERT OR IGNORE INTO games (id, source, external_id, white, black, white_elo, black_elo, result, date, event, time_control, eco, opening_name, pgn, tags)
      VALUES (?, 'lichess', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    let imported = 0;
    for (const line of lines) {
      try {
        const g = JSON.parse(line) as {
          id: string;
          pgn?: string;
          winner?: 'white' | 'black';
          createdAt?: number;
          perf?: string;
          clock?: { initial: number; increment: number };
          opening?: { eco: string; name: string };
          players?: {
            white?: { user?: { name: string }; rating?: number };
            black?: { user?: { name: string }; rating?: number };
          };
        };
        if (!g.pgn) continue;
        const result = g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '1/2-1/2';
        const date = g.createdAt
          ? new Date(g.createdAt).toISOString().slice(0, 10)
          : new Date().toISOString().slice(0, 10);
        const tc = g.clock ? `${Math.round(g.clock.initial / 60)}+${g.clock.increment}` : (g.perf ?? '');
        const r = insert.run(
          `lichess-${g.id}`,
          `lichess:${g.id}`,
          g.players?.white?.user?.name ?? 'Anónimo',
          g.players?.black?.user?.name ?? 'Anónimo',
          g.players?.white?.rating ?? null,
          g.players?.black?.rating ?? null,
          result,
          date,
          `Lichess ${g.perf ?? ''}`.trim(),
          tc,
          g.opening?.eco ?? null,
          g.opening?.name ?? null,
          g.pgn,
          JSON.stringify(body.tagAsOpponent ? ['rival', username] : ['lichess'])
        );
        if (r.changes > 0) imported++;
      } catch {
        // skip malformed line
      }
    }

    if (imported > 0) invalidateGamesCache();
    if (!body.tagAsOpponent) {
      db.prepare('UPDATE user_profile SET lichess_username = ? WHERE id = 1').run(username);
      invalidateProfileCache();
    }

    return { imported, skipped: lines.length - imported, total: lines.length };
  });

  app.post('/api/games/sync/chesscom', async (req, reply) => {
    const db = getDb();
    const body = (req.body ?? {}) as { username?: string; max?: number; tagAsOpponent?: boolean };
    const username = body.username?.trim().toLowerCase();
    if (!username) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'Usuario de Chess.com requerido.');
    }

    const archRes = await fetch(
      `https://api.chess.com/pub/player/${encodeURIComponent(username)}/games/archives`,
      {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(10000),
      }
    );
    if (!archRes.ok) {
      return sendApiError(
        reply,
        archRes.status,
        'CHESSCOM_HTTP_ERROR',
        `Chess.com respondió HTTP ${archRes.status} para "${username}".`
      );
    }
    const { archives = [] } = (await archRes.json()) as { archives?: string[] };
    const recentArchives = archives.slice(-2).reverse();

    const insert = db.prepare(`
      INSERT OR IGNORE INTO games (id, source, external_id, white, black, white_elo, black_elo, result, date, event, time_control, eco, opening_name, pgn, tags)
      VALUES (?, 'chesscom', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const max = Math.min(50, Math.max(5, Number(body.max ?? 30)));
    let imported = 0;
    let total = 0;

    for (const archUrl of recentArchives) {
      if (total >= max) break;
      const gRes = await fetch(archUrl, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(12000),
      });
      if (!gRes.ok) continue;
      const { games = [] } = (await gRes.json()) as {
        games?: Array<{
          url: string;
          pgn?: string;
          time_control?: string;
          time_class?: string;
          end_time?: number;
          white: { username: string; rating: number; result: string };
          black: { username: string; rating: number; result: string };
        }>;
      };

      for (const g of games.reverse()) {
        if (total >= max) break;
        if (!g.pgn) continue;
        total++;
        const result = g.white.result === 'win' ? '1-0' : g.black.result === 'win' ? '0-1' : '1/2-1/2';
        const date = g.end_time
          ? new Date(g.end_time * 1000).toISOString().slice(0, 10)
          : new Date().toISOString().slice(0, 10);
        const detected = await detectEcoFromPgn(g.pgn);
        const extId = `chesscom:${g.url}`;
        const r = insert.run(
          `cc-${Date.now()}-${total}`,
          extId,
          g.white.username,
          g.black.username,
          g.white.rating,
          g.black.rating,
          result,
          date,
          `Chess.com ${g.time_class ?? ''}`.trim(),
          g.time_control ?? '',
          detected.eco,
          detected.openingName,
          g.pgn,
          JSON.stringify(body.tagAsOpponent ? ['rival', username] : ['chesscom'])
        );
        if (r.changes > 0) imported++;
      }
    }

    if (imported > 0) invalidateGamesCache();
    if (!body.tagAsOpponent) {
      db.prepare('UPDATE user_profile SET chesscom_username = ? WHERE id = 1').run(username);
      invalidateProfileCache();
    }

    return { imported, skipped: total - imported, total };
  });
}

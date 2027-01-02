import {
  fenToEpd,
  type GameRecord,
  type LocalPositionExplorerResponse,
  type LocalPositionGameHit,
  type LocalPositionMoveStat,
  type OpeningStat,
  type OpponentMoveNode,
  type OpponentOpeningBreakdownItem,
  type OpponentPrepReport,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import type { FastifyInstance } from 'fastify';
import { duckdb } from '../db/duckdb.js';
import {
  backfillUnindexedGamePositions,
  deleteGamePositions,
  getDb,
  indexGamePositions,
  touchDailyActivity,
} from '../db/sqlite.js';
import { reviewPgnGame } from '../engines/game-reviewer.js';
import {
  BoundedLruCache,
  getCachedGamesList,
  getCachedProfile,
  invalidateGamesCache,
  invalidateProfileCache,
  setCachedGamesList,
} from '../utils/cache.js';
import { computeWeakEtag, isIfNoneMatchHit, sendApiError } from '../utils/http.js';

const USER_AGENT = 'DevandChess/1.0';
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const SCOUT_TREE_MAX_PLIES = 4;
const SCOUT_TREE_MAX_CHILDREN = 6;
const SCOUT_CACHE_TTL_MS = 2 * 60_000;
const SCOUT_CACHE_MAX = 32;
const POSITION_CACHE_MAX = 128;
const ALLOWED_GAME_SOURCES = new Set<GameRecord['source']>([
  'local',
  'lichess',
  'chesscom',
  'pgn',
  'sparring',
  'tournament',
]);
const GAME_LIST_COLUMNS =
  'id, source, external_id, white, black, white_elo, black_elo, result, date, event, time_control, eco, opening_name, pgn, accuracy_white, accuracy_black, tags, created_at';
const GAME_DETAIL_COLUMNS = `${GAME_LIST_COLUMNS}, review_json`;
const USERNAME_RE = /^[A-Za-z0-9_.-]{1,64}$/;

const scoutCache = new Map<string, { value: OpponentPrepReport; expiresAt: number }>();
const scoutInFlight = new Map<string, Promise<OpponentPrepReport>>();

interface LocalPositionCacheEntry {
  serialized: string;
  etag: string;
}

let positionCacheDbPath = '';
const localPositionCache = new BoundedLruCache<string, LocalPositionCacheEntry>({
  maxEntries: POSITION_CACHE_MAX,
});

function invalidateLocalPositionCache(): void {
  localPositionCache.clear();
}

function clampInt(raw: unknown, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(n)));
}

function parseOptionalElo(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 && n <= 4000 ? Math.round(n) : null;
}

function nonPlaceholder(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return trimmed && trimmed !== '?' ? trimmed : '';
}

function resolveGameDate(bodyDate?: string | null, headerDate?: string | null): string {
  for (const candidate of [bodyDate, headerDate]) {
    if (typeof candidate !== 'string') continue;
    const trimmed = candidate.trim();
    if (!trimmed || trimmed.includes('?')) continue;
    return trimmed;
  }
  return new Date().toISOString().slice(0, 10);
}

function resolveGameLang(rawLang?: string): 'en' | 'es' {
  if (rawLang === 'en' || rawLang === 'es') return rawLang;
  try {
    const db = getDb();
    const cached = getCachedProfile(db.dbPath);
    if (cached?.language === 'es' || cached?.language === 'en') {
      return cached.language;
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

async function detectEcoFromHistory(
  hist: string[],
  lang: 'en' | 'es' = 'en'
): Promise<{ eco: string | null; openingName: string | null }> {
  try {
    const replay = new Chess();
    const epds: string[] = [];
    const cap = Math.min(hist.length, 24);
    for (let i = 0; i < cap; i++) {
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
        openingName = lang === 'es' ? match.nameEs || match.name : match.name;
      }
    }
    return { eco, openingName };
  } catch {
    return { eco: null, openingName: null };
  }
}

async function detectEcoFromPgn(
  pgn: string,
  lang: 'en' | 'es' = 'en'
): Promise<{ eco: string | null; openingName: string | null }> {
  try {
    const loader = new Chess();
    loader.loadPgn(pgn);
    return detectEcoFromHistory(loader.history(), lang);
  } catch {
    return { eco: null, openingName: null };
  }
}

async function parsePgnEcoAndOpeningMoves(
  pgn: string | undefined,
  lang: 'en' | 'es' = 'en'
): Promise<{
  eco: string | null;
  openingName: string | null;
  moves: ScoutMoveStep[];
}> {
  if (!pgn?.trim()) {
    return { eco: null, openingName: null, moves: [] };
  }
  try {
    const loader = new Chess();
    loader.loadPgn(pgn);
    const verbose = loader.history({ verbose: true });
    const moves: ScoutMoveStep[] = verbose.slice(0, SCOUT_TREE_MAX_PLIES).map((mv) => ({
      san: mv.san,
      uci: `${mv.from}${mv.to}${mv.promotion ?? ''}`,
    }));
    const detected = await detectEcoFromHistory(
      verbose.map((mv) => mv.san),
      lang
    );
    return { ...detected, moves };
  } catch {
    return { eco: null, openingName: null, moves: [] };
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
  lang: 'en' | 'es';
}): Promise<OpponentPrepReport> {
  const { username, platform, max, lang } = params;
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
            const parsed = await parsePgnEcoAndOpeningMoves(g.pgn, lang);
            const oppRatingRaw = isWhite ? g.black.rating : g.white.rating;
            const opponentElo =
              oppRatingRaw !== undefined && Number.isFinite(Number(oppRatingRaw))
                ? Math.round(Number(oppRatingRaw))
                : null;
            const entry: ScoutGameSample = {
              eco: parsed.eco ?? '---',
              name: parsed.openingName ?? 'Sin clasificar',
              outcome,
              opponentElo,
              moves: parsed.moves,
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

async function scoutOpponentCoalesced(params: {
  username: string;
  platform: 'lichess' | 'chesscom';
  max: number;
  lang: 'en' | 'es';
}): Promise<OpponentPrepReport> {
  const cacheKey = `${params.platform}|${params.username.toLowerCase()}|${params.max}|${params.lang}`;
  const now = Date.now();
  const cached = scoutCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    scoutCache.delete(cacheKey);
    scoutCache.set(cacheKey, cached);
    return cached.value;
  }

  const inflight = scoutInFlight.get(cacheKey);
  if (inflight) return inflight;

  const promise = scoutOpponent(params)
    .then((report) => {
      // Cache only remote platform reports; local-db fallback stays live on every call
      if (report.source !== 'local-db') {
        if (scoutCache.size >= SCOUT_CACHE_MAX) {
          const oldest = scoutCache.keys().next().value;
          if (oldest !== undefined) scoutCache.delete(oldest);
        }
        scoutCache.set(cacheKey, { value: report, expiresAt: Date.now() + SCOUT_CACHE_TTL_MS });
      }
      return report;
    })
    .finally(() => {
      if (scoutInFlight.get(cacheKey) === promise) {
        scoutInFlight.delete(cacheKey);
      }
    });

  scoutInFlight.set(cacheKey, promise);
  return promise;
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
      includeReview?: string;
    };
    const searchText = (q.q ?? q.search ?? '').trim().slice(0, 80);
    const sourceFilter =
      q.source && q.source !== 'all' && ALLOWED_GAME_SOURCES.has(q.source as GameRecord['source'])
        ? q.source
        : '';
    const ecoFilter = (q.eco ?? '').trim().slice(0, 8);
    const limit = clampInt(q.limit, 100, 1, 200);
    const includeReview = q.includeReview === '1';
    const cacheKey = `${searchText}|${sourceFilter}|${ecoFilter}|${limit}|${includeReview ? '1' : '0'}`;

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

      // Omit heavy review_json blobs from list responses unless explicitly requested
      const cols = includeReview ? GAME_DETAIL_COLUMNS : GAME_LIST_COLUMNS;
      const sql = `SELECT ${cols} FROM games ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY date DESC, created_at DESC LIMIT ?`;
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

  app.get('/api/games/position', async (req, reply) => {
    const db = getDb();
    const q = (req.query ?? {}) as { fen?: string };
    const rawFen = typeof q.fen === 'string' ? q.fen.trim() : '';
    if (rawFen.length > 160) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'FEN inválido.');
    }
    const fen = rawFen || START_FEN;
    const epd = fenToEpd(fen);
    if (!epd) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'FEN inválido.');
    }

    if (positionCacheDbPath !== db.dbPath) {
      localPositionCache.clear();
      positionCacheDbPath = db.dbPath;
    }

    const { watermarkChanged } = backfillUnindexedGamePositions(db);
    if (watermarkChanged) {
      localPositionCache.clear();
    }

    let entry = localPositionCache.get(epd);
    if (!entry) {
      const moveRows = db
        .prepare(`
          WITH first_hits AS (
            SELECT game_id, MIN(ply) AS ply, move_san
            FROM game_positions
            WHERE epd = ?
            GROUP BY game_id
          )
          SELECT
            fh.move_san AS san,
            COUNT(*) AS games,
            SUM(CASE WHEN g.result = '1-0' THEN 1 ELSE 0 END) AS white_wins,
            SUM(CASE WHEN g.result = '1/2-1/2' THEN 1 ELSE 0 END) AS draws,
            SUM(CASE WHEN g.result = '0-1' THEN 1 ELSE 0 END) AS black_wins
          FROM first_hits fh
          INNER JOIN games g ON g.id = fh.game_id
          GROUP BY fh.move_san
          ORDER BY games DESC, fh.move_san ASC
        `)
        .all(epd);

      const moves: LocalPositionMoveStat[] = moveRows.map((r) => ({
        san: String(r.san ?? ''),
        games: Number(r.games ?? 0),
        whiteWins: Number(r.white_wins ?? 0),
        draws: Number(r.draws ?? 0),
        blackWins: Number(r.black_wins ?? 0),
      }));

      let totalGames = 0;
      for (let i = 0; i < moves.length; i++) {
        totalGames += moves[i].games;
      }

      const games: LocalPositionGameHit[] =
        totalGames > 0
          ? db
              .prepare(`
                WITH first_hits AS (
                  SELECT game_id, MIN(ply) AS ply, move_san
                  FROM game_positions
                  WHERE epd = ?
                  GROUP BY game_id
                )
                SELECT
                  g.id AS game_id,
                  g.white,
                  g.black,
                  g.result,
                  g.date,
                  g.eco,
                  g.opening_name,
                  fh.ply,
                  fh.move_san
                FROM first_hits fh
                INNER JOIN games g ON g.id = fh.game_id
                ORDER BY g.date DESC, g.created_at DESC
                LIMIT 8
              `)
              .all(epd)
              .map((r) => ({
                gameId: String(r.game_id),
                white: String(r.white ?? ''),
                black: String(r.black ?? ''),
                result: String(r.result ?? '*'),
                date: String(r.date ?? ''),
                eco: String(r.eco ?? ''),
                opening: String(r.opening_name ?? ''),
                ply: Number(r.ply ?? 1),
                moveSan: String(r.move_san ?? ''),
              }))
          : [];

      const payload: LocalPositionExplorerResponse = {
        epd,
        totalGames,
        moves,
        games,
      };
      const serialized = JSON.stringify(payload);
      entry = {
        serialized,
        etag: computeWeakEtag(serialized),
      };
      localPositionCache.set(epd, entry);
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
    const targetUser = (q.username ?? q.player ?? '').trim().slice(0, 64);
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

    // Slim projection avoids loading 500 full PGNs & megabytes of review_json into JS
    const rows = db
      .prepare(`
        SELECT
          white, black, result, date, eco, opening_name, accuracy_white, accuracy_black,
          CASE WHEN review_json IS NOT NULL THEN 1 ELSE 0 END AS has_review,
          CASE WHEN review_json IS NOT NULL AND json_valid(review_json)
            THEN json_extract(review_json, '$.summaryWhite.blunder')
            ELSE NULL END AS white_blunders,
          CASE WHEN review_json IS NOT NULL AND json_valid(review_json)
            THEN json_extract(review_json, '$.summaryBlack.blunder')
            ELSE NULL END AS black_blunders
        FROM games
        ORDER BY date DESC
        LIMIT 500
      `)
      .all();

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

      if (r.has_review && blunderTrend.length < 20) {
        const blunders = color === 'white' ? Number(r.white_blunders ?? 0) : Number(r.black_blunders ?? 0);
        blunderTrend.push({ date: String(r.date), blunders, accuracy: acc });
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
    const q = (req.query ?? {}) as {
      username?: string;
      platform?: 'lichess' | 'chesscom';
      max?: string;
      lang?: string;
    };
    const username = typeof q.username === 'string' ? q.username.trim() : '';
    if (!username || username.length > 64) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'username es obligatorio para preparación de rival.');
    }
    const platform = q.platform === 'chesscom' ? 'chesscom' : 'lichess';
    const max = clampInt(q.max, 40, 5, 60);
    const lang = resolveGameLang(q.lang);
    return scoutOpponentCoalesced({ username, platform, max, lang });
  });

  app.post('/api/opponents/scout', async (req, reply) => {
    const body = (req.body ?? {}) as {
      username?: string;
      platform?: 'lichess' | 'chesscom';
      max?: number;
      lang?: string;
    };
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    if (!username || username.length > 64) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'username es obligatorio para scouting de rival.');
    }
    const platform = body.platform === 'chesscom' ? 'chesscom' : 'lichess';
    const max = clampInt(body.max, 40, 5, 60);
    const lang = resolveGameLang(body.lang);
    return scoutOpponentCoalesced({ username, platform, max, lang });
  });

  app.get('/api/games/:id', async (req, reply) => {
    const db = getDb();
    const { id } = req.params as { id: string };
    const row = db.prepare(`SELECT ${GAME_DETAIL_COLUMNS} FROM games WHERE id = ?`).get(id);
    if (!row) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Partida no encontrada.');
    }
    return mapGame(row);
  });

  app.post('/api/games', async (req, reply) => {
    const db = getDb();
    const q = (req.query ?? {}) as { lang?: string };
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
      lang?: string;
    };

    const pgn = typeof body.pgn === 'string' ? body.pgn.trim() : '';
    if (!pgn || pgn.length > 200_000) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'PGN requerido.');
    }

    const chess = new Chess();
    try {
      chess.loadPgn(pgn);
    } catch {
      return sendApiError(reply, 400, 'INVALID_PGN', 'PGN inválido: revisa la sintaxis de las jugadas.');
    }

    const lang = resolveGameLang(body.lang ?? q.lang);
    const headers = chess.header();
    const headerEco = nonPlaceholder(headers.ECO);
    const headerOpening = nonPlaceholder(headers.Opening);
    // Reuse already-parsed history instead of running loadPgn a second time
    const detected =
      headerEco && headerOpening
        ? { eco: headerEco, openingName: headerOpening }
        : await detectEcoFromHistory(chess.history(), lang);
    const id = `game-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const source: GameRecord['source'] =
      body.source && ALLOWED_GAME_SOURCES.has(body.source as GameRecord['source'])
        ? (body.source as GameRecord['source'])
        : 'local';

    db.prepare(`
      INSERT INTO games (id, source, white, black, white_elo, black_elo, result, date, event, time_control, eco, opening_name, pgn, tags)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      source,
      nonPlaceholder(body.white) || nonPlaceholder(headers.White) || (lang === 'es' ? 'Blancas' : 'White'),
      nonPlaceholder(body.black) || nonPlaceholder(headers.Black) || (lang === 'es' ? 'Negras' : 'Black'),
      parseOptionalElo(body.whiteElo ?? headers.WhiteElo),
      parseOptionalElo(body.blackElo ?? headers.BlackElo),
      body.result || headers.Result || '*',
      resolveGameDate(body.date, headers.Date),
      nonPlaceholder(body.event) ||
        nonPlaceholder(headers.Event) ||
        (lang === 'es' ? 'Partida Local' : 'Local Game'),
      body.timeControl || headers.TimeControl || '',
      headerEco || detected.eco,
      headerOpening || detected.openingName,
      pgn,
      JSON.stringify(Array.isArray(body.tags) ? body.tags.slice(0, 20) : [])
    );

    indexGamePositions(db, id, pgn);
    invalidateGamesCache();
    invalidateLocalPositionCache();
    if (source === 'sparring') {
      touchDailyActivity(db, { sparring_games: 1, study_minutes: 15 });
    }

    const row = db.prepare(`SELECT ${GAME_DETAIL_COLUMNS} FROM games WHERE id = ?`).get(id)!;
    return mapGame(row);
  });

  app.delete('/api/games/:id', async (req) => {
    const db = getDb();
    const { id } = req.params as { id: string };
    db.exec('BEGIN IMMEDIATE');
    try {
      deleteGamePositions(db, id);
      db.prepare('DELETE FROM games WHERE id = ?').run(id);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    invalidateGamesCache();
    invalidateLocalPositionCache();
    return { deleted: true };
  });

  app.post('/api/games/:id/review', async (req, reply) => {
    const db = getDb();
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { depth?: number };
    const row = db.prepare('SELECT pgn FROM games WHERE id = ?').get(id);
    if (!row) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Partida no encontrada.');
    }

    const depth = clampInt(body.depth, 13, 6, 20);
    const report = await reviewPgnGame(String(row.pgn), { depth, gameId: id });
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
    invalidateLocalPositionCache();
    touchDailyActivity(db, { games_reviewed: 1, study_minutes: 10 });
    return report;
  });

  app.post('/api/games/review-pgn', async (req, reply) => {
    const db = getDb();
    const body = (req.body ?? {}) as { pgn?: string; depth?: number };
    const pgn = typeof body.pgn === 'string' ? body.pgn.trim() : '';
    if (!pgn || pgn.length > 200_000) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'PGN requerido.');
    }
    try {
      const depth = clampInt(body.depth, 13, 6, 20);
      const report = await reviewPgnGame(pgn, { depth });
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
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    if (!username || !USERNAME_RE.test(username)) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'Usuario de Lichess requerido.');
    }

    const max = clampInt(body.max, 30, 5, 50);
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

    const tagsJson = JSON.stringify(body.tagAsOpponent ? ['rival', username] : ['lichess']);
    let imported = 0;
    db.exec('BEGIN IMMEDIATE');
    try {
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
          const gameId = `lichess-${g.id}`;
          const r = insert.run(
            gameId,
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
            tagsJson
          );
          if (r.changes > 0) {
            indexGamePositions(db, gameId, g.pgn, { inTransaction: true });
            imported++;
          }
        } catch {
          // skip malformed line
        }
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    if (imported > 0) {
      invalidateGamesCache();
      invalidateLocalPositionCache();
    }
    if (!body.tagAsOpponent) {
      db.prepare('UPDATE user_profile SET lichess_username = ? WHERE id = 1').run(username);
      invalidateProfileCache();
    }

    return { imported, skipped: lines.length - imported, total: lines.length };
  });

  app.post('/api/games/sync/chesscom', async (req, reply) => {
    const db = getDb();
    const body = (req.body ?? {}) as {
      username?: string;
      max?: number;
      tagAsOpponent?: boolean;
      lang?: string;
    };
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    if (!username || !USERNAME_RE.test(username)) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'Usuario de Chess.com requerido.');
    }
    const lang = resolveGameLang(body.lang);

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

    const max = clampInt(body.max, 30, 5, 50);
    const tagsJson = JSON.stringify(body.tagAsOpponent ? ['rival', username] : ['chesscom']);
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
        const detected = await detectEcoFromPgn(g.pgn, lang);
        const extId = `chesscom:${g.url}`;
        const gameId = `cc-${Date.now()}-${total}`;
        const r = insert.run(
          gameId,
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
          tagsJson
        );
        if (r.changes > 0) {
          indexGamePositions(db, gameId, g.pgn);
          imported++;
        }
      }
    }

    if (imported > 0) {
      invalidateGamesCache();
      invalidateLocalPositionCache();
    }
    if (!body.tagAsOpponent) {
      db.prepare('UPDATE user_profile SET chesscom_username = ? WHERE id = 1').run(username);
      invalidateProfileCache();
    }

    return { imported, skipped: total - imported, total };
  });
}

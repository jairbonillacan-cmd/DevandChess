import type {
  BroadcastGame,
  BroadcastListResponse,
  BroadcastRoundResponse,
  BroadcastRoundSummary,
  BroadcastSummary,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { computeWeakEtag, isIfNoneMatchHit, sendApiError, sendJsonWithEtag } from '../utils/http.js';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const BROADCAST_LIST_TTL_MS = 60_000;
const BROADCAST_LIST_STALE_MS = 5 * 60_000;
const BROADCAST_ROUND_TTL_MS = 30_000;
const BROADCAST_ROUND_STALE_MS = 3 * 60_000;
const BROADCAST_ROUND_CACHE_MAX = 64;
const USER_AGENT = 'DevandChess/1.0';
const BROADCAST_LIST_CACHE_CONTROL = 'public, max-age=30, stale-while-revalidate=60';
const BROADCAST_ROUND_CACHE_CONTROL = 'public, max-age=15, stale-while-revalidate=30';

interface RawLichessRound {
  id?: string;
  name?: string;
  slug?: string;
  ongoing?: boolean;
  finished?: boolean;
  startsAt?: number;
  url?: string;
}

interface RawLichessBroadcast {
  tour?: {
    id?: string;
    name?: string;
    slug?: string;
    description?: string;
    url?: string;
    tier?: number;
    image?: string;
    info?: {
      format?: string;
      tc?: string;
      location?: string;
    };
  };
  rounds?: RawLichessRound[];
  defaultRoundId?: string;
  group?: string;
}

const OFFLINE_BROADCASTS: BroadcastSummary[] = [
  {
    id: 'offline-fide-candidates',
    name: 'Torneo de Candidatos FIDE · Selección GM',
    slug: 'torneo-de-candidatos-fide-seleccion-gm',
    description:
      'Selección curada offline de partidas de élite listas para estudiar y analizar sin conexión.',
    group: 'FIDE World Championship Cycle',
    tier: 5,
    image: null,
    url: 'https://lichess.org/broadcast',
    format: 'Round Robin · Clásico',
    timeControl: '120 min / 40 + 30 min + 30s',
    location: 'Selección Offline · DevandChess',
    defaultRoundId: 'offline-fide-cand-r1',
    ongoing: false,
    rounds: [
      {
        id: 'offline-fide-cand-r1',
        name: 'Ronda 1 · Partidas Clave',
        slug: 'ronda-1',
        ongoing: false,
        finished: true,
        startsAt: null,
      },
    ],
  },
  {
    id: 'offline-tata-steel',
    name: 'Tata Steel Masters · Wijk aan Zee',
    slug: 'tata-steel-masters-wijk-aan-zee',
    description: 'Duelos clásicos y modernos del súper torneo de Wijk aan Zee en caché local.',
    group: 'Tata Steel Chess',
    tier: 5,
    image: null,
    url: 'https://lichess.org/broadcast',
    format: 'Round Robin 14 jugadores',
    timeControl: '100 min / 40 + 50 min / 20 + 15 min + 30s',
    location: 'Wijk aan Zee, Países Bajos',
    defaultRoundId: 'offline-tata-2026-r1',
    ongoing: false,
    rounds: [
      {
        id: 'offline-tata-2026-r1',
        name: 'Ronda 1 · Maestros',
        slug: 'ronda-1-maestros',
        ongoing: false,
        finished: true,
        startsAt: null,
      },
    ],
  },
  {
    id: 'offline-torre-memorial',
    name: 'Memorial Carlos Torre Repetto · Mérida, México',
    slug: 'memorial-carlos-torre-repetto-merida',
    description:
      'Homenaje al primer Gran Maestro mexicano con el Ataque Torre y clásicos de escuela mexicana.',
    group: 'Ajedrez en México',
    tier: 4,
    image: null,
    url: 'https://lichess.org/broadcast',
    format: 'Suizo Internacional',
    timeControl: '90 min + 30s',
    location: 'Mérida, Yucatán, México',
    defaultRoundId: 'offline-torre-mx-r1',
    ongoing: false,
    rounds: [
      {
        id: 'offline-torre-mx-r1',
        name: 'Mesa 1 · Clásicos del Memorial',
        slug: 'mesa-1-clasicos',
        ongoing: false,
        finished: true,
        startsAt: null,
      },
    ],
  },
];

const OFFLINE_ROUND_PGNS: Record<string, string> = {
  'offline-fide-cand-r1': `[Event "Candidatos FIDE · Ronda 1"]
[Site "DevandChess Offline Cache"]
[Date "2026.04.10"]
[Round "1.1"]
[White "Gukesh, D."]
[Black "Caruana, F."]
[Result "1-0"]
[WhiteElo "2783"]
[BlackElo "2803"]
[ECO "C50"]
[Opening "Italian Game: Giuoco Pianissimo"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. d3 Nf6 5. c3 d6 6. O-O a6 7. a4 Ba7 8. Re1 O-O 9. h3 h6 10. Nbd2 Re8 11. Nf1 Be6 12. Bxe6 Rxe6 13. Be3 Bxe3 14. Nxe3 d5 15. Qc2 Qd7 16. Rad1 Rd8 1-0

[Event "Candidatos FIDE · Ronda 1"]
[Site "DevandChess Offline Cache"]
[Date "2026.04.10"]
[Round "1.2"]
[White "Nakamura, H."]
[Black "Nepomniachtchi, I."]
[Result "1/2-1/2"]
[WhiteElo "2789"]
[BlackElo "2758"]
[ECO "C42"]
[Opening "Petrov's Defense: Classical Attack"]

1. e4 e5 2. Nf3 Nf6 3. Nxe5 d6 4. Nf3 Nxe4 5. d4 d5 6. Bd3 Nc6 7. O-O Be7 8. c4 Nb4 9. Be2 O-O 10. Nc3 Bf5 11. a3 Nxc3 12. bxc3 Nc6 13. Re1 Re8 1/2-1/2`,

  'offline-tata-2026-r1': `[Event "Tata Steel Masters · Ronda 1"]
[Site "Wijk aan Zee"]
[Date "2026.01.18"]
[Round "1.1"]
[White "Praggnanandhaa, R."]
[Black "Abdusattorov, N."]
[Result "1-0"]
[WhiteElo "2758"]
[BlackElo "2766"]
[ECO "D37"]
[Opening "Queen's Gambit Declined: Harrwitz Attack"]

1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Nf3 Be7 5. Bf4 O-O 6. e3 c5 7. dxc5 Bxc5 8. Qc2 Nc6 9. a3 Qa5 10. Rd1 Be7 11. Nd2 e5 12. Bg5 d4 13. Nb3 Qd8 14. Be2 h6 1-0

[Event "Tata Steel Masters · Ronda 1"]
[Site "Wijk aan Zee"]
[Date "2026.01.18"]
[Round "1.2"]
[White "Firouzja, A."]
[Black "Keymer, V."]
[Result "1/2-1/2"]
[WhiteElo "2760"]
[BlackElo "2738"]
[ECO "B90"]
[Opening "Sicilian Defense: Najdorf Variation"]

1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 e5 7. Nb3 Be6 8. f3 h5 9. Qd2 Nbd7 10. O-O-O Be7 11. Kb1 Rc8 12. h3 h4 1/2-1/2`,

  'offline-torre-mx-r1': `[Event "Memorial Carlos Torre · Partida Inmortal"]
[Site "Moscú / Homenaje Mérida"]
[Date "1925.11.21"]
[Round "1.1"]
[White "Torre Repetto, Carlos"]
[Black "Lasker, Emanuel"]
[Result "1-0"]
[WhiteElo "2560"]
[BlackElo "2720"]
[ECO "A46"]
[Opening "Torre Attack: Classical Defense"]

1. d4 Nf6 2. Nf3 e6 3. Bg5 c5 4. e3 cxd4 5. exd4 Be7 6. Nbd2 d6 7. c3 Nbd7 8. Bd3 b6 9. Nc4 Bb7 10. Qe2 Qc7 11. O-O O-O 12. Rfe1 Rfe8 13. Rad1 Nf8 14. Bc1 Nd5 15. Ng5 b5 16. Na3 b4 17. cxb4 Nxb4 18. Qh5 Bxg5 19. Bxg5 Nxd3 20. Rxd3 Qa5 21. b4 Qf5 22. Rg3 h6 23. Nc4 Qd5 24. Ne3 Qb5 25. Bf6 Qxh5 26. Rxg7+ Kh8 27. Rxf7+ Kg8 28. Rg7+ Kh8 29. Rxb7+ Kg8 30. Rg7+ Kh8 31. Rg5+ Kh7 32. Rxh5 Kg6 33. Rh3 Kxf6 34. Rxh6+ 1-0

[Event "Memorial Carlos Torre · Mérida"]
[Site "Mérida, Yucatán, México"]
[Date "2025.12.15"]
[Round "1.2"]
[White "Hernández, Gilberto"]
[Black "León Hoyos, Manuel"]
[Result "1/2-1/2"]
[WhiteElo "2540"]
[BlackElo "2575"]
[ECO "B56"]
[Opening "Sicilian Defense: Classical Variation"]

1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 Nc6 6. Bg5 e6 7. Qd2 a6 8. O-O-O Bd7 9. f4 Be7 10. Nf3 b5 11. Bxf6 gxf6 12. Kb1 Qb6 1/2-1/2`,
};

interface CacheEntry<T> {
  value: T;
  serialized: string;
  etag: string;
  expiresAt: number;
  staleUntil: number;
}

let cacheGeneration = 0;
let listCache: CacheEntry<BroadcastListResponse> | null = null;
let listInFlight: Promise<CacheEntry<BroadcastListResponse>> | null = null;
const roundCache = new Map<string, CacheEntry<BroadcastRoundResponse>>();
const roundInFlight = new Map<string, Promise<CacheEntry<BroadcastRoundResponse>>>();
const offlineRoundGamesCache = new Map<string, BroadcastGame[]>();

export function clearBroadcastCache(): void {
  cacheGeneration++;
  listCache = null;
  listInFlight = null;
  roundCache.clear();
  roundInFlight.clear();
}

function sendCachedSerialized(
  req: FastifyRequest,
  reply: FastifyReply,
  entry: Pick<CacheEntry<unknown>, 'serialized' | 'etag'>,
  cacheControl: string
) {
  reply.header('ETag', entry.etag);
  reply.header('Cache-Control', cacheControl);
  if (isIfNoneMatchHit(req.headers['if-none-match'], entry.etag)) {
    return reply.code(304).send();
  }
  return reply.type('application/json; charset=utf-8').send(entry.serialized);
}

function setRoundCacheEntry(roundId: string, entry: CacheEntry<BroadcastRoundResponse>): void {
  if (roundCache.has(roundId)) {
    roundCache.delete(roundId);
  } else if (roundCache.size >= BROADCAST_ROUND_CACHE_MAX) {
    const oldest = roundCache.keys().next().value;
    if (oldest !== undefined) roundCache.delete(oldest);
  }
  roundCache.set(roundId, entry);
}

function getRoundCacheEntry(roundId: string): CacheEntry<BroadcastRoundResponse> | undefined {
  const hit = roundCache.get(roundId);
  if (!hit) return undefined;
  roundCache.delete(roundId);
  roundCache.set(roundId, hit);
  return hit;
}

function splitMultiGamePgn(rawPgn: string): string[] {
  const normalized = rawPgn.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const blocks: string[] = [];
  let current: string[] = [];
  let seenMovesOrBlankAfterHeader = false;

  for (const line of normalized.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('[Event ') && current.length > 0 && seenMovesOrBlankAfterHeader) {
      const block = current.join('\n').trim();
      if (block) blocks.push(block);
      current = [line];
      seenMovesOrBlankAfterHeader = false;
      continue;
    }

    current.push(line);
    if (!trimmed.startsWith('[') && trimmed.length > 0) {
      seenMovesOrBlankAfterHeader = true;
    }
  }

  const tail = current.join('\n').trim();
  if (tail) blocks.push(tail);
  return blocks;
}

function extractPgnHeaders(pgn: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const regex = /^\[([A-Za-z0-9_]+)\s+"([^"]*)"\]$/gm;
  let match = regex.exec(pgn);
  while (match) {
    headers[match[1]] = match[2];
    match = regex.exec(pgn);
  }
  return headers;
}

function parseNullableElo(raw: string | undefined): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

function stripPgnComments(pgn: string): string {
  return pgn.replace(/\{[^}]*\}/g, ' ').replace(/\$\d+/g, ' ');
}

export function parseBroadcastPgn(rawPgn: string, roundId: string): BroadcastGame[] {
  const blocks = splitMultiGamePgn(rawPgn);
  const games: BroadcastGame[] = [];

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const headers = extractPgnHeaders(block);

    const white = headers.White?.trim() || '';
    const black = headers.Black?.trim() || '';
    const result = headers.Result?.trim() || '*';
    const eco = headers.ECO && headers.ECO !== '?' ? headers.ECO.trim() : null;
    const opening = headers.Opening && headers.Opening !== '?' ? headers.Opening.trim() : null;
    const gameUrl =
      headers.GameURL?.trim() || (headers.Site?.startsWith('http') ? headers.Site.trim() : null);
    const initialFen = headers.FEN?.trim() || START_FEN;

    const chess = new Chess();
    let loaded = false;
    try {
      chess.loadPgn(block);
      loaded = true;
    } catch {
      try {
        chess.reset();
        chess.loadPgn(stripPgnComments(block));
        loaded = true;
      } catch {
        loaded = false;
      }
    }

    const moveCount = loaded ? chess.history().length : 0;
    const lastFen = loaded ? chess.fen() : initialFen;

    // Skip empty placeholder broadcast chapters with neither player names nor moves
    const hasPlayers = Boolean(white && white !== '?' && black && black !== '?');
    if (!hasPlayers && moveCount === 0) {
      continue;
    }

    const urlTail = gameUrl ? gameUrl.split('/').filter(Boolean).pop() : null;
    const id = urlTail ? `${roundId}-${urlTail}` : `${roundId}-g${i + 1}`;

    games.push({
      id,
      white: white || 'Blancas',
      black: black || 'Negras',
      whiteElo: parseNullableElo(headers.WhiteElo),
      blackElo: parseNullableElo(headers.BlackElo),
      result,
      eco,
      opening,
      pgn: block,
      lastFen,
      moveCount,
      status: result === '*' ? 'ongoing' : 'finished',
      gameUrl,
    });
  }

  return games;
}

function mapLichessBroadcast(raw: RawLichessBroadcast): BroadcastSummary | null {
  const tour = raw.tour;
  if (!tour?.id || !tour.name) return null;

  const rounds: BroadcastRoundSummary[] = (Array.isArray(raw.rounds) ? raw.rounds : [])
    .filter((r): r is RawLichessRound & { id: string; name: string } => Boolean(r?.id && r?.name))
    .map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug ?? r.id,
      ongoing: Boolean(r.ongoing),
      finished: Boolean(r.finished),
      startsAt: typeof r.startsAt === 'number' ? r.startsAt : null,
      url: r.url,
    }));

  const ongoingRound = rounds.find((r) => r.ongoing);
  const lastFinishedRound = [...rounds].reverse().find((r) => r.finished);
  const defaultRoundId =
    ongoingRound?.id ?? lastFinishedRound?.id ?? raw.defaultRoundId ?? rounds[0]?.id ?? '';

  if (!defaultRoundId) return null;

  return {
    id: tour.id,
    name: tour.name,
    slug: tour.slug ?? tour.id,
    description: tour.description ?? raw.group ?? 'Transmisión oficial en vivo vía Lichess Broadcasts.',
    group: raw.group ?? null,
    tier: typeof tour.tier === 'number' ? tour.tier : null,
    image: tour.image ?? null,
    url: tour.url,
    format: tour.info?.format ?? null,
    timeControl: tour.info?.tc ?? null,
    location: tour.info?.location ?? null,
    defaultRoundId,
    ongoing: Boolean(ongoingRound),
    rounds,
  };
}

function getOfflineFallbackGames(roundId: string): BroadcastGame[] {
  const cacheKey = OFFLINE_ROUND_PGNS[roundId] ? roundId : '__default__';
  const cached = offlineRoundGamesCache.get(cacheKey);
  if (cached) return cached;
  const rawPgn = OFFLINE_ROUND_PGNS[roundId] ?? OFFLINE_ROUND_PGNS['offline-fide-cand-r1'];
  const parsed = parseBroadcastPgn(rawPgn, cacheKey === '__default__' ? 'offline-fide-cand-r1' : roundId);
  offlineRoundGamesCache.set(cacheKey, parsed);
  return parsed;
}

function fetchLiveBroadcastList(): Promise<CacheEntry<BroadcastListResponse>> {
  if (listInFlight) return listInFlight;
  const gen = cacheGeneration;
  const promise = (async (): Promise<CacheEntry<BroadcastListResponse>> => {
    const res = await fetch('https://lichess.org/api/broadcast?nb=16', {
      headers: {
        Accept: 'application/x-ndjson',
        'User-Agent': USER_AGENT,
      },
      signal: AbortSignal.timeout(7000),
    });

    if (!res.ok) {
      throw new Error(`Lichess broadcast HTTP ${res.status}`);
    }

    const text = await res.text();
    const broadcasts: BroadcastSummary[] = [];
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed) as RawLichessBroadcast;
        const mapped = mapLichessBroadcast(parsed);
        if (mapped) broadcasts.push(mapped);
      } catch {
        // ignore malformed NDJSON line
      }
    }

    if (broadcasts.length === 0) {
      throw new Error('Empty broadcast NDJSON response');
    }

    const now = Date.now();
    const payload: BroadcastListResponse = {
      live: true,
      source: 'lichess',
      cachedAt: new Date(now).toISOString(),
      broadcasts,
    };
    const serialized = JSON.stringify(payload);
    const entry: CacheEntry<BroadcastListResponse> = {
      value: payload,
      serialized,
      etag: computeWeakEtag(serialized),
      expiresAt: now + BROADCAST_LIST_TTL_MS,
      staleUntil: now + BROADCAST_LIST_TTL_MS + BROADCAST_LIST_STALE_MS,
    };
    if (gen === cacheGeneration) {
      listCache = entry;
    }
    return entry;
  })().finally(() => {
    if (listInFlight === promise) {
      listInFlight = null;
    }
  });

  listInFlight = promise;
  return promise;
}

function fetchLiveBroadcastRound(cleanRoundId: string): Promise<CacheEntry<BroadcastRoundResponse>> {
  const existing = roundInFlight.get(cleanRoundId);
  if (existing) return existing;

  const gen = cacheGeneration;
  const promise = (async (): Promise<CacheEntry<BroadcastRoundResponse>> => {
    const res = await fetch(
      `https://lichess.org/api/broadcast/round/${encodeURIComponent(cleanRoundId)}.pgn`,
      {
        headers: {
          Accept: 'application/x-chess-pgn, text/plain',
          'User-Agent': USER_AGENT,
        },
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!res.ok) {
      throw new Error(`Lichess round PGN HTTP ${res.status}`);
    }

    const rawPgn = await res.text();
    const games = parseBroadcastPgn(rawPgn, cleanRoundId);
    if (games.length === 0) {
      throw new Error('Broadcast round contains no active games yet');
    }

    const now = Date.now();
    const payload: BroadcastRoundResponse = {
      roundId: cleanRoundId,
      live: true,
      source: 'lichess',
      cachedAt: new Date(now).toISOString(),
      games,
    };
    const serialized = JSON.stringify(payload);
    const entry: CacheEntry<BroadcastRoundResponse> = {
      value: payload,
      serialized,
      etag: computeWeakEtag(serialized),
      expiresAt: now + BROADCAST_ROUND_TTL_MS,
      staleUntil: now + BROADCAST_ROUND_TTL_MS + BROADCAST_ROUND_STALE_MS,
    };
    if (gen === cacheGeneration) {
      setRoundCacheEntry(cleanRoundId, entry);
    }
    return entry;
  })().finally(() => {
    if (roundInFlight.get(cleanRoundId) === promise) {
      roundInFlight.delete(cleanRoundId);
    }
  });

  roundInFlight.set(cleanRoundId, promise);
  return promise;
}

export async function registerBroadcastRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/broadcasts', async (req, reply) => {
    const q = (req.query ?? {}) as { refresh?: string };
    const now = Date.now();

    if (q.refresh !== '1' && listCache) {
      if (listCache.expiresAt > now) {
        return sendCachedSerialized(req, reply, listCache, BROADCAST_LIST_CACHE_CONTROL);
      }
      if (listCache.staleUntil > now) {
        // Stale-while-revalidate: serve immediately (<1ms) and trigger ONE deduplicated refresh
        void fetchLiveBroadcastList().catch(() => {});
        return sendCachedSerialized(req, reply, listCache, BROADCAST_LIST_CACHE_CONTROL);
      }
    }

    try {
      const entry = await fetchLiveBroadcastList();
      return sendCachedSerialized(req, reply, entry, BROADCAST_LIST_CACHE_CONTROL);
    } catch {
      const fallback: BroadcastListResponse = {
        live: false,
        source: 'offline-cache',
        cachedAt: new Date(Date.now()).toISOString(),
        broadcasts: OFFLINE_BROADCASTS,
      };
      return sendJsonWithEtag(req, reply, fallback, {
        cacheControl: 'public, max-age=15',
        etagSeed: `offline-broadcasts:${OFFLINE_BROADCASTS.map((b) => b.id).join(',')}`,
      });
    }
  });

  app.get('/api/broadcasts/:roundId', async (req, reply) => {
    const { roundId } = req.params as { roundId: string };
    const cleanRoundId = roundId?.trim();
    if (!cleanRoundId || !/^[A-Za-z0-9_-]{2,64}$/.test(cleanRoundId)) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'roundId de transmisión inválido.');
    }

    const now = Date.now();

    if (OFFLINE_ROUND_PGNS[cleanRoundId]) {
      const payload: BroadcastRoundResponse = {
        roundId: cleanRoundId,
        live: false,
        source: 'offline-cache',
        cachedAt: new Date(now).toISOString(),
        games: getOfflineFallbackGames(cleanRoundId),
      };
      return sendJsonWithEtag(req, reply, payload, {
        cacheControl: 'public, max-age=300',
        etagSeed: `offline-round:${cleanRoundId}`,
      });
    }

    const cached = getRoundCacheEntry(cleanRoundId);
    if (cached) {
      if (cached.expiresAt > now) {
        return sendCachedSerialized(req, reply, cached, BROADCAST_ROUND_CACHE_CONTROL);
      }
      if (cached.staleUntil > now) {
        // Stale-while-revalidate: serve immediately (<1ms) and coalesce background refresh
        void fetchLiveBroadcastRound(cleanRoundId).catch(() => {});
        return sendCachedSerialized(req, reply, cached, BROADCAST_ROUND_CACHE_CONTROL);
      }
    }

    try {
      const entry = await fetchLiveBroadcastRound(cleanRoundId);
      return sendCachedSerialized(req, reply, entry, BROADCAST_ROUND_CACHE_CONTROL);
    } catch {
      const fallback: BroadcastRoundResponse = {
        roundId: cleanRoundId,
        live: false,
        source: 'offline-cache',
        cachedAt: new Date(Date.now()).toISOString(),
        games: getOfflineFallbackGames(cleanRoundId),
      };
      return sendJsonWithEtag(req, reply, fallback, {
        cacheControl: 'public, max-age=15',
        etagSeed: `offline-fallback-round:${cleanRoundId}`,
      });
    }
  });
}

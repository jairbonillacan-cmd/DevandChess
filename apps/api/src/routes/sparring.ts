import {
  type NotationStyle,
  type TournamentMatch,
  type TournamentParticipant,
  type TournamentRecord,
  uciToSan,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import type { FastifyInstance } from 'fastify';
import { bloodBridge } from '../bridge/blood-bridge.js';
import { getDb, touchDailyActivity } from '../db/sqlite.js';
import { maiaService } from '../engines/maia-service.js';
import { UciSession } from '../engines/uci-session.js';
import { invalidateGamesCache } from '../utils/cache.js';
import { sendApiError } from '../utils/http.js';

const UCI_MOVE_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const SPARRING_SF_THREADS = 2;
const SPARRING_SF_HASH_MB = 64;
const SPARRING_SF_IDLE_MS = 60_000;
const TOURNAMENT_COLUMNS =
  'id, name, format, time_control, status, current_round, total_rounds, participants_json, matches_json, created_at';

function clampInt(raw: unknown, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(n)));
}

function clampFloat(raw: unknown, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function mapTournament(row: Record<string, unknown>): TournamentRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    format: (String(row.format) === 'swiss' ? 'swiss' : 'round_robin') as 'round_robin' | 'swiss',
    timeControl: String(row.time_control),
    status: (String(row.status) === 'completed' ? 'completed' : 'active') as 'active' | 'completed',
    currentRound: Number(row.current_round),
    totalRounds: Number(row.total_rounds),
    participants: JSON.parse(String(row.participants_json)) as TournamentParticipant[],
    matches: JSON.parse(String(row.matches_json)) as TournamentMatch[],
    createdAt: String(row.created_at),
  };
}

export async function registerSparringRoutes(app: FastifyInstance): Promise<void> {
  // Dedicated 1-slot warm Stockfish standby (scoped per Fastify instance) so
  // consecutive sparring moves, fallbacks & coach-checks skip OS process spawn.
  let standbySf: UciSession | null = null;
  let sfSlotInUse = false;
  let sfIdleTimer: ReturnType<typeof setTimeout> | null = null;
  let closing = false;

  const clearSfIdleTimer = () => {
    if (sfIdleTimer !== null) {
      clearTimeout(sfIdleTimer);
      sfIdleTimer = null;
    }
  };

  const disposeStandbySf = async () => {
    clearSfIdleTimer();
    const session = standbySf;
    standbySf = null;
    if (session) {
      await session.quit().catch(() => {});
    }
  };

  app.addHook('onClose', async () => {
    closing = true;
    await disposeStandbySf();
  });

  const withWarmSparringStockfish = async <T>(fn: (session: UciSession) => Promise<T>): Promise<T> => {
    let session: UciSession;
    let ownsSlot = false;

    if (!closing && !sfSlotInUse) {
      sfSlotInUse = true;
      ownsSlot = true;
      clearSfIdleTimer();
      if (standbySf?.isRunning()) {
        session = standbySf;
        standbySf = null;
      } else {
        if (standbySf) {
          void standbySf.quit().catch(() => {});
          standbySf = null;
        }
        session = new UciSession({
          kind: 'stockfish',
          threads: SPARRING_SF_THREADS,
          hashMb: SPARRING_SF_HASH_MB,
          multiPv: 1,
        });
      }
    } else {
      session = new UciSession({
        kind: 'stockfish',
        threads: SPARRING_SF_THREADS,
        hashMb: SPARRING_SF_HASH_MB,
        multiPv: 1,
      });
    }

    let healthy = false;
    try {
      const result = await fn(session);
      healthy = true;
      return result;
    } finally {
      if (ownsSlot) {
        sfSlotInUse = false;
      }
      if (ownsSlot && healthy && !closing && session.isRunning() && !standbySf) {
        session.stop();
        standbySf = session;
        clearSfIdleTimer();
        sfIdleTimer = setTimeout(() => {
          sfIdleTimer = null;
          void disposeStandbySf();
        }, SPARRING_SF_IDLE_MS);
        if (typeof sfIdleTimer.unref === 'function') {
          sfIdleTimer.unref();
        }
      } else {
        await session.quit().catch(() => {});
      }
    }
  };

  app.post('/api/sparring/move', async (req, reply) => {
    const body = (req.body ?? {}) as {
      fen?: string;
      opponentKind?: 'maia3' | 'stockfish' | 'lc0';
      engine?: 'maia3' | 'stockfish' | 'lc0';
      elo?: number;
      skillLevel?: number;
      nodesLimit?: number;
      moveTimeMs?: number;
      priorMoves?: string[];
      temperature?: number;
    };
    const fen = typeof body.fen === 'string' ? body.fen.trim() : '';
    if (!fen || fen.length > 128) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'FEN requerido.');
    }

    let chess: Chess;
    try {
      chess = new Chess(fen);
    } catch {
      return sendApiError(reply, 400, 'INVALID_FEN', 'FEN inválido.');
    }

    const rawOpponent = body.opponentKind ?? body.engine ?? 'maia3';
    const opponent: 'maia3' | 'stockfish' | 'lc0' =
      rawOpponent === 'stockfish' || rawOpponent === 'lc0' ? rawOpponent : 'maia3';

    if (chess.isGameOver()) {
      return {
        gameOver: true,
        moveUci: null,
        moveSan: null,
        engineUsed: opponent,
      };
    }

    const eloNum = body.elo !== undefined && Number.isFinite(Number(body.elo)) ? Number(body.elo) : undefined;
    const skillLevel =
      body.skillLevel !== undefined && Number.isFinite(Number(body.skillLevel))
        ? clampInt(body.skillLevel, 10, 0, 20)
        : undefined;

    const playWithStockfish = async (fallbackReason?: string) => {
      const clampedElo = eloNum !== undefined ? clampInt(eloNum, 1500, 1320, 3190) : undefined;
      const defaultMoveTime = fallbackReason
        ? 180
        : clampedElo !== undefined && clampedElo <= 1800
          ? 200
          : 280;
      const moveTimeMs =
        body.moveTimeMs !== undefined
          ? clampInt(body.moveTimeMs, defaultMoveTime, 80, 1500)
          : defaultMoveTime;

      return withWarmSparringStockfish(async (session) => {
        const res = await session.chooseMove(fen, {
          elo: clampedElo,
          skillLevel,
          moveTimeMs,
        });
        const moveSan = uciToSan(fen, res.bestMove) ?? res.bestMove;
        return {
          moveUci: res.bestMove,
          moveSan,
          engineUsed: 'stockfish',
          engine: 'stockfish',
          evalCp: res.evalCp,
          ...(fallbackReason ? { fallbackFrom: fallbackReason } : {}),
        };
      });
    };

    if (opponent === 'stockfish') {
      return playWithStockfish();
    }

    if (opponent === 'lc0') {
      const nodes = clampInt(body.nodesLimit, 400, 50, 2000);
      const session = new UciSession({
        kind: 'lc0',
        threads: 2,
        multiPv: 1,
        nodesLimit: nodes,
      });
      try {
        const res = await session.chooseMove(fen, { nodes });
        const moveSan = uciToSan(fen, res.bestMove) ?? res.bestMove;
        return {
          moveUci: res.bestMove,
          moveSan,
          engineUsed: 'lc0',
          engine: 'lc0',
          evalCp: res.evalCp,
        };
      } catch {
        return playWithStockfish('lc0');
      } finally {
        await session.quit();
      }
    }

    try {
      const priorMoves = Array.isArray(body.priorMoves)
        ? body.priorMoves
            .filter((m): m is string => typeof m === 'string' && UCI_MOVE_RE.test(m))
            .slice(0, 256)
        : undefined;
      const res = await maiaService.chooseBotMove({
        fen,
        elo: clampInt(eloNum, 1200, 600, 2600),
        priorMoves,
        temperature: clampFloat(body.temperature, 0.65, 0.05, 2.5),
      });
      return {
        moveUci: res.moveUci,
        moveSan: res.moveSan,
        engineUsed: 'maia3',
        engine: 'maia3',
        maiaPrediction: res.prediction,
        winProbability: res.prediction.winProbability,
        candidates: res.prediction.candidates.slice(0, 3),
        inferenceMs: res.prediction.inferenceMs,
      };
    } catch {
      return playWithStockfish('maia3');
    }
  });

  app.post('/api/sparring/coach-check', async (req, reply) => {
    const body = (req.body ?? {}) as {
      fenBefore?: string;
      candidateMoveUci?: string;
      userMoveUci?: string;
      notation?: NotationStyle;
    };
    const fenBefore = typeof body.fenBefore === 'string' ? body.fenBefore.trim() : '';
    const moveUci =
      typeof (body.candidateMoveUci ?? body.userMoveUci) === 'string'
        ? String(body.candidateMoveUci ?? body.userMoveUci)
            .trim()
            .toLowerCase()
        : '';
    if (!fenBefore || fenBefore.length > 128 || !moveUci) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'fenBefore y candidateMoveUci son obligatorios.');
    }
    if (!UCI_MOVE_RE.test(moveUci)) {
      return sendApiError(reply, 400, 'ILLEGAL_MOVE', 'La jugada candidata es ilegal en esta posición.');
    }

    let chess: Chess;
    try {
      chess = new Chess(fenBefore);
    } catch {
      return sendApiError(reply, 400, 'INVALID_FEN', 'FEN inválido.');
    }

    const mover = chess.turn();
    let m: ReturnType<Chess['move']> | null = null;
    try {
      m = chess.move({
        from: moveUci.slice(0, 2),
        to: moveUci.slice(2, 4),
        promotion: moveUci[4],
      });
    } catch {
      m = null;
    }
    if (!m) {
      return sendApiError(reply, 400, 'ILLEGAL_MOVE', 'La jugada candidata es ilegal en esta posición.');
    }
    const fenAfter = chess.fen();

    return withWarmSparringStockfish(async (sf) => {
      const evBefore = await sf.evaluate(fenBefore, { depth: 12, multiPv: 1 });
      const evAfter = await sf.evaluate(fenAfter, { depth: 12, multiPv: 1 });
      const topBefore = evBefore.lines[0];
      const topAfter = evAfter.lines[0];

      const mateBefore = topBefore?.scoreMate ?? null;
      const mateAfter = topAfter?.scoreMate ?? null;
      const evalBeforeCp =
        mateBefore !== null ? (mateBefore > 0 ? 10000 : -10000) : (topBefore?.scoreCp ?? 0);
      const evalAfterCp = mateAfter !== null ? (mateAfter > 0 ? 10000 : -10000) : (topAfter?.scoreCp ?? 0);

      const bestMoveUci = evBefore.bestMoveUci ?? topBefore?.pvUci[0] ?? '';
      const bestMoveSan = bestMoveUci ? (uciToSan(fenBefore, bestMoveUci) ?? bestMoveUci) : '';

      const metrics = await bloodBridge.metrics({
        evalBeforeCp,
        evalAfterCp,
        mateBefore,
        mateAfter,
        color: mover,
        isBestMove: bestMoveUci === moveUci,
        isBook: false,
      });

      const coach = await bloodBridge.coach({
        fenBefore,
        fenAfter,
        moveSan: m.san,
        bestMoveSan,
        evalBeforeCp,
        evalAfterCp,
        mateAfter,
        color: mover,
        classification: metrics.classification,
        notation: body.notation === 'en' ? 'en' : 'es',
      });

      const isBlunder =
        metrics.classification === 'blunder' || metrics.cpl >= 200 || metrics.winProbLoss >= 18;

      return {
        isBlunder,
        warning: isBlunder,
        severity: coach.severity,
        classification: metrics.classification,
        cpLoss: metrics.cpl,
        cpDrop: metrics.cpl,
        winDrop: metrics.winProbLoss,
        evalBeforeCp,
        evalAfterCp,
        bestMoveUci,
        bestMoveSan,
        advice: coach.explanation,
        coach,
      };
    });
  });

  // ==================== TORNEOS LOCALES ====================

  app.get('/api/tournaments', async () => {
    const db = getDb();
    const rows = db.prepare(`SELECT ${TOURNAMENT_COLUMNS} FROM tournaments ORDER BY created_at DESC`).all();
    return {
      tournaments: rows.map(mapTournament),
    };
  });

  app.post('/api/tournaments', async (req) => {
    const db = getDb();
    const body = (req.body ?? {}) as {
      name?: string;
      format?: 'round_robin' | 'swiss';
      timeControl?: string;
      playerElo?: number;
      baseElo?: number;
      opponentCount?: number;
      opponentsCount?: number;
    };

    const profile = db.prepare('SELECT display_name, estimated_elo FROM user_profile WHERE id = 1').get() as {
      display_name: string;
      estimated_elo: number;
    };

    const baseElo = clampInt(
      body.playerElo ?? body.baseElo,
      Number(profile.estimated_elo ?? 1200),
      400,
      3200
    );
    const count = clampInt(body.opponentCount ?? body.opponentsCount, 3, 3, 7);

    const botPool: Array<{
      name: string;
      offset: number;
      style: string;
      engineKind: 'maia3' | 'stockfish' | 'lc0';
    }> = [
      { name: 'Mateo (Táctico)', offset: -100, style: 'Agresivo en apertura', engineKind: 'maia3' },
      { name: 'Sofía (Sólida)', offset: 0, style: 'Posicional y paciente', engineKind: 'maia3' },
      { name: 'Diego (Club CDMX)', offset: 100, style: 'Cálculo pragmático', engineKind: 'maia3' },
      { name: 'Valeria (Finalista)', offset: 180, style: 'Técnica en finales', engineKind: 'maia3' },
      { name: 'Emiliano (Gambito)', offset: -50, style: 'Sacrificios dinámicos', engineKind: 'maia3' },
      { name: 'Profe Ramírez (SF)', offset: 250, style: 'Stockfish calibrado', engineKind: 'stockfish' },
      { name: 'Leela GPU (Posicional)', offset: 320, style: 'Estrategia neuronal Lc0', engineKind: 'lc0' },
    ];

    const participants: TournamentParticipant[] = [
      {
        id: 'human',
        name: profile.display_name || 'Tú',
        isHuman: true,
        engineKind: 'human',
        elo: baseElo,
        style: 'Jugador humano',
        points: 0,
        wins: 0,
        draws: 0,
        losses: 0,
      },
      ...botPool.slice(0, count).map((b, i) => ({
        id: `bot-${i + 1}`,
        name: b.name,
        isHuman: false,
        engineKind: b.engineKind,
        elo: Math.max(600, Math.min(2500, baseElo + b.offset)),
        style: b.style,
        points: 0,
        wins: 0,
        draws: 0,
        losses: 0,
      })),
    ];

    const ids = participants.map((p) => p.id);
    if (ids.length % 2 === 1) ids.push('BYE');
    const n = ids.length;
    const totalRounds = n - 1;
    const id = `tourn-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const matches: TournamentMatch[] = [];

    const rotating = ids.slice(1);
    for (let round = 1; round <= totalRounds; round++) {
      const roundList = [ids[0], ...rotating];
      for (let i = 0; i < n / 2; i++) {
        const a = roundList[i];
        const b = roundList[n - 1 - i];
        if (a === 'BYE' || b === 'BYE') continue;
        const flip = round % 2 === 0;
        matches.push({
          id: `${id}-r${round}-m${i + 1}`,
          tournamentId: id,
          round,
          whiteId: flip ? b : a,
          blackId: flip ? a : b,
          result: '*',
          gameId: null,
        });
      }
      rotating.unshift(rotating.pop()!);
    }

    db.prepare(`
      INSERT INTO tournaments (id, name, format, time_control, status, current_round, total_rounds, participants_json, matches_json)
      VALUES (?, ?, ?, ?, 'active', 1, ?, ?, ?)
    `).run(
      id,
      (typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '') ||
        `Copa DevandChess (${baseElo} ELO)`,
      body.format === 'swiss' ? 'swiss' : 'round_robin',
      typeof body.timeControl === 'string' && body.timeControl.trim()
        ? body.timeControl.trim().slice(0, 24)
        : '15+10',
      totalRounds,
      JSON.stringify(participants),
      JSON.stringify(matches)
    );

    const row = db.prepare(`SELECT ${TOURNAMENT_COLUMNS} FROM tournaments WHERE id = ?`).get(id)!;
    return mapTournament(row);
  });

  app.post('/api/tournaments/:id/matches/:matchId/result', async (req, reply) => {
    const db = getDb();
    const { id, matchId } = req.params as { id: string; matchId: string };
    const body = (req.body ?? {}) as {
      result?: '1-0' | '0-1' | '1/2-1/2';
      gameId?: string;
      pgn?: string;
    };
    if (!body.result || !['1-0', '0-1', '1/2-1/2'].includes(body.result)) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'result debe ser 1-0, 0-1 o 1/2-1/2.');
    }

    const row = db.prepare(`SELECT ${TOURNAMENT_COLUMNS} FROM tournaments WHERE id = ?`).get(id);
    if (!row) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Torneo no encontrado.');
    }

    const participants = JSON.parse(String(row.participants_json)) as TournamentParticipant[];
    const matches = JSON.parse(String(row.matches_json)) as TournamentMatch[];
    const target = matches.find((m) => m.id === matchId);
    if (!target) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Partida de torneo no encontrada.');
    }

    let savedGameId = typeof body.gameId === 'string' && body.gameId.trim() ? body.gameId.trim() : null;
    if (!savedGameId && typeof body.pgn === 'string' && body.pgn.trim()) {
      const whiteP = participants.find((p) => p.id === target.whiteId);
      const blackP = participants.find((p) => p.id === target.blackId);
      savedGameId = `game-tourn-${Date.now()}`;
      db.prepare(`
        INSERT INTO games (id, source, white, black, white_elo, black_elo, result, date, event, time_control, pgn, tags)
        VALUES (?, 'tournament', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        savedGameId,
        whiteP?.name ?? 'Blancas',
        blackP?.name ?? 'Negras',
        whiteP?.elo ?? null,
        blackP?.elo ?? null,
        body.result,
        new Date().toISOString().slice(0, 10),
        String(row.name),
        String(row.time_control),
        body.pgn.trim().slice(0, 200_000),
        JSON.stringify(['torneo', id])
      );
      invalidateGamesCache();
    }

    target.result = body.result;
    target.gameId = savedGameId;

    // Simulate AI vs AI matches in the same round via expected Elo probability
    for (const m of matches) {
      if (m.round === target.round && m.result === '*' && m.whiteId !== 'human' && m.blackId !== 'human') {
        const w = participants.find((p) => p.id === m.whiteId);
        const b = participants.find((p) => p.id === m.blackId);
        const expectedW = 1 / (1 + 10 ** (((b?.elo ?? 1200) - (w?.elo ?? 1200)) / 400));
        const r = Math.random();
        if (r < expectedW * 0.8) m.result = '1-0';
        else if (r < expectedW * 0.8 + 0.2) m.result = '1/2-1/2';
        else m.result = '0-1';
      }
    }

    for (const p of participants) {
      p.points = 0;
      p.wins = 0;
      p.draws = 0;
      p.losses = 0;
    }
    for (const m of matches) {
      if (m.result === '*') continue;
      const w = participants.find((p) => p.id === m.whiteId);
      const b = participants.find((p) => p.id === m.blackId);
      if (!w || !b) continue;
      if (m.result === '1-0') {
        w.points += 1;
        w.wins += 1;
        b.losses += 1;
      } else if (m.result === '0-1') {
        b.points += 1;
        b.wins += 1;
        w.losses += 1;
      } else {
        w.points += 0.5;
        b.points += 0.5;
        w.draws += 1;
        b.draws += 1;
      }
    }

    const totalRounds = Number(row.total_rounds);
    const pendingInCurrent = matches.some((m) => m.round === target.round && m.result === '*');
    const nextRound = pendingInCurrent ? target.round : Math.min(totalRounds, target.round + 1);
    const allDone = matches.every((m) => m.result !== '*');

    db.prepare(`
      UPDATE tournaments
      SET current_round = ?, status = ?, participants_json = ?, matches_json = ?
      WHERE id = ?
    `).run(
      nextRound,
      allDone ? 'completed' : 'active',
      JSON.stringify(participants),
      JSON.stringify(matches),
      id
    );

    touchDailyActivity(db, { sparring_games: 1, study_minutes: 15 });

    const updated = db.prepare(`SELECT ${TOURNAMENT_COLUMNS} FROM tournaments WHERE id = ?`).get(id)!;
    return mapTournament(updated);
  });

  app.delete('/api/tournaments/:id', async (req) => {
    const db = getDb();
    const { id } = req.params as { id: string };
    db.prepare('DELETE FROM tournaments WHERE id = ?').run(id);
    return { deleted: true };
  });
}

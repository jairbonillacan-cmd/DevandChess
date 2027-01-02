import {
  computePhaseAccuracy,
  fenToEpd,
  type GameReviewReport,
  type MoveClassification,
  type ReviewedMove,
  uciToSan,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import { bloodBridge } from '../bridge/blood-bridge.js';
import { duckdb } from '../db/duckdb.js';
import { resolveDefaultStockfishConfig } from '../ws/engine-ws.js';
import { stockfishWarmPool, UciSession } from './uci-session.js';

interface PositionEval {
  cp: number;
  mate: number | null;
  bestUci?: string;
}

interface ReplayNode {
  fen: string;
  epd: string;
  terminalEval: PositionEval | null;
  forcedOnlyMoveUci: string | null;
}

const BOOK_START_BASELINE_CP = 20;
const BLOOD_BATCH_SIZE = 16;

function emptySummary(): Record<MoveClassification, number> {
  return {
    book: 0,
    brilliant: 0,
    best: 0,
    excellent: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
  };
}

function inspectPositionState(chess: Chess): {
  terminalEval: PositionEval | null;
  forcedOnlyMoveUci: string | null;
} {
  const legalMoves = chess.moves({ verbose: true });
  if (legalMoves.length === 0) {
    if (chess.inCheck()) {
      const winnerIsWhite = chess.turn() === 'b';
      return {
        terminalEval: { cp: winnerIsWhite ? 10000 : -10000, mate: winnerIsWhite ? 1 : -1 },
        forcedOnlyMoveUci: null,
      };
    }
    return {
      terminalEval: { cp: 0, mate: null },
      forcedOnlyMoveUci: null,
    };
  }
  if (chess.isInsufficientMaterial() || chess.isDrawByFiftyMoves()) {
    return {
      terminalEval: { cp: 0, mate: null },
      forcedOnlyMoveUci: null,
    };
  }
  if (legalMoves.length === 1) {
    const only = legalMoves[0];
    return {
      terminalEval: null,
      forcedOnlyMoveUci: `${only.from}${only.to}${only.promotion ?? ''}`,
    };
  }
  return { terminalEval: null, forcedOnlyMoveUci: null };
}

async function mapBatched<T, R>(
  items: T[],
  batchSize: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  for (let start = 0; start < items.length; start += batchSize) {
    const end = Math.min(items.length, start + batchSize);
    const slice = new Array<Promise<R>>(end - start);
    for (let i = start; i < end; i++) {
      slice[i - start] = fn(items[i], i);
    }
    const resolved = await Promise.all(slice);
    for (let i = 0; i < resolved.length; i++) {
      results[start + i] = resolved[i];
    }
  }
  return results;
}

export async function reviewPgnGame(
  pgn: string,
  options: { depth?: number; gameId?: string } = {}
): Promise<GameReviewReport> {
  const depth = Math.max(8, Math.min(20, options.depth ?? 13));

  const loader = new Chess();
  loader.loadPgn(pgn);
  const history = loader.history({ verbose: true });

  if (history.length === 0) {
    return {
      gameId: options.gameId,
      accuracyWhite: 100,
      accuracyBlack: 100,
      acplWhite: 0,
      acplBlack: 0,
      phaseAccuracyWhite: computePhaseAccuracy([], 'w'),
      phaseAccuracyBlack: computePhaseAccuracy([], 'b'),
      summaryWhite: emptySummary(),
      summaryBlack: emptySummary(),
      moves: [],
      criticalMoments: [],
    };
  }

  // Single-pass replay: build FENs, EPDs, terminal states & forced 1-legal-move flags without extra Chess allocations
  const customStartFen = loader.header().FEN;
  const replay = customStartFen ? new Chess(customStartFen) : new Chess();
  const initialFen = replay.fen();
  const initialState = inspectPositionState(replay);
  const nodes: ReplayNode[] = [
    {
      fen: initialFen,
      epd: fenToEpd(initialFen),
      terminalEval: initialState.terminalEval,
      forcedOnlyMoveUci: initialState.forcedOnlyMoveUci,
    },
  ];
  const epds: string[] = [];
  const playedUcis: string[] = new Array(history.length);

  for (let i = 0; i < history.length; i++) {
    const m = history[i];
    playedUcis[i] = `${m.from}${m.to}${m.promotion ?? ''}`;
    replay.move(m);
    const fen = replay.fen();
    const epd = fenToEpd(fen);
    const state = inspectPositionState(replay);
    // Catch final threefold repetition draw on the terminal ply too
    const terminalEval =
      state.terminalEval ?? (i === history.length - 1 && replay.isDraw() ? { cp: 0, mate: null } : null);
    nodes.push({
      fen,
      epd,
      terminalEval,
      forcedOnlyMoveUci: terminalEval ? null : state.forcedOnlyMoveUci,
    });
    if (epds.length < 28) {
      epds.push(epd);
    }
  }

  const ecoMap = await duckdb.lookupEcoBatchByEpds(epds);

  // Continuous opening book tracking: once we leave ECO theory, subsequent moves are not book
  let stillInBook = true;
  let bookPrefixLen = 0;
  const inBookByPly: boolean[] = new Array(history.length);
  let ecoCode: string | undefined;
  let openingName: string | undefined;

  for (let i = 0; i < history.length; i++) {
    const epd = i < epds.length ? epds[i] : '';
    const match = epd ? ecoMap.get(epd) : undefined;
    if (match) {
      ecoCode = match.eco;
      openingName = match.nameEs || match.name;
    }
    if (stillInBook && i < 16 && match) {
      inBookByPly[i] = true;
      bookPrefixLen++;
    } else {
      stillInBook = false;
      inBookByPly[i] = false;
    }
  }

  // Decide which positions actually require Stockfish search:
  // - Skip interior book prefix positions (0 .. bookPrefixLen - 1); ALWAYS evaluate book exit position `bookPrefixLen`
  // - Skip terminal positions (checkmate / stalemate / draw)
  // - Skip forced single-legal-move positions (minimax-identical to next ply's eval)
  const evals: Array<PositionEval | undefined> = new Array(nodes.length);
  const indicesToEvaluate: number[] = [];

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.terminalEval) {
      evals[i] = node.terminalEval;
      continue;
    }
    if (i < bookPrefixLen) {
      continue;
    }
    if (node.forcedOnlyMoveUci && i < nodes.length - 1) {
      continue;
    }
    indicesToEvaluate.push(i);
  }

  // Reuse warm Stockfish 19 pool session (0ms startup, zero per-ply restarts, zero isready overhead)
  if (indicesToEvaluate.length > 0) {
    const warmCfg = resolveDefaultStockfishConfig();
    const acquired = await stockfishWarmPool.acquire(warmCfg);
    const sf =
      acquired ??
      new UciSession({
        kind: 'stockfish',
        binaryPath: warmCfg.binaryPath,
        threads: warmCfg.threads,
        hashMb: warmCfg.hashMb,
        multiPv: 1,
        name: warmCfg.name,
        backend: warmCfg.backend,
      });

    const epdEvalCache = new Map<string, PositionEval>();

    try {
      await sf.start();
      for (const idx of indicesToEvaluate) {
        const node = nodes[idx];
        const cached = epdEvalCache.get(node.epd);
        if (cached) {
          evals[idx] = cached;
          continue;
        }

        const ev = await sf.evaluate(node.fen, { depth, multiPv: 1 });
        const top = ev.lines[0];
        const mate = top?.scoreMate ?? null;
        const cp = mate !== null ? (mate > 0 ? 10000 : -10000) : (top?.scoreCp ?? 0);
        const computed: PositionEval = {
          cp,
          mate,
          bestUci: ev.bestMoveUci ?? top?.pvUci[0],
        };
        epdEvalCache.set(node.epd, computed);
        evals[idx] = computed;
      }
    } finally {
      await stockfishWarmPool.release(sf, warmCfg);
    }
  }

  // Resolve forced single-legal-move positions backwards in O(N) (exact minimax equivalence)
  for (let i = nodes.length - 2; i >= 0; i--) {
    if (!evals[i] && nodes[i].forcedOnlyMoveUci) {
      const nextEval = evals[i + 1] ?? { cp: 0, mate: null };
      evals[i] = {
        cp: nextEval.cp,
        mate: nextEval.mate,
        bestUci: nodes[i].forcedOnlyMoveUci ?? undefined,
      };
    }
  }

  // Smoothly populate skipped ECO book prefix positions from baseline (+20cp) to book exit eval
  if (bookPrefixLen > 0) {
    const exitEval = evals[bookPrefixLen] ?? { cp: BOOK_START_BASELINE_CP, mate: null };
    const clampedTargetCp = Math.max(-300, Math.min(300, exitEval.cp));
    for (let i = 0; i < bookPrefixLen; i++) {
      if (!evals[i]) {
        const ratio = i / bookPrefixLen;
        const cp = Math.round(BOOK_START_BASELINE_CP + (clampedTargetCp - BOOK_START_BASELINE_CP) * ratio);
        evals[i] = {
          cp,
          mate: null,
          bestUci: playedUcis[i],
        };
      }
    }
  }

  await bloodBridge.ensureConnected();

  // Compute all move metrics in pipelined batches over the persistent Blood daemon
  const moveMetrics = await mapBatched(history, BLOOD_BATCH_SIZE, (m, i) => {
    const evBefore = evals[i] ?? { cp: 0, mate: null };
    const evAfter = evals[i + 1] ?? { cp: 0, mate: null };
    const uci = playedUcis[i];
    const isBestMove = Boolean(evBefore.bestUci && evBefore.bestUci === uci);
    const isBook = inBookByPly[i] ?? false;

    return bloodBridge.metrics({
      evalBeforeCp: evBefore.cp,
      evalAfterCp: evAfter.cp,
      mateBefore: evBefore.mate,
      mateAfter: evAfter.mate,
      color: m.color,
      isBestMove,
      isBook,
      isSacrifice: false,
    });
  });

  // Compute deterministic Blood coaching explanations only for critical plies (batched)
  const criticalIndices: number[] = [];
  const bestMoveSanByPly: Array<string | undefined> = new Array(history.length);

  for (let i = 0; i < history.length; i++) {
    const m = history[i];
    const evBefore = evals[i] ?? { cp: 0, mate: null };
    const bestMoveUci = evBefore.bestUci;
    bestMoveSanByPly[i] = bestMoveUci
      ? bestMoveUci === playedUcis[i]
        ? m.san
        : (uciToSan(nodes[i].fen, bestMoveUci) ?? bestMoveUci)
      : undefined;
    if (moveMetrics[i].isCritical) {
      criticalIndices.push(i);
    }
  }

  const coachResults = await mapBatched(criticalIndices, BLOOD_BATCH_SIZE, (idx) => {
    const m = history[idx];
    const evBefore = evals[idx] ?? { cp: 0, mate: null };
    const evAfter = evals[idx + 1] ?? { cp: 0, mate: null };
    return bloodBridge.coach({
      fenBefore: nodes[idx].fen,
      fenAfter: nodes[idx + 1].fen,
      moveSan: m.san,
      bestMoveSan: bestMoveSanByPly[idx],
      evalBeforeCp: evBefore.cp,
      evalAfterCp: evAfter.cp,
      mateAfter: evAfter.mate,
      color: m.color,
      classification: moveMetrics[idx].classification,
      ply: idx + 1,
      notation: 'es',
    });
  });

  const coachByPly = new Map<number, (typeof coachResults)[number]>();
  for (let i = 0; i < criticalIndices.length; i++) {
    coachByPly.set(criticalIndices[i], coachResults[i]);
  }

  const moves: ReviewedMove[] = [];
  const summaryWhite = emptySummary();
  const summaryBlack = emptySummary();
  let whiteAccSum = 0;
  let whiteAccCount = 0;
  let blackAccSum = 0;
  let blackAccCount = 0;
  let whiteCplSum = 0;
  let blackCplSum = 0;

  for (let i = 0; i < history.length; i++) {
    const m = history[i];
    const fenBefore = nodes[i].fen;
    const fenAfter = nodes[i + 1].fen;
    const evBefore = evals[i] ?? { cp: 0, mate: null };
    const evAfter = evals[i + 1] ?? { cp: 0, mate: null };
    const metrics = moveMetrics[i];

    const summary = m.color === 'w' ? summaryWhite : summaryBlack;
    summary[metrics.classification]++;

    if (m.color === 'w') {
      whiteAccSum += metrics.accuracy;
      whiteAccCount++;
      whiteCplSum += Math.min(1000, metrics.cpl);
    } else {
      blackAccSum += metrics.accuracy;
      blackAccCount++;
      blackCplSum += Math.min(1000, metrics.cpl);
    }

    const coach = coachByPly.get(i);

    moves.push({
      ply: i + 1,
      moveNumber: Math.floor(i / 2) + 1,
      color: m.color,
      uci: playedUcis[i],
      san: m.san,
      fenBefore,
      fenAfter,
      evalBeforeCp: evBefore.cp,
      evalAfterCp: evAfter.cp,
      mateBefore: evBefore.mate,
      mateAfter: evAfter.mate,
      winProbBefore: metrics.winProbWhiteBefore,
      winProbAfter: metrics.winProbWhiteAfter,
      cpl: metrics.cpl,
      accuracy: metrics.accuracy,
      classification: metrics.classification,
      bestMoveUci: evBefore.bestUci,
      bestMoveSan: bestMoveSanByPly[i],
      isCritical: metrics.isCritical,
      comment: coach?.explanation,
      coachHeadline: coach?.headline,
      coachMotifs: coach?.motifs,
    });
  }

  const criticalMoments = moves
    .filter((mv) => mv.isCritical)
    .sort((a, b) => b.cpl - a.cpl)
    .slice(0, 12);

  return {
    gameId: options.gameId,
    accuracyWhite: whiteAccCount > 0 ? Number((whiteAccSum / whiteAccCount).toFixed(1)) : 100,
    accuracyBlack: blackAccCount > 0 ? Number((blackAccSum / blackAccCount).toFixed(1)) : 100,
    acplWhite: whiteAccCount > 0 ? Math.round(whiteCplSum / whiteAccCount) : 0,
    acplBlack: blackAccCount > 0 ? Math.round(blackCplSum / blackAccCount) : 0,
    phaseAccuracyWhite: computePhaseAccuracy(moves, 'w'),
    phaseAccuracyBlack: computePhaseAccuracy(moves, 'b'),
    summaryWhite,
    summaryBlack,
    moves,
    criticalMoments,
    ecoCode,
    openingName,
  };
}

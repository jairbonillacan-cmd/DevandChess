import {
  fenToEpd,
  type GameReviewReport,
  type MoveClassification,
  type ReviewedMove,
  uciToSan,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import { bloodBridge } from '../bridge/blood-bridge.js';
import { duckdb } from '../db/duckdb.js';
import { UciSession } from './uci-session.js';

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

export async function reviewPgnGame(
  pgn: string,
  options: { depth?: number; gameId?: string } = {}
): Promise<GameReviewReport> {
  const depth = Math.max(8, Math.min(20, options.depth ?? 13));

  const loader = new Chess();
  loader.loadPgn(pgn);
  const history = loader.history({ verbose: true });

  // Build position list & batch-check ECO book from DuckDB eco.parquet
  const replay = new Chess();
  const fens: string[] = [replay.fen()];
  const epds: string[] = [];

  for (const m of history) {
    replay.move(m);
    const fen = replay.fen();
    fens.push(fen);
    if (epds.length < 28) {
      epds.push(fenToEpd(fen));
    }
  }

  const ecoMap = await duckdb.lookupEcoBatchByEpds(epds);

  // Continuous opening book tracking: once we leave ECO theory, subsequent moves are not book
  let stillInBook = true;
  const inBookByPly: boolean[] = [];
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
      inBookByPly.push(true);
    } else {
      stillInBook = false;
      inBookByPly.push(false);
    }
  }

  // Evaluate each position with a single persistent Stockfish 19 session
  const sf = new UciSession({
    kind: 'stockfish',
    threads: 4,
    hashMb: 256,
    multiPv: 1,
  });

  const evals: Array<{ cp: number; mate: number | null; bestUci?: string }> = [];
  try {
    await sf.start();
    for (let i = 0; i < fens.length; i++) {
      const fen = fens[i];
      // Check terminal position directly so Stockfish isn't queried on checkmate/stalemate
      const pos = new Chess(fen);
      if (pos.isCheckmate()) {
        const winnerIsWhite = pos.turn() === 'b';
        evals.push({ cp: winnerIsWhite ? 10000 : -10000, mate: winnerIsWhite ? 1 : -1 });
        continue;
      }
      if (pos.isDraw()) {
        evals.push({ cp: 0, mate: null });
        continue;
      }

      const ev = await sf.evaluate(fen, { depth, multiPv: 1 });
      const top = ev.lines[0];
      const mate = top?.scoreMate ?? null;
      const cp = mate !== null ? (mate > 0 ? 10000 : -10000) : (top?.scoreCp ?? 0);
      evals.push({
        cp,
        mate,
        bestUci: ev.bestMoveUci ?? top?.pvUci[0],
      });
    }
  } finally {
    await sf.quit();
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
    const fenBefore = fens[i];
    const fenAfter = fens[i + 1];
    const evBefore = evals[i] ?? { cp: 0, mate: null };
    const evAfter = evals[i + 1] ?? { cp: 0, mate: null };

    const uci = `${m.from}${m.to}${m.promotion ?? ''}`;
    const bestMoveUci = evBefore.bestUci;
    const bestMoveSan = bestMoveUci ? (uciToSan(fenBefore, bestMoveUci) ?? bestMoveUci) : undefined;
    const isBestMove = Boolean(bestMoveUci && bestMoveUci === uci);
    const isBook = inBookByPly[i] ?? false;

    const metrics = await bloodBridge.metrics({
      evalBeforeCp: evBefore.cp,
      evalAfterCp: evAfter.cp,
      mateBefore: evBefore.mate,
      mateAfter: evAfter.mate,
      color: m.color,
      isBestMove,
      isBook,
      isSacrifice: false,
    });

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

    let comment: string | undefined;
    let coachHeadline: string | undefined;
    let coachMotifs: string[] | undefined;

    if (metrics.isCritical) {
      const coach = await bloodBridge.coach({
        fenBefore,
        fenAfter,
        moveSan: m.san,
        bestMoveSan,
        evalBeforeCp: evBefore.cp,
        evalAfterCp: evAfter.cp,
        mateAfter: evAfter.mate,
        color: m.color,
        classification: metrics.classification,
        ply: i + 1,
        notation: 'es',
      });
      comment = coach.explanation;
      coachHeadline = coach.headline;
      coachMotifs = coach.motifs;
    }

    moves.push({
      ply: i + 1,
      moveNumber: Math.floor(i / 2) + 1,
      color: m.color,
      uci,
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
      bestMoveUci,
      bestMoveSan,
      isCritical: metrics.isCritical,
      comment,
      coachHeadline,
      coachMotifs,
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
    summaryWhite,
    summaryBlack,
    moves,
    criticalMoments,
    ecoCode,
    openingName,
  };
}

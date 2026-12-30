import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';

export interface HangingSquareInfo {
  square: string;
  color: 'w' | 'b';
  piece: PieceSymbol;
  reason: 'undefended' | 'favorable_capture';
}

export interface PassedPawnInfo {
  square: string;
  color: 'w' | 'b';
}

export interface PositionInsights {
  hangingSquares: HangingSquareInfo[];
  contestedSquares: string[];
  passedPawns: PassedPawnInfo[];
  bishopPair: { white: boolean; black: boolean };
  openFiles: string[];
  halfOpenFiles: { white: string[]; black: string[] };
  materialDiff: number;
  inCheck: boolean;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const PIECE_VALUE: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
};

/**
 * Produces a legal null-move FEN (opposite side to move, en-passant cleared) for computing
 * the opponent's immediate threat (Lichess "Show Threat"). Returns `null` if the side to move
 * is currently in check or the position is invalid / game over.
 */
export function makeNullMoveFen(fen: string): string | null {
  try {
    const chess = new Chess(fen);
    if (chess.isGameOver() || chess.inCheck()) return null;
    const parts = chess.fen().trim().split(/\s+/);
    if (parts.length < 4) return null;
    const nextTurn = parts[1] === 'w' ? 'b' : 'w';
    const candidate = `${parts[0]} ${nextTurn} ${parts[2]} - ${parts[4] ?? '0'} ${parts[5] ?? '1'}`;
    // Validate that the flipped FEN is legal (opponent king is not already attacked)
    const verify = new Chess(candidate);
    if (verify.isGameOver()) return null;
    return verify.fen();
  } catch {
    return null;
  }
}

/**
 * Computes fast (< 0.5 ms) tactical & positional insights for any FEN:
 * hanging / favorably attacked pieces, contested tense squares, passed pawns,
 * bishop pair, open / half-open files, and material balance.
 */
export function analyzePositionInsights(fen: string): PositionInsights {
  const empty: PositionInsights = {
    hangingSquares: [],
    contestedSquares: [],
    passedPawns: [],
    bishopPair: { white: false, black: false },
    openFiles: [],
    halfOpenFiles: { white: [], black: [] },
    materialDiff: 0,
    inCheck: false,
  };

  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return empty;
  }

  const board = chess.board();
  let whiteBishops = 0;
  let blackBishops = 0;
  let materialDiff = 0;

  const whitePawnsByFile: number[][] = Array.from({ length: 8 }, () => []);
  const blackPawnsByFile: number[][] = Array.from({ length: 8 }, () => []);
  const occupied: Array<{ sq: Square; color: Color; type: PieceSymbol }> = [];

  for (let r = 0; r < 8; r++) {
    const rankNum = 8 - r;
    for (let f = 0; f < 8; f++) {
      const cell = board[r][f];
      if (!cell) continue;
      occupied.push({ sq: cell.square, color: cell.color, type: cell.type });
      if (cell.type !== 'k') {
        const val = PIECE_VALUE[cell.type];
        materialDiff += cell.color === 'w' ? val : -val;
      }
      if (cell.type === 'b') {
        if (cell.color === 'w') whiteBishops++;
        else blackBishops++;
      } else if (cell.type === 'p') {
        if (cell.color === 'w') whitePawnsByFile[f].push(rankNum);
        else blackPawnsByFile[f].push(rankNum);
      }
    }
  }

  // Passed pawns & open / half-open files
  const passedPawns: PassedPawnInfo[] = [];
  const openFiles: string[] = [];
  const halfOpenWhite: string[] = [];
  const halfOpenBlack: string[] = [];

  for (let f = 0; f < 8; f++) {
    const wCount = whitePawnsByFile[f].length;
    const bCount = blackPawnsByFile[f].length;
    if (wCount === 0 && bCount === 0) {
      openFiles.push(FILES[f]);
    } else if (wCount === 0 && bCount > 0) {
      halfOpenWhite.push(FILES[f]);
    } else if (bCount === 0 && wCount > 0) {
      halfOpenBlack.push(FILES[f]);
    }

    for (const rank of whitePawnsByFile[f]) {
      let blocked = false;
      for (let df = Math.max(0, f - 1); df <= Math.min(7, f + 1); df++) {
        if (blackPawnsByFile[df].some((br) => br > rank)) {
          blocked = true;
          break;
        }
      }
      if (!blocked) passedPawns.push({ square: `${FILES[f]}${rank}`, color: 'w' });
    }

    for (const rank of blackPawnsByFile[f]) {
      let blocked = false;
      for (let df = Math.max(0, f - 1); df <= Math.min(7, f + 1); df++) {
        if (whitePawnsByFile[df].some((wr) => wr < rank)) {
          blocked = true;
          break;
        }
      }
      if (!blocked) passedPawns.push({ square: `${FILES[f]}${rank}`, color: 'b' });
    }
  }

  // Hanging & contested squares using chess.js native attackers()
  const hangingSquares: HangingSquareInfo[] = [];
  const contestedSquares: string[] = [];

  for (const item of occupied) {
    if (item.type === 'k') continue;
    const opp: Color = item.color === 'w' ? 'b' : 'w';
    const attackers = chess.attackers(item.sq, opp);
    if (attackers.length === 0) continue;

    const defenders = chess.attackers(item.sq, item.color);
    if (defenders.length === 0) {
      hangingSquares.push({
        square: item.sq,
        color: item.color,
        piece: item.type,
        reason: 'undefended',
      });
      continue;
    }

    // Check if attacked by a strictly lower-value piece (e.g. pawn attacking knight/rook/queen)
    const pieceVal = PIECE_VALUE[item.type];
    let minAttackerVal = 100;
    for (const atkSq of attackers) {
      const atkPiece = chess.get(atkSq);
      if (atkPiece) {
        const v = PIECE_VALUE[atkPiece.type];
        if (v < minAttackerVal) minAttackerVal = v;
      }
    }

    if (minAttackerVal < pieceVal) {
      hangingSquares.push({
        square: item.sq,
        color: item.color,
        piece: item.type,
        reason: 'favorable_capture',
      });
    } else if (attackers.length > defenders.length) {
      hangingSquares.push({
        square: item.sq,
        color: item.color,
        piece: item.type,
        reason: 'undefended',
      });
    } else {
      contestedSquares.push(item.sq);
    }
  }

  return {
    hangingSquares,
    contestedSquares,
    passedPawns,
    bishopPair: { white: whiteBishops >= 2, black: blackBishops >= 2 },
    openFiles,
    halfOpenFiles: { white: halfOpenWhite, black: halfOpenBlack },
    materialDiff,
    inCheck: chess.inCheck(),
  };
}

import { Chess, type PieceSymbol } from 'chess.js';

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
const RANKS = '87654321';

// Compact 0x88 encoding matching PIECE_VALUE
const EMPTY = 0;
const PAWN = 1;
const KNIGHT = 2;
const BISHOP = 3;
const ROOK = 4;
const QUEEN = 5;
const KING = 6;

const WHITE = 0;
const BLACK = 8;

const PIECE_SYMBOL_BY_TYPE: readonly PieceSymbol[] = ['p', 'p', 'n', 'b', 'r', 'q', 'k'];
const PIECE_VALUE_BY_TYPE = [0, 1, 3, 3, 5, 9, 100] as const;

const KNIGHT_OFFSETS = [-33, -31, -18, -14, 14, 18, 31, 33] as const;
const BISHOP_OFFSETS = [-17, -15, 15, 17] as const;
const ROOK_OFFSETS = [-16, -1, 1, 16] as const;
const QUEEN_OFFSETS = [-17, -16, -15, -1, 1, 15, 16, 17] as const;

const SQ_NAMES: string[] = new Array(128);
for (let r = 0; r < 8; r++) {
  for (let f = 0; f < 8; f++) {
    SQ_NAMES[(r << 4) | f] = FILES[f] + RANKS[r];
  }
}

// Reusable scratch buffers for zero-allocation insights computation (synchronous, single-threaded)
const scratchBoard = new Uint8Array(128);
const scratchOccupiedSq = new Uint8Array(64);
const scratchOccupiedPiece = new Uint8Array(64);
const scratchWAtkCount = new Uint8Array(128);
const scratchWMinAtk = new Uint8Array(128);
const scratchBAtkCount = new Uint8Array(128);
const scratchBMinAtk = new Uint8Array(128);
const scratchWPawnBits = new Uint8Array(8);
const scratchBPawnBits = new Uint8Array(8);
const scratchWMinRank = new Uint8Array(8);
const scratchBMaxRank = new Uint8Array(8);

let scratchNullMoveChess: Chess | null = null;

function getNullMoveChess(): Chess {
  if (!scratchNullMoveChess) {
    scratchNullMoveChess = new Chess();
  }
  return scratchNullMoveChess;
}

function isAsciiSpace(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 13 || code === 12 || code === 11;
}

function pieceCodeFromChar(code: number): number {
  switch (code) {
    case 80:
      return WHITE | PAWN;
    case 78:
      return WHITE | KNIGHT;
    case 66:
      return WHITE | BISHOP;
    case 82:
      return WHITE | ROOK;
    case 81:
      return WHITE | QUEEN;
    case 75:
      return WHITE | KING;
    case 112:
      return BLACK | PAWN;
    case 110:
      return BLACK | KNIGHT;
    case 98:
      return BLACK | BISHOP;
    case 114:
      return BLACK | ROOK;
    case 113:
      return BLACK | QUEEN;
    case 107:
      return BLACK | KING;
    default:
      return -1;
  }
}

function parseIntField(str: string, start: number, end: number): number {
  if (start >= end) return -1;
  let val = 0;
  for (let i = start; i < end; i++) {
    const d = str.charCodeAt(i) - 48;
    if (d < 0 || d > 9) return -1;
    val = val * 10 + d;
  }
  return val;
}

/**
 * Produces a legal null-move FEN (opposite side to move, en-passant cleared) for computing
 * the opponent's immediate threat (Lichess "Show Threat"). Returns `null` if the side to move
 * is currently in check or the position is invalid / game over.
 */
export function makeNullMoveFen(fen: string): string | null {
  try {
    const chess = getNullMoveChess();
    chess.load(fen);
    if (
      chess.inCheck() ||
      chess.isDrawByFiftyMoves() ||
      chess.isInsufficientMaterial() ||
      chess.isStalemate()
    ) {
      return null;
    }
    const normalized = chess.fen({ forceEnpassantSquare: true });
    const parts = normalized.split(' ');
    if (parts.length < 6) return null;
    const nextTurn = parts[1] === 'w' ? 'b' : 'w';
    const candidate = `${parts[0]} ${nextTurn} ${parts[2]} - ${parts[4]} ${parts[5]}`;
    // Validate that the flipped FEN is not checkmate/stalemate
    chess.load(candidate, { skipValidation: true });
    if (chess.inCheck() ? chess.isCheckmate() : chess.isStalemate()) {
      return null;
    }
    return candidate;
  } catch {
    return null;
  }
}

function createEmptyInsights(): PositionInsights {
  return {
    hangingSquares: [],
    contestedSquares: [],
    passedPawns: [],
    bishopPair: { white: false, black: false },
    openFiles: [],
    halfOpenFiles: { white: [], black: [] },
    materialDiff: 0,
    inCheck: false,
  };
}

/**
 * Computes fast (< 0.05 ms) tactical & positional insights for any FEN:
 * hanging / favorably attacked pieces, contested tense squares, passed pawns,
 * bishop pair, open / half-open files, and material balance.
 */
export function analyzePositionInsights(fen: string): PositionInsights {
  if (typeof fen !== 'string' || fen.length === 0) return createEmptyInsights();

  const len = fen.length;
  if (isAsciiSpace(fen.charCodeAt(0)) || isAsciiSpace(fen.charCodeAt(len - 1))) {
    return createEmptyInsights();
  }

  // Tokenize FEN fields without regex or array allocations
  let t0Start = 0;
  let t0End = 0;
  let t1Start = 0;
  let t1End = 0;
  let t2Start = 0;
  let t2End = 0;
  let t3Start = 0;
  let t3End = 0;
  let t4Start = 0;
  let t4End = 0;
  let t5Start = 0;
  let t5End = 0;
  let tokenCount = 0;

  let pos = 0;
  while (pos < len) {
    const start = pos;
    while (pos < len && !isAsciiSpace(fen.charCodeAt(pos))) pos++;
    const end = pos;
    switch (tokenCount) {
      case 0:
        t0Start = start;
        t0End = end;
        break;
      case 1:
        t1Start = start;
        t1End = end;
        break;
      case 2:
        t2Start = start;
        t2End = end;
        break;
      case 3:
        t3Start = start;
        t3End = end;
        break;
      case 4:
        t4Start = start;
        t4End = end;
        break;
      case 5:
        t5Start = start;
        t5End = end;
        break;
      default:
        return createEmptyInsights();
    }
    tokenCount++;
    while (pos < len && isAsciiSpace(fen.charCodeAt(pos))) pos++;
  }

  if (tokenCount < 2 || tokenCount > 6) return createEmptyInsights();

  // Validate side to move
  if (t1End - t1Start !== 1) return createEmptyInsights();
  const turnCode = fen.charCodeAt(t1Start);
  let turn: number;
  if (turnCode === 119) {
    turn = WHITE;
  } else if (turnCode === 98) {
    turn = BLACK;
  } else {
    return createEmptyInsights();
  }

  // Validate castling field
  if (tokenCount >= 3) {
    for (let i = t2Start; i < t2End; i++) {
      const ch = fen.charCodeAt(i);
      if (ch !== 75 && ch !== 81 && ch !== 107 && ch !== 113 && ch !== 45) {
        return createEmptyInsights();
      }
    }
  }

  // Validate en-passant field
  if (tokenCount >= 4) {
    const epLen = t3End - t3Start;
    if (epLen === 1) {
      if (fen.charCodeAt(t3Start) !== 45) return createEmptyInsights();
    } else if (epLen === 2) {
      const f = fen.charCodeAt(t3Start) - 97;
      const rCh = fen.charCodeAt(t3Start + 1);
      if (f < 0 || f > 7 || (rCh !== 51 && rCh !== 54)) return createEmptyInsights();
      if ((rCh === 51 && turn === WHITE) || (rCh === 54 && turn === BLACK)) {
        return createEmptyInsights();
      }
    } else {
      return createEmptyInsights();
    }
  }

  // Validate halfmove clock & fullmove number
  if (tokenCount >= 5 && parseIntField(fen, t4Start, t4End) < 0) return createEmptyInsights();
  if (tokenCount >= 6 && parseIntField(fen, t5Start, t5End) <= 0) return createEmptyInsights();

  // Parse piece placement into flat 0x88 board + collect material, bishops, pawns, occupied list
  scratchBoard.fill(EMPTY);
  scratchWPawnBits.fill(0);
  scratchBPawnBits.fill(0);
  scratchWMinRank.fill(9);
  scratchBMaxRank.fill(0);

  let row = 0;
  let col = 0;
  let prevDigit = false;
  let whiteKings = 0;
  let blackKings = 0;
  let whiteKingSq = -1;
  let blackKingSq = -1;
  let whiteBishops = 0;
  let blackBishops = 0;
  let materialDiff = 0;
  let occupiedCount = 0;

  for (let i = t0Start; i < t0End; i++) {
    const ch = fen.charCodeAt(i);
    if (ch === 47) {
      if (col !== 8 || row >= 7) return createEmptyInsights();
      row++;
      col = 0;
      prevDigit = false;
    } else if (ch >= 48 && ch <= 57) {
      if (prevDigit) return createEmptyInsights();
      col += ch - 48;
      if (col > 8) return createEmptyInsights();
      prevDigit = true;
    } else {
      if (col >= 8) return createEmptyInsights();
      const piece = pieceCodeFromChar(ch);
      if (piece < 0) return createEmptyInsights();
      const pType = piece & 7;
      if (pType === PAWN && (row === 0 || row === 7)) return createEmptyInsights();

      const sq = (row << 4) | col;
      scratchBoard[sq] = piece;
      scratchOccupiedSq[occupiedCount] = sq;
      scratchOccupiedPiece[occupiedCount] = piece;
      occupiedCount++;

      const isWhite = (piece & 8) === WHITE;
      if (pType === KING) {
        if (isWhite) {
          whiteKings++;
          whiteKingSq = sq;
        } else {
          blackKings++;
          blackKingSq = sq;
        }
      } else {
        const val = PIECE_VALUE_BY_TYPE[pType];
        materialDiff += isWhite ? val : -val;
        if (pType === BISHOP) {
          if (isWhite) whiteBishops++;
          else blackBishops++;
        } else if (pType === PAWN) {
          const rankNum = 8 - row;
          if (isWhite) {
            scratchWPawnBits[col] |= 1 << rankNum;
            if (rankNum < scratchWMinRank[col]) scratchWMinRank[col] = rankNum;
          } else {
            scratchBPawnBits[col] |= 1 << rankNum;
            if (rankNum > scratchBMaxRank[col]) scratchBMaxRank[col] = rankNum;
          }
        }
      }

      col++;
      prevDigit = false;
    }
  }

  if (row !== 7 || col !== 8 || whiteKings !== 1 || blackKings !== 1) {
    return createEmptyInsights();
  }

  // Passed pawns & open / half-open files (O(1) per pawn via file min/max rank arrays)
  const passedPawns: PassedPawnInfo[] = [];
  const openFiles: string[] = [];
  const halfOpenWhite: string[] = [];
  const halfOpenBlack: string[] = [];

  for (let f = 0; f < 8; f++) {
    const wb = scratchWPawnBits[f];
    const bb = scratchBPawnBits[f];
    if (wb === 0 && bb === 0) {
      openFiles.push(FILES[f]);
    } else if (wb === 0) {
      halfOpenWhite.push(FILES[f]);
    } else if (bb === 0) {
      halfOpenBlack.push(FILES[f]);
    }

    if (wb !== 0) {
      let maxEnemy = scratchBMaxRank[f];
      if (f > 0 && scratchBMaxRank[f - 1] > maxEnemy) maxEnemy = scratchBMaxRank[f - 1];
      if (f < 7 && scratchBMaxRank[f + 1] > maxEnemy) maxEnemy = scratchBMaxRank[f + 1];
      for (let rankNum = 7; rankNum >= 2; rankNum--) {
        if ((wb & (1 << rankNum)) !== 0 && maxEnemy <= rankNum) {
          passedPawns.push({ square: SQ_NAMES[((8 - rankNum) << 4) | f], color: 'w' });
        }
      }
    }

    if (bb !== 0) {
      let minEnemy = scratchWMinRank[f];
      if (f > 0 && scratchWMinRank[f - 1] < minEnemy) minEnemy = scratchWMinRank[f - 1];
      if (f < 7 && scratchWMinRank[f + 1] < minEnemy) minEnemy = scratchWMinRank[f + 1];
      for (let rankNum = 7; rankNum >= 2; rankNum--) {
        if ((bb & (1 << rankNum)) !== 0 && minEnemy >= rankNum) {
          passedPawns.push({ square: SQ_NAMES[((8 - rankNum) << 4) | f], color: 'b' });
        }
      }
    }
  }

  // Single forward attack-map pass over all occupied pieces (replaces 40-60 full-board attackers() scans)
  scratchWAtkCount.fill(0);
  scratchWMinAtk.fill(100);
  scratchBAtkCount.fill(0);
  scratchBMinAtk.fill(100);

  for (let i = 0; i < occupiedCount; i++) {
    const sq = scratchOccupiedSq[i];
    const piece = scratchOccupiedPiece[i];
    const isWhite = (piece & 8) === WHITE;
    const pType = piece & 7;
    const atkVal = PIECE_VALUE_BY_TYPE[pType];
    const atkCount = isWhite ? scratchWAtkCount : scratchBAtkCount;
    const minAtk = isWhite ? scratchWMinAtk : scratchBMinAtk;

    if (pType === PAWN) {
      const dir = isWhite ? -16 : 16;
      const t1 = sq + dir - 1;
      if ((t1 & 0x88) === 0) {
        atkCount[t1]++;
        if (atkVal < minAtk[t1]) minAtk[t1] = atkVal;
      }
      const t2 = sq + dir + 1;
      if ((t2 & 0x88) === 0) {
        atkCount[t2]++;
        if (atkVal < minAtk[t2]) minAtk[t2] = atkVal;
      }
    } else if (pType === KNIGHT) {
      for (let j = 0; j < 8; j++) {
        const t = sq + KNIGHT_OFFSETS[j];
        if ((t & 0x88) === 0) {
          atkCount[t]++;
          if (atkVal < minAtk[t]) minAtk[t] = atkVal;
        }
      }
    } else if (pType === KING) {
      for (let j = 0; j < 8; j++) {
        const t = sq + QUEEN_OFFSETS[j];
        if ((t & 0x88) === 0) {
          atkCount[t]++;
        }
      }
    } else {
      const offsets = pType === BISHOP ? BISHOP_OFFSETS : pType === ROOK ? ROOK_OFFSETS : QUEEN_OFFSETS;
      for (let j = 0; j < offsets.length; j++) {
        const off = offsets[j];
        let t = sq + off;
        while ((t & 0x88) === 0) {
          atkCount[t]++;
          if (atkVal < minAtk[t]) minAtk[t] = atkVal;
          if (scratchBoard[t] !== EMPTY) break;
          t += off;
        }
      }
    }
  }

  // Hanging & contested squares in rank 8..1, file a..h order
  const hangingSquares: HangingSquareInfo[] = [];
  const contestedSquares: string[] = [];

  for (let i = 0; i < occupiedCount; i++) {
    const piece = scratchOccupiedPiece[i];
    const pType = piece & 7;
    if (pType === KING) continue;

    const sq = scratchOccupiedSq[i];
    const isWhite = (piece & 8) === WHITE;
    const attackers = isWhite ? scratchBAtkCount[sq] : scratchWAtkCount[sq];
    if (attackers === 0) continue;

    const defenders = isWhite ? scratchWAtkCount[sq] : scratchBAtkCount[sq];
    const sqName = SQ_NAMES[sq];

    if (defenders === 0) {
      hangingSquares.push({
        square: sqName,
        color: isWhite ? 'w' : 'b',
        piece: PIECE_SYMBOL_BY_TYPE[pType],
        reason: 'undefended',
      });
      continue;
    }

    const pieceVal = PIECE_VALUE_BY_TYPE[pType];
    const minAttackerVal = isWhite ? scratchBMinAtk[sq] : scratchWMinAtk[sq];

    if (minAttackerVal < pieceVal) {
      hangingSquares.push({
        square: sqName,
        color: isWhite ? 'w' : 'b',
        piece: PIECE_SYMBOL_BY_TYPE[pType],
        reason: 'favorable_capture',
      });
    } else if (attackers > defenders) {
      hangingSquares.push({
        square: sqName,
        color: isWhite ? 'w' : 'b',
        piece: PIECE_SYMBOL_BY_TYPE[pType],
        reason: 'undefended',
      });
    } else {
      contestedSquares.push(sqName);
    }
  }

  const inCheck = turn === WHITE ? scratchBAtkCount[whiteKingSq] > 0 : scratchWAtkCount[blackKingSq] > 0;

  return {
    hangingSquares,
    contestedSquares,
    passedPawns,
    bishopPair: { white: whiteBishops >= 2, black: blackBishops >= 2 },
    openFiles,
    halfOpenFiles: { white: halfOpenWhite, black: halfOpenBlack },
    materialDiff,
    inCheck,
  };
}

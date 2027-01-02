import type { GameReviewReport, PgnShapeBrush, PgnUserShape, PhaseAccuracySummary } from './types.js';

// Compact 0x88 piece encoding: low 3 bits = piece type (1..6), bit 3 (8) = color (0 = white, 8 = black)
const EMPTY = 0;
const PAWN = 1;
const KNIGHT = 2;
const BISHOP = 3;
const ROOK = 4;
const QUEEN = 5;
const KING = 6;

const WHITE = 0;
const BLACK = 8;

const WP = WHITE | PAWN;
const BP = BLACK | PAWN;

const CASTLE_WK = 1;
const CASTLE_WQ = 2;
const CASTLE_BK = 4;
const CASTLE_BQ = 8;

const SQ_A8 = 0;
const SQ_E8 = 4;
const SQ_H8 = 7;
const SQ_A1 = 112;
const SQ_E1 = 116;
const SQ_H1 = 119;

const FILES = 'abcdefgh';
const RANKS = '87654321';
const PIECE_UPPER = ['', 'P', 'N', 'B', 'R', 'Q', 'K'] as const;
const PIECE_LOWER = ['', 'p', 'n', 'b', 'r', 'q', 'k'] as const;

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

interface BoardState {
  board: Uint8Array;
  turn: number;
  castling: number;
  epSquare: number;
  whiteKing: number;
  blackKing: number;
}

const workState: BoardState = {
  board: new Uint8Array(128),
  turn: WHITE,
  castling: 0,
  epSquare: -1,
  whiteKing: -1,
  blackKing: -1,
};

let cachedFen = '';
const cachedBoard = new Uint8Array(128);
let cachedTurn = WHITE;
let cachedCastling = 0;
let cachedEpSquare = -1;
let cachedWhiteKing = -1;
let cachedBlackKing = -1;

const scratchWhiteAtk = new Uint8Array(128);
const scratchBlackAtk = new Uint8Array(128);

function isAsciiSpace(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 13 || code === 12 || code === 11;
}

function parseSquareAt(str: string, offset: number): number {
  const f = str.charCodeAt(offset) - 97;
  const r = 56 - str.charCodeAt(offset + 1);
  if (f < 0 || f > 7 || r < 0 || r > 7) return -1;
  return (r << 4) | f;
}

function pieceCodeFromChar(code: number): number {
  switch (code) {
    case 80:
      return WHITE | PAWN; // P
    case 78:
      return WHITE | KNIGHT; // N
    case 66:
      return WHITE | BISHOP; // B
    case 82:
      return WHITE | ROOK; // R
    case 81:
      return WHITE | QUEEN; // Q
    case 75:
      return WHITE | KING; // K
    case 112:
      return BLACK | PAWN; // p
    case 110:
      return BLACK | KNIGHT; // n
    case 98:
      return BLACK | BISHOP; // b
    case 114:
      return BLACK | ROOK; // r
    case 113:
      return BLACK | QUEEN; // q
    case 107:
      return BLACK | KING; // k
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
 * Validates and loads a FEN string (2 to 6 space-delimited fields, matching chess.js semantics)
 * into `workState`. Caches the last valid FEN to avoid redundant parsing on repeated calls.
 */
function loadFenIntoWork(fen: string): boolean {
  if (typeof fen !== 'string' || fen.length === 0) return false;

  if (fen === cachedFen) {
    workState.board.set(cachedBoard);
    workState.turn = cachedTurn;
    workState.castling = cachedCastling;
    workState.epSquare = cachedEpSquare;
    workState.whiteKing = cachedWhiteKing;
    workState.blackKing = cachedBlackKing;
    return true;
  }

  const len = fen.length;
  // Reject leading/trailing whitespace just like chess.js split(/\s+/)
  if (isAsciiSpace(fen.charCodeAt(0)) || isAsciiSpace(fen.charCodeAt(len - 1))) return false;

  // Tokenize up to 6 fields without allocating arrays or running regexes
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
        return false;
    }
    tokenCount++;
    while (pos < len && isAsciiSpace(fen.charCodeAt(pos))) pos++;
  }

  if (tokenCount < 2 || tokenCount > 6) return false;

  // Token 1: side to move
  if (t1End - t1Start !== 1) return false;
  const turnCode = fen.charCodeAt(t1Start);
  let turn: number;
  if (turnCode === 119) {
    turn = WHITE; // 'w'
  } else if (turnCode === 98) {
    turn = BLACK; // 'b'
  } else {
    return false;
  }

  // Token 2: castling availability (defaults to '-' when omitted)
  let castling = 0;
  if (tokenCount >= 3) {
    for (let i = t2Start; i < t2End; i++) {
      switch (fen.charCodeAt(i)) {
        case 75:
          castling |= CASTLE_WK; // K
          break;
        case 81:
          castling |= CASTLE_WQ; // Q
          break;
        case 107:
          castling |= CASTLE_BK; // k
          break;
        case 113:
          castling |= CASTLE_BQ; // q
          break;
        case 45:
          break; // -
        default:
          return false;
      }
    }
  }

  // Token 3: en-passant square (defaults to '-' when omitted)
  let epSquare = -1;
  if (tokenCount >= 4) {
    const epLen = t3End - t3Start;
    if (epLen === 1) {
      if (fen.charCodeAt(t3Start) !== 45) return false; // '-'
    } else if (epLen === 2) {
      const f = fen.charCodeAt(t3Start) - 97;
      const rCh = fen.charCodeAt(t3Start + 1);
      if (f < 0 || f > 7 || (rCh !== 51 && rCh !== 54)) return false; // '3' or '6'
      if ((rCh === 51 && turn === WHITE) || (rCh === 54 && turn === BLACK)) return false;
      epSquare = ((56 - rCh) << 4) | f;
    } else {
      return false;
    }
  }

  // Token 4: halfmove clock (>= 0)
  if (tokenCount >= 5) {
    const halfMoves = parseIntField(fen, t4Start, t4End);
    if (halfMoves < 0) return false;
  }

  // Token 5: fullmove number (> 0)
  if (tokenCount >= 6) {
    const fullMoves = parseIntField(fen, t5Start, t5End);
    if (fullMoves <= 0) return false;
  }

  // Token 0: piece placement
  const board = workState.board;
  board.fill(EMPTY);
  let row = 0;
  let col = 0;
  let prevDigit = false;
  let whiteKings = 0;
  let blackKings = 0;
  let whiteKing = -1;
  let blackKing = -1;

  for (let i = t0Start; i < t0End; i++) {
    const ch = fen.charCodeAt(i);
    if (ch === 47) {
      // '/'
      if (col !== 8 || row >= 7) return false;
      row++;
      col = 0;
      prevDigit = false;
    } else if (ch >= 48 && ch <= 57) {
      // '0'..'9'
      if (prevDigit) return false;
      col += ch - 48;
      if (col > 8) return false;
      prevDigit = true;
    } else {
      if (col >= 8) return false;
      const piece = pieceCodeFromChar(ch);
      if (piece < 0) return false;
      const pType = piece & 7;
      if (pType === PAWN && (row === 0 || row === 7)) return false;
      const sq = (row << 4) | col;
      board[sq] = piece;
      if (piece === (WHITE | KING)) {
        whiteKings++;
        whiteKing = sq;
      } else if (piece === (BLACK | KING)) {
        blackKings++;
        blackKing = sq;
      }
      col++;
      prevDigit = false;
    }
  }

  if (row !== 7 || col !== 8 || whiteKings !== 1 || blackKings !== 1) return false;

  workState.turn = turn;
  workState.castling = castling;
  workState.epSquare = epSquare;
  workState.whiteKing = whiteKing;
  workState.blackKing = blackKing;

  cachedFen = fen;
  cachedBoard.set(board);
  cachedTurn = turn;
  cachedCastling = castling;
  cachedEpSquare = epSquare;
  cachedWhiteKing = whiteKing;
  cachedBlackKing = blackKing;

  return true;
}

function isSquareAttacked(board: Uint8Array, sq: number, byColor: number, attackerKingSq: number): boolean {
  // King proximity check in O(1)
  if (attackerKingSq >= 0 && attackerKingSq !== sq) {
    const df = (sq & 7) - (attackerKingSq & 7);
    const dr = (sq >> 4) - (attackerKingSq >> 4);
    if (df >= -1 && df <= 1 && dr >= -1 && dr <= 1) return true;
  }

  // Pawns
  if (byColor === WHITE) {
    const s1 = sq + 15;
    if ((s1 & 0x88) === 0 && board[s1] === WP) return true;
    const s2 = sq + 17;
    if ((s2 & 0x88) === 0 && board[s2] === WP) return true;
  } else {
    const s1 = sq - 15;
    if ((s1 & 0x88) === 0 && board[s1] === BP) return true;
    const s2 = sq - 17;
    if ((s2 & 0x88) === 0 && board[s2] === BP) return true;
  }

  // Knights
  const knight = byColor | KNIGHT;
  for (let i = 0; i < 8; i++) {
    const t = sq + KNIGHT_OFFSETS[i];
    if ((t & 0x88) === 0 && board[t] === knight) return true;
  }

  // Diagonal sliders (bishop / queen)
  const bishop = byColor | BISHOP;
  const queen = byColor | QUEEN;
  for (let i = 0; i < 4; i++) {
    const off = BISHOP_OFFSETS[i];
    let t = sq + off;
    while ((t & 0x88) === 0) {
      const p = board[t];
      if (p !== EMPTY) {
        if (p === bishop || p === queen) return true;
        break;
      }
      t += off;
    }
  }

  // Orthogonal sliders (rook / queen)
  const rook = byColor | ROOK;
  for (let i = 0; i < 4; i++) {
    const off = ROOK_OFFSETS[i];
    let t = sq + off;
    while ((t & 0x88) === 0) {
      const p = board[t];
      if (p !== EMPTY) {
        if (p === rook || p === queen) return true;
        break;
      }
      t += off;
    }
  }

  return false;
}

function isMoveKingSafe(
  state: BoardState,
  from: number,
  to: number,
  us: number,
  epCapturedSq: number
): boolean {
  const board = state.board;
  const them = us ^ 8;
  const moving = board[from];
  const captured = board[to];
  const epCaptured = epCapturedSq >= 0 ? board[epCapturedSq] : EMPTY;

  board[to] = moving;
  board[from] = EMPTY;
  if (epCapturedSq >= 0) board[epCapturedSq] = EMPTY;

  const ourKingSq = (moving & 7) === KING ? to : us === WHITE ? state.whiteKing : state.blackKing;
  const enemyKingSq = us === WHITE ? state.blackKing : state.whiteKing;
  const safe = !isSquareAttacked(board, ourKingSq, them, enemyKingSq);

  board[from] = moving;
  board[to] = captured;
  if (epCapturedSq >= 0) board[epCapturedSq] = epCaptured;

  return safe;
}

function hasAnyLegalMove(state: BoardState): boolean {
  const board = state.board;
  const us = state.turn;
  const them = us ^ 8;
  const ourKingSq = us === WHITE ? state.whiteKing : state.blackKing;

  // Try king escapes first (fastest exit for most checks)
  for (let i = 0; i < 8; i++) {
    const to = ourKingSq + QUEEN_OFFSETS[i];
    if ((to & 0x88) !== 0) continue;
    const t = board[to];
    if (t !== EMPTY && (t & 8) === us) continue;
    if (isMoveKingSafe(state, ourKingSq, to, us, -1)) return true;
  }

  const pawnDir = us === WHITE ? -16 : 16;
  const startRank = us === WHITE ? 6 : 1;

  for (let r = 0; r < 8; r++) {
    const rowBase = r << 4;
    for (let f = 0; f < 8; f++) {
      const from = rowBase | f;
      const piece = board[from];
      if (piece === EMPTY || (piece & 8) !== us) continue;
      const pType = piece & 7;
      if (pType === KING) continue;

      if (pType === PAWN) {
        const push1 = from + pawnDir;
        if (board[push1] === EMPTY) {
          if (isMoveKingSafe(state, from, push1, us, -1)) return true;
          if (r === startRank) {
            const push2 = push1 + pawnDir;
            if (board[push2] === EMPTY && isMoveKingSafe(state, from, push2, us, -1)) return true;
          }
        }
        const capL = push1 - 1;
        if ((capL & 0x88) === 0) {
          const target = board[capL];
          if (target !== EMPTY && (target & 8) === them) {
            if (isMoveKingSafe(state, from, capL, us, -1)) return true;
          } else if (capL === state.epSquare) {
            if (isMoveKingSafe(state, from, capL, us, capL - pawnDir)) return true;
          }
        }
        const capR = push1 + 1;
        if ((capR & 0x88) === 0) {
          const target = board[capR];
          if (target !== EMPTY && (target & 8) === them) {
            if (isMoveKingSafe(state, from, capR, us, -1)) return true;
          } else if (capR === state.epSquare) {
            if (isMoveKingSafe(state, from, capR, us, capR - pawnDir)) return true;
          }
        }
      } else if (pType === KNIGHT) {
        for (let i = 0; i < 8; i++) {
          const to = from + KNIGHT_OFFSETS[i];
          if ((to & 0x88) !== 0) continue;
          const t = board[to];
          if (t !== EMPTY && (t & 8) === us) continue;
          if (isMoveKingSafe(state, from, to, us, -1)) return true;
        }
      } else {
        const offsets = pType === BISHOP ? BISHOP_OFFSETS : pType === ROOK ? ROOK_OFFSETS : QUEEN_OFFSETS;
        for (let i = 0; i < offsets.length; i++) {
          const off = offsets[i];
          let to = from + off;
          while ((to & 0x88) === 0) {
            const t = board[to];
            if (t !== EMPTY && (t & 8) === us) break;
            if (isMoveKingSafe(state, from, to, us, -1)) return true;
            if (t !== EMPTY) break;
            to += off;
          }
        }
      }
    }
  }

  return false;
}

function getDisambiguator(state: BoardState, moving: number, from: number, to: number, us: number): string {
  const board = state.board;
  const pType = moving & 7;
  let ambiguities = 0;
  let sameFile = 0;
  let sameRank = 0;
  const fromFile = from & 7;
  const fromRank = from >> 4;

  if (pType === KNIGHT) {
    for (let i = 0; i < 8; i++) {
      const s = to + KNIGHT_OFFSETS[i];
      if ((s & 0x88) !== 0 || s === from || board[s] !== moving) continue;
      if (isMoveKingSafe(state, s, to, us, -1)) {
        ambiguities++;
        if ((s & 7) === fromFile) sameFile++;
        if (s >> 4 === fromRank) sameRank++;
      }
    }
  } else {
    const offsets = pType === BISHOP ? BISHOP_OFFSETS : pType === ROOK ? ROOK_OFFSETS : QUEEN_OFFSETS;
    for (let i = 0; i < offsets.length; i++) {
      const off = offsets[i];
      let s = to + off;
      while ((s & 0x88) === 0) {
        const p = board[s];
        if (p !== EMPTY) {
          if (s !== from && p === moving && isMoveKingSafe(state, s, to, us, -1)) {
            ambiguities++;
            if ((s & 7) === fromFile) sameFile++;
            if (s >> 4 === fromRank) sameRank++;
          }
          break;
        }
        s += off;
      }
    }
  }

  if (ambiguities === 0) return '';
  if (sameFile > 0 && sameRank > 0) return SQ_NAMES[from];
  if (sameFile > 0) return RANKS[fromRank];
  return FILES[fromFile];
}

function promoTypeFromChar(ch: number): number {
  switch (ch) {
    case 113:
      return QUEEN; // 'q'
    case 114:
      return ROOK; // 'r'
    case 98:
      return BISHOP; // 'b'
    case 110:
      return KNIGHT; // 'n'
    default:
      return 0;
  }
}

/**
 * Validates and executes a single UCI move on `state`, returning its exact SAN string
 * (including disambiguation, promotion, castling, and `+`/`#` check/mate suffix) or `null`.
 */
function applyUciMove(state: BoardState, uci: string): string | null {
  if (!uci || uci.length < 4) return null;
  const from = parseSquareAt(uci, 0);
  const to = parseSquareAt(uci, 2);
  if (from < 0 || to < 0 || from === to) return null;

  const board = state.board;
  const us = state.turn;
  const them = us ^ 8;
  const moving = board[from];
  if (moving === EMPTY || (moving & 8) !== us) return null;

  const target = board[to];
  if (target !== EMPTY && (target & 8) === us) return null;

  const pType = moving & 7;
  const fromRank = from >> 4;
  const fromFile = from & 7;
  const toRank = to >> 4;
  const toFile = to & 7;
  const dr = toRank - fromRank;
  const df = toFile - fromFile;

  let isCapture = target !== EMPTY;
  let isEp = false;
  let isBigPawn = false;
  let castleKind = 0; // 1 = kingside, 2 = queenside
  let promoType = 0;

  if (pType === PAWN) {
    const dir = us === WHITE ? -16 : 16;
    const startRank = us === WHITE ? 6 : 1;
    const promoRank = us === WHITE ? 0 : 7;
    const diff = to - from;

    if (diff === dir) {
      if (target !== EMPTY) return null;
    } else if (diff === dir * 2) {
      if (fromRank !== startRank || target !== EMPTY || board[from + dir] !== EMPTY) return null;
      isBigPawn = true;
    } else if (diff === dir - 1 || diff === dir + 1) {
      if (target !== EMPTY) {
        isCapture = true;
      } else if (to === state.epSquare && board[to - dir] === (them | PAWN)) {
        isEp = true;
        isCapture = true;
      } else {
        return null;
      }
    } else {
      return null;
    }

    if (toRank === promoRank) {
      if (uci.length <= 4) return null;
      promoType = promoTypeFromChar(uci.charCodeAt(4));
      if (promoType === 0) return null;
    }
  } else if (pType === KNIGHT) {
    const absDr = dr < 0 ? -dr : dr;
    const absDf = df < 0 ? -df : df;
    if (!((absDr === 2 && absDf === 1) || (absDr === 1 && absDf === 2))) return null;
  } else if (pType === BISHOP) {
    const absDr = dr < 0 ? -dr : dr;
    const absDf = df < 0 ? -df : df;
    if (absDr !== absDf) return null;
    const step = (dr > 0 ? 16 : -16) + (df > 0 ? 1 : -1);
    for (let s = from + step; s !== to; s += step) {
      if (board[s] !== EMPTY) return null;
    }
  } else if (pType === ROOK) {
    if (dr !== 0 && df !== 0) return null;
    const step = dr === 0 ? (df > 0 ? 1 : -1) : dr > 0 ? 16 : -16;
    for (let s = from + step; s !== to; s += step) {
      if (board[s] !== EMPTY) return null;
    }
  } else if (pType === QUEEN) {
    const absDr = dr < 0 ? -dr : dr;
    const absDf = df < 0 ? -df : df;
    if (dr !== 0 && df !== 0 && absDr !== absDf) return null;
    const step = (dr === 0 ? 0 : dr > 0 ? 16 : -16) + (df === 0 ? 0 : df > 0 ? 1 : -1);
    for (let s = from + step; s !== to; s += step) {
      if (board[s] !== EMPTY) return null;
    }
  } else {
    // KING
    const absDr = dr < 0 ? -dr : dr;
    const absDf = df < 0 ? -df : df;
    if (absDr <= 1 && absDf <= 1) {
      // normal king move
    } else if (dr === 0 && (df === 2 || df === -2)) {
      if (target !== EMPTY) return null;
      const enemyKingSq = us === WHITE ? state.blackKing : state.whiteKing;
      if (df === 2) {
        const right = us === WHITE ? CASTLE_WK : CASTLE_BK;
        const expectedKing = us === WHITE ? SQ_E1 : SQ_E8;
        if (
          (state.castling & right) === 0 ||
          from !== expectedKing ||
          board[from + 3] !== (us | ROOK) ||
          board[from + 1] !== EMPTY ||
          board[from + 2] !== EMPTY
        ) {
          return null;
        }
        if (
          isSquareAttacked(board, from, them, enemyKingSq) ||
          isSquareAttacked(board, from + 1, them, enemyKingSq) ||
          isSquareAttacked(board, from + 2, them, enemyKingSq)
        ) {
          return null;
        }
        castleKind = 1;
      } else {
        const right = us === WHITE ? CASTLE_WQ : CASTLE_BQ;
        const expectedKing = us === WHITE ? SQ_E1 : SQ_E8;
        if (
          (state.castling & right) === 0 ||
          from !== expectedKing ||
          board[from - 4] !== (us | ROOK) ||
          board[from - 1] !== EMPTY ||
          board[from - 2] !== EMPTY ||
          board[from - 3] !== EMPTY
        ) {
          return null;
        }
        if (
          isSquareAttacked(board, from, them, enemyKingSq) ||
          isSquareAttacked(board, from - 1, them, enemyKingSq) ||
          isSquareAttacked(board, from - 2, them, enemyKingSq)
        ) {
          return null;
        }
        castleKind = 2;
      }
    } else {
      return null;
    }
  }

  const epCapturedSq = isEp ? to - (us === WHITE ? -16 : 16) : -1;
  if (castleKind === 0 && !isMoveKingSafe(state, from, to, us, epCapturedSq)) {
    return null;
  }

  // Format base SAN before mutating board (needed for disambiguation)
  let san: string;
  if (castleKind === 1) {
    san = 'O-O';
  } else if (castleKind === 2) {
    san = 'O-O-O';
  } else if (pType === PAWN) {
    const base = isCapture ? `${FILES[fromFile]}x${SQ_NAMES[to]}` : SQ_NAMES[to];
    san = promoType !== 0 ? `${base}=${PIECE_UPPER[promoType]}` : base;
  } else {
    const disambig = pType === KING ? '' : getDisambiguator(state, moving, from, to, us);
    san = `${PIECE_UPPER[pType]}${disambig}${isCapture ? 'x' : ''}${SQ_NAMES[to]}`;
  }

  // Commit move to state
  board[to] = promoType !== 0 ? us | promoType : moving;
  board[from] = EMPTY;
  if (epCapturedSq >= 0) board[epCapturedSq] = EMPTY;

  if (pType === KING) {
    if (us === WHITE) {
      state.whiteKing = to;
      state.castling &= ~(CASTLE_WK | CASTLE_WQ);
    } else {
      state.blackKing = to;
      state.castling &= ~(CASTLE_BK | CASTLE_BQ);
    }
    if (castleKind === 1) {
      board[to - 1] = board[to + 1];
      board[to + 1] = EMPTY;
    } else if (castleKind === 2) {
      board[to + 1] = board[to - 2];
      board[to - 2] = EMPTY;
    }
  }

  if (state.castling !== 0) {
    if (from === SQ_H1 || to === SQ_H1) state.castling &= ~CASTLE_WK;
    if (from === SQ_A1 || to === SQ_A1) state.castling &= ~CASTLE_WQ;
    if (from === SQ_H8 || to === SQ_H8) state.castling &= ~CASTLE_BK;
    if (from === SQ_A8 || to === SQ_A8) state.castling &= ~CASTLE_BQ;
  }

  state.epSquare = isBigPawn ? from + (us === WHITE ? -16 : 16) : -1;
  state.turn = them;

  // Check / checkmate suffix
  const enemyKingSq = us === WHITE ? state.blackKing : state.whiteKing;
  const ourKingSq = us === WHITE ? state.whiteKing : state.blackKing;
  if (isSquareAttacked(board, enemyKingSq, us, ourKingSq)) {
    san += hasAnyLegalMove(state) ? '+' : '#';
  }

  return san;
}

export function uciToSan(fen: string, uci: string): string | null {
  if (!uci || uci.length < 4) return null;
  if (!loadFenIntoWork(fen)) return null;
  return applyUciMove(workState, uci);
}

export function uciListToSanList(fen: string, uciMoves: string[]): string[] {
  const result: string[] = [];
  if (!uciMoves || uciMoves.length === 0) return result;
  if (!loadFenIntoWork(fen)) return result;

  for (let i = 0; i < uciMoves.length; i++) {
    const uci = uciMoves[i];
    if (!uci || uci.length < 4) break;
    const san = applyUciMove(workState, uci);
    if (!san) break;
    result.push(san);
  }
  return result;
}

export function getLegalDestsMap(fen: string): Map<string, string[]> {
  const dests = new Map<string, string[]>();
  if (!loadFenIntoWork(fen)) return dests;

  const board = workState.board;
  const us = workState.turn;
  const them = us ^ 8;
  const pawnDir = us === WHITE ? -16 : 16;
  const startRank = us === WHITE ? 6 : 1;
  const enemyKingSq = us === WHITE ? workState.blackKing : workState.whiteKing;

  for (let r = 0; r < 8; r++) {
    const rowBase = r << 4;
    for (let f = 0; f < 8; f++) {
      const from = rowBase | f;
      const piece = board[from];
      if (piece === EMPTY || (piece & 8) !== us) continue;

      const pType = piece & 7;
      let list: string[] | undefined;

      const pushDest = (to: number) => {
        if (!list) list = [];
        list.push(SQ_NAMES[to]);
      };

      if (pType === PAWN) {
        const push1 = from + pawnDir;
        if (board[push1] === EMPTY) {
          if (isMoveKingSafe(workState, from, push1, us, -1)) pushDest(push1);
          if (r === startRank) {
            const push2 = push1 + pawnDir;
            if (board[push2] === EMPTY && isMoveKingSafe(workState, from, push2, us, -1)) {
              pushDest(push2);
            }
          }
        }
        const capL = push1 - 1;
        if ((capL & 0x88) === 0) {
          const t = board[capL];
          if (t !== EMPTY && (t & 8) === them) {
            if (isMoveKingSafe(workState, from, capL, us, -1)) pushDest(capL);
          } else if (capL === workState.epSquare && board[capL - pawnDir] === (them | PAWN)) {
            if (isMoveKingSafe(workState, from, capL, us, capL - pawnDir)) pushDest(capL);
          }
        }
        const capR = push1 + 1;
        if ((capR & 0x88) === 0) {
          const t = board[capR];
          if (t !== EMPTY && (t & 8) === them) {
            if (isMoveKingSafe(workState, from, capR, us, -1)) pushDest(capR);
          } else if (capR === workState.epSquare && board[capR - pawnDir] === (them | PAWN)) {
            if (isMoveKingSafe(workState, from, capR, us, capR - pawnDir)) pushDest(capR);
          }
        }
      } else if (pType === KNIGHT) {
        for (let i = 0; i < 8; i++) {
          const to = from + KNIGHT_OFFSETS[i];
          if ((to & 0x88) !== 0) continue;
          const t = board[to];
          if (t !== EMPTY && (t & 8) === us) continue;
          if (isMoveKingSafe(workState, from, to, us, -1)) pushDest(to);
        }
      } else if (pType === KING) {
        for (let i = 0; i < 8; i++) {
          const to = from + QUEEN_OFFSETS[i];
          if ((to & 0x88) !== 0) continue;
          const t = board[to];
          if (t !== EMPTY && (t & 8) === us) continue;
          if (isMoveKingSafe(workState, from, to, us, -1)) pushDest(to);
        }
        // Castling destinations
        const expectedKing = us === WHITE ? SQ_E1 : SQ_E8;
        if (from === expectedKing && !isSquareAttacked(board, from, them, enemyKingSq)) {
          const ksRight = us === WHITE ? CASTLE_WK : CASTLE_BK;
          if (
            (workState.castling & ksRight) !== 0 &&
            board[from + 3] === (us | ROOK) &&
            board[from + 1] === EMPTY &&
            board[from + 2] === EMPTY &&
            !isSquareAttacked(board, from + 1, them, enemyKingSq) &&
            !isSquareAttacked(board, from + 2, them, enemyKingSq)
          ) {
            pushDest(from + 2);
          }
          const qsRight = us === WHITE ? CASTLE_WQ : CASTLE_BQ;
          if (
            (workState.castling & qsRight) !== 0 &&
            board[from - 4] === (us | ROOK) &&
            board[from - 1] === EMPTY &&
            board[from - 2] === EMPTY &&
            board[from - 3] === EMPTY &&
            !isSquareAttacked(board, from - 1, them, enemyKingSq) &&
            !isSquareAttacked(board, from - 2, them, enemyKingSq)
          ) {
            pushDest(from - 2);
          }
        }
      } else {
        const offsets = pType === BISHOP ? BISHOP_OFFSETS : pType === ROOK ? ROOK_OFFSETS : QUEEN_OFFSETS;
        for (let i = 0; i < offsets.length; i++) {
          const off = offsets[i];
          let to = from + off;
          while ((to & 0x88) === 0) {
            const t = board[to];
            if (t !== EMPTY && (t & 8) === us) break;
            if (isMoveKingSafe(workState, from, to, us, -1)) pushDest(to);
            if (t !== EMPTY) break;
            to += off;
          }
        }
      }

      if (list) {
        dests.set(SQ_NAMES[from], list);
      }
    }
  }

  return dests;
}

export interface MaterialBalance {
  whiteScore: number;
  blackScore: number;
  diff: number;
  capturedByWhite: string[];
  capturedByBlack: string[];
}

const PIECE_VALUES_BY_TYPE = [0, 1, 3, 3, 5, 9, 0] as const;
const START_COUNTS_BY_TYPE = [0, 8, 2, 2, 2, 1, 1] as const;
const MATERIAL_ORDER = [QUEEN, ROOK, BISHOP, KNIGHT, PAWN] as const;

export function computeMaterialBalance(fen: string): MaterialBalance {
  if (!loadFenIntoWork(fen)) {
    throw new Error('Invalid FEN');
  }

  const wCounts = [0, 0, 0, 0, 0, 0, 0];
  const bCounts = [0, 0, 0, 0, 0, 0, 0];
  const board = workState.board;

  for (let r = 0; r < 8; r++) {
    const rowBase = r << 4;
    for (let f = 0; f < 8; f++) {
      const p = board[rowBase | f];
      if (p === EMPTY) continue;
      if ((p & 8) === WHITE) wCounts[p & 7]++;
      else bCounts[p & 7]++;
    }
  }

  let whiteScore = 0;
  let blackScore = 0;
  const capturedByWhite: string[] = [];
  const capturedByBlack: string[] = [];

  for (let i = 0; i < MATERIAL_ORDER.length; i++) {
    const t = MATERIAL_ORDER[i];
    const val = PIECE_VALUES_BY_TYPE[t];
    const symbol = PIECE_LOWER[t];
    const startCount = START_COUNTS_BY_TYPE[t];
    whiteScore += wCounts[t] * val;
    blackScore += bCounts[t] * val;
    for (let c = bCounts[t]; c < startCount; c++) capturedByWhite.push(symbol);
    for (let c = wCounts[t]; c < startCount; c++) capturedByBlack.push(symbol);
  }

  return {
    whiteScore,
    blackScore,
    diff: whiteScore - blackScore,
    capturedByWhite,
    capturedByBlack,
  };
}

export interface HangingPieceInfo {
  square: string;
  piece: string;
  color: 'w' | 'b';
  attackers: number;
  defenders: number;
}

/**
 * Encuentra piezas no-rey que están atacadas y sin defensores (piezas colgando)
 * o atacadas por una pieza de menor valor, ideal para el gimnasio de seguridad táctica.
 */
export function findHangingPieces(fen: string): HangingPieceInfo[] {
  if (!loadFenIntoWork(fen)) {
    throw new Error('Invalid FEN');
  }

  const board = workState.board;
  scratchWhiteAtk.fill(0);
  scratchBlackAtk.fill(0);

  // Single forward attack pass over occupied pieces
  for (let r = 0; r < 8; r++) {
    const rowBase = r << 4;
    for (let f = 0; f < 8; f++) {
      const sq = rowBase | f;
      const piece = board[sq];
      if (piece === EMPTY) continue;

      const isWhite = (piece & 8) === WHITE;
      const atkMap = isWhite ? scratchWhiteAtk : scratchBlackAtk;
      const pType = piece & 7;

      if (pType === PAWN) {
        const dir = isWhite ? -16 : 16;
        const t1 = sq + dir - 1;
        if ((t1 & 0x88) === 0) atkMap[t1]++;
        const t2 = sq + dir + 1;
        if ((t2 & 0x88) === 0) atkMap[t2]++;
      } else if (pType === KNIGHT) {
        for (let i = 0; i < 8; i++) {
          const t = sq + KNIGHT_OFFSETS[i];
          if ((t & 0x88) === 0) atkMap[t]++;
        }
      } else if (pType === KING) {
        for (let i = 0; i < 8; i++) {
          const t = sq + QUEEN_OFFSETS[i];
          if ((t & 0x88) === 0) atkMap[t]++;
        }
      } else {
        const offsets = pType === BISHOP ? BISHOP_OFFSETS : pType === ROOK ? ROOK_OFFSETS : QUEEN_OFFSETS;
        for (let i = 0; i < offsets.length; i++) {
          const off = offsets[i];
          let t = sq + off;
          while ((t & 0x88) === 0) {
            atkMap[t]++;
            if (board[t] !== EMPTY) break;
            t += off;
          }
        }
      }
    }
  }

  const hanging: HangingPieceInfo[] = [];
  for (let r = 0; r < 8; r++) {
    const rowBase = r << 4;
    for (let f = 0; f < 8; f++) {
      const sq = rowBase | f;
      const piece = board[sq];
      if (piece === EMPTY) continue;
      const pType = piece & 7;
      if (pType === KING) continue;

      const isWhite = (piece & 8) === WHITE;
      const attackers = isWhite ? scratchBlackAtk[sq] : scratchWhiteAtk[sq];
      const defenders = isWhite ? scratchWhiteAtk[sq] : scratchBlackAtk[sq];
      if (attackers > 0 && defenders === 0) {
        hanging.push({
          square: SQ_NAMES[sq],
          piece: PIECE_LOWER[pType],
          color: isWhite ? 'w' : 'b',
          attackers,
          defenders,
        });
      }
    }
  }

  return hanging;
}

export function fenToEpd(fen: string): string {
  if (!fen) return '';
  const len = fen.length;
  let pos = 0;

  while (pos < len && isAsciiSpace(fen.charCodeAt(pos))) pos++;
  if (pos >= len) return '';

  const p0Start = pos;
  while (pos < len && !isAsciiSpace(fen.charCodeAt(pos))) pos++;
  const p0End = pos;

  while (pos < len && isAsciiSpace(fen.charCodeAt(pos))) pos++;
  if (pos >= len) return fen.slice(p0Start, p0End);

  const p1Start = pos;
  while (pos < len && !isAsciiSpace(fen.charCodeAt(pos))) pos++;
  const p1End = pos;

  while (pos < len && isAsciiSpace(fen.charCodeAt(pos))) pos++;
  if (pos >= len) {
    return `${fen.slice(p0Start, p0End)} ${fen.slice(p1Start, p1End)} - -`;
  }

  const p2Start = pos;
  while (pos < len && !isAsciiSpace(fen.charCodeAt(pos))) pos++;
  const p2End = pos;

  while (pos < len && isAsciiSpace(fen.charCodeAt(pos))) pos++;
  if (pos >= len) {
    return `${fen.slice(p0Start, p0End)} ${fen.slice(p1Start, p1End)} ${fen.slice(p2Start, p2End)} -`;
  }

  const p3Start = pos;
  while (pos < len && !isAsciiSpace(fen.charCodeAt(pos))) pos++;
  const p3End = pos;

  if (
    p0Start === 0 &&
    p1Start === p0End + 1 &&
    p2Start === p1End + 1 &&
    p3Start === p2End + 1 &&
    fen.charCodeAt(p0End) === 32 &&
    fen.charCodeAt(p1End) === 32 &&
    fen.charCodeAt(p2End) === 32
  ) {
    return p3End === len ? fen : fen.slice(0, p3End);
  }

  return `${fen.slice(p0Start, p0End)} ${fen.slice(p1Start, p1End)} ${fen.slice(p2Start, p2End)} ${fen.slice(p3Start, p3End)}`;
}

export function countPiecesInFen(fen: string): number {
  if (!fen) return 0;
  const len = fen.length;
  let i = 0;
  while (i < len && isAsciiSpace(fen.charCodeAt(i))) i++;
  let count = 0;
  for (; i < len; i++) {
    const ch = fen.charCodeAt(i);
    if (isAsciiSpace(ch)) break;
    const c = ch | 32;
    if (c === 112 || c === 110 || c === 98 || c === 114 || c === 113 || c === 107) {
      count++;
    }
  }
  return count;
}

export function countPiecesOnBoard(fen: string): number {
  return countPiecesInFen(fen);
}

const PGN_SHAPE_TAG_RE = /\[%(cal|csl)(?:\s+([^\]]*))?\]/gi;

const CODE_TO_BRUSH: Record<string, PgnShapeBrush> = {
  G: 'green',
  R: 'red',
  B: 'blue',
  Y: 'yellow',
};

const BRUSH_TO_CODE: Record<PgnShapeBrush, string> = {
  green: 'G',
  red: 'R',
  blue: 'B',
  yellow: 'Y',
};

function isValidSquareName(sq: string): boolean {
  if (sq.length !== 2) return false;
  const f = sq.charCodeAt(0);
  const r = sq.charCodeAt(1);
  return f >= 97 && f <= 104 && r >= 49 && r <= 56;
}

function stripPgnShapeTags(comment: string): string {
  if (!comment) return '';
  return comment
    .replace(PGN_SHAPE_TAG_RE, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .trim();
}

export function parsePgnShapes(comment: string): { text: string; shapes: PgnUserShape[] } {
  if (!comment) return { text: '', shapes: [] };

  const shapes: PgnUserShape[] = [];
  const seen = new Set<string>();

  const stripped = comment.replace(PGN_SHAPE_TAG_RE, (_match, rawKind: string, rawPayload?: string) => {
    if (!rawPayload) return '';
    const kind = rawKind.toLowerCase();
    const tokens = rawPayload.split(',');

    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i].trim();
      if (token.length < 3) continue;
      const brush = CODE_TO_BRUSH[token[0].toUpperCase()];
      if (!brush) continue;

      if (kind === 'csl') {
        if (token.length !== 3) continue;
        const orig = token.slice(1, 3).toLowerCase();
        if (!isValidSquareName(orig)) continue;
        const key = `${brush}:${orig}`;
        if (!seen.has(key)) {
          seen.add(key);
          shapes.push({ orig, brush });
        }
      } else if (kind === 'cal') {
        if (token.length !== 5) continue;
        const orig = token.slice(1, 3).toLowerCase();
        const dest = token.slice(3, 5).toLowerCase();
        if (!isValidSquareName(orig) || !isValidSquareName(dest)) continue;
        if (orig === dest) {
          const key = `${brush}:${orig}`;
          if (!seen.has(key)) {
            seen.add(key);
            shapes.push({ orig, brush });
          }
        } else {
          const key = `${brush}:${orig}:${dest}`;
          if (!seen.has(key)) {
            seen.add(key);
            shapes.push({ orig, dest, brush });
          }
        }
      }
    }

    return '';
  });

  const text = stripped
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .trim();

  return { text, shapes };
}

export function formatPgnCommentWithShapes(text: string, shapes: readonly PgnUserShape[]): string {
  const cleanText = stripPgnShapeTags(text);
  if (!shapes || shapes.length === 0) return cleanText;

  const cslEntries: string[] = [];
  const calEntries: string[] = [];
  const cslSeen = new Set<string>();
  const calSeen = new Set<string>();

  for (let i = 0; i < shapes.length; i++) {
    const shape = shapes[i];
    if (!shape) continue;
    const code = BRUSH_TO_CODE[shape.brush];
    if (!code) continue;
    const orig = shape.orig.trim().toLowerCase();
    if (!isValidSquareName(orig)) continue;

    if (shape.dest !== undefined) {
      const dest = shape.dest.trim().toLowerCase();
      if (!isValidSquareName(dest)) continue;
      if (dest !== orig) {
        const entry = `${code}${orig}${dest}`;
        if (!calSeen.has(entry)) {
          calSeen.add(entry);
          calEntries.push(entry);
        }
        continue;
      }
    }

    const entry = `${code}${orig}`;
    if (!cslSeen.has(entry)) {
      cslSeen.add(entry);
      cslEntries.push(entry);
    }
  }

  const parts: string[] = [];
  if (cleanText) parts.push(cleanText);
  if (cslEntries.length > 0) parts.push(`[%csl ${cslEntries.join(',')}]`);
  if (calEntries.length > 0) parts.push(`[%cal ${calEntries.join(',')}]`);
  return parts.join(' ');
}

export function computePhaseAccuracy(
  moves: readonly GameReviewReport['moves'][number][],
  color: 'w' | 'b'
): PhaseAccuracySummary {
  let openingSum = 0;
  let openingCount = 0;
  let middlegameSum = 0;
  let middlegameCount = 0;
  let endgameSum = 0;
  let endgameCount = 0;

  for (let i = 0; i < moves.length; i++) {
    const move = moves[i];
    if (!move || move.color !== color || !Number.isFinite(move.accuracy)) continue;

    const pieces = countPiecesInFen(move.fenBefore || move.fenAfter);
    const isEndgame = move.ply > 60 || (pieces > 0 && pieces <= 12);

    if (isEndgame) {
      endgameSum += move.accuracy;
      endgameCount++;
    } else if (move.ply <= 20) {
      openingSum += move.accuracy;
      openingCount++;
    } else {
      middlegameSum += move.accuracy;
      middlegameCount++;
    }
  }

  const roundAvg = (sum: number, count: number): number | null => {
    if (count === 0) return null;
    const clamped = Math.max(0, Math.min(100, sum / count));
    return Math.round(clamped * 10) / 10;
  };

  return {
    opening: roundAvg(openingSum, openingCount),
    middlegame: roundAvg(middlegameSum, middlegameCount),
    endgame: roundAvg(endgameSum, endgameCount),
  };
}

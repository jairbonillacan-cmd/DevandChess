export type Side = 'w' | 'b';

export interface LegalTarget {
  readonly to: string;
  readonly capture: boolean;
}

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

const PIECE_MAP: Record<string, string> = {
  K: 'wK',
  Q: 'wQ',
  R: 'wR',
  B: 'wB',
  N: 'wN',
  P: 'wP',
  k: 'bK',
  q: 'bQ',
  r: 'bR',
  b: 'bB',
  n: 'bN',
  p: 'bP',
};

const PIECE_VALUE: Record<string, number> = {
  P: 1,
  N: 3,
  B: 3,
  R: 5,
  Q: 9,
  K: 100,
};

const KNIGHT_OFFSETS: readonly (readonly [number, number])[] = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
];

const KING_OFFSETS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];

const BISHOP_DIRS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

const ROOK_DIRS: readonly (readonly [number, number])[] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

function sqToCoords(sq: string): [number, number] {
  return [sq.charCodeAt(0) - 97, Number(sq[1]) - 1];
}

function coordsToSq(f: number, r: number): string | null {
  if (f < 0 || f > 7 || r < 0 || r > 7) return null;
  return `${FILES[f]}${r + 1}`;
}

export function parseFenPlacement(fen: string): Map<string, string> {
  const squares = new Map<string, string>();
  const placement = fen.split(' ')[0] ?? '';
  const rows = placement.split('/');
  rows.forEach((row, rankIdx) => {
    let fileIdx = 0;
    for (const ch of row) {
      const skip = Number(ch);
      if (Number.isInteger(skip) && skip >= 1 && skip <= 8) {
        fileIdx += skip;
      } else {
        const pieceCode = PIECE_MAP[ch];
        const file = FILES[fileIdx];
        const rank = RANKS[rankIdx];
        if (pieceCode && file && rank) {
          squares.set(`${file}${rank}`, pieceCode);
        }
        fileIdx += 1;
      }
    }
  });
  return squares;
}

export function isSquareAttacked(board: Map<string, string>, sq: string, bySide: Side): boolean {
  const [f, r] = sqToCoords(sq);
  const pawnDir = bySide === 'w' ? -1 : 1;
  for (const df of [-1, 1]) {
    const pSq = coordsToSq(f + df, r + pawnDir);
    if (pSq && board.get(pSq) === `${bySide}P`) return true;
  }
  for (const [df, dr] of KNIGHT_OFFSETS) {
    const nSq = coordsToSq(f + df, r + dr);
    if (nSq && board.get(nSq) === `${bySide}N`) return true;
  }
  for (const [df, dr] of KING_OFFSETS) {
    const kSq = coordsToSq(f + df, r + dr);
    if (kSq && board.get(kSq) === `${bySide}K`) return true;
  }
  for (const [df, dr] of BISHOP_DIRS) {
    for (let step = 1; step < 8; step += 1) {
      const next = coordsToSq(f + df * step, r + dr * step);
      if (!next) break;
      const occupant = board.get(next);
      if (occupant) {
        if (occupant === `${bySide}B` || occupant === `${bySide}Q`) return true;
        break;
      }
    }
  }
  for (const [df, dr] of ROOK_DIRS) {
    for (let step = 1; step < 8; step += 1) {
      const next = coordsToSq(f + df * step, r + dr * step);
      if (!next) break;
      const occupant = board.get(next);
      if (occupant) {
        if (occupant === `${bySide}R` || occupant === `${bySide}Q`) return true;
        break;
      }
    }
  }
  return false;
}

function findKingSquare(board: Map<string, string>, side: Side): string | null {
  const target = `${side}K`;
  for (const [sq, piece] of board) {
    if (piece === target) return sq;
  }
  return null;
}

export function applyBoardMove(board: Map<string, string>, from: string, to: string): Map<string, string> {
  const next = new Map(board);
  const piece = next.get(from);
  if (!piece) return next;
  next.delete(from);

  // Castling rook transfer
  if (piece === 'wK' && from === 'e1' && to === 'g1' && next.get('h1') === 'wR') {
    next.delete('h1');
    next.set('f1', 'wR');
  } else if (piece === 'wK' && from === 'e1' && to === 'c1' && next.get('a1') === 'wR') {
    next.delete('a1');
    next.set('d1', 'wR');
  } else if (piece === 'bK' && from === 'e8' && to === 'g8' && next.get('h8') === 'bR') {
    next.delete('h8');
    next.set('f8', 'bR');
  } else if (piece === 'bK' && from === 'e8' && to === 'c8' && next.get('a8') === 'bR') {
    next.delete('a8');
    next.set('d8', 'bR');
  }

  // Pawn promotion to Queen
  if (piece === 'wP' && to[1] === '8') {
    next.set(to, 'wQ');
  } else if (piece === 'bP' && to[1] === '1') {
    next.set(to, 'bQ');
  } else {
    next.set(to, piece);
  }
  return next;
}

export function getLegalTargets(board: Map<string, string>, from: string, side: Side): LegalTarget[] {
  const piece = board.get(from);
  if (!piece || piece[0] !== side) return [];

  const enemy: Side = side === 'w' ? 'b' : 'w';
  const type = piece[1];
  const [f, r] = sqToCoords(from);
  const candidates: LegalTarget[] = [];

  const pushIfValid = (to: string | null): boolean => {
    if (!to) return false;
    const occ = board.get(to);
    if (!occ) {
      candidates.push({ to, capture: false });
      return true;
    }
    if (occ[0] === enemy) {
      candidates.push({ to, capture: true });
    }
    return false;
  };

  if (type === 'P') {
    const dir = side === 'w' ? 1 : -1;
    const startRank = side === 'w' ? 1 : 6;
    const one = coordsToSq(f, r + dir);
    if (one && !board.has(one)) {
      candidates.push({ to: one, capture: false });
      const two = coordsToSq(f, r + dir * 2);
      if (r === startRank && two && !board.has(two)) {
        candidates.push({ to: two, capture: false });
      }
    }
    for (const df of [-1, 1]) {
      const cap = coordsToSq(f + df, r + dir);
      if (cap && board.get(cap)?.[0] === enemy) {
        candidates.push({ to: cap, capture: true });
      }
    }
  } else if (type === 'N') {
    for (const [df, dr] of KNIGHT_OFFSETS) {
      pushIfValid(coordsToSq(f + df, r + dr));
    }
  } else if (type === 'K') {
    for (const [df, dr] of KING_OFFSETS) {
      pushIfValid(coordsToSq(f + df, r + dr));
    }
    // Kingside castling when king & rook stand on home squares
    if (
      side === 'w' &&
      from === 'e1' &&
      board.get('h1') === 'wR' &&
      !board.has('f1') &&
      !board.has('g1') &&
      !isSquareAttacked(board, 'e1', 'b') &&
      !isSquareAttacked(board, 'f1', 'b') &&
      !isSquareAttacked(board, 'g1', 'b')
    ) {
      candidates.push({ to: 'g1', capture: false });
    }
    if (
      side === 'b' &&
      from === 'e8' &&
      board.get('h8') === 'bR' &&
      !board.has('f8') &&
      !board.has('g8') &&
      !isSquareAttacked(board, 'e8', 'w') &&
      !isSquareAttacked(board, 'f8', 'w') &&
      !isSquareAttacked(board, 'g8', 'w')
    ) {
      candidates.push({ to: 'g8', capture: false });
    }
  } else {
    const dirs = type === 'B' ? BISHOP_DIRS : type === 'R' ? ROOK_DIRS : [...BISHOP_DIRS, ...ROOK_DIRS];
    for (const [df, dr] of dirs) {
      for (let step = 1; step < 8; step += 1) {
        if (!pushIfValid(coordsToSq(f + df * step, r + dr * step))) break;
      }
    }
  }

  return candidates.filter(({ to }) => {
    const next = applyBoardMove(board, from, to);
    const kingSq = findKingSquare(next, side);
    return kingSq ? !isSquareAttacked(next, kingSq, enemy) : true;
  });
}

export function formatMoveSan(
  before: Map<string, string>,
  from: string,
  to: string,
  after: Map<string, string>,
  side: Side
): string {
  const piece = before.get(from);
  if (!piece) return `${from}${to}`;
  const enemy: Side = side === 'w' ? 'b' : 'w';
  const type = piece[1];
  const isCapture = before.has(to);

  let san = '';
  if (type === 'K' && from === 'e1' && to === 'g1') san = 'O-O';
  else if (type === 'K' && from === 'e8' && to === 'g8') san = 'O-O';
  else if (type === 'P') {
    const promo = to[1] === '8' || to[1] === '1' ? '=Q' : '';
    san = isCapture ? `${from[0]}x${to}${promo}` : `${to}${promo}`;
  } else {
    san = `${type}${isCapture ? 'x' : ''}${to}`;
  }

  const enemyKing = findKingSquare(after, enemy);
  if (enemyKing && isSquareAttacked(after, enemyKing, side)) {
    san += '+';
  }
  return san;
}

export function pickReplyMove(board: Map<string, string>, side: Side): { from: string; to: string } | null {
  let best: { from: string; to: string; score: number } | null = null;
  for (const [sq, piece] of board) {
    if (piece[0] !== side) continue;
    const targets = getLegalTargets(board, sq, side);
    for (const target of targets) {
      let score = 0;
      const captured = board.get(target.to);
      if (captured) score += (PIECE_VALUE[captured[1]] ?? 1) * 10;
      if (target.to === 'd4' || target.to === 'e4' || target.to === 'd5' || target.to === 'e5') {
        score += 4;
      }
      if (piece[1] === 'N' || piece[1] === 'B') score += 3;
      if (piece[1] === 'K' && target.to === 'g8') score += 6;
      const next = applyBoardMove(board, sq, target.to);
      const enemy: Side = side === 'w' ? 'b' : 'w';
      const enemyKing = findKingSquare(next, enemy);
      if (enemyKing && isSquareAttacked(next, enemyKing, side)) score += 2;
      if (!best || score > best.score) {
        best = { from: sq, to: target.to, score };
      }
    }
  }
  return best ? { from: best.from, to: best.to } : null;
}

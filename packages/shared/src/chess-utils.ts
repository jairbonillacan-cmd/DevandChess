import { Chess, type Square } from 'chess.js';

export function uciToSan(fen: string, uci: string): string | null {
  try {
    const chess = new Chess(fen);
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;
    const move = chess.move({ from, to, promotion });
    return move ? move.san : null;
  } catch {
    return null;
  }
}

export function uciListToSanList(fen: string, uciMoves: string[]): string[] {
  const result: string[] = [];
  try {
    const chess = new Chess(fen);
    for (const uci of uciMoves) {
      if (!uci || uci.length < 4) break;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length > 4 ? uci[4] : undefined;
      const move = chess.move({ from, to, promotion });
      if (!move) break;
      result.push(move.san);
    }
  } catch {
    // stop on invalid sequence
  }
  return result;
}

export function getLegalDestsMap(fen: string): Map<string, string[]> {
  const dests = new Map<string, string[]>();
  try {
    const chess = new Chess(fen);
    const moves = chess.moves({ verbose: true });
    for (const m of moves) {
      const list = dests.get(m.from) ?? [];
      list.push(m.to);
      dests.set(m.from, list);
    }
  } catch {
    // ignore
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

const PIECE_VALUES: Record<string, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const START_COUNTS: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };

export function computeMaterialBalance(fen: string): MaterialBalance {
  const chess = new Chess(fen);
  const counts: Record<'w' | 'b', Record<string, number>> = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
  };
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell) {
        counts[cell.color][cell.type] = (counts[cell.color][cell.type] ?? 0) + 1;
      }
    }
  }
  let whiteScore = 0;
  let blackScore = 0;
  const capturedByWhite: string[] = [];
  const capturedByBlack: string[] = [];

  for (const piece of ['q', 'r', 'b', 'n', 'p']) {
    whiteScore += counts.w[piece] * PIECE_VALUES[piece];
    blackScore += counts.b[piece] * PIECE_VALUES[piece];
    const missingBlack = Math.max(0, START_COUNTS[piece] - counts.b[piece]);
    const missingWhite = Math.max(0, START_COUNTS[piece] - counts.w[piece]);
    for (let i = 0; i < missingBlack; i++) capturedByWhite.push(piece);
    for (let i = 0; i < missingWhite; i++) capturedByBlack.push(piece);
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
  const chess = new Chess(fen);
  const hanging: HangingPieceInfo[] = [];
  const board = chess.board();
  for (const row of board) {
    for (const cell of row) {
      if (!cell || cell.type === 'k') continue;
      const sq = cell.square as Square;
      const enemy = cell.color === 'w' ? 'b' : 'w';
      const attackers = chess.attackers(sq, enemy).length;
      const defenders = chess.attackers(sq, cell.color).length;
      if (attackers > 0 && defenders === 0) {
        hanging.push({
          square: sq,
          piece: cell.type,
          color: cell.color,
          attackers,
          defenders,
        });
      }
    }
  }
  return hanging;
}

export function fenToEpd(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

export function countPiecesOnBoard(fen: string): number {
  const placement = fen.split(' ')[0] ?? '';
  let count = 0;
  for (const ch of placement) {
    if (/[pnbrqkPNBRQK]/.test(ch)) count++;
  }
  return count;
}

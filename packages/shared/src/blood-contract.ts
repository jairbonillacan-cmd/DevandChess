import { Chess, type Square } from 'chess.js';
import { formatSan, sanToSpanish, spanishToSan } from './notation.js';
import type { MoveClassification, NotationStyle } from './types.js';

export type BloodCommand = 'health' | 'notation' | 'inspect-fen' | 'metrics' | 'zobrist' | 'coach';

export type BloodErrorCode = 'INVALID_JSON' | 'UNKNOWN_CMD' | 'INVALID_ARGS' | 'INVALID_FEN' | 'INTERNAL';

export interface BloodHealthData {
  engine: string;
  version: string;
  bloodVersion: string;
  target: string;
  commands: BloodCommand[];
}

export interface BloodNotationRequest {
  direction: 'en_to_es' | 'es_to_en';
  moves?: string[];
  san?: string;
}

export interface BloodNotationData {
  direction: 'en_to_es' | 'es_to_en';
  moves: string[];
  text: string;
}

export interface BloodInspectFenRequest {
  fen: string;
}

export interface BloodKingSafety {
  square: string;
  castled: boolean;
  pawnShield: number;
  exposed: boolean;
}

export interface BloodHangingPiece {
  square: string;
  color: 'w' | 'b';
  piece: 'p' | 'n' | 'b' | 'r' | 'q';
  value: number;
  status: 'undefended' | 'underdefended';
  attackers: string[];
  defenders: string[];
}

export interface BloodInspectFenData {
  valid: boolean;
  sideToMove: 'w' | 'b';
  castling: { wK: boolean; wQ: boolean; bK: boolean; bQ: boolean };
  enPassant: string;
  halfmoveClock: number;
  fullmoveNumber: number;
  phase: 'opening' | 'middlegame' | 'endgame';
  pieceCount: number;
  material: { white: number; black: number; diff: number };
  inCheck: { white: boolean; black: boolean };
  kingSafety: { white: BloodKingSafety; black: BloodKingSafety };
  hangingPieces: BloodHangingPiece[];
  attackedSquares: { whiteCount: number; blackCount: number };
}

export interface BloodMetricsRequest {
  evalBeforeCp: number;
  evalAfterCp: number;
  mateBefore?: number | null;
  mateAfter?: number | null;
  color: 'w' | 'b';
  isBestMove?: boolean;
  isBook?: boolean;
  isSacrifice?: boolean;
}

export interface BloodMetricsData {
  winProbWhiteBefore: number;
  winProbWhiteAfter: number;
  winProbLoss: number;
  cpl: number;
  accuracy: number;
  classification: MoveClassification;
  isCritical: boolean;
}

export interface BloodZobristRequest {
  fen: string;
}

export interface BloodZobristData {
  hashHex: string;
  epd: string;
}

export interface BloodCoachRequest {
  fenBefore: string;
  fenAfter?: string;
  moveSan?: string;
  bestMoveSan?: string;
  evalBeforeCp?: number;
  evalAfterCp?: number;
  mateAfter?: number | null;
  color?: 'w' | 'b';
  classification?: MoveClassification;
  ply?: number;
  notation?: NotationStyle;
}

export type BloodCoachSeverity = 'info' | 'caution' | 'warning' | 'critical';

export interface BloodCoachData {
  severity: BloodCoachSeverity;
  headline: string;
  explanation: string;
  motifs: string[];
  actionTip: string;
  hangingAfter: string[];
}

export interface BloodEnvelopeOk<T> {
  ok: true;
  id?: string;
  cmd: BloodCommand;
  data: T;
}

export interface BloodEnvelopeErr {
  ok: false;
  id?: string;
  cmd?: string;
  error: {
    code: BloodErrorCode;
    message: string;
  };
}

export type BloodEnvelope<T> = BloodEnvelopeOk<T> | BloodEnvelopeErr;

// =============================================================================
// Bit-identical SplitMix64 Zobrist table (matches docs/ARCHITECTURE.md §4.3.5)
// =============================================================================

const U64_MASK = 0xffffffffffffffffn;
const ZOBRIST_SEED = 0xe5ca00e202600001n;

function buildZobristTable(): BigUint64Array {
  const keys = new BigUint64Array(781);
  let state = ZOBRIST_SEED;
  for (let i = 0; i < 781; i++) {
    state = (state + 0x9e3779b97f4a7c15n) & U64_MASK;
    let z = state;
    z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & U64_MASK;
    z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & U64_MASK;
    z = (z ^ (z >> 31n)) & U64_MASK;
    keys[i] = z;
  }
  return keys;
}

let cachedZobristTable: BigUint64Array | null = null;

function getZobristTable(): BigUint64Array {
  if (!cachedZobristTable) {
    cachedZobristTable = buildZobristTable();
  }
  return cachedZobristTable;
}

const ZOBRIST_PIECE_INDEX: Record<string, number> = {
  P: 0,
  N: 1,
  B: 2,
  R: 3,
  Q: 4,
  K: 5,
  p: 6,
  n: 7,
  b: 8,
  r: 9,
  q: 10,
  k: 11,
};

const PIECE_VALUES: Record<string, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const FILES = 'abcdefgh';

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function winProbWhiteFormula(cp: number): number {
  const c = clamp(cp, -2000, 2000);
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
}

export function tsBloodHealth(): BloodHealthData {
  return {
    engine: 'escaque-ts-fallback',
    version: '1.0.0',
    bloodVersion: 'ts-fallback',
    target: 'js-runtime',
    commands: ['health', 'notation', 'inspect-fen', 'metrics', 'zobrist', 'coach'],
  };
}

export function tsBloodNotation(req: BloodNotationRequest): BloodNotationData {
  const rawMoves =
    Array.isArray(req.moves) && req.moves.length > 0
      ? req.moves
      : typeof req.san === 'string' && req.san.trim().length > 0
        ? req.san.trim().split(/\s+/)
        : [];
  const fn = req.direction === 'es_to_en' ? spanishToSan : sanToSpanish;
  const moves = rawMoves.map((m) => fn(m));
  return {
    direction: req.direction,
    moves,
    text: moves.join(' '),
  };
}

export function tsBloodZobrist(req: BloodZobristRequest): BloodZobristData {
  const parts = req.fen.trim().split(/\s+/);
  if (parts.length < 4) {
    throw new Error('INVALID_FEN: FEN incompleto');
  }
  const [placement, sideToMove, castling, enPassant] = parts;
  if (sideToMove !== 'w' && sideToMove !== 'b') {
    throw new Error('INVALID_FEN: turno inválido');
  }

  const ranks = placement.split('/');
  if (ranks.length !== 8) {
    throw new Error('INVALID_FEN: debe tener 8 filas');
  }

  const keys = getZobristTable();
  let hash = 0n;
  let whiteKings = 0;
  let blackKings = 0;

  for (let rIdx = 0; rIdx < 8; rIdx++) {
    const rank = 7 - rIdx;
    let file = 0;
    for (const ch of ranks[rIdx]) {
      if (ch >= '1' && ch <= '8') {
        file += Number(ch);
      } else {
        const pieceIdx = ZOBRIST_PIECE_INDEX[ch];
        if (pieceIdx === undefined) {
          throw new Error(`INVALID_FEN: pieza inválida '${ch}'`);
        }
        if (ch === 'K') whiteKings++;
        if (ch === 'k') blackKings++;
        const sq = rank * 8 + file;
        hash ^= keys[pieceIdx * 64 + sq];
        file++;
      }
    }
    if (file !== 8) {
      throw new Error(`INVALID_FEN: fila ${rank + 1} no suma 8 casillas`);
    }
  }

  if (whiteKings !== 1 || blackKings !== 1) {
    throw new Error('INVALID_FEN: debe haber exactamente un rey blanco y uno negro');
  }

  if (sideToMove === 'b') {
    hash ^= keys[768];
  }
  if (castling.includes('K')) hash ^= keys[769];
  if (castling.includes('Q')) hash ^= keys[770];
  if (castling.includes('k')) hash ^= keys[771];
  if (castling.includes('q')) hash ^= keys[772];

  if (enPassant && enPassant !== '-') {
    const epFile = FILES.indexOf(enPassant[0]);
    if (epFile >= 0 && epFile < 8) {
      hash ^= keys[773 + epFile];
    }
  }

  return {
    hashHex: hash.toString(16).padStart(16, '0'),
    epd: `${placement} ${sideToMove} ${castling} ${enPassant}`,
  };
}

function squareToCoords(sq: string): { file: number; rank: number } {
  return {
    file: FILES.indexOf(sq[0]),
    rank: Number(sq[1]) - 1,
  };
}

function coordsToSquare(file: number, rank: number): string {
  return `${FILES[file]}${rank + 1}`;
}

export function tsBloodInspectFen(req: BloodInspectFenRequest): BloodInspectFenData {
  const parts = req.fen.trim().split(/\s+/);
  if (parts.length < 4) {
    throw new Error('INVALID_FEN: FEN incompleto');
  }
  // Validate structure via zobrist check first
  tsBloodZobrist({ fen: req.fen });

  const chess = new Chess(req.fen);
  const sideToMove = (parts[1] === 'b' ? 'b' : 'w') as 'w' | 'b';
  const castlingStr = parts[2] ?? '-';
  const enPassant = parts[3] ?? '-';
  const halfmoveClock = Number.parseInt(parts[4] ?? '0', 10) || 0;
  const fullmoveNumber = Number.parseInt(parts[5] ?? '1', 10) || 1;

  const board = chess.board();
  let pieceCount = 0;
  let whiteMaterial = 0;
  let blackMaterial = 0;
  let whiteNonPawn = 0;
  let blackNonPawn = 0;
  let queensCount = 0;
  let whiteKingSq = 'e1';
  let blackKingSq = 'e8';

  const pawnSet = new Set<string>();
  const pieceMap = new Map<string, { color: 'w' | 'b'; type: string }>();

  for (const row of board) {
    for (const cell of row) {
      if (!cell) continue;
      pieceCount++;
      pieceMap.set(cell.square, { color: cell.color, type: cell.type });
      const val = PIECE_VALUES[cell.type] ?? 0;
      if (cell.color === 'w') {
        whiteMaterial += val;
        if (cell.type !== 'p' && cell.type !== 'k') whiteNonPawn += val;
        if (cell.type === 'k') whiteKingSq = cell.square;
        if (cell.type === 'p') pawnSet.add(`w:${cell.square}`);
      } else {
        blackMaterial += val;
        if (cell.type !== 'p' && cell.type !== 'k') blackNonPawn += val;
        if (cell.type === 'k') blackKingSq = cell.square;
        if (cell.type === 'p') pawnSet.add(`b:${cell.square}`);
      }
      if (cell.type === 'q') queensCount++;
    }
  }

  const totalNonPawn = whiteNonPawn + blackNonPawn;
  let phase: 'opening' | 'middlegame' | 'endgame' = 'middlegame';
  if (totalNonPawn <= 24 || (queensCount === 0 && totalNonPawn <= 28)) {
    phase = 'endgame';
  } else if (fullmoveNumber <= 10 && pieceCount >= 28) {
    phase = 'opening';
  }

  const computeKingSafety = (color: 'w' | 'b', kingSq: string): BloodKingSafety => {
    const { file, rank } = squareToCoords(kingSq);
    const castled =
      color === 'w' ? ['g1', 'c1', 'h1', 'b1'].includes(kingSq) : ['g8', 'c8', 'h8', 'b8'].includes(kingSq);
    const shieldRank = color === 'w' ? rank + 1 : rank - 1;
    let pawnShield = 0;
    if (shieldRank >= 0 && shieldRank <= 7) {
      for (let df = -1; df <= 1; df++) {
        const f = file + df;
        if (f >= 0 && f <= 7) {
          if (pawnSet.has(`${color}:${coordsToSquare(f, shieldRank)}`)) {
            pawnShield++;
          }
        }
      }
    }
    const exposed =
      (!castled && fullmoveNumber >= 10 && phase !== 'endgame') ||
      (castled && pawnShield <= 1 && phase !== 'endgame');
    return { square: kingSq, castled, pawnShield, exposed };
  };

  const whiteInCheck = chess.attackers(whiteKingSq as Square, 'b').length > 0;
  const blackInCheck = chess.attackers(blackKingSq as Square, 'w').length > 0;

  let whiteAttackedCount = 0;
  let blackAttackedCount = 0;
  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      const sq = coordsToSquare(file, rank) as Square;
      if (chess.attackers(sq, 'w').length > 0) whiteAttackedCount++;
      if (chess.attackers(sq, 'b').length > 0) blackAttackedCount++;
    }
  }

  const hangingPieces: BloodHangingPiece[] = [];
  for (const [sq, piece] of pieceMap.entries()) {
    if (piece.type === 'k') continue;
    const enemy = piece.color === 'w' ? 'b' : 'w';
    const attackers = chess.attackers(sq as Square, enemy).map(String);
    if (attackers.length === 0) continue;
    const defenders = chess.attackers(sq as Square, piece.color).map(String);
    const pieceVal = PIECE_VALUES[piece.type] ?? 0;

    let minAttackerValue = 99;
    for (const aSq of attackers) {
      const attackerPiece = pieceMap.get(aSq);
      if (attackerPiece) {
        const v = attackerPiece.type === 'k' ? 10 : (PIECE_VALUES[attackerPiece.type] ?? 9);
        if (v < minAttackerValue) minAttackerValue = v;
      }
    }

    if (defenders.length === 0) {
      hangingPieces.push({
        square: sq,
        color: piece.color,
        piece: piece.type as BloodHangingPiece['piece'],
        value: pieceVal,
        status: 'undefended',
        attackers,
        defenders,
      });
    } else if (minAttackerValue < pieceVal) {
      hangingPieces.push({
        square: sq,
        color: piece.color,
        piece: piece.type as BloodHangingPiece['piece'],
        value: pieceVal,
        status: 'underdefended',
        attackers,
        defenders,
      });
    }
  }

  return {
    valid: true,
    sideToMove,
    castling: {
      wK: castlingStr.includes('K'),
      wQ: castlingStr.includes('Q'),
      bK: castlingStr.includes('k'),
      bQ: castlingStr.includes('q'),
    },
    enPassant,
    halfmoveClock,
    fullmoveNumber,
    phase,
    pieceCount,
    material: {
      white: whiteMaterial,
      black: blackMaterial,
      diff: whiteMaterial - blackMaterial,
    },
    inCheck: {
      white: whiteInCheck,
      black: blackInCheck,
    },
    kingSafety: {
      white: computeKingSafety('w', whiteKingSq),
      black: computeKingSafety('b', blackKingSq),
    },
    hangingPieces,
    attackedSquares: {
      whiteCount: whiteAttackedCount,
      blackCount: blackAttackedCount,
    },
  };
}

export function tsBloodMetrics(req: BloodMetricsRequest): BloodMetricsData {
  const before =
    req.mateBefore !== undefined && req.mateBefore !== null
      ? req.mateBefore > 0
        ? 10000
        : -10000
      : req.evalBeforeCp;
  const after =
    req.mateAfter !== undefined && req.mateAfter !== null
      ? req.mateAfter > 0
        ? 10000
        : -10000
      : req.evalAfterCp;

  const wpWhiteBefore = winProbWhiteFormula(before);
  const wpWhiteAfter = winProbWhiteFormula(after);

  const moverBefore = req.color === 'w' ? wpWhiteBefore : 100 - wpWhiteBefore;
  const moverAfter = req.color === 'w' ? wpWhiteAfter : 100 - wpWhiteAfter;
  const winProbLoss = Math.max(0, moverBefore - moverAfter);
  const cpl = Math.max(0, Math.round(req.color === 'w' ? before - after : after - before));
  const accuracy = clamp(103.1668 * Math.exp(-0.04354 * winProbLoss) - 3.1669, 0, 100);

  let classification: MoveClassification;
  if (req.isBook) {
    classification = 'book';
  } else if (req.isBestMove && req.isSacrifice && moverAfter >= 45) {
    classification = 'brilliant';
  } else if (req.isBestMove || (winProbLoss <= 0.5 && cpl <= 10)) {
    classification = 'best';
  } else if (winProbLoss <= 2.0) {
    classification = 'excellent';
  } else if (winProbLoss <= 5.0) {
    classification = 'good';
  } else if (winProbLoss <= 10.0) {
    classification = 'inaccuracy';
  } else if (winProbLoss <= 20.0) {
    classification = 'mistake';
  } else {
    classification = 'blunder';
  }

  return {
    winProbWhiteBefore: round2(wpWhiteBefore),
    winProbWhiteAfter: round2(wpWhiteAfter),
    winProbLoss: round2(winProbLoss),
    cpl,
    accuracy: round2(accuracy),
    classification,
    isCritical:
      classification === 'blunder' ||
      classification === 'mistake' ||
      classification === 'brilliant' ||
      winProbLoss >= 10,
  };
}

export function tsBloodCoach(req: BloodCoachRequest): BloodCoachData {
  const notation: NotationStyle = req.notation ?? 'es';
  const inspectBefore = tsBloodInspectFen({ fen: req.fenBefore });
  const inspectAfter = req.fenAfter ? tsBloodInspectFen({ fen: req.fenAfter }) : inspectBefore;

  const moverColor = req.color ?? inspectBefore.sideToMove;
  const moveLabel = req.moveSan ? formatSan(req.moveSan, notation) : 'la jugada';
  const bestLabel = req.bestMoveSan ? formatSan(req.bestMoveSan, notation) : null;

  const beforeCp = req.evalBeforeCp ?? 0;
  const afterCp = req.evalAfterCp ?? beforeCp;
  const cpDrop = Math.max(0, moverColor === 'w' ? beforeCp - afterCp : afterCp - beforeCp);
  const pawnsDrop = (cpDrop / 100).toFixed(2);

  const ownHangingAfter = inspectAfter.hangingPieces
    .filter((h) => h.color === moverColor)
    .map((h) => h.square);
  const ownKingAfter = moverColor === 'w' ? inspectAfter.kingSafety.white : inspectAfter.kingSafety.black;

  const motifs: string[] = [];
  if (req.mateAfter !== undefined && req.mateAfter !== null) {
    const enemyGivesMate =
      (moverColor === 'w' && req.mateAfter < 0) || (moverColor === 'b' && req.mateAfter > 0);
    if (enemyGivesMate) motifs.push('mate_allowed');
  }
  if (ownHangingAfter.length > 0) motifs.push('hanging_piece');
  if (cpDrop >= 180) motifs.push('material_loss');
  if (ownKingAfter.exposed) motifs.push('king_exposed');
  if (inspectAfter.phase === 'opening' && cpDrop >= 80) motifs.push('opening_development');
  if (inspectAfter.phase === 'endgame' && cpDrop >= 60) motifs.push('endgame_precision');
  if (cpDrop >= 100 && motifs.length === 0) motifs.push('tactical_missed');
  if (motifs.length === 0) motifs.push('solid_play');

  const cls = req.classification;
  let severity: BloodCoachSeverity = 'info';
  if (cls === 'blunder' || cpDrop >= 220 || motifs.includes('mate_allowed')) {
    severity = 'critical';
  } else if (cls === 'mistake' || cpDrop >= 110) {
    severity = 'warning';
  } else if (cls === 'inaccuracy' || cpDrop >= 55) {
    severity = 'caution';
  }

  let headline = 'Posición equilibrada y jugada sólida';
  let explanation = '';
  let actionTip =
    'Mantén la disciplina del método: antes de mover, revisa jaques, capturas y amenazas directas del rival.';

  if (motifs.includes('mate_allowed')) {
    headline = 'Alerta crítica: permites una red de jaque mate';
    explanation = `Después de ${moveLabel}, el rival dispone de mate forzado.${bestLabel ? ` Con ${bestLabel} evitabas el peligro inmediato y mantenías la partida viva.` : ''}`;
    actionTip =
      'Cuando tu rey esté bajo presión, calcula primero todos los jaques forzados del rival antes de jugar.';
  } else if (severity === 'critical') {
    headline =
      ownHangingAfter.length > 0
        ? 'Error grave: dejas material vulnerable'
        : 'Error grave: pérdida decisiva de evaluación';
    explanation = `Después de ${moveLabel} la evaluación cae ${pawnsDrop} peones${
      ownHangingAfter.length > 0 ? ` y quedan piezas expuestas en ${ownHangingAfter.join(', ')}` : ''
    }.${bestLabel ? ` Con ${bestLabel} conservabas el control y la seguridad táctica.` : ''}`;
    actionTip =
      'Antes de soltar la pieza, haz el escaneo en 3 pasos: ¿qué ataca la última jugada rival, qué pieza mía queda indefensa y qué jaques existen?';
  } else if (severity === 'warning') {
    headline = ownKingAfter.exposed
      ? 'Error: tu rey queda expuesto sin cobertura'
      : 'Error táctico o posicional importante';
    explanation = `Con ${moveLabel} cedes ${pawnsDrop} peones de ventaja.${
      ownHangingAfter.length > 0 ? ` Vigila la coordinación en ${ownHangingAfter.join(', ')}.` : ''
    }${bestLabel ? ` La alternativa ${bestLabel} ofrecía mucha mayor actividad y control.` : ''}`;
    actionTip =
      inspectAfter.phase === 'endgame'
        ? 'En finales cada tiempo cuenta: activa tu rey y calcula las casillas clave antes de avanzar peones.'
        : 'Compara al menos dos jugadas candidatas y verifica la mejor réplica defensiva del rival.';
  } else if (severity === 'caution') {
    headline = 'Imprecisión: había una continuación más exacta';
    explanation = `${moveLabel} cede cerca de ${pawnsDrop} peones.${bestLabel ? ` ${bestLabel} era más precisa para mantener la iniciativa.` : ''}`;
    actionTip =
      'Pregunta qué pieza tuya está menos activa y cómo mejorar su coordinación antes de definir la estructura.';
  } else {
    headline =
      cls === 'brilliant'
        ? 'Jugada brillante: iniciativa y cálculo preciso'
        : cls === 'best'
          ? 'Excelente elección: la jugada más fuerte'
          : 'Jugada sólida y coherente';
    explanation = req.moveSan
      ? `${moveLabel} mantiene una estructura sana en la fase de ${
          inspectAfter.phase === 'opening'
            ? 'apertura'
            : inspectAfter.phase === 'endgame'
              ? 'final'
              : 'medio juego'
        }.`
      : `Fase actual: ${
          inspectAfter.phase === 'opening'
            ? 'apertura'
            : inspectAfter.phase === 'endgame'
              ? 'final'
              : 'medio juego'
        }. Balance material: ${inspectAfter.material.diff >= 0 ? '+' : ''}${inspectAfter.material.diff}.${
          ownHangingAfter.length > 0
            ? ` Atención a piezas vulnerables en ${ownHangingAfter.join(', ')}.`
            : ' Sin piezas colgando de inmediato.'
        }`;
    actionTip =
      inspectAfter.phase === 'opening'
        ? 'Completa el desarrollo de piezas menores, asegura tu rey con el enroque y conecta las torres.'
        : inspectAfter.phase === 'endgame'
          ? 'Activa el rey hacia el centro y coloca las torres detrás de los peones pasados.'
          : 'Busca el objetivo más débil del rival y mantén todas tus piezas defendidas.';
  }

  return {
    severity,
    headline,
    explanation,
    motifs,
    actionTip,
    hangingAfter: ownHangingAfter,
  };
}

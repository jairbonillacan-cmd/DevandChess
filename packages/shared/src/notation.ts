import type { MoveClassification, NotationStyle } from './types.js';

const EN_TO_ES_PIECE: Record<string, string> = {
  K: 'R',
  Q: 'D',
  R: 'T',
  B: 'A',
  N: 'C',
};

const ES_TO_EN_PIECE: Record<string, string> = {
  R: 'K',
  D: 'Q',
  T: 'R',
  A: 'B',
  C: 'N',
};

/**
 * Convierte una jugada SAN en inglés (Nf3, Qxd5+, e8=Q#, O-O)
 * a notación algebraica oficial en español (Cf3, Dxd5+, e8=D#, O-O).
 */
export function sanToSpanish(san: string): string {
  if (!san) return san;
  if (san.startsWith('O-O') || san.startsWith('0-0')) return san;

  let out = san;
  const first = out[0];
  if (first && EN_TO_ES_PIECE[first]) {
    out = EN_TO_ES_PIECE[first] + out.slice(1);
  }
  out = out.replace(/=([QRBN])/g, (_, p: string) => `=${EN_TO_ES_PIECE[p] ?? p}`);
  return out;
}

/**
 * Convierte una jugada SAN en español (Cf3, Dxd5+, e8=D#)
 * a notación algebraica internacional en inglés (Nf3, Qxd5+, e8=Q#).
 */
export function spanishToSan(sanEs: string): string {
  if (!sanEs) return sanEs;
  if (sanEs.startsWith('O-O') || sanEs.startsWith('0-0')) return sanEs;

  let out = sanEs;
  const first = out[0];
  if (first && ES_TO_EN_PIECE[first]) {
    out = ES_TO_EN_PIECE[first] + out.slice(1);
  }
  out = out.replace(/=([DTAC])/g, (_, p: string) => `=${ES_TO_EN_PIECE[p] ?? p}`);
  return out;
}

export function formatSan(san: string, style: NotationStyle): string {
  return style === 'es' ? sanToSpanish(san) : san;
}

export const TACTIC_THEMES_ES: Record<string, { label: string; description: string }> = {
  fork: {
    label: 'Doble ataque (Horquilla)',
    description: 'Una sola pieza ataca dos o más objetivos a la vez.',
  },
  pin: {
    label: 'Clavada',
    description: 'Inmoviliza una pieza porque detrás hay otra de mayor valor o el rey.',
  },
  skewer: {
    label: 'Rayos X / Enfilada',
    description: 'Ataca una pieza valiosa que al moverse deja expuesta otra detrás.',
  },
  discoveredAttack: {
    label: 'Ataque descubierto',
    description: 'Al mover una pieza se abre la línea de ataque de otra pieza oculta.',
  },
  doubleCheck: {
    label: 'Jaque doble',
    description: 'Dos piezas dan jaque simultáneamente; el rey está obligado a moverse.',
  },
  deflection: {
    label: 'Desviación',
    description: 'Obliga a una pieza defensora a abandonar la casilla o tarea clave.',
  },
  attraction: {
    label: 'Atracción',
    description: 'Atrae al rey o a una pieza rival a una casilla desfavorable.',
  },
  clearance: {
    label: 'Despeje de línea o casilla',
    description: 'Libera una casilla, fila, columna o diagonal para otra pieza.',
  },
  interference: {
    label: 'Interferencia',
    description: 'Interpone una pieza para cortar la comunicación entre dos piezas rivales.',
  },
  overloading: {
    label: 'Sobrecarga',
    description: 'Explota una pieza defensora que tiene demasiadas tareas simultáneas.',
  },
  sacrifice: { label: 'Sacrificio', description: 'Entrega material para obtener ventaja decisiva o mate.' },
  trappedPiece: {
    label: 'Pieza atrapada',
    description: 'Encierra una pieza rival sin casillas seguras de escape.',
  },
  hangingPiece: {
    label: 'Pieza indefensa',
    description: 'Captura o explota una pieza rival sin suficiente protección.',
  },
  xRayAttack: { label: 'Ataque de rayos X', description: 'Ataca o defiende a través de una pieza rival.' },
  zugzwang: {
    label: 'Zugzwang',
    description: 'Cualquier jugada legal empeora la posición del bando al que le toca mover.',
  },
  zwischenzug: {
    label: 'Jugada intermedia (Zwischenzug)',
    description: 'Inserta una amenaza fuerte antes de completar la recaptura esperada.',
  },
  intermezzo: {
    label: 'Intermezzo táctico',
    description: 'Amenaza intermedia que cambia el resultado de una secuencia.',
  },
  quietMove: {
    label: 'Jugada tranquila',
    description: 'Movimiento sutil sin jaque ni captura que crea una amenaza imparable.',
  },
  capturingDefender: {
    label: 'Eliminación del defensor',
    description: 'Captura o desaloja la pieza que protege un objetivo clave.',
  },
  promotion: { label: 'Coronación', description: 'Lleva un peón hasta la octava fila para promocionar.' },
  underPromotion: { label: 'Subpromoción', description: 'Corona a Caballo, Torre o Alfil en lugar de Dama.' },
  advancedPawn: { label: 'Peón pasado avanzado', description: 'Usa la fuerza de un peón cerca de coronar.' },
  mate: { label: 'Jaque mate', description: 'Secuencia forzada de jaque mate.' },
  mateIn1: { label: 'Mate en 1', description: 'Jaque mate en una sola jugada.' },
  mateIn2: { label: 'Mate en 2', description: 'Jaque mate forzado en dos jugadas.' },
  mateIn3: { label: 'Mate en 3', description: 'Jaque mate forzado en tres jugadas.' },
  mateIn4: { label: 'Mate en 4', description: 'Jaque mate forzado en cuatro jugadas.' },
  backRankMate: {
    label: 'Mate del pasillo',
    description: 'Mate en la primera u octava fila aprovechando los peones propios.',
  },
  smotheredMate: {
    label: 'Mate de la coz',
    description: 'Mate de caballo contra un rey encerrado por sus propias piezas.',
  },
  arabianMate: { label: 'Mate árabe', description: 'Coordinación clásica de Torre y Caballo en la esquina.' },
  anastasiaMate: {
    label: 'Mate de Anastasia',
    description: 'Caballo quita casillas de escape y Torre da mate en columna h/a.',
  },
  bodenMate: { label: 'Mate de Boden', description: 'Dos alfiles cruzados dan mate a un rey enrocado.' },
  hookMate: { label: 'Mate de gancho', description: 'Torre apoyada por Caballo y peón.' },
  kingsideAttack: {
    label: 'Ataque al flanco de rey',
    description: 'Ofensiva directa contra el enroque corto.',
  },
  queensideAttack: { label: 'Ataque al flanco de dama', description: 'Presión táctica en el ala de dama.' },
  crushing: {
    label: 'Ventaja decisiva',
    description: 'Secuencia que gana material abrumador o posición ganada.',
  },
  advantage: { label: 'Ventaja clara', description: 'Consigue una ventaja material o posicional sólida.' },
  defensiveMove: {
    label: 'Jugada defensiva única',
    description: 'Encuentra el único recurso que salva la partida.',
  },
  equality: {
    label: 'Igualdad / Salvación',
    description: 'Neutraliza el ataque rival y alcanza equilibrio.',
  },
  endgame: { label: 'Final', description: 'Táctica o técnica precisa en la fase de finales.' },
  pawnEndgame: {
    label: 'Final de peones',
    description: 'Cálculo exacto en finales puros de reyes y peones.',
  },
  rookEndgame: { label: 'Final de torres', description: 'Técnica y táctica en finales de torres.' },
  bishopEndgame: { label: 'Final de alfiles', description: 'Recursos tácticos en finales de alfiles.' },
  knightEndgame: { label: 'Final de caballos', description: 'Cálculo preciso en finales de caballos.' },
  queenEndgame: {
    label: 'Final de damas',
    description: 'Jaques perpetuos, cambios y peones pasados con damas.',
  },
  middlegame: { label: 'Medio juego', description: 'Combinación táctica en pleno medio juego.' },
  opening: { label: 'Apertura', description: 'Trampa o castigo táctico en las primeras jugadas.' },
  short: { label: 'Corta (2 jugadas)', description: 'Combinación breve de alta frecuencia práctica.' },
  long: { label: 'Larga (3 jugadas)', description: 'Requiere calcular varias respuestas forzadas.' },
  veryLong: { label: 'Muy larga (4+ jugadas)', description: 'Cálculo profundo paso a paso.' },
  oneMove: { label: 'Una jugada', description: 'Golpe táctico inmediato.' },
  exposedKing: {
    label: 'Rey expuesto',
    description: 'Castiga un rey sin refugio en el centro o con enroque dañado.',
  },
  attackingF2F7: {
    label: 'Ataque a f2/f7',
    description: 'Explota el punto más vulnerable de la posición inicial.',
  },
  enPassant: { label: 'Captura al paso', description: 'Usa la regla de captura al paso en la táctica.' },
  castling: {
    label: 'Enroque táctico',
    description: 'Incluye el enroque como pieza clave de la combinación.',
  },
  master: {
    label: 'Partida de maestros',
    description: 'Posición extraída de partidas de jugadores titulados.',
  },
};

export function translateTheme(theme: string): string {
  return TACTIC_THEMES_ES[theme]?.label ?? theme;
}

const OPENING_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bSicilian Defense\b/g, 'Defensa Siciliana'],
  [/\bFrench Defense\b/g, 'Defensa Francesa'],
  [/\bCaro-Kann Defense\b/g, 'Defensa Caro-Kann'],
  [/\bItalian Game\b/g, 'Apertura Italiana'],
  [/\bRuy Lopez\b/g, 'Apertura Española (Ruy López)'],
  [/\bQueen's Gambit Declined\b/g, 'Gambito de Dama Declinado'],
  [/\bQueen's Gambit Accepted\b/g, 'Gambito de Dama Aceptado'],
  [/\bQueen's Gambit\b/g, 'Gambito de Dama'],
  [/\bQueen's Pawn Game\b/g, 'Apertura de Peón de Dama'],
  [/\bKing's Pawn Game\b/g, 'Apertura de Peón de Rey'],
  [/\bKing's Knight Opening\b/g, 'Apertura de Caballo de Rey'],
  [/\bCenter Game\b/g, 'Apertura del Centro'],
  [/\bDanish Gambit\b/g, 'Gambito Danés'],
  [/\bPonziani Opening\b/g, 'Apertura Ponziani'],
  [/\bDamiano Defense\b/g, 'Defensa Damiano'],
  [/\bLatvian Gambit\b/g, 'Gambito Letón'],
  [/\bElephant Gambit\b/g, 'Gambito Elefante'],
  [/\bVienna Gambit\b/g, 'Gambito Vienés'],
  [/\bKing's Indian Defense\b/g, 'Defensa India de Rey'],
  [/\bQueen's Indian Defense\b/g, 'Defensa India de Dama'],
  [/\bNimzo-Indian Defense\b/g, 'Defensa Nimzoindia'],
  [/\bGrünfeld Defense\b/g, 'Defensa Grünfeld'],
  [/\bSlav Defense\b/g, 'Defensa Eslava'],
  [/\bSemi-Slav Defense\b/g, 'Defensa Semieslava'],
  [/\bScandinavian Defense\b/g, 'Defensa Escandinava'],
  [/\bAlekhine Defense\b/g, 'Defensa Alekhine'],
  [/\bPirc Defense\b/g, 'Defensa Pirc'],
  [/\bModern Defense\b/g, 'Defensa Moderna'],
  [/\bDutch Defense\b/g, 'Defensa Holandesa'],
  [/\bPhilidor Defense\b/g, 'Defensa Philidor'],
  [/\bPetrov's Defense\b/g, 'Defensa Petrov (Rusa)'],
  [/\bRussian Game\b/g, 'Apertura Rusa (Petrov)'],
  [/\bScotch Game\b/g, 'Apertura Escocesa'],
  [/\bVienna Game\b/g, 'Apertura Vienesa'],
  [/\bEnglish Opening\b/g, 'Apertura Inglesa'],
  [/\bRéti Opening\b/g, 'Apertura Réti'],
  [/\bCatalan Opening\b/g, 'Apertura Catalana'],
  [/\bLondon System\b/g, 'Sistema Londres'],
  [/\bKing's Gambit\b/g, 'Gambito de Rey'],
  [/\bFour Knights Game\b/g, 'Apertura de los Cuatro Caballos'],
  [/\bThree Knights Opening\b/g, 'Apertura de los Tres Caballos'],
  [/\bTwo Knights Defense\b/g, 'Defensa de los Dos Caballos'],
  [/\bBishop's Opening\b/g, 'Apertura del Alfil'],
  [/\bBenoni Defense\b/g, 'Defensa Benoni'],
  [/\bBird Opening\b/g, 'Apertura Bird'],
  [/\bTrompowsky Attack\b/g, 'Ataque Trompowsky'],
  [/\bTorre Attack\b/g, 'Ataque Torre (Carlos Torre)'],
  [/\bMexican Defense\b/g, 'Defensa Mexicana (Dos Caballos Tango)'],
  [/\bVariation\b/g, 'Variante'],
  [/\bAttack\b/g, 'Ataque'],
  [/\bDefense\b/g, 'Defensa'],
  [/\bGambit\b/g, 'Gambito'],
  [/\bExchange\b/g, 'Cambio'],
  [/\bAdvance\b/g, 'Avance'],
  [/\bClassical\b/g, 'Clásica'],
  [/\bClosed\b/g, 'Cerrada'],
  [/\bOpen\b/g, 'Abierta'],
  [/\bDeclined\b/g, 'Declinado'],
  [/\bAccepted\b/g, 'Aceptado'],
  [/\bOpening\b/g, 'Apertura'],
  [/\bGame\b/g, 'Partida'],
];

export function translateOpeningName(name: string): string {
  let result = name;
  for (const [pattern, replacement] of OPENING_REPLACEMENTS) {
    result = result.replace(pattern, replacement);
  }
  return result;
}

export const MOVE_CLASS_META: Record<MoveClassification, { labelEs: string; symbol: string; color: string }> =
  {
    book: { labelEs: 'Teórica', symbol: 'BK', color: '#8B9BB4' },
    brilliant: { labelEs: 'Brillante', symbol: '!!', color: '#4A8DB7' },
    best: { labelEs: 'Mejor', symbol: '★', color: '#3B9A6E' },
    excellent: { labelEs: 'Excelente', symbol: '!', color: '#5AB38A' },
    good: { labelEs: 'Buena', symbol: '✓', color: '#78A86A' },
    inaccuracy: { labelEs: 'Imprecisión', symbol: '?!', color: '#C9953B' },
    mistake: { labelEs: 'Error', symbol: '?', color: '#D47B3E' },
    blunder: { labelEs: 'Error grave', symbol: '??', color: '#C9524C' },
  };

/**
 * Fórmula logística calibrada de Lichess: convierte centipeones a probabilidad de victoria (0..100).
 */
export function cpToWinProbability(cp: number): number {
  const clamped = Math.max(-2000, Math.min(2000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/**
 * Fórmula de precisión por jugada calibrada estilo Lichess (0..100).
 */
export function computeMoveAccuracy(winProbBefore: number, winProbAfter: number): number {
  const drop = Math.max(0, winProbBefore - winProbAfter);
  const raw = 103.1668 * Math.exp(-0.04354 * drop) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

export function classifyMove(
  winProbBefore: number,
  winProbAfter: number,
  isBestMove: boolean,
  isBook: boolean,
  isSacrifice = false
): MoveClassification {
  const drop = Math.max(0, winProbBefore - winProbAfter);
  if (isBook) return 'book';
  if (isBestMove && isSacrifice && winProbAfter >= 45) return 'brilliant';
  if (isBestMove || drop <= 0.5) return 'best';
  if (drop <= 2.0) return 'excellent';
  if (drop <= 5.0) return 'good';
  if (drop <= 10.0) return 'inaccuracy';
  if (drop <= 20.0) return 'mistake';
  return 'blunder';
}

export function formatEvalScore(scoreCp?: number, scoreMate?: number): string {
  if (scoreMate !== undefined && scoreMate !== null) {
    return `${scoreMate > 0 ? '+' : '-'}M${Math.abs(scoreMate)}`;
  }
  if (scoreCp === undefined || scoreCp === null) return '0.0';
  const pawns = scoreCp / 100;
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

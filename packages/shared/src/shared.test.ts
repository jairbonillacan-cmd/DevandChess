import { describe, expect, it } from 'vitest';
import {
  BOARD_THEMES,
  classifyMove,
  computeMaterialBalance,
  computeMoveAccuracy,
  cpToWinProbability,
  createInitialFsrsState,
  DEFAULT_BOARD_PREFERENCES,
  findHangingPieces,
  formatSan,
  normalizeBoardAnimMs,
  normalizeBoardCoords,
  normalizeBoardPreferences,
  normalizeBoardRadius,
  normalizeBoardTheme,
  normalizePieceSet,
  PIECE_SETS,
  resolveBoardTheme,
  reviewFsrsCard,
  sanToSpanish,
  spanishToSan,
  translateOpeningName,
  translateTheme,
  tsBloodCoach,
  tsBloodHealth,
  tsBloodInspectFen,
  tsBloodMetrics,
  tsBloodNotation,
  tsBloodZobrist,
  uciListToSanList,
} from './index.js';

describe('@escaque/shared', () => {
  it('convierte notación algebraica bidireccional Español <-> Internacional', () => {
    const pairs: Array<[string, string]> = [
      ['Nf3', 'Cf3'],
      ['Qxd5+', 'Dxd5+'],
      ['Bxf7#', 'Axf7#'],
      ['R1e8+', 'T1e8+'],
      ['Kxg2', 'Rxg2'],
      ['e8=Q+', 'e8=D+'],
      ['a1=N', 'a1=C'],
      ['O-O', 'O-O'],
      ['O-O-O', 'O-O-O'],
      ['exd5', 'exd5'],
      ['Nbd2', 'Cbd2'],
    ];

    for (const [en, es] of pairs) {
      expect(sanToSpanish(en)).toBe(es);
      expect(spanishToSan(es)).toBe(en);
      expect(formatSan(en, 'es')).toBe(es);
      expect(formatSan(en, 'en')).toBe(en);
    }
  });

  it('traduce aperturas ECO y motivos tácticos al español', () => {
    expect(translateOpeningName('Sicilian Defense: Classical Variation')).toContain('Defensa Siciliana');
    expect(translateOpeningName('Torre Attack')).toContain('Carlos Torre');
    expect(translateTheme('fork')).toContain('Doble ataque');
    expect(translateTheme('backRankMate')).toBe('Mate del pasillo');
  });

  it('calcula probabilidad de victoria, precisión y clasificación de jugadas', () => {
    expect(cpToWinProbability(0)).toBeCloseTo(50, 1);
    expect(cpToWinProbability(500)).toBeGreaterThan(80);
    expect(cpToWinProbability(-500)).toBeLessThan(20);
    expect(computeMoveAccuracy(55, 55)).toBeCloseTo(100, 2);
    expect(classifyMove(60, 60, true, false)).toBe('best');
    expect(classifyMove(60, 60, true, false, true)).toBe('brilliant');
    expect(classifyMove(60, 30, false, false)).toBe('blunder');
    expect(classifyMove(50, 48, false, true)).toBe('book');
  });

  it('programa intervalos crecientes con FSRS v6', () => {
    const t0 = new Date('2026-01-01T12:00:00Z');
    const init = createInitialFsrsState(t0);
    expect(init.reps).toBe(0);

    const afterGood = reviewFsrsCard(init, 3, t0);
    expect(afterGood.reps).toBe(1);
    expect(afterGood.stability).toBeGreaterThan(0);

    const tNext = new Date(afterGood.due);
    const afterEasy = reviewFsrsCard(afterGood, 4, tNext);
    expect(afterEasy.reps).toBe(2);
    expect(afterEasy.scheduledDays).toBeGreaterThanOrEqual(afterGood.scheduledDays);
  });

  it('detecta piezas indefensas y calcula balance material', () => {
    const fen = 'r1bqkbnr/pppp1ppp/8/4n3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 4';
    const hanging = findHangingPieces(fen);
    expect(hanging.some((h) => h.square === 'e5' && h.piece === 'n')).toBe(true);

    const mat = computeMaterialBalance(fen);
    expect(mat.diff).toBe(1);

    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(uciListToSanList(start, ['e2e4', 'e7e5', 'g1f3'])).toEqual(['e4', 'e5', 'Nf3']);
  });

  it('implementa los 6 comandos del contrato Blood en modo ts-fallback determinista', () => {
    const health = tsBloodHealth();
    expect(health.commands).toEqual(['health', 'notation', 'inspect-fen', 'metrics', 'zobrist', 'coach']);

    const notEs = tsBloodNotation({ direction: 'en_to_es', moves: ['Nf3', 'e8=Q#', 'O-O'] });
    expect(notEs.moves).toEqual(['Cf3', 'e8=D#', 'O-O']);
    expect(notEs.text).toBe('Cf3 e8=D# O-O');

    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const z1 = tsBloodZobrist({ fen: startFen });
    const z2 = tsBloodZobrist({ fen: startFen });
    expect(z1.hashHex).toMatch(/^[0-9a-f]{16}$/);
    expect(z1.hashHex).toBe(z2.hashHex);
    expect(z1.epd).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -');

    const zAfterE4 = tsBloodZobrist({
      fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1',
    });
    expect(zAfterE4.hashHex).not.toBe(z1.hashHex);

    const inspect = tsBloodInspectFen({
      fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2',
    });
    expect(inspect.valid).toBe(true);
    expect(inspect.phase).toBe('opening');
    expect(inspect.material).toEqual({ white: 39, black: 39, diff: 0 });
    expect(inspect.hangingPieces.some((h) => h.square === 'e5' && h.status === 'undefended')).toBe(true);

    const metrics = tsBloodMetrics({
      evalBeforeCp: 35,
      evalAfterCp: -190,
      color: 'w',
      isBestMove: false,
      isBook: false,
    });
    expect(metrics.cpl).toBe(225);
    expect(metrics.classification).toBe('blunder');
    expect(metrics.isCritical).toBe(true);

    const coach = tsBloodCoach({
      fenBefore: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 1 2',
      fenAfter: 'rnbqkbnr/pppp1ppp/8/4p2Q/4P3/5N2/PPPP1PPP/RNB1KB1R b KQkq - 2 2',
      moveSan: 'Qh5',
      bestMoveSan: 'Bc4',
      evalBeforeCp: 30,
      evalAfterCp: -280,
      color: 'w',
      classification: 'blunder',
      notation: 'es',
    });
    expect(coach.severity).toBe('critical');
    expect(coach.explanation).toContain('Dh5');
    expect(coach.explanation).toContain('Ac4');
  });

  it('valida preferencias de tablero/piezas y mapea temas heredados', () => {
    expect(PIECE_SETS).toHaveLength(7);
    expect(BOARD_THEMES).toHaveLength(10);
    expect(DEFAULT_BOARD_PREFERENCES).toEqual({
      pieceSet: 'cburnett',
      boardTheme: 'hielo',
      boardCoords: 'corners',
      boardAnimMs: 180,
      boardRadius: 'soft',
      showDestinations: true,
      showLastMove: true,
      soundEnabled: true,
    });

    // Legacy aliases map cleanly
    expect(resolveBoardTheme('slate')).toBe('pizarra');
    expect(resolveBoardTheme('walnut')).toBe('nogal');
    expect(resolveBoardTheme('emerald')).toBe('esmeralda');
    expect(resolveBoardTheme('olivo')).toBe('esmeralda');
    expect(resolveBoardTheme('HIELO')).toBe('hielo');
    expect(resolveBoardTheme('invalid-theme')).toBeNull();

    expect(normalizeBoardTheme('slate')).toBe('pizarra');
    expect(normalizeBoardTheme('unknown')).toBe('hielo');
    expect(normalizePieceSet('staunty')).toBe('staunty');
    expect(normalizePieceSet('nonexistent')).toBe('cburnett');
    expect(normalizeBoardCoords('outside')).toBe('outside');
    expect(normalizeBoardAnimMs('100')).toBe(100);
    expect(normalizeBoardAnimMs(999)).toBe(180);
    expect(normalizeBoardRadius('rounded')).toBe('rounded');

    const normalized = normalizeBoardPreferences({
      pieceSet: 'neo',
      boardTheme: 'walnut',
      boardCoords: 'hidden',
      boardAnimMs: 0,
      boardRadius: 'sharp',
      showDestinations: false,
      showLastMove: false,
      soundEnabled: false,
    });
    expect(normalized).toEqual({
      pieceSet: 'neo',
      boardTheme: 'nogal',
      boardCoords: 'hidden',
      boardAnimMs: 0,
      boardRadius: 'sharp',
      showDestinations: false,
      showLastMove: false,
      soundEnabled: false,
    });
  });
});

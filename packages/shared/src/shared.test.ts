import { describe, expect, it } from 'vitest';
import {
  APP_LANGUAGES,
  APP_STAGE,
  APP_VERSION,
  analyzePositionInsights,
  BOARD_THEMES,
  classifyMove,
  computeMaterialBalance,
  computeMoveAccuracy,
  cpToWinProbability,
  createInitialFsrsState,
  DEFAULT_BOARD_PREFERENCES,
  DEFAULT_LANGUAGE,
  findHangingPieces,
  formatSan,
  isBoardTheme,
  isLanguage,
  isPieceSet,
  makeNullMoveFen,
  normalizeBoardAnimMs,
  normalizeBoardCoords,
  normalizeBoardPreferences,
  normalizeBoardRadius,
  normalizeBoardTheme,
  normalizeLanguage,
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

  it('valida preferencias de tablero/piezas (20 sets, 28 temas, idioma en/es) y mapea temas heredados', () => {
    expect(APP_VERSION).toBe('0.1.0-alpha');
    expect(APP_STAGE).toBe('alpha');
    expect(APP_LANGUAGES).toEqual(['en', 'es']);
    expect(DEFAULT_LANGUAGE).toBe('en');

    expect(PIECE_SETS).toHaveLength(20);
    expect([...PIECE_SETS]).toEqual([
      'cburnett',
      'merida',
      'alpha',
      'staunty',
      'california',
      'maestro',
      'neo',
      'cardinal',
      'fresca',
      'tatiana',
      'governor',
      'dubrovny',
      'kosal',
      'companion',
      'inkbit',
      'pixel',
      'bauhaus',
      'riohacha',
      'spatial',
      'icpieces',
    ]);
    for (const set of PIECE_SETS) {
      expect(isPieceSet(set)).toBe(true);
      expect(normalizePieceSet(set.toUpperCase())).toBe(set);
    }

    expect(BOARD_THEMES).toHaveLength(28);
    expect([...BOARD_THEMES]).toEqual([
      'hielo',
      'piedra',
      'nogal',
      'esmeralda',
      'pizarra',
      'obsidiana',
      'marmol',
      'cobre',
      'bosque',
      'arena',
      'oliva',
      'cerezo',
      'indigo',
      'caoba',
      'grafito',
      'lino',
      'oceano',
      'terracota',
      'onebit',
      'grain',
      'pocket',
      'rosedither',
      'engraving',
      'risograph',
      'blueprint',
      'phosphor',
      'bauhaus',
      'tatami',
    ]);
    for (const theme of BOARD_THEMES) {
      expect(isBoardTheme(theme)).toBe(true);
      expect(resolveBoardTheme(theme.toUpperCase())).toBe(theme);
    }

    expect(DEFAULT_BOARD_PREFERENCES).toEqual({
      pieceSet: 'cburnett',
      boardTheme: 'hielo',
      boardCoords: 'corners',
      boardAnimMs: 180,
      boardRadius: 'soft',
      showDestinations: true,
      showLastMove: true,
      soundEnabled: true,
      language: 'en',
      customLightSquare: null,
      customDarkSquare: null,
      boardTexture: 'theme',
      boardFrame: 'subtle',
      highlightStyle: 'amber',
      whitePieceSet: null,
      blackPieceSet: null,
      pieceScale: 100,
      pieceShadow: 'theme',
      whitePieceTint: 'none',
      blackPieceTint: 'none',
      pieceOverrides: {},
    });

    // Legacy aliases map cleanly
    expect(resolveBoardTheme('slate')).toBe('pizarra');
    expect(resolveBoardTheme('walnut')).toBe('nogal');
    expect(resolveBoardTheme('emerald')).toBe('esmeralda');
    expect(resolveBoardTheme('olivo')).toBe('oliva');
    expect(resolveBoardTheme('HIELO')).toBe('hielo');
    expect(resolveBoardTheme('invalid-theme')).toBeNull();

    // Language validation & normalization
    expect(isLanguage('en')).toBe(true);
    expect(isLanguage('es')).toBe(true);
    expect(isLanguage('fr')).toBe(false);
    expect(isLanguage(123)).toBe(false);
    expect(normalizeLanguage('en')).toBe('en');
    expect(normalizeLanguage(' ES ')).toBe('es');
    expect(normalizeLanguage('fr')).toBe('en');
    expect(normalizeLanguage(null, 'es')).toBe('es');

    expect(normalizeBoardTheme('slate')).toBe('pizarra');
    expect(normalizeBoardTheme('olivo')).toBe('oliva');
    expect(normalizeBoardTheme('unknown')).toBe('hielo');
    expect(normalizePieceSet('dubrovny')).toBe('dubrovny');
    expect(normalizePieceSet('nonexistent')).toBe('cburnett');
    expect(normalizeBoardCoords('outside')).toBe('outside');
    expect(normalizeBoardAnimMs('100')).toBe(100);
    expect(normalizeBoardAnimMs(999)).toBe(180);
    expect(normalizeBoardRadius('rounded')).toBe('rounded');

    const normalized = normalizeBoardPreferences({
      pieceSet: 'cardinal',
      boardTheme: 'walnut',
      boardCoords: 'hidden',
      boardAnimMs: 0,
      boardRadius: 'sharp',
      showDestinations: false,
      showLastMove: false,
      soundEnabled: false,
      language: 'es',
      customLightSquare: '#F1EDE2',
      customDarkSquare: '#183e72',
      boardTexture: 'blueprint',
      boardFrame: 'ink',
      highlightStyle: 'emerald',
      whitePieceSet: 'bauhaus',
      blackPieceSet: 'inkbit',
      pieceScale: 106,
      pieceShadow: 'crisp',
      whitePieceTint: 'gold',
      blackPieceTint: 'navy',
      pieceOverrides: {
        wQ: { set: 'pixel', tint: 'rose', scale: 112 },
        bN: { set: 'riohacha', scale: 90 },
        invalid: { set: 'pixel' },
      },
    });
    expect(normalized).toEqual({
      pieceSet: 'cardinal',
      boardTheme: 'nogal',
      boardCoords: 'hidden',
      boardAnimMs: 0,
      boardRadius: 'sharp',
      showDestinations: false,
      showLastMove: false,
      soundEnabled: false,
      language: 'es',
      customLightSquare: '#f1ede2',
      customDarkSquare: '#183e72',
      boardTexture: 'blueprint',
      boardFrame: 'ink',
      highlightStyle: 'emerald',
      whitePieceSet: 'bauhaus',
      blackPieceSet: 'inkbit',
      pieceScale: 106,
      pieceShadow: 'crisp',
      whitePieceTint: 'gold',
      blackPieceTint: 'navy',
      pieceOverrides: {
        wQ: { set: 'pixel', tint: 'rose', scale: 112 },
        bN: { set: 'riohacha', scale: 90 },
      },
    });

    // Missing or invalid language falls back to 'en'
    expect(normalizeBoardPreferences({ pieceSet: 'fresca', language: 'de' }).language).toBe('en');
    expect(normalizeBoardPreferences({}).language).toBe('en');
    expect(
      normalizeBoardPreferences({ customLightSquare: 'not-a-hex', pieceScale: 999 }).customLightSquare
    ).toBeNull();
    expect(normalizeBoardPreferences({ pieceScale: 999 }).pieceScale).toBe(112);
  });

  it('computes null-move FEN for threat analysis and extracts tactical/positional insights', () => {
    const startFen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
    const nullFen = makeNullMoveFen(startFen);
    expect(nullFen).toBeTruthy();
    expect(nullFen?.split(' ')[1]).toBe('w');
    expect(nullFen?.split(' ')[3]).toBe('-');

    // Side-to-move in check cannot pass turn -> returns null
    expect(makeNullMoveFen('4k3/4Q3/4K3/8/8/8/8/8 b - - 0 1')).toBeNull();

    // Hanging knight on e5 + passed pawn on d6 + bishop pair for White + open file a
    const insights = analyzePositionInsights('4k3/8/3P4/4n3/4P3/5N2/8/2B1KB2 w - - 0 1');
    expect(insights.hangingSquares.some((h) => h.square === 'e5' && h.piece === 'n')).toBe(true);
    expect(insights.passedPawns.some((p) => p.square === 'd6' && p.color === 'w')).toBe(true);
    expect(insights.bishopPair.white).toBe(true);
    expect(insights.bishopPair.black).toBe(false);
    expect(insights.openFiles).toContain('a');
  });
});

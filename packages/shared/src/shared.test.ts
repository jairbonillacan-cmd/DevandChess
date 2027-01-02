import { Chess } from 'chess.js';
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
  computePhaseAccuracy,
  countPiecesInFen,
  countPiecesOnBoard,
  cpToWinProbability,
  createInitialFsrsState,
  DEFAULT_BOARD_PREFERENCES,
  DEFAULT_LANGUAGE,
  describeIntervalEs,
  fenToEpd,
  findHangingPieces,
  formatPgnCommentWithShapes,
  formatSan,
  type GameReviewReport,
  getLegalDestsMap,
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
  type PgnUserShape,
  PIECE_SETS,
  parsePgnShapes,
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
  uciToSan,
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
      soundPack: 'wood',
      voiceAnnouncer: true,
      soundVolume: 82,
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
      soundPack: 'marble',
      voiceAnnouncer: false,
      soundVolume: 64,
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
      soundPack: 'marble',
      voiceAnnouncer: false,
      soundVolume: 64,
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

  it('handles promotions, underpromotions, and Spanish promotion formatting accurately', () => {
    const promoFen = '3r2k1/4P3/8/8/8/8/1p6/R3K3 w - - 0 1';
    expect(uciToSan(promoFen, 'e7e8q')).toBe('e8=Q+');
    expect(uciToSan(promoFen, 'e7e8r')).toBe('e8=R+');
    expect(uciToSan(promoFen, 'e7e8b')).toBe('e8=B');
    expect(uciToSan(promoFen, 'e7e8n')).toBe('e8=N');
    expect(uciToSan(promoFen, 'e7d8q')).toBe('exd8=Q+');
    expect(uciToSan(promoFen, 'e7d8n')).toBe('exd8=N');
    // Missing or invalid promotion suffix must be rejected
    expect(uciToSan(promoFen, 'e7e8')).toBeNull();
    expect(uciToSan(promoFen, 'e7e8k')).toBeNull();
    expect(uciToSan(promoFen, 'e7e8Q')).toBeNull();

    // Capture underpromotion with check for Black
    const blackPromoFen = '6k1/8/8/8/8/8/1p6/R3K3 b - - 0 1';
    expect(uciToSan(blackPromoFen, 'b2a1q')).toBe('bxa1=Q+');
    expect(uciToSan(blackPromoFen, 'b2a1n')).toBe('bxa1=N');
    expect(uciToSan(blackPromoFen, 'b2b1q')).toBe('b1=Q+');

    // Promotion mate (a3 bishop guards f8; f7/g7/h7 pawns trap king on g8)
    const promoMateFen = '5rk1/4Pppp/8/8/8/B7/8/4K3 w - - 0 1';
    expect(uciToSan(promoMateFen, 'e7f8q')).toBe('exf8=Q#');
    expect(uciToSan(promoMateFen, 'e7f8r')).toBe('exf8=R#');

    // Spanish/English formatting for all promotion pieces (and non-promotion =K untouched)
    expect(formatSan('exf8=Q#', 'es')).toBe('exf8=D#');
    expect(formatSan('exf8=R#', 'es')).toBe('exf8=T#');
    expect(formatSan('e8=B', 'es')).toBe('e8=A');
    expect(formatSan('bxa1=N+', 'es')).toBe('bxa1=C+');
    expect(spanishToSan('exf8=D#')).toBe('exf8=Q#');
    expect(spanishToSan('exf8=T#')).toBe('exf8=R#');
    expect(spanishToSan('e8=A')).toBe('e8=B');
    expect(spanishToSan('bxa1=C+')).toBe('bxa1=N+');
    expect(sanToSpanish('e8=K')).toBe('e8=K');
    expect(spanishToSan('e8=R')).toBe('e8=R');

    // Promotion destination is deduplicated in getLegalDestsMap
    const dests = getLegalDestsMap(promoFen);
    expect(dests.get('e7')?.sort()).toEqual(['d8', 'e8']);
  });

  it('handles castling legality, check/mate castling, and castling rights revocation', () => {
    // Both sides can castle kingside and queenside
    const castleFen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    expect(uciToSan(castleFen, 'e1g1')).toBe('O-O');
    expect(uciToSan(castleFen, 'e1c1')).toBe('O-O-O');
    expect(uciListToSanList(castleFen, ['e1g1', 'e8c8'])).toEqual(['O-O', 'O-O-O']);
    expect(getLegalDestsMap(castleFen).get('e1')).toEqual(expect.arrayContaining(['g1', 'c1']));

    // Queenside castling is legal even when b1 is attacked (only e1, d1, c1 must be unattacked)
    const b1AttackedFen = '1r2k3/8/8/8/8/8/8/R3K2R w KQ - 0 1';
    expect(uciToSan(b1AttackedFen, 'e1c1')).toBe('O-O-O');
    expect(getLegalDestsMap(b1AttackedFen).get('e1')).toContain('c1');

    // Castling through check (f1 attacked by bishop on a6) is illegal
    const throughCheckFen = '4k3/8/b7/8/8/8/8/R3K2R w KQ - 0 1';
    expect(uciToSan(throughCheckFen, 'e1g1')).toBeNull();
    expect(uciToSan(throughCheckFen, 'e1c1')).toBe('O-O-O');
    expect(getLegalDestsMap(throughCheckFen).get('e1')).not.toContain('g1');

    // Castling out of check is illegal
    const inCheckFen = '4k3/8/8/8/8/8/4r3/R3K2R w KQ - 0 1';
    expect(uciToSan(inCheckFen, 'e1g1')).toBeNull();
    expect(uciToSan(inCheckFen, 'e1c1')).toBeNull();

    // Castling giving check
    const castleCheckFen = '5k2/8/8/8/8/8/8/4K2R w K - 0 1';
    expect(uciToSan(castleCheckFen, 'e1g1')).toBe('O-O+');

    // Castling rights lost after rook moves and returns
    expect(uciListToSanList(castleFen, ['h1g1', 'a8b8', 'g1h1', 'b8a8', 'e1g1'])).toEqual([
      'Rg1',
      'Rb8',
      'Rh1',
      'Ra8',
    ]);

    // Castling rights lost when rook on corner is captured
    const rookCaptureFen = 'r3k2r/8/8/8/8/8/1b6/R3K2R b KQkq - 0 1';
    expect(uciListToSanList(rookCaptureFen, ['b2a1', 'e1c1'])).toEqual(['Bxa1']);
  });

  it('handles en passant, horizontal-pin en passant, and en passant escaping check', () => {
    // Sequence creating and immediately playing en passant
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(uciListToSanList(startFen, ['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6'])).toEqual([
      'e4',
      'a6',
      'e5',
      'd5',
      'exd6',
    ]);

    // Horizontal pin: capturing en passant exposes White king on a5 to Black rook on h5
    const pinnedEpFen = '8/8/8/K2pP2r/8/8/8/7k w - d6 0 1';
    expect(uciToSan(pinnedEpFen, 'e5d6')).toBeNull();
    expect(getLegalDestsMap(pinnedEpFen).get('e5')).toEqual(['e6']);

    // En passant is the ONLY move escaping check (so White's double push is + not #)
    const epEscapeFen = '8/8/1ppp4/1pkp4/1pp1p3/1PP5/3P4/4K3 w - - 0 1';
    const chessOracle = new Chess(epEscapeFen);
    const expectedSan = chessOracle.move({ from: 'd2', to: 'd4' }).san;
    expect(expectedSan).toBe('d4+');
    expect(uciListToSanList(epEscapeFen, ['d2d4', 'e4d3'])).toEqual(['d4+', 'exd3']);
  });

  it('matches chess.js on disambiguation, pinned siblings, material balance, hanging pieces, and insights', () => {
    // Pinned knight on c6 cannot move to e7 -> Ne7 (not Nge7)
    const pinnedSiblingFen = 'r1bqkbnr/ppp2ppp/2n5/1B1pP3/4P3/8/PPPP2PP/RNBQK1NR b KQkq - 2 4';
    expect(uciToSan(pinnedSiblingFen, 'g8e7')).toBe('Ne7');

    // Three queens disambiguation (file + rank -> full square; with and without check)
    const threeQueensFen = '8/7k/8/Q7/8/8/8/Q3Q2K w - - 0 1';
    expect(uciToSan(threeQueensFen, 'a1e5')).toBe('Qa1e5');
    expect(uciToSan(threeQueensFen, 'a5e5')).toBe('Q5e5');
    expect(uciToSan(threeQueensFen, 'e1e5')).toBe('Qee5');
    expect(uciToSan('7k/8/8/Q7/8/8/8/Q3Q2K w - - 0 1', 'a1e5')).toBe('Qa1e5+');

    // Differential check against chess.js on a complex tactical position
    const complexFen = 'r2q1rk1/pb1nbppp/1p2pn2/2pp4/2PP4/2NBPN2/PP3PPP/R1BQ1RK1 w - - 0 9';
    const oracle = new Chess(complexFen);
    const pvUci = ['c4d5', 'e6d5', 'b2b3', 'f6e4', 'c1b2', 'f7f5', 'a1c1', 'a8c8'];
    const expectedSans = pvUci.map(
      (u) => oracle.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san
    );
    expect(uciListToSanList(complexFen, pvUci)).toEqual(expectedSans);

    // Legal destinations match chess.js unique (from -> to) set
    const oracle2 = new Chess(complexFen);
    const expectedDests = new Map<string, Set<string>>();
    for (const m of oracle2.moves({ verbose: true })) {
      const s = expectedDests.get(m.from) ?? new Set<string>();
      s.add(m.to);
      expectedDests.set(m.from, s);
    }
    const actualDests = getLegalDestsMap(complexFen);
    expect(actualDests.size).toBe(expectedDests.size);
    for (const [from, set] of expectedDests) {
      expect(actualDests.get(from)?.slice().sort()).toEqual([...set].sort());
    }

    // Insights: favorable capture (pawn attacks defended knight), contested square, half-open files, inCheck
    const insightsFen = '4k3/4r3/8/3p4/4N3/5P2/8/4K2R w - - 0 1';
    const ins = analyzePositionInsights(insightsFen);
    expect(ins.hangingSquares).toContainEqual({
      square: 'e4',
      color: 'w',
      piece: 'n',
      reason: 'favorable_capture',
    });
    expect(ins.halfOpenFiles.white).toContain('d');
    expect(ins.halfOpenFiles.black).toContain('f');
    expect(ins.inCheck).toBe(false);

    // Check detection in insights
    expect(analyzePositionInsights('4k3/8/8/8/8/8/8/4R1K1 b - - 0 1').inCheck).toBe(true);

    // Semi-Slav translation and EPD / piece counting helpers
    expect(translateOpeningName('Semi-Slav Defense: Meran Variation')).toBe(
      'Defensa Semieslava: Meran Variante'
    );
    expect(fenToEpd('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1')).toBe(
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3'
    );
    expect(fenToEpd('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -')).toBe(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -'
    );
    expect(countPiecesOnBoard('4k3/8/3P4/4n3/4P3/5N2/8/2B1KB2 w - - 0 1')).toBe(8);
  });

  it('rejects invalid FENs gracefully across utilities and handles 4-field EPDs', () => {
    const invalidFens = [
      '',
      'not-a-fen',
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR', // missing side to move
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR x KQkq - 0 1', // invalid turn
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQ1BNR w KQkq - 0 1', // missing white king
      'rnbqkbnr/pppppppp/8/8/8/4K3/PPPPPPPP/RNBQKBNR w KQkq - 0 1', // duplicate white king
      'P7/8/8/8/8/8/8/4k2K w - - 0 1', // pawn on rank 8
      '4k3/8/8/8/8/8/8/p6K w - - 0 1', // pawn on rank 1
      'rnbqkbnr/pp22pp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', // consecutive digits
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq e3 0 1', // illegal ep rank for white
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq e6 0 1', // illegal ep rank for black
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - -1 1', // negative halfmove
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 0', // zero fullmove
      ' rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', // leading space
    ];

    for (const badFen of invalidFens) {
      expect(uciToSan(badFen, 'e2e4')).toBeNull();
      expect(uciListToSanList(badFen, ['e2e4'])).toEqual([]);
      expect(getLegalDestsMap(badFen).size).toBe(0);
      expect(makeNullMoveFen(badFen)).toBeNull();
      expect(analyzePositionInsights(badFen)).toEqual({
        hangingSquares: [],
        contestedSquares: [],
        passedPawns: [],
        bishopPair: { white: false, black: false },
        openFiles: [],
        halfOpenFiles: { white: [], black: [] },
        materialDiff: 0,
        inCheck: false,
      });
      expect(() => computeMaterialBalance(badFen)).toThrow();
      expect(() => findHangingPieces(badFen)).toThrow();
    }

    // 4-field EPD is accepted just like chess.js
    const epd = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
    expect(uciToSan(epd, 'e2e4')).toBe('e4');
    expect(computeMaterialBalance(epd).diff).toBe(0);
    expect(analyzePositionInsights(epd).bishopPair).toEqual({ white: true, black: true });
    expect(makeNullMoveFen(epd)).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1');
  });

  it('handles FSRS review edge cases and Spanish interval descriptions cleanly', () => {
    // Invalid Date input to createInitialFsrsState falls back cleanly
    const fallbackInit = createInitialFsrsState(new Date('invalid-date'));
    expect(Number.isNaN(Date.parse(fallbackInit.due))).toBe(false);
    expect(fallbackInit.reps).toBe(0);

    // Full progression across Good -> Easy -> Again (lapse in Review state)
    const t0 = new Date('2026-01-01T12:00:00Z');
    const card0 = createInitialFsrsState(t0);
    const card1 = reviewFsrsCard(card0, 4, t0); // Easy -> Review state
    expect(card1.reps).toBe(1);
    expect(card1.scheduledDays).toBeGreaterThanOrEqual(1);

    const t1 = new Date(card1.due);
    const card2 = reviewFsrsCard(card1, 1, t1); // Again -> lapse
    expect(card2.reps).toBe(2);
    expect(card2.lapses).toBe(1);
    expect(Number.isFinite(card2.stability)).toBe(true);
    expect(Number.isFinite(card2.difficulty)).toBe(true);

    // Clock skew (review timestamp earlier than lastReview) must clamp elapsedDays to 0 and stay finite
    const skewedTime = new Date('2025-12-01T00:00:00Z');
    const skewed = reviewFsrsCard(card1, 3, skewedTime);
    expect(skewed.elapsedDays).toBe(0);
    expect(Number.isFinite(skewed.stability)).toBe(true);
    expect(Number.isFinite(skewed.difficulty)).toBe(true);
    expect(Number.isNaN(Date.parse(skewed.due))).toBe(false);

    // Corrupt record (invalid dates, zero stability in Review state, out-of-range state) recovers safely
    const recovered = reviewFsrsCard(
      {
        due: 'not-a-date',
        stability: 0,
        difficulty: Number.NaN,
        elapsedDays: -5,
        scheduledDays: -1,
        reps: 3,
        lapses: 0,
        state: 99,
        lastReview: 'corrupt',
      },
      3,
      t0
    );
    expect(Number.isNaN(Date.parse(recovered.due))).toBe(false);
    expect(recovered.stability).toBeGreaterThan(0);
    expect(recovered.difficulty).toBeGreaterThan(0);
    expect(recovered.elapsedDays).toBe(0);

    // Spanish interval descriptions across boundaries & non-finite inputs
    expect(describeIntervalEs(Number.NaN)).toBe('Hoy (en minutos)');
    expect(describeIntervalEs(Number.POSITIVE_INFINITY)).toBe('Hoy (en minutos)');
    expect(describeIntervalEs(-2)).toBe('Hoy (en minutos)');
    expect(describeIntervalEs(0)).toBe('Hoy (en minutos)');
    expect(describeIntervalEs(0.2)).toBe('Hoy (en minutos)');
    expect(describeIntervalEs(1)).toBe('1 día');
    expect(describeIntervalEs(14)).toBe('14 días');
    expect(describeIntervalEs(29)).toBe('29 días');
    expect(describeIntervalEs(30)).toBe('1 mes');
    expect(describeIntervalEs(90)).toBe('3 meses');
    expect(describeIntervalEs(365)).toBe('1 año');
    expect(describeIntervalEs(730)).toBe('2 años');
  });

  it('executes hot PV conversion, insights, and SAN formatting paths fast', () => {
    const fen = 'r2q1rk1/pb1nbppp/1p2pn2/2pp4/2PP4/2NBPN2/PP3PPP/R1BQ1RK1 w - - 0 9';
    const pv = ['c4d5', 'e6d5', 'b2b3', 'f6e4', 'c1b2', 'f7f5', 'a1c1', 'a8c8', 'd1e2', 'd7f6'];
    const sampleSans = ['Nf3', 'e4', 'Qxd5+', 'O-O', 'e8=Q#', 'R1e8+', 'exd5', 'Bxf7#'];

    const tStart = performance.now();
    for (let i = 0; i < 200; i++) {
      const sans = uciListToSanList(fen, pv);
      expect(sans.length).toBe(10);
      analyzePositionInsights(fen);
    }
    for (let i = 0; i < 5000; i++) {
      formatSan(sampleSans[i & 7], 'es');
    }
    const elapsedMs = performance.now() - tStart;
    // Generous ceiling to stay flake-free on busy CI while catching accidental O(N^2) regressions
    expect(elapsedMs).toBeLessThan(500);
  });

  it('normalizes FEN strings to 4-field EPD and counts pieces without Chess allocations', () => {
    expect(fenToEpd('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1')).toBe(
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3'
    );
    expect(fenToEpd('  rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR   w   KQkq   -   12  34  ')).toBe(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -'
    );
    expect(fenToEpd('4k3/8/8/8/8/8/4P3/4K3 w')).toBe('4k3/8/8/8/8/8/4P3/4K3 w - -');
    expect(fenToEpd('4k3/8/8/8/8/8/4P3/4K3 b KQ')).toBe('4k3/8/8/8/8/8/4P3/4K3 b KQ -');
    expect(fenToEpd('   ')).toBe('');

    expect(countPiecesInFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe(32);
    expect(countPiecesInFen('8/5k2/3p4/1p1Pp2p/pP2Pp1P/P4P1K/8/8 b - - 99 50')).toBe(14);
    expect(countPiecesInFen('4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1')).toBe(3);
    expect(countPiecesInFen('  4k3/4p3/4p3/8/8/4P3/4R3/4K3 w - - 0 1')).toBe(6);
    expect(countPiecesInFen('')).toBe(0);
    // Does not count side-to-move or castling flags (e.g. 'b', 'K', 'Q', 'k', 'q') as pieces
    expect(countPiecesInFen('4k3/8/8/8/8/8/8/4K3 b KQkq - 0 1')).toBe(2);
  });

  it('parses and formats Lichess/ChessBase PGN [%cal] and [%csl] shapes cleanly with round-trip fidelity', () => {
    const raw = 'Control del centro [%csl Ge4,Rf7] y ataque directo [%cal Ge2e4,Rd1h5,Bc1g5,Yf3g5]';
    const parsed = parsePgnShapes(raw);
    expect(parsed.text).toBe('Control del centro y ataque directo');
    expect(parsed.shapes).toEqual([
      { orig: 'e4', brush: 'green' },
      { orig: 'f7', brush: 'red' },
      { orig: 'e2', dest: 'e4', brush: 'green' },
      { orig: 'd1', dest: 'h5', brush: 'red' },
      { orig: 'c1', dest: 'g5', brush: 'blue' },
      { orig: 'f3', dest: 'g5', brush: 'yellow' },
    ]);

    // Round-trip formatting preserves text and all shapes
    const formatted = formatPgnCommentWithShapes(parsed.text, parsed.shapes);
    expect(formatted).toBe(
      'Control del centro y ataque directo [%csl Ge4,Rf7] [%cal Ge2e4,Rd1h5,Bc1g5,Yf3g5]'
    );
    expect(parsePgnShapes(formatted)).toEqual(parsed);

    // Empty shapes returns plain trimmed text and strips stale shape tags
    expect(formatPgnCommentWithShapes('  Buena jugada profiláctica  ', [])).toBe('Buena jugada profiláctica');
    expect(formatPgnCommentWithShapes('Idea clave [%cal Ge2e4] [%csl Rf7]', [])).toBe('Idea clave');
    expect(formatPgnCommentWithShapes('   ', [])).toBe('');

    // Shapes without comment text
    const shapesOnly: PgnUserShape[] = [
      { orig: 'd5', brush: 'blue' },
      { orig: 'g1', dest: 'f3', brush: 'green' },
    ];
    expect(formatPgnCommentWithShapes('', shapesOnly)).toBe('[%csl Bd5] [%cal Gg1f3]');
    expect(parsePgnShapes('[%csl Bd5] [%cal Gg1f3]')).toEqual({ text: '', shapes: shapesOnly });

    // Preserves non-shape PGN tags like [%clk ...] / [%eval ...], ignores invalid tokens, deduplicates
    const mixed = parsePgnShapes(
      '[%eval +1.4] [%cal Ge2e4,Ge2e4,Xz9z9,Ge4e4] [%csl Rf7,invalid] [%clk 0:03:10]'
    );
    expect(mixed.text).toBe('[%eval +1.4] [%clk 0:03:10]');
    expect(mixed.shapes).toEqual([
      { orig: 'e2', dest: 'e4', brush: 'green' },
      { orig: 'e4', brush: 'green' },
      { orig: 'f7', brush: 'red' },
    ]);

    // Degenerate arrow (orig === dest) formats as circle [%csl]
    expect(formatPgnCommentWithShapes('Foco', [{ orig: 'e4', dest: 'e4', brush: 'yellow' }])).toBe(
      'Foco [%csl Ye4]'
    );
  });

  it('computes per-phase accuracy for opening, middlegame, and endgame cleanly', () => {
    const makeMove = (
      ply: number,
      color: 'w' | 'b',
      accuracy: number,
      fenBefore: string
    ): GameReviewReport['moves'][number] => ({
      ply,
      moveNumber: Math.ceil(ply / 2),
      color,
      uci: 'e2e4',
      san: 'e4',
      fenBefore,
      fenAfter: fenBefore,
      evalBeforeCp: 20,
      evalAfterCp: 20,
      winProbBefore: 52,
      winProbAfter: 52,
      cpl: 0,
      accuracy,
      classification: 'best',
      isCritical: false,
    });

    const fullBoardFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'; // 32 pieces
    const middleBoardFen = 'r2q1rk1/ppp2ppp/2n1bn2/3p4/3P4/2NBPN2/PPP2PPP/R2Q1RK1 w - - 0 12'; // 26 pieces
    const endgame12Fen = '4k3/ppp2p2/8/8/8/8/PPP2P2/4K3 w - - 0 25'; // 10 pieces (<= 12)

    const moves: GameReviewReport['moves'] = [
      // Opening (ply <= 20)
      makeMove(1, 'w', 100, fullBoardFen),
      makeMove(2, 'b', 90, fullBoardFen),
      makeMove(19, 'w', 80, fullBoardFen),
      makeMove(20, 'b', 70, fullBoardFen),
      // Middlegame (ply 21..60 with > 12 pieces)
      makeMove(21, 'w', 95, middleBoardFen),
      makeMove(22, 'b', 60, middleBoardFen),
      makeMove(40, 'b', 80, middleBoardFen),
      // Endgame via <= 12 pieces at ply 45
      makeMove(45, 'w', 88, endgame12Fen),
      // Endgame via ply > 60 even with > 12 pieces
      makeMove(61, 'w', 72, middleBoardFen),
      makeMove(62, 'b', 92.4, middleBoardFen),
    ];

    expect(computePhaseAccuracy(moves, 'w')).toEqual({
      opening: 90,
      middlegame: 95,
      endgame: 80,
    });
    expect(computePhaseAccuracy(moves, 'b')).toEqual({
      opening: 80,
      middlegame: 70,
      endgame: 92.4,
    });

    // Short game (no middlegame or endgame moves) returns null for empty phases
    const shortMoves = [makeMove(1, 'w', 96.4, fullBoardFen), makeMove(2, 'b', 84.2, fullBoardFen)];
    expect(computePhaseAccuracy(shortMoves, 'w')).toEqual({
      opening: 96.4,
      middlegame: null,
      endgame: null,
    });
    expect(computePhaseAccuracy([], 'b')).toEqual({
      opening: null,
      middlegame: null,
      endgame: null,
    });
  });
});

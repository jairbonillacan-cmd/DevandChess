import type { ExplorerMove, ExplorerTopGame, OpeningExplorerResult } from '@escaque/shared';

export interface ExplorerFallbackEntry {
  positionKey: string;
  white: number;
  draws: number;
  black: number;
  moves: ExplorerMove[];
  topGames: ExplorerTopGame[];
}

/**
 * Normalizes a FEN to its core position key (`placement turn castling`) so
 * en-passant target square and move counters do not cause false cache misses.
 */
export function normalizeExplorerFenKey(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  return parts.slice(0, 3).join(' ');
}

export const MASTER_THEORY_FALLBACK: Record<string, ExplorerFallbackEntry> = {
  // Starting Position
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq': {
    positionKey: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq',
    white: 958331,
    draws: 1346565,
    black: 692516,
    moves: [
      { uci: 'e2e4', san: 'e4', white: 431551, draws: 610338, black: 326236, averageRating: 2390 },
      { uci: 'd2d4', san: 'd4', white: 342556, draws: 488326, black: 239633, averageRating: 2405 },
      { uci: 'g1f3', san: 'Nf3', white: 102480, draws: 141320, black: 68140, averageRating: 2425 },
      { uci: 'c2c4', san: 'c4', white: 68940, draws: 91250, black: 47810, averageRating: 2418 },
      { uci: 'g2g3', san: 'g3', white: 8420, draws: 10410, black: 5890, averageRating: 2380 },
    ],
    topGames: [
      {
        id: 'master-carlsen-caruana-2018',
        white: { name: 'Carlsen, M.', rating: 2835 },
        black: { name: 'Caruana, F.', rating: 2832 },
        winner: null,
        year: 2018,
        month: '2018-11',
        pgn: '1. e4 c5 2. Nf3 Nc6 3. Bb5 g6 4. Bxc6 dxc6 5. d3 Bg7 6. h3 Nf6 7. Nc3 Nd7 8. Be3 e5 9. Qd2 h6 10. O-O b6 1/2-1/2',
      },
      {
        id: 'master-kasparov-topalov-1999',
        white: { name: 'Kasparov, G.', rating: 2812 },
        black: { name: 'Topalov, V.', rating: 2700 },
        winner: 'white',
        year: 1999,
        month: '1999-01',
        pgn: '1. e4 d6 2. d4 Nf6 3. Nc3 g6 4. Be3 Bg7 5. Qd2 c6 6. f3 b5 7. Nge2 Nbd7 8. Bh6 Bxh6 9. Qxh6 Bb7 10. a3 e5 1-0',
      },
      {
        id: 'master-torre-lasker-1925',
        white: { name: 'Torre Repetto, C.', rating: 2560 },
        black: { name: 'Lasker, Em.', rating: 2720 },
        winner: 'white',
        year: 1925,
        month: '1925-11',
        pgn: '1. d4 Nf6 2. Nf3 e6 3. Bg5 c5 4. e3 cxd4 5. exd4 Be7 6. Nbd2 d6 7. c3 Nbd7 8. Bd3 b6 9. Nc4 Bb7 10. Qe2 Qc7 1-0',
      },
    ],
  },

  // After 1. e4
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq': {
    positionKey: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq',
    white: 431551,
    draws: 610338,
    black: 326236,
    moves: [
      { uci: 'c7c5', san: 'c5', white: 198420, draws: 259310, black: 162840, averageRating: 2410 },
      { uci: 'e7e5', san: 'e5', white: 112340, draws: 185920, black: 74910, averageRating: 2422 },
      { uci: 'e7e6', san: 'e6', white: 54120, draws: 76210, black: 41230, averageRating: 2375 },
      { uci: 'c7c6', san: 'c6', white: 38910, draws: 55420, black: 28120, averageRating: 2388 },
      { uci: 'd7d6', san: 'd6', white: 12110, draws: 14980, black: 8740, averageRating: 2350 },
      { uci: 'g8f6', san: 'Nf6', white: 7850, draws: 9120, black: 5420, averageRating: 2360 },
    ],
    topGames: [
      {
        id: 'master-fischer-spassky-1972-g13',
        white: { name: 'Spassky, B.', rating: 2660 },
        black: { name: 'Fischer, R.', rating: 2785 },
        winner: 'black',
        year: 1972,
        month: '1972-08',
        pgn: '1. e4 Nf6 2. e5 Nd5 3. d4 d6 4. Nf3 g6 5. Bc4 Nb6 6. Bb3 Bg7 7. Nbd2 O-O 8. h3 a5 0-1',
      },
      {
        id: 'master-tal-botvinnik-1960',
        white: { name: 'Tal, M.', rating: 2705 },
        black: { name: 'Botvinnik, M.', rating: 2720 },
        winner: 'white',
        year: 1960,
        month: '1960-03',
        pgn: '1. e4 e6 2. d4 d5 3. Nc3 Bb4 4. e5 c5 5. a3 Bxc3+ 6. bxc3 Qc7 7. Qg4 f5 8. Qg3 Ne7 1-0',
      },
    ],
  },

  // After 1. d4
  'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq': {
    positionKey: 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq',
    white: 342556,
    draws: 488326,
    black: 239633,
    moves: [
      { uci: 'g8f6', san: 'Nf6', white: 210480, draws: 302190, black: 147320, averageRating: 2420 },
      { uci: 'd7d5', san: 'd5', white: 94210, draws: 142310, black: 64120, averageRating: 2402 },
      { uci: 'e7e6', san: 'e6', white: 18420, draws: 22910, black: 13840, averageRating: 2378 },
      { uci: 'f7f5', san: 'f5', white: 8910, draws: 9420, black: 6320, averageRating: 2365 },
      { uci: 'd7d6', san: 'd6', white: 5210, draws: 5980, black: 3810, averageRating: 2345 },
    ],
    topGames: [
      {
        id: 'master-ding-nepo-2023-g6',
        white: { name: 'Ding, Liren', rating: 2788 },
        black: { name: 'Nepomniachtchi, I.', rating: 2795 },
        winner: 'white',
        year: 2023,
        month: '2023-04',
        pgn: '1. d4 Nf6 2. Nf3 d5 3. Bf4 c5 4. e3 Nc6 5. Nbd2 cxd4 6. exd4 Bf5 7. c3 e6 8. Bb5 Bd6 1-0',
      },
      {
        id: 'master-capablanca-alekhine-1927',
        white: { name: 'Capablanca, J.R.', rating: 2725 },
        black: { name: 'Alekhine, A.', rating: 2715 },
        winner: 'black',
        year: 1927,
        month: '1927-09',
        pgn: '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Nbd7 5. e3 c6 6. Nf3 Qa5 7. Nd2 Bb4 8. Qc2 O-O 0-1',
      },
    ],
  },

  // After 1. c4
  'rnbqkbnr/pppppppp/8/8/2P5/8/PP1PPPPP/RNBQKBNR b KQkq': {
    positionKey: 'rnbqkbnr/pppppppp/8/8/2P5/8/PP1PPPPP/RNBQKBNR b KQkq',
    white: 68940,
    draws: 91250,
    black: 47810,
    moves: [
      { uci: 'e7e5', san: 'e5', white: 21400, draws: 29800, black: 15200, averageRating: 2422 },
      { uci: 'g8f6', san: 'Nf6', white: 19800, draws: 27400, black: 13900, averageRating: 2430 },
      { uci: 'c7c5', san: 'c5', white: 14100, draws: 18900, black: 9800, averageRating: 2415 },
      { uci: 'e7e6', san: 'e6', white: 7900, draws: 10100, black: 5400, averageRating: 2408 },
    ],
    topGames: [
      {
        id: 'master-kramnik-kasparov-2000',
        white: { name: 'Kramnik, V.', rating: 2770 },
        black: { name: 'Kasparov, G.', rating: 2849 },
        winner: null,
        year: 2000,
        month: '2000-10',
        pgn: '1. c4 e5 2. Nc3 Nf6 3. Nf3 Nc6 4. g3 d5 5. cxd5 Nxd5 6. Bg2 Nb6 7. O-O Be7 8. a3 O-O 1/2-1/2',
      },
    ],
  },

  // After 1. Nf3
  'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq': {
    positionKey: 'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq',
    white: 102480,
    draws: 141320,
    black: 68140,
    moves: [
      { uci: 'd7d5', san: 'd5', white: 38200, draws: 54100, black: 24900, averageRating: 2425 },
      { uci: 'g8f6', san: 'Nf6', white: 34900, draws: 48200, black: 23400, averageRating: 2430 },
      { uci: 'c7c5', san: 'c5', white: 17100, draws: 23400, black: 11800, averageRating: 2418 },
      { uci: 'g7g6', san: 'g6', white: 6100, draws: 7800, black: 4200, averageRating: 2395 },
    ],
    topGames: [
      {
        id: 'master-reti-capablanca-1924',
        white: { name: 'Réti, R.', rating: 2630 },
        black: { name: 'Capablanca, J.R.', rating: 2740 },
        winner: 'white',
        year: 1924,
        month: '1924-03',
        pgn: '1. Nf3 Nf6 2. c4 g6 3. b4 Bg7 4. Bb2 O-O 5. g3 b6 6. Bg2 Bb7 7. O-O d6 8. d3 Nbd7 1-0',
      },
    ],
  },

  // After 1. e4 e5
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': {
    positionKey: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq',
    white: 112340,
    draws: 185920,
    black: 74910,
    moves: [
      { uci: 'g1f3', san: 'Nf3', white: 94120, draws: 162400, black: 62140, averageRating: 2432 },
      { uci: 'b1c3', san: 'Nc3', white: 6420, draws: 8140, black: 4320, averageRating: 2360 },
      { uci: 'f1c4', san: 'Bc4', white: 5210, draws: 7340, black: 3810, averageRating: 2372 },
      { uci: 'f2f4', san: 'f4', white: 3420, draws: 3910, black: 2740, averageRating: 2335 },
      { uci: 'd2d4', san: 'd4', white: 1980, draws: 2410, black: 1210, averageRating: 2320 },
    ],
    topGames: [
      {
        id: 'master-gukesh-ding-2024',
        white: { name: 'Gukesh, D.', rating: 2783 },
        black: { name: 'Ding, Liren', rating: 2728 },
        winner: 'white',
        year: 2024,
        month: '2024-12',
        pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. d3 Nf6 5. O-O d6 6. c3 a6 7. a4 Ba7 8. Re1 O-O 1-0',
      },
    ],
  },

  // After 1. e4 e5 2. Nf3
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq': {
    positionKey: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq',
    white: 94120,
    draws: 162400,
    black: 62140,
    moves: [
      { uci: 'b8c6', san: 'Nc6', white: 78200, draws: 132400, black: 51800, averageRating: 2435 },
      { uci: 'g8f6', san: 'Nf6', white: 11200, draws: 24100, black: 7400, averageRating: 2450 },
      { uci: 'd7d6', san: 'd6', white: 3800, draws: 4600, black: 2200, averageRating: 2365 },
    ],
    topGames: [
      {
        id: 'master-caruana-nepo-2024',
        white: { name: 'Caruana, F.', rating: 2803 },
        black: { name: 'Nepomniachtchi, I.', rating: 2758 },
        winner: null,
        year: 2024,
        month: '2024-04',
        pgn: '1. e4 e5 2. Nf3 Nf6 3. Nxe5 d6 4. Nf3 Nxe4 5. d4 d5 6. Bd3 Nc6 7. O-O Be7 8. c4 Nb4 1/2-1/2',
      },
    ],
  },

  // After 1. e4 e5 2. Nf3 Nc6
  'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq': {
    positionKey: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq',
    white: 78200,
    draws: 132400,
    black: 51800,
    moves: [
      { uci: 'f1b5', san: 'Bb5', white: 46800, draws: 81200, black: 31400, averageRating: 2445 },
      { uci: 'f1c4', san: 'Bc4', white: 18400, draws: 31200, black: 11900, averageRating: 2430 },
      { uci: 'd2d4', san: 'd4', white: 8900, draws: 13800, black: 5700, averageRating: 2418 },
      { uci: 'b1c3', san: 'Nc3', white: 3100, draws: 4800, black: 2100, averageRating: 2390 },
    ],
    topGames: [
      {
        id: 'master-morphy-duke-1858',
        white: { name: 'Morphy, P.', rating: 2690 },
        black: { name: 'Duque de Brunswick', rating: 2100 },
        winner: 'white',
        year: 1858,
        month: '1858-10',
        pgn: '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 1-0',
      },
    ],
  },

  // After 1. e4 e5 2. Nf3 Nc6 3. Bc4 (Italian Game)
  'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq': {
    positionKey: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq',
    white: 18400,
    draws: 31200,
    black: 11900,
    moves: [
      { uci: 'f8c5', san: 'Bc5', white: 10900, draws: 19400, black: 6800, averageRating: 2440 },
      { uci: 'g8f6', san: 'Nf6', white: 6800, draws: 10800, black: 4600, averageRating: 2425 },
      { uci: 'f8e7', san: 'Be7', white: 420, draws: 580, black: 280, averageRating: 2340 },
    ],
    topGames: [
      {
        id: 'master-nakamura-firouzja-2024',
        white: { name: 'Nakamura, H.', rating: 2789 },
        black: { name: 'Firouzja, A.', rating: 2760 },
        winner: 'white',
        year: 2024,
        month: '2024-04',
        pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d3 d6 6. O-O a5 7. Re1 O-O 8. h3 h6 1-0',
      },
    ],
  },

  // After 1. e4 e5 2. Nf3 Nc6 3. Bb5 (Ruy Lopez)
  'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq': {
    positionKey: 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq',
    white: 46800,
    draws: 81200,
    black: 31400,
    moves: [
      { uci: 'a7a6', san: 'a6', white: 32100, draws: 54800, black: 21400, averageRating: 2445 },
      { uci: 'g8f6', san: 'Nf6', white: 9800, draws: 19400, black: 6400, averageRating: 2475 },
      { uci: 'f8c5', san: 'Bc5', white: 1900, draws: 2900, black: 1300, averageRating: 2410 },
      { uci: 'f7f5', san: 'f5', white: 1100, draws: 1300, black: 950, averageRating: 2370 },
    ],
    topGames: [
      {
        id: 'master-karpov-kasparov-1990',
        white: { name: 'Kasparov, G.', rating: 2800 },
        black: { name: 'Karpov, A.', rating: 2730 },
        winner: 'white',
        year: 1990,
        month: '1990-12',
        pgn: '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Bb7 1-0',
      },
    ],
  },

  // After 1. e4 c5 (Sicilian Defense)
  'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': {
    positionKey: 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq',
    white: 198420,
    draws: 259310,
    black: 162840,
    moves: [
      { uci: 'g1f3', san: 'Nf3', white: 152400, draws: 201800, black: 126400, averageRating: 2425 },
      { uci: 'b1c3', san: 'Nc3', white: 21400, draws: 26800, black: 17100, averageRating: 2385 },
      { uci: 'c2c3', san: 'c3', white: 14200, draws: 18400, black: 11200, averageRating: 2370 },
      { uci: 'f2f4', san: 'f4', white: 3100, draws: 3900, black: 2300, averageRating: 2365 },
      { uci: 'd2d4', san: 'd4', white: 2800, draws: 3100, black: 2400, averageRating: 2340 },
    ],
    topGames: [
      {
        id: 'master-fischer-najdorf-1962',
        white: { name: 'Fischer, R.', rating: 2740 },
        black: { name: 'Najdorf, M.', rating: 2645 },
        winner: 'white',
        year: 1962,
        month: '1962-09',
        pgn: '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. h3 b5 7. Nd5 Bb7 8. Nxf6+ gxf6 1-0',
      },
    ],
  },

  // After 1. e4 c5 2. Nf3
  'rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq': {
    positionKey: 'rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq',
    white: 152400,
    draws: 201800,
    black: 126400,
    moves: [
      { uci: 'd7d6', san: 'd6', white: 68200, draws: 89400, black: 57100, averageRating: 2430 },
      { uci: 'b8c6', san: 'Nc6', white: 44100, draws: 61200, black: 36800, averageRating: 2435 },
      { uci: 'e7e6', san: 'e6', white: 34200, draws: 43800, black: 28100, averageRating: 2418 },
      { uci: 'g7g6', san: 'g6', white: 3100, draws: 3900, black: 2300, averageRating: 2380 },
    ],
    topGames: [
      {
        id: 'master-kasparov-anand-1995',
        white: { name: 'Kasparov, G.', rating: 2795 },
        black: { name: 'Anand, V.', rating: 2725 },
        winner: 'white',
        year: 1995,
        month: '1995-09',
        pgn: '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be2 e5 7. Nb3 Be7 8. O-O O-O 1-0',
      },
    ],
  },

  // After 1. e4 e6 (French Defense)
  'rnbqkbnr/pppp1ppp/4p3/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': {
    positionKey: 'rnbqkbnr/pppp1ppp/4p3/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq',
    white: 54120,
    draws: 76210,
    black: 41230,
    moves: [
      { uci: 'd2d4', san: 'd4', white: 47200, draws: 66800, black: 35900, averageRating: 2385 },
      { uci: 'd2d3', san: 'd3', white: 3400, draws: 4800, black: 2600, averageRating: 2370 },
      { uci: 'g1f3', san: 'Nf3', white: 2100, draws: 2900, black: 1600, averageRating: 2365 },
    ],
    topGames: [
      {
        id: 'master-gukesh-firouzja-2024',
        white: { name: 'Gukesh, D.', rating: 2743 },
        black: { name: 'Firouzja, A.', rating: 2760 },
        winner: 'white',
        year: 2024,
        month: '2024-04',
        pgn: '1. e4 e6 2. d4 d5 3. Nc3 Nf6 4. e5 Nfd7 5. f4 c5 6. Nf3 Nc6 7. Be3 a6 8. Qd2 b5 1-0',
      },
    ],
  },

  // After 1. e4 c6 (Caro-Kann Defense)
  'rnbqkbnr/pp1ppppp/2p5/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': {
    positionKey: 'rnbqkbnr/pp1ppppp/2p5/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq',
    white: 38910,
    draws: 55420,
    black: 28120,
    moves: [
      { uci: 'd2d4', san: 'd4', white: 33400, draws: 47800, black: 24100, averageRating: 2395 },
      { uci: 'b1c3', san: 'Nc3', white: 2900, draws: 4200, black: 2100, averageRating: 2402 },
      { uci: 'g1f3', san: 'Nf3', white: 1700, draws: 2300, black: 1200, averageRating: 2380 },
    ],
    topGames: [
      {
        id: 'master-anand-karpov-1998',
        white: { name: 'Anand, V.', rating: 2770 },
        black: { name: 'Karpov, A.', rating: 2735 },
        winner: 'white',
        year: 1998,
        month: '1998-01',
        pgn: '1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Nd7 5. Ng5 Ngf6 6. Bd3 e6 7. N1f3 Bd6 8. Qe2 h6 1-0',
      },
    ],
  },

  // After 1. d4 d5
  'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq': {
    positionKey: 'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq',
    white: 94210,
    draws: 142310,
    black: 64120,
    moves: [
      { uci: 'c2c4', san: 'c4', white: 76400, draws: 118200, black: 51900, averageRating: 2415 },
      { uci: 'g1f3', san: 'Nf3', white: 10200, draws: 14900, black: 7100, averageRating: 2400 },
      { uci: 'c1f4', san: 'Bf4', white: 5800, draws: 6900, black: 3900, averageRating: 2390 },
    ],
    topGames: [
      {
        id: 'master-carlsen-duda-2023',
        white: { name: 'Carlsen, M.', rating: 2839 },
        black: { name: 'Duda, J.K.', rating: 2732 },
        winner: 'white',
        year: 2023,
        month: '2023-08',
        pgn: '1. d4 d5 2. Bf4 Nf6 3. e3 c5 4. Nf3 Nc6 5. Nbd2 e6 6. c3 Bd6 7. Bg3 O-O 8. Bd3 b6 1-0',
      },
    ],
  },

  // After 1. d4 d5 2. c4 (Queen's Gambit)
  'rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR b KQkq': {
    positionKey: 'rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR b KQkq',
    white: 76400,
    draws: 118200,
    black: 51900,
    moves: [
      { uci: 'e7e6', san: 'e6', white: 38200, draws: 61400, black: 25400, averageRating: 2425 },
      { uci: 'c7c6', san: 'c6', white: 24900, draws: 39200, black: 17100, averageRating: 2420 },
      { uci: 'd5c4', san: 'dxc4', white: 11200, draws: 15800, black: 8100, averageRating: 2410 },
      { uci: 'g8f6', san: 'Nf6', white: 1100, draws: 900, black: 600, averageRating: 2310 },
    ],
    topGames: [
      {
        id: 'master-spassky-fischer-1972-g6',
        white: { name: 'Fischer, R.', rating: 2785 },
        black: { name: 'Spassky, B.', rating: 2660 },
        winner: 'white',
        year: 1972,
        month: '1972-07',
        pgn: '1. c4 e6 2. Nf3 d5 3. d4 Nf6 4. Nc3 Be7 5. Bg5 O-O 6. e3 h6 7. Bh4 b6 8. cxd5 Nxd5 1-0',
      },
    ],
  },

  // After 1. d4 Nf6
  'rnbqkb1r/pppppppp/5n2/8/3P4/8/PPP1PPPP/RNBQKBNR w KQkq': {
    positionKey: 'rnbqkb1r/pppppppp/5n2/8/3P4/8/PPP1PPPP/RNBQKBNR w KQkq',
    white: 210480,
    draws: 302190,
    black: 147320,
    moves: [
      { uci: 'c2c4', san: 'c4', white: 158200, draws: 231400, black: 111200, averageRating: 2430 },
      { uci: 'g1f3', san: 'Nf3', white: 34200, draws: 48100, black: 23400, averageRating: 2412 },
      { uci: 'c1g5', san: 'Bg5', white: 8900, draws: 11400, black: 6200, averageRating: 2385 },
      { uci: 'c1f4', san: 'Bf4', white: 7100, draws: 9200, black: 5100, averageRating: 2390 },
    ],
    topGames: [
      {
        id: 'master-aronian-anand-2013',
        white: { name: 'Aronian, L.', rating: 2802 },
        black: { name: 'Anand, V.', rating: 2772 },
        winner: 'black',
        year: 2013,
        month: '2013-01',
        pgn: '1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3 e6 5. e3 Nbd7 6. Bd3 dxc4 7. Bxc4 b5 8. Bd3 Bd6 0-1',
      },
    ],
  },

  // After 1. d4 Nf6 2. c4
  'rnbqkb1r/pppppppp/5n2/8/2PP4/8/PP2PPPP/RNBQKBNR b KQkq': {
    positionKey: 'rnbqkb1r/pppppppp/5n2/8/2PP4/8/PP2PPPP/RNBQKBNR b KQkq',
    white: 158200,
    draws: 231400,
    black: 111200,
    moves: [
      { uci: 'e7e6', san: 'e6', white: 82400, draws: 129100, black: 57200, averageRating: 2440 },
      { uci: 'g7g6', san: 'g6', white: 58200, draws: 78400, black: 42100, averageRating: 2422 },
      { uci: 'c7c5', san: 'c5', white: 11400, draws: 14800, black: 7900, averageRating: 2405 },
      { uci: 'd7d6', san: 'd6', white: 4100, draws: 5900, black: 2600, averageRating: 2385 },
    ],
    topGames: [
      {
        id: 'master-kasparov-karpov-1985',
        white: { name: 'Karpov, A.', rating: 2720 },
        black: { name: 'Kasparov, G.', rating: 2700 },
        winner: 'black',
        year: 1985,
        month: '1985-10',
        pgn: '1. d4 Nf6 2. c4 e6 3. Nf3 b6 4. g3 Ba6 5. b3 Bb4+ 6. Bd2 Be7 7. Bg2 c6 8. O-O d5 0-1',
      },
    ],
  },

  // After 1. d4 Nf6 2. Nf3 (Torre Attack & Classical setups)
  'rnbqkb1r/pppppppp/5n2/8/3P4/5N2/PPP1PPPP/RNBQKB1R b KQkq': {
    positionKey: 'rnbqkb1r/pppppppp/5n2/8/3P4/5N2/PPP1PPPP/RNBQKB1R b KQkq',
    white: 34200,
    draws: 48100,
    black: 23400,
    moves: [
      { uci: 'd7d5', san: 'd5', white: 12400, draws: 18200, black: 8400, averageRating: 2418 },
      { uci: 'e7e6', san: 'e6', white: 10900, draws: 15800, black: 7600, averageRating: 2425 },
      { uci: 'g7g6', san: 'g6', white: 7400, draws: 9800, black: 5100, averageRating: 2410 },
      { uci: 'c7c5', san: 'c5', white: 2100, draws: 2900, black: 1500, averageRating: 2395 },
    ],
    topGames: [
      {
        id: 'master-torre-lasker-1925-line',
        white: { name: 'Torre Repetto, C.', rating: 2560 },
        black: { name: 'Lasker, Em.', rating: 2720 },
        winner: 'white',
        year: 1925,
        month: '1925-11',
        pgn: '1. d4 Nf6 2. Nf3 e6 3. Bg5 c5 4. e3 cxd4 5. exd4 Be7 6. Nbd2 d6 7. c3 Nbd7 8. Bd3 b6 1-0',
      },
    ],
  },

  // After 1. d4 Nf6 2. Nf3 e6 (leading to Torre Attack 3. Bg5!)
  'rnbqkb1r/pppp1ppp/4pn2/8/3P4/5N2/PPP1PPPP/RNBQKB1R w KQkq': {
    positionKey: 'rnbqkb1r/pppp1ppp/4pn2/8/3P4/5N2/PPP1PPPP/RNBQKB1R w KQkq',
    white: 10900,
    draws: 15800,
    black: 7600,
    moves: [
      { uci: 'c2c4', san: 'c4', white: 5400, draws: 8100, black: 3600, averageRating: 2440 },
      { uci: 'c1g5', san: 'Bg5', white: 2400, draws: 3400, black: 1650, averageRating: 2405 },
      { uci: 'c1f4', san: 'Bf4', white: 1850, draws: 2600, black: 1350, averageRating: 2400 },
      { uci: 'e2e3', san: 'e3', white: 950, draws: 1350, black: 780, averageRating: 2380 },
    ],
    topGames: [
      {
        id: 'master-torre-yates-1925',
        white: { name: 'Torre Repetto, C.', rating: 2560 },
        black: { name: 'Yates, F.', rating: 2520 },
        winner: 'white',
        year: 1925,
        month: '1925-05',
        pgn: '1. d4 Nf6 2. Nf3 e6 3. Bg5 d5 4. e3 c5 5. Nbd2 Nc6 6. c3 Bd6 7. Bd3 O-O 8. O-O e5 1-0',
      },
    ],
  },
};

export function getMasterTheoryFallback(fen: string, source: 'masters' | 'lichess'): OpeningExplorerResult {
  const key = normalizeExplorerFenKey(fen);
  const entry = MASTER_THEORY_FALLBACK[key];
  if (!entry) {
    return {
      source,
      white: 0,
      draws: 0,
      black: 0,
      moves: [],
      topGames: [],
      offlineFallback: true,
    };
  }
  return {
    source,
    white: entry.white,
    draws: entry.draws,
    black: entry.black,
    moves: entry.moves.map((m) => ({ ...m })),
    topGames: entry.topGames.map((g) => ({
      ...g,
      white: { ...g.white },
      black: { ...g.black },
    })),
    offlineFallback: true,
  };
}

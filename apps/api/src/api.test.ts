import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  BOARD_THEMES,
  type EngineEvaluation,
  type EngineWsServerMsg,
  PIECE_SETS,
  tsBloodZobrist,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createEscaqueApp, shutdownEscaqueServices } from './app.js';
import { duckdb } from './db/duckdb.js';
import { CLASSIC_GAMES, CLASSIC_GAMES_EN } from './db/seeds/classics.js';
import { CURRICULUM_LESSONS, DIAGNOSTIC_QUESTIONS } from './db/seeds/curriculum.js';
import { ENDGAME_LESSONS, ENDGAME_LESSONS_EN } from './db/seeds/endgames.js';
import { MASTER_THEORY_FALLBACK } from './db/seeds/explorer-fallback.js';
import { INITIAL_REPERTOIRES, REPERTOIRES_EN } from './db/seeds/repertoires.js';
import { closeDb, getDb, setDbPath } from './db/sqlite.js';
import { WEB_DIST_DIR } from './paths.js';
import { clearBroadcastCache } from './routes/broadcasts.js';
import { clearTablebaseCache } from './routes/endgames.js';
import { clearExplorerCache } from './routes/openings.js';
import { getCachedProfile } from './utils/cache.js';
import { createEvalCoalescer } from './ws/engine-ws.js';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const TEST_DB_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'escaque-api-test-'));
const TEST_DB_PATH = path.join(TEST_DB_DIR, 'escaque-test.db');

let app: FastifyInstance;

beforeAll(async () => {
  setDbPath(TEST_DB_PATH);
  app = await createEscaqueApp({ logger: false });
}, 30000);

afterAll(async () => {
  if (app) await app.close();
  await shutdownEscaqueServices();
  closeDb();
  try {
    fs.rmSync(TEST_DB_DIR, { recursive: true, force: true });
  } catch {
    // ignore Windows file lock cleanup race
  }
}, 20000);

describe('Escaque Seed Legality & Pedagógica', () => {
  it('verifica las 12 posiciones diagnósticas y sus jugadas aceptadas en chess.js', () => {
    expect(DIAGNOSTIC_QUESTIONS).toHaveLength(12);
    for (const q of DIAGNOSTIC_QUESTIONS) {
      const chess = new Chess(q.fen);
      expect(q.acceptedUci.length).toBeGreaterThan(0);
      for (const uci of q.acceptedUci) {
        const clone = new Chess(q.fen);
        const mv = clone.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        expect(mv, `Jugada ilegal ${uci} en ${q.id} (${q.fen})`).not.toBeNull();
      }
      expect(chess.fen()).toBeTruthy();
    }
  });

  it('verifica los 32 finales teóricos en chess.js', () => {
    expect(ENDGAME_LESSONS).toHaveLength(32);
    for (const lesson of ENDGAME_LESSONS) {
      const chess = new Chess(lesson.fen);
      expect(chess.moves().length, `Final sin jugadas legales: ${lesson.id}`).toBeGreaterThan(0);
    }
  });

  it('verifica los 4 repertorios iniciales y todas sus líneas SAN', () => {
    expect(INITIAL_REPERTOIRES).toHaveLength(4);
    for (const rep of INITIAL_REPERTOIRES) {
      for (const line of rep.lines) {
        const chess = new Chess();
        for (const san of line.movesSan) {
          const mv = chess.move(san);
          expect(mv, `Jugada SAN ilegal '${san}' en repertorio ${rep.id}`).not.toBeNull();
        }
      }
    }
  });

  it('verifica las 13 partidas clásicas (#1 Carlos Torre Repetto vs. Lasker 1925)', () => {
    expect(CLASSIC_GAMES).toHaveLength(13);
    expect(CLASSIC_GAMES[0].id).toBe('torre-lasker-1925');
    expect(CLASSIC_GAMES[0].white).toContain('Carlos Torre');
    for (const game of CLASSIC_GAMES) {
      const chess = new Chess();
      for (const step of game.moves) {
        const mv = chess.move(step.san);
        expect(mv, `Jugada ilegal '${step.san}' en clásica ${game.id}`).not.toBeNull();
      }
    }
  });

  it('verifica que el currículo tiene 4 etapas y lecciones válidas', () => {
    expect(CURRICULUM_LESSONS.length).toBeGreaterThanOrEqual(16);
    const stages = new Set(CURRICULUM_LESSONS.map((l) => l.stage));
    expect([...stages].sort()).toEqual([1, 2, 3, 4]);
  });

  it('garantiza paridad completa EN/ES en los 4 repertorios, 32 finales y 13 clásicas (sin fugas de idioma)', () => {
    for (const rep of INITIAL_REPERTOIRES) {
      const en = REPERTOIRES_EN[rep.id];
      expect(en, `Falta traducción EN para repertorio ${rep.id}`).toBeDefined();
      expect(en.name).not.toBe(rep.name);
      expect(en.description).not.toBe(rep.description);
      for (const line of rep.lines) {
        for (const comment of Object.values(line.comments ?? {})) {
          expect(
            en.commentMap[comment],
            `Falta traducción EN de comentario en ${rep.id}: ${comment}`
          ).toBeTruthy();
        }
        for (const tag of line.planTags ?? []) {
          expect(en.tagMap[tag], `Falta traducción EN de tag en ${rep.id}: ${tag}`).toBeTruthy();
        }
      }
    }

    for (const lesson of ENDGAME_LESSONS) {
      const en = ENDGAME_LESSONS_EN[lesson.id];
      expect(en, `Falta traducción EN para final ${lesson.id}`).toBeDefined();
      expect(en.title).not.toBe(lesson.title);
      expect(en.summary).not.toBe(lesson.summary);
      expect(en.keyIdea).not.toBe(lesson.keyIdea);
      expect(en.hints).toHaveLength(lesson.hints.length);
    }

    for (const game of CLASSIC_GAMES) {
      const en = CLASSIC_GAMES_EN[game.id];
      expect(en, `Falta traducción EN para clásica ${game.id}`).toBeDefined();
      expect(en.title).not.toBe(game.title);
      expect(en.theme).not.toBe(game.theme);
      expect(en.intro).not.toBe(game.intro);
      for (let i = 0; i < game.moves.length; i++) {
        const mv = game.moves[i];
        const loc = en.moveComments?.[i];
        if (mv.comment) {
          expect(loc?.comment, `Falta comentario EN en ${game.id} move[${i}] (${mv.san})`).toBeTruthy();
        }
        if (mv.hint) {
          expect(loc?.hint, `Falta pista EN en ${game.id} move[${i}] (${mv.san})`).toBeTruthy();
        }
      }
    }
  });
});

describe('SQLite WAL OLTP Schema Integrity', () => {
  it('mantiene SQLite estrictamente OLTP (sin tablas puzzles ni eco_openings)', () => {
    const db = getDb();
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((r) => String(r.name));
    expect(tables).not.toContain('puzzles');
    expect(tables).not.toContain('eco_openings');
    expect(tables).toContain('user_profile');
    expect(tables).toContain('fsrs_cards');
    expect(tables).toContain('engines');
    expect(tables).toContain('woodpecker_sets');
    expect(tables).toContain('books');
    expect(tables).toContain('game_positions');
  });
});

describe('Blood Systems Core Native Bridge (escaque-blood.exe)', () => {
  it('opera en modo blood-native real y sirve los 6 comandos con paridad Zobrist exacta', async () => {
    const statusRes = await app.inject({ method: 'GET', url: '/api/blood/status?refresh=1' });
    expect(statusRes.statusCode).toBe(200);
    const status = JSON.parse(statusRes.body);
    expect(status.mode).toBe('blood-native');
    expect(status.binaryPath).toContain('escaque-blood.exe');
    expect(status.commands).toEqual(['health', 'notation', 'inspect-fen', 'metrics', 'zobrist', 'coach']);

    // Notation ES <-> EN
    const notRes = await app.inject({
      method: 'POST',
      url: '/api/blood/notation',
      payload: { direction: 'en_to_es', moves: ['Nf3', 'Qxd5+', 'e8=Q#', 'O-O', 'Nbd2'] },
    });
    expect(notRes.statusCode).toBe(200);
    expect(JSON.parse(notRes.body).moves).toEqual(['Cf3', 'Dxd5+', 'e8=D#', 'O-O', 'Cbd2']);

    // Zobrist parity with TS SplitMix64 reference
    const zobRes = await app.inject({
      method: 'POST',
      url: '/api/blood/zobrist',
      payload: { fen: START_FEN },
    });
    expect(zobRes.statusCode).toBe(200);
    const zob = JSON.parse(zobRes.body);
    const tsRef = tsBloodZobrist({ fen: START_FEN });
    expect(zob.hashHex).toBe(tsRef.hashHex);
    expect(zob.hashHex).toBe('7de59ff7ed2ed980');

    // Inspect-FEN hanging piece detection
    const inspRes = await app.inject({
      method: 'POST',
      url: '/api/blood/inspect-fen',
      payload: { fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2' },
    });
    expect(inspRes.statusCode).toBe(200);
    const insp = JSON.parse(inspRes.body);
    expect(insp.valid).toBe(true);
    expect(insp.hangingPieces.some((h: { square: string }) => h.square === 'e5')).toBe(true);

    // Metrics
    const metRes = await app.inject({
      method: 'POST',
      url: '/api/blood/metrics',
      payload: { evalBeforeCp: 35, evalAfterCp: -190, color: 'w', isBestMove: false, isBook: false },
    });
    expect(metRes.statusCode).toBe(200);
    const met = JSON.parse(metRes.body);
    expect(met.classification).toBe('blunder');
    expect(met.cpl).toBe(225);
  });
});

describe('DuckDB Parquet Analytics (50,000 Puzzles & 3,865 ECO)', () => {
  it('consulta 50,000 puzzles balanceados y temas tácticos desde puzzles.parquet', async () => {
    const statsRes = await app.inject({ method: 'GET', url: '/api/puzzles/stats' });
    expect(statsRes.statusCode).toBe(200);
    const stats = JSON.parse(statsRes.body);
    expect(stats.totalInParquet).toBe(50000);
    expect(stats.ratingBuckets).toHaveLength(5);

    const themesRes = await app.inject({ method: 'GET', url: '/api/puzzles/themes' });
    expect(themesRes.statusCode).toBe(200);
    const themes = JSON.parse(themesRes.body).themes;
    expect(themes.length).toBeGreaterThan(20);

    const nextRes = await app.inject({
      method: 'GET',
      url: '/api/puzzles/next?mode=theme&theme=fork&minRating=900&maxRating=1500&limit=3',
    });
    expect(nextRes.statusCode).toBe(200);
    const next = JSON.parse(nextRes.body);
    expect(next.puzzles.length).toBe(3);
    expect(next.puzzles[0].themes).toContain('fork');
  });

  it('consulta 3,865 aperturas ECO por EPD y búsqueda de texto desde eco.parquet', async () => {
    const searchRes = await app.inject({ method: 'GET', url: '/api/openings/eco/search?limit=5' });
    expect(searchRes.statusCode).toBe(200);
    const search = JSON.parse(searchRes.body);
    expect(search.totalCount).toBe(3865);
    expect(search.openings.length).toBe(5);

    const italianFen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
    const lookupRes = await app.inject({
      method: 'GET',
      url: `/api/openings/eco/lookup?fen=${encodeURIComponent(italianFen)}`,
    });
    expect(lookupRes.statusCode).toBe(200);
    const lookup = JSON.parse(lookupRes.body);
    expect(lookup.opening).not.toBeNull();
    expect(lookup.opening.eco).toMatch(/^C5/);
  });
});

describe('Triple Engine AI (Stockfish 19 + Lc0 DirectML GPU + Maia-3) & ChessTal ONNX Vision', () => {
  it('evalúa con Stockfish 19 NNUE y corre benchmark', async () => {
    const evalRes = await app.inject({
      method: 'POST',
      url: '/api/engines/evaluate',
      payload: { fen: START_FEN, engineId: 'stockfish-19', depth: 10, multiPv: 2 },
    });
    expect(evalRes.statusCode).toBe(200);
    const ev = JSON.parse(evalRes.body);
    expect(ev.lines.length).toBeGreaterThanOrEqual(1);
    expect(ev.bestMoveUci).toMatch(/^[a-h][1-8][a-h][1-8]/);
  }, 20000);

  it('evalúa con Leela Chess Zero (Lc0 v0.32.1 DirectML GPU) respetando opciones seguras', async () => {
    const evalRes = await app.inject({
      method: 'POST',
      url: '/api/engines/evaluate',
      payload: { fen: START_FEN, engineId: 'lc0-directml', nodes: 100, multiPv: 2 },
    });
    expect(evalRes.statusCode).toBe(200);
    const ev = JSON.parse(evalRes.body);
    expect(ev.engineKind).toBe('lc0');
    expect(ev.bestMoveUci).toMatch(/^[a-h][1-8][a-h][1-8]/);
    expect(ev.lines.length).toBeGreaterThanOrEqual(1);
  }, 25000);

  it('predice jugadas humanas con Maia-3 ONNX', async () => {
    const maiaRes = await app.inject({
      method: 'POST',
      url: '/api/engines/maia/predict',
      payload: { fen: START_FEN, elo: 1400, topK: 4 },
    });
    expect(maiaRes.statusCode).toBe(200);
    const pred = JSON.parse(maiaRes.body);
    expect(pred.variant).toBe('5m');
    expect(pred.candidates.length).toBe(4);
    expect(pred.bestMoveUci).toMatch(/^[a-h][1-8][a-h][1-8]/);
  }, 25000);

  it('ejecuta ChessTal CNN ONNX sobre un tablero sintético 64x64x64 y valida errores de tamaño', async () => {
    const statusRes = await app.inject({ method: 'GET', url: '/api/vision/status' });
    expect(statusRes.statusCode).toBe(200);
    expect(JSON.parse(statusRes.body).available).toBe(true);

    // Reject wrong byte count
    const badRes = await app.inject({
      method: 'POST',
      url: '/api/vision/diagram-to-fen',
      payload: { tilesGrayscaleBase64: Buffer.alloc(100).toString('base64') },
    });
    expect(badRes.statusCode).toBe(400);

    // Run real inference on synthetic 64-square empty board (alternating light/dark square shades)
    const tiles = Buffer.alloc(64 * 64 * 64);
    for (let sq = 0; sq < 64; sq++) {
      const r = Math.floor(sq / 8);
      const c = sq % 8;
      const shade = (r + c) % 2 === 0 ? 235 : 140;
      tiles.fill(shade, sq * 4096, (sq + 1) * 4096);
    }

    const visRes = await app.inject({
      method: 'POST',
      url: '/api/vision/diagram-to-fen',
      payload: {
        tilesGrayscaleBase64: tiles.toString('base64'),
        perspective: 'white',
        sideToMove: 'w',
      },
    });
    expect(visRes.statusCode).toBe(200);
    const vis = JSON.parse(visRes.body);
    expect(vis.boardMatrix).toHaveLength(8);
    expect(Object.keys(vis.squares)).toHaveLength(64);
    expect(vis.avgConfidence).toBeGreaterThan(0.5);
    expect(vis.fen).toContain(' w - - 0 1');
  }, 20000);
});

describe('REST Domain Flows (Profile, Coach, Woodpecker, FSRS, Repertoires, Games, Studies, Books, Sparring)', () => {
  it('verifica salud, perfil, dashboard, currículo y diagnóstico', async () => {
    const health = JSON.parse((await app.inject({ method: 'GET', url: '/api/health' })).body);
    expect(health.status).toBe('ok');
    expect(health.app).toBe('devandchess');
    expect(health.brand).toBe('DevandChess');
    expect(health.version).toBe('0.1.0-alpha');
    expect(health.stage).toBe('alpha');
    expect(health.duckdbReady).toBe(true);
    expect(health.bloodMode).toBe('blood-native');

    const patchRes = await app.inject({
      method: 'PATCH',
      url: '/api/profile',
      payload: { displayName: 'Jair', dailyGoalMinutes: 45, boardTheme: 'piedra' },
    });
    expect(patchRes.statusCode).toBe(200);
    expect(JSON.parse(patchRes.body).displayName).toBe('Jair');

    const dash = JSON.parse((await app.inject({ method: 'GET', url: '/api/dashboard' })).body);
    expect(dash.counts.totalPuzzlesDb).toBe(50000);
    expect(dash.counts.totalEcoDb).toBe(3865);
    expect(dash.dailyRoutine).toHaveLength(4);

    const curr = JSON.parse((await app.inject({ method: 'GET', url: '/api/curriculum' })).body);
    expect(curr.stages).toHaveLength(4);

    const diagRes = await app.inject({
      method: 'POST',
      url: '/api/diagnostic/submit',
      payload: {
        answers: DIAGNOSTIC_QUESTIONS.slice(0, 6).map((q) => ({ id: q.id, moveUci: q.acceptedUci[0] })),
      },
    });
    expect(diagRes.statusCode).toBe(200);
    const diag = JSON.parse(diagRes.body);
    expect(diag.score).toBe(6);
    expect(diag.total).toBe(12);
  });

  it('verifica Coach Híbrido (Nivel 1 Blood + estado LLM opcional)', async () => {
    const llmRes = await app.inject({ method: 'GET', url: '/api/coach/llm-status' });
    expect(llmRes.statusCode).toBe(200);
    expect(JSON.parse(llmRes.body).provider).toBe('none');

    const explainRes = await app.inject({
      method: 'POST',
      url: '/api/coach/explain',
      payload: {
        fenBefore: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
        fenAfter: 'r1bqkbnr/pppp1ppp/2n5/4N3/4P3/8/PPPP1PPP/RNBQKB1R b KQkq - 0 3',
        moveSan: 'Nxe5',
        bestMoveSan: 'Bb5',
        evalBeforeCp: 30,
        evalAfterCp: -280,
        color: 'w',
        classification: 'blunder',
        notation: 'es',
        useLlm: false,
      },
    });
    expect(explainRes.statusCode).toBe(200);
    const exp = JSON.parse(explainRes.body);
    expect(exp.deterministic.severity).toBe('critical');
    expect(exp.deterministic.explanation).toContain('Cxe5');
    expect(exp.llm).toBeNull();
  });

  it('crea y recorre set Woodpecker + ciclos + tarjetas FSRS v6', async () => {
    const wpRes = await app.inject({
      method: 'POST',
      url: '/api/puzzles/woodpecker',
      payload: { name: 'Test Woodpecker', count: 10, minRating: 900, maxRating: 1300 },
    });
    expect(wpRes.statusCode).toBe(200);
    const wp = JSON.parse(wpRes.body);
    expect(wp.puzzleIds).toHaveLength(10);
    expect(wp.cycles).toHaveLength(1);

    const wpPuzzles = JSON.parse(
      (await app.inject({ method: 'GET', url: `/api/puzzles/woodpecker/${wp.id}/puzzles` })).body
    );
    expect(wpPuzzles.puzzles).toHaveLength(10);

    const cardRes = await app.inject({
      method: 'POST',
      url: '/api/fsrs/card',
      payload: {
        cardType: 'blunder',
        refId: 'test-1',
        title: 'Error en Apertura Italiana',
        fen: START_FEN,
        solutionUci: ['e2e4'],
      },
    });
    expect(cardRes.statusCode).toBe(200);
    const card = JSON.parse(cardRes.body);

    const revRes = await app.inject({
      method: 'POST',
      url: `/api/fsrs/${card.id}/review`,
      payload: { grade: 3 },
    });
    expect(revRes.statusCode).toBe(200);
    expect(JSON.parse(revRes.body).card.reps).toBe(1);
  });

  it('verifica repertorios, finales, cálculo, sparring coach-check, torneos, partidas, estudios y clásicas', async () => {
    // Repertoires seeded
    const reps = JSON.parse((await app.inject({ method: 'GET', url: '/api/repertoires' })).body);
    expect(reps.repertoires.length).toBe(4);

    // Endgames
    const ends = JSON.parse((await app.inject({ method: 'GET', url: '/api/endgames' })).body);
    expect(ends.lessons).toHaveLength(32);

    // Calculation hanging position powered by Blood
    const hang = JSON.parse(
      (await app.inject({ method: 'GET', url: '/api/calculation/hanging-position' })).body
    );
    expect(hang.undefendedSquares.length).toBeGreaterThan(0);

    // Sparring coach-check
    const coachChk = await app.inject({
      method: 'POST',
      url: '/api/sparring/coach-check',
      payload: {
        fenBefore: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
        candidateMoveUci: 'f3e5',
      },
    });
    expect(coachChk.statusCode).toBe(200);
    expect(JSON.parse(coachChk.body).isBlunder).toBe(true);

    // Tournament create & record match
    const tRes = await app.inject({
      method: 'POST',
      url: '/api/tournaments',
      payload: { name: 'Copa Test', opponentCount: 3, playerElo: 1200 },
    });
    expect(tRes.statusCode).toBe(200);
    const tourn = JSON.parse(tRes.body);
    const myMatch = tourn.matches.find(
      (m: { round: number; whiteId: string; blackId: string }) =>
        m.round === 1 && (m.whiteId === 'human' || m.blackId === 'human')
    );
    expect(myMatch).toBeDefined();
    const resMatch = await app.inject({
      method: 'POST',
      url: `/api/tournaments/${tourn.id}/matches/${myMatch.id}/result`,
      payload: { result: '1-0' },
    });
    expect(resMatch.statusCode).toBe(200);

    // Games create with ECO detection + Stockfish review
    const gameRes = await app.inject({
      method: 'POST',
      url: '/api/games',
      payload: {
        pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 1/2-1/2',
        white: 'Jair',
        black: 'Rival',
      },
    });
    expect(gameRes.statusCode).toBe(200);
    const game = JSON.parse(gameRes.body);
    expect(game.eco).toMatch(/^C5/);

    const revGame = await app.inject({
      method: 'POST',
      url: `/api/games/${game.id}/review`,
      payload: { depth: 9 },
    });
    expect(revGame.statusCode).toBe(200);
    const report = JSON.parse(revGame.body);
    expect(report.moves).toHaveLength(8);
    expect(report.accuracyWhite).toBeGreaterThan(0);
    expect(report.phaseAccuracyWhite).toBeDefined();
    expect(report.phaseAccuracyBlack).toBeDefined();
    expect(typeof report.phaseAccuracyWhite.opening).toBe('number');
    expect(typeof report.phaseAccuracyBlack.opening).toBe('number');
    expect(report.phaseAccuracyWhite.endgame).toBeNull();
    expect(report.phaseAccuracyBlack.endgame).toBeNull();

    // Studies & Classics
    const classics = JSON.parse((await app.inject({ method: 'GET', url: '/api/classics' })).body);
    expect(classics.classics).toHaveLength(13);
    expect(classics.classics[0].id).toBe('torre-lasker-1925');
    expect(classics.classics[0].keyMovesCount).toBeGreaterThanOrEqual(5);
    const karpov = classics.classics.find((c: { id: string }) => c.id === 'karpov-unizcker-1974');
    expect(karpov.keyMovesCount).toBe(1);

    const studyRes = await app.inject({
      method: 'POST',
      url: '/api/studies',
      payload: { title: 'Mi Estudio de Finales' },
    });
    expect(studyRes.statusCode).toBe(200);
    const study = JSON.parse(studyRes.body);
    const chRes = await app.inject({
      method: 'POST',
      url: `/api/studies/${study.id}/chapters`,
      payload: { title: 'Lucena', initialFen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1' },
    });
    expect(chRes.statusCode).toBe(200);
  }, 30000);

  it('verifica benchmarks de los 3 motores (Stockfish 19, Lc0 DirectML, Maia-3), Coach LLM fallback, libros PDF y WebSocket /ws/engine', async () => {
    // 1. Benchmarks for all 3 engines
    const sfBench = await app.inject({
      method: 'POST',
      url: '/api/engines/stockfish-19/benchmark',
      payload: {},
    });
    expect(sfBench.statusCode).toBe(200);
    expect(JSON.parse(sfBench.body).nps).toBeGreaterThan(0);

    const lc0Bench = await app.inject({
      method: 'POST',
      url: '/api/engines/lc0-directml/benchmark',
      payload: { nodesLimit: 120 },
    });
    expect(lc0Bench.statusCode).toBe(200);
    expect(JSON.parse(lc0Bench.body).nodes).toBeGreaterThan(0);

    const maiaBench = await app.inject({
      method: 'POST',
      url: '/api/engines/maia3-local/benchmark',
      payload: {},
    });
    expect(maiaBench.statusCode).toBe(200);
    expect(JSON.parse(maiaBench.body).nodes).toBe(5);

    // 2. Coach LLM config & graceful offline fallback
    const cfgRes = await app.inject({
      method: 'PATCH',
      url: '/api/coach/llm-config',
      payload: { provider: 'ollama', baseUrl: 'http://127.0.0.1:19999', model: 'qwen2.5:7b' },
    });
    expect(cfgRes.statusCode).toBe(200);
    expect(JSON.parse(cfgRes.body).reachable).toBe(false);

    const fallbackExp = await app.inject({
      method: 'POST',
      url: '/api/coach/explain',
      payload: { fenBefore: START_FEN, useLlm: true },
    });
    expect(fallbackExp.statusCode).toBe(200);
    const fb = JSON.parse(fallbackExp.body);
    expect(fb.deterministic.headline).toBeTruthy();
    expect(fb.llm).toBeNull();
    expect(fb.llmError).toBeTruthy();

    // Reset LLM config cleanly
    await app.inject({ method: 'PATCH', url: '/api/coach/llm-config', payload: { provider: 'none' } });

    // 3. Books PDF multipart upload + Range streaming + bookmarks + cleanup
    const boundary = '----EscaqueTestBoundary';
    const pdfSample = '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n';
    const multipartBody = [
      `--${boundary}`,
      'Content-Disposition: form-data; name="file"; filename="test-chess-book.pdf"',
      'Content-Type: application/pdf',
      '',
      pdfSample,
      `--${boundary}--`,
      '',
    ].join('\r\n');

    const upRes = await app.inject({
      method: 'POST',
      url: '/api/books/upload',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: multipartBody,
    });
    expect(upRes.statusCode).toBe(200);
    const book = JSON.parse(upRes.body);
    expect(book.id).toMatch(/^book-/);

    const fileRes = await app.inject({
      method: 'GET',
      url: `/api/books/${book.id}/file`,
      headers: { range: 'bytes=0-7' },
    });
    expect(fileRes.statusCode).toBe(206);
    expect(fileRes.body).toBe('%PDF-1.4');

    const bmRes = await app.inject({
      method: 'POST',
      url: `/api/books/${book.id}/bookmarks`,
      payload: { page: 12, label: 'Diagrama Torre', fen: START_FEN },
    });
    expect(bmRes.statusCode).toBe(200);

    const delBook = await app.inject({ method: 'DELETE', url: `/api/books/${book.id}` });
    expect(delBook.statusCode).toBe(200);

    // 4. Games report & opponent-prep (local fallback)
    const reportRes = await app.inject({ method: 'GET', url: '/api/games/report?username=Jair' });
    expect(reportRes.statusCode).toBe(200);
    expect(JSON.parse(reportRes.body).totalGames).toBeGreaterThanOrEqual(1);

    // 5. Real 3-lane WebSocket /ws/engine simultaneous test
    const address = await app.listen({ host: '127.0.0.1', port: 0 });
    const wsUrl = `${address.replace('http', 'ws')}/ws/engine`;
    const ws = new WebSocket(wsUrl);
    const seen = { pong: false, sf: false, lc0: false, maia: false };

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`WS timeout: ${JSON.stringify(seen)}`)), 25000);
      ws.addEventListener('open', () => {
        ws.send(JSON.stringify({ type: 'ping' }));
        ws.send(
          JSON.stringify({
            type: 'analyze',
            requestId: 'ws-test-1',
            fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
            engines: {
              stockfish: { enabled: true, depth: 10, multiPv: 2 },
              lc0: { enabled: true, nodes: 100, multiPv: 2 },
              maia: { enabled: true, elo: 1500 },
            },
          })
        );
      });
      ws.addEventListener('message', (event) => {
        const msg = JSON.parse(String(event.data));
        if (msg.type === 'pong') seen.pong = true;
        if (msg.type === 'eval' && msg.engine === 'stockfish' && msg.done) seen.sf = true;
        if (msg.type === 'eval' && msg.engine === 'lc0' && msg.done) seen.lc0 = true;
        if (msg.type === 'maia') seen.maia = true;
        if (seen.pong && seen.sf && seen.lc0 && seen.maia) {
          clearTimeout(timer);
          ws.close();
          resolve();
        }
      });
      ws.addEventListener('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });

    expect(seen).toEqual({ pong: true, sf: true, lc0: true, maia: true });
  }, 45000);
});

describe('DevandChess Features (Customization Prefs, Broadcasts, Explorer, Opponent Scout)', () => {
  it('persiste preferencias de tablero/piezas (14 sets, 18 temas, idioma en/es), mapea temas heredados y rechaza valores inválidos', async () => {
    // 0. Default language is 'en', notation is 'en', displayName is 'Player'
    const initialProfile = JSON.parse((await app.inject({ method: 'GET', url: '/api/profile' })).body);
    expect(initialProfile.language).toBe('en');
    expect(initialProfile.notation).toBe('en');

    // 0b. /api/engines includes real hardware telemetry
    const enginesPayload = JSON.parse((await app.inject({ method: 'GET', url: '/api/engines' })).body);
    expect(enginesPayload.hardware).toBeDefined();
    expect(enginesPayload.hardware.cpuModel).toBeTruthy();
    expect(enginesPayload.hardware.logicalCores).toBeGreaterThanOrEqual(1);
    expect(enginesPayload.hardware.totalMemoryGb).toBeGreaterThanOrEqual(1);

    // 0c. ?lang=en and ?lang=es switch seeded repertoires, endgames, and classics cleanly
    const repsEn = JSON.parse((await app.inject({ method: 'GET', url: '/api/repertoires?lang=en' })).body);
    const repsEs = JSON.parse((await app.inject({ method: 'GET', url: '/api/repertoires?lang=es' })).body);
    expect(repsEn.repertoires[0].name).not.toBe(repsEs.repertoires[0].name);

    const endEn = JSON.parse((await app.inject({ method: 'GET', url: '/api/endgames?lang=en' })).body);
    const endEs = JSON.parse((await app.inject({ method: 'GET', url: '/api/endgames?lang=es' })).body);
    expect(endEn.lessons[0].title).toBe('Queen and King Checkmate');
    expect(endEs.lessons[0].title).toBe('Mate con Dama y Rey');

    const clsEn = JSON.parse((await app.inject({ method: 'GET', url: '/api/classics?lang=en' })).body);
    const clsEs = JSON.parse((await app.inject({ method: 'GET', url: '/api/classics?lang=es' })).body);
    expect(clsEn.classics[0].event).toBe('Moscow International Tournament');
    expect(clsEs.classics[0].event).toBe('Torneo Internacional de Moscú');

    // 1. Patch all customization fields including language
    const patchAll = await app.inject({
      method: 'PATCH',
      url: '/api/profile',
      payload: {
        pieceSet: 'cardinal',
        boardTheme: 'oliva',
        boardCoords: 'outside',
        boardAnimMs: 280,
        boardRadius: 'rounded',
        showDestinations: false,
        showLastMove: false,
        soundEnabled: false,
        language: 'es',
      },
    });
    expect(patchAll.statusCode).toBe(200);
    const updated = JSON.parse(patchAll.body);
    expect(updated.pieceSet).toBe('cardinal');
    expect(updated.boardTheme).toBe('oliva');
    expect(updated.boardCoords).toBe('outside');
    expect(updated.boardAnimMs).toBe(280);
    expect(updated.boardRadius).toBe('rounded');
    expect(updated.showDestinations).toBe(false);
    expect(updated.showLastMove).toBe(false);
    expect(updated.soundEnabled).toBe(false);
    expect(updated.language).toBe('es');

    // 2. Partial patch preserves previously saved preferences including language
    const patchPartial = await app.inject({
      method: 'PATCH',
      url: '/api/profile',
      payload: { pieceSet: 'dubrovny' },
    });
    expect(patchPartial.statusCode).toBe(200);
    const afterPartial = JSON.parse((await app.inject({ method: 'GET', url: '/api/profile' })).body);
    expect(afterPartial.pieceSet).toBe('dubrovny');
    expect(afterPartial.boardTheme).toBe('oliva');
    expect(afterPartial.boardCoords).toBe('outside');
    expect(afterPartial.boardAnimMs).toBe(280);
    expect(afterPartial.boardRadius).toBe('rounded');
    expect(afterPartial.showDestinations).toBe(false);
    expect(afterPartial.showLastMove).toBe(false);
    expect(afterPartial.soundEnabled).toBe(false);
    expect(afterPartial.language).toBe('es');

    // 3. Every one of the 20 piece sets persists cleanly
    expect(PIECE_SETS).toHaveLength(20);
    for (const set of PIECE_SETS) {
      const res = await app.inject({
        method: 'PATCH',
        url: '/api/profile',
        payload: { pieceSet: set },
      });
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.body).pieceSet).toBe(set);
    }

    // 4. Every one of the 28 board themes persists cleanly
    expect(BOARD_THEMES).toHaveLength(28);
    for (const theme of BOARD_THEMES) {
      const res = await app.inject({
        method: 'PATCH',
        url: '/api/profile',
        payload: { boardTheme: theme },
      });
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.body).boardTheme).toBe(theme);
    }

    // 5. Legacy boardTheme aliases map cleanly
    const legacyPairs: Array<[string, string]> = [
      ['slate', 'pizarra'],
      ['walnut', 'nogal'],
      ['emerald', 'esmeralda'],
      ['olivo', 'oliva'],
    ];
    for (const [legacy, expected] of legacyPairs) {
      const res = await app.inject({
        method: 'PATCH',
        url: '/api/profile',
        payload: { boardTheme: legacy },
      });
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.body).boardTheme).toBe(expected);
    }

    // 6. Reject invalid values with HTTP 400 INVALID_ARGS
    const badPiece = await app.inject({
      method: 'PATCH',
      url: '/api/profile',
      payload: { pieceSet: 'invalid-set' },
    });
    expect(badPiece.statusCode).toBe(400);
    expect(JSON.parse(badPiece.body).error.code).toBe('INVALID_ARGS');

    const badTheme = await app.inject({
      method: 'PATCH',
      url: '/api/profile',
      payload: { boardTheme: 'neon-slop' },
    });
    expect(badTheme.statusCode).toBe(400);
    expect(JSON.parse(badTheme.body).error.code).toBe('INVALID_ARGS');

    const badAnim = await app.inject({
      method: 'PATCH',
      url: '/api/profile',
      payload: { boardAnimMs: 999 },
    });
    expect(badAnim.statusCode).toBe(400);
    expect(JSON.parse(badAnim.body).error.code).toBe('INVALID_ARGS');

    for (const invalidLang of ['fr', 'de', '', 123, null]) {
      const badLang = await app.inject({
        method: 'PATCH',
        url: '/api/profile',
        payload: { language: invalidLang },
      });
      expect(badLang.statusCode).toBe(400);
      expect(JSON.parse(badLang.body).error.code).toBe('INVALID_ARGS');
    }

    // Reset defaults cleanly
    const resetRes = await app.inject({
      method: 'PATCH',
      url: '/api/profile',
      payload: {
        pieceSet: 'cburnett',
        boardTheme: 'hielo',
        boardCoords: 'corners',
        boardAnimMs: 180,
        boardRadius: 'soft',
        showDestinations: true,
        showLastMove: true,
        soundEnabled: true,
        language: 'en',
      },
    });
    expect(resetRes.statusCode).toBe(200);
    const resetBody = JSON.parse(resetRes.body);
    expect(resetBody.boardTheme).toBe('hielo');
    expect(resetBody.language).toBe('en');
  });

  it('sirve /api/broadcasts y /api/broadcasts/:roundId con NDJSON mock, caché TTL 60s y fallback offline', async () => {
    clearBroadcastCache();

    const mockNdjson = [
      JSON.stringify({
        tour: {
          id: 'mockTour1',
          name: 'FIDE Candidates Live Test',
          slug: 'fide-candidates-live-test',
          description: 'Torneo de prueba en vivo',
          tier: 5,
          info: { format: 'Round Robin', tc: '120+30', location: 'Toronto' },
          url: 'https://lichess.org/broadcast/mock/mockTour1',
        },
        rounds: [
          { id: 'rndDone1', name: 'Round 1', slug: 'round-1', finished: true, ongoing: false },
          { id: 'rndLive2', name: 'Round 2', slug: 'round-2', finished: false, ongoing: true },
        ],
        defaultRoundId: 'rndDone1',
        group: 'FIDE Candidates',
      }),
    ].join('\n');

    const mockRoundPgn = `[Event "FIDE Candidates Live Test"]
[Site "https://lichess.org/broadcast/mock/rndLive2/gameAbc1"]
[White "Gukesh, D."]
[Black "Caruana, F."]
[WhiteElo "2783"]
[BlackElo "2803"]
[Result "*"]
[ECO "C50"]
[Opening "Italian Game"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 *

[Event "FIDE Candidates Live Test"]
[Site "https://lichess.org/broadcast/mock/rndLive2/gameDef2"]
[White "Nakamura, H."]
[Black "Firouzja, A."]
[WhiteElo "2789"]
[BlackElo "2760"]
[Result "1-0"]
[ECO "B90"]
[Opening "Sicilian Najdorf"]

1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 1-0`;

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/broadcast?nb=16')) {
        return new Response(mockNdjson, {
          status: 200,
          headers: { 'content-type': 'application/x-ndjson' },
        });
      }
      if (url.includes('/api/broadcast/round/rndLive2.pgn')) {
        return new Response(mockRoundPgn, {
          status: 200,
          headers: { 'content-type': 'application/x-chess-pgn' },
        });
      }
      return new Response('Service Unavailable', { status: 503 });
    });

    try {
      // 1. Live fetch populates 60s TTL cache and picks ongoing round as defaultRoundId
      const liveListRes = await app.inject({ method: 'GET', url: '/api/broadcasts' });
      expect(liveListRes.statusCode).toBe(200);
      const liveList = JSON.parse(liveListRes.body);
      expect(liveList.live).toBe(true);
      expect(liveList.source).toBe('lichess');
      expect(liveList.broadcasts).toHaveLength(1);
      expect(liveList.broadcasts[0].defaultRoundId).toBe('rndLive2');
      expect(liveList.broadcasts[0].ongoing).toBe(true);

      // 2. Second request serves from 60s cache without hitting fetch again
      const callsBeforeCache = fetchSpy.mock.calls.length;
      const cachedListRes = await app.inject({ method: 'GET', url: '/api/broadcasts' });
      expect(cachedListRes.statusCode).toBe(200);
      expect(fetchSpy.mock.calls.length).toBe(callsBeforeCache);

      // 3. Live round PGN parses into structured games with verified lastFen & moveCount
      const liveRoundRes = await app.inject({ method: 'GET', url: '/api/broadcasts/rndLive2' });
      expect(liveRoundRes.statusCode).toBe(200);
      const liveRound = JSON.parse(liveRoundRes.body);
      expect(liveRound.live).toBe(true);
      expect(liveRound.source).toBe('lichess');
      expect(liveRound.games).toHaveLength(2);
      expect(liveRound.games[0].white).toBe('Gukesh, D.');
      expect(liveRound.games[0].whiteElo).toBe(2783);
      expect(liveRound.games[0].moveCount).toBe(6);
      expect(liveRound.games[0].eco).toBe('C50');
      expect(() => new Chess(liveRound.games[0].lastFen)).not.toThrow();
      expect(liveRound.games[1].moveCount).toBe(10);
      expect(liveRound.games[1].result).toBe('1-0');

      // 4. Offline round IDs return curated fallback games cleanly
      const offlineRoundRes = await app.inject({
        method: 'GET',
        url: '/api/broadcasts/offline-torre-mx-r1',
      });
      expect(offlineRoundRes.statusCode).toBe(200);
      const offlineRound = JSON.parse(offlineRoundRes.body);
      expect(offlineRound.live).toBe(false);
      expect(offlineRound.source).toBe('offline-cache');
      expect(offlineRound.games.length).toBeGreaterThanOrEqual(2);
      expect(offlineRound.games[0].white).toContain('Torre');
      expect(offlineRound.games[0].moveCount).toBeGreaterThan(40);

      // 5. Fallback when Lichess returns 503
      clearBroadcastCache();
      fetchSpy.mockResolvedValue(new Response('Upstream down', { status: 503 }));

      const fbListRes = await app.inject({ method: 'GET', url: '/api/broadcasts' });
      expect(fbListRes.statusCode).toBe(200);
      const fbList = JSON.parse(fbListRes.body);
      expect(fbList.live).toBe(false);
      expect(fbList.source).toBe('offline-cache');
      expect(fbList.broadcasts.length).toBeGreaterThanOrEqual(3);

      const fbRoundRes = await app.inject({ method: 'GET', url: '/api/broadcasts/unreachable99' });
      expect(fbRoundRes.statusCode).toBe(200);
      const fbRound = JSON.parse(fbRoundRes.body);
      expect(fbRound.live).toBe(false);
      expect(fbRound.source).toBe('offline-cache');
      expect(fbRound.games.length).toBeGreaterThanOrEqual(2);

      // 6. Invalid roundId returns 400
      const badRound = await app.inject({ method: 'GET', url: '/api/broadcasts/!bad!' });
      expect(badRound.statusCode).toBe(400);
    } finally {
      fetchSpy.mockRestore();
      clearBroadcastCache();
    }
  });

  it('verifica la legalidad de todo el catálogo MASTER_THEORY_FALLBACK y el contrato de /api/explorer (mock + fallback)', async () => {
    // 1. Mechanical invariant: every move and topGame PGN in MASTER_THEORY_FALLBACK is 100% legal
    const entries = Object.values(MASTER_THEORY_FALLBACK);
    expect(entries.length).toBeGreaterThanOrEqual(15);
    for (const entry of entries) {
      const fen = `${entry.positionKey} - 0 1`;
      for (const mv of entry.moves) {
        const chess = new Chess(fen);
        const applied = chess.move({
          from: mv.uci.slice(0, 2),
          to: mv.uci.slice(2, 4),
          promotion: mv.uci[4],
        });
        expect(applied, `Jugada ilegal ${mv.uci} (${mv.san}) en ${fen}`).not.toBeNull();
        expect(applied?.san).toBe(mv.san);
      }
      for (const g of entry.topGames) {
        if (g.pgn) {
          const loader = new Chess();
          expect(() => loader.loadPgn(g.pgn!), `PGN inválido en ${g.id}`).not.toThrow();
          expect(loader.history().length).toBeGreaterThan(0);
        }
      }
    }

    clearExplorerCache();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('explorer.lichess.ovh/masters')) {
        return new Response(
          JSON.stringify({
            white: 1000,
            draws: 1500,
            black: 800,
            moves: [{ uci: 'e2e4', san: 'e4', white: 600, draws: 900, black: 400, averageRating: 2410 }],
            topGames: [
              {
                id: 'gMaster1',
                white: { name: 'Carlsen, M.', rating: 2839 },
                black: { name: 'Nakamura, H.', rating: 2816 },
                winner: 'white',
                year: 2025,
                month: '2025-10',
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response('Rate Limited', { status: 429 });
    });

    try {
      // 2. Live mocked /api/explorer?source=masters
      const liveRes = await app.inject({
        method: 'GET',
        url: `/api/explorer?fen=${encodeURIComponent(START_FEN)}&source=masters`,
      });
      expect(liveRes.statusCode).toBe(200);
      const live = JSON.parse(liveRes.body);
      expect(live.source).toBe('masters');
      expect(live.offlineFallback).toBe(false);
      expect(live.white).toBe(1000);
      expect(live.moves[0]).toEqual({
        uci: 'e2e4',
        san: 'e4',
        white: 600,
        draws: 900,
        black: 400,
        averageRating: 2410,
      });
      expect(live.topGames[0]).toEqual({
        id: 'gMaster1',
        white: { name: 'Carlsen, M.', rating: 2839 },
        black: { name: 'Nakamura, H.', rating: 2816 },
        winner: 'white',
        year: 2025,
        month: '2025-10',
      });

      // 3. Rate-limited / offline fallback on source=lichess returns built-in master theory + topGames with PGN
      const fbRes = await app.inject({
        method: 'GET',
        url: `/api/explorer?fen=${encodeURIComponent(START_FEN)}&source=lichess`,
      });
      expect(fbRes.statusCode).toBe(200);
      const fb = JSON.parse(fbRes.body);
      expect(fb.source).toBe('lichess');
      expect(fb.offlineFallback).toBe(true);
      expect(fb.moves.length).toBeGreaterThanOrEqual(4);
      expect(fb.topGames.length).toBeGreaterThanOrEqual(2);
      expect(fb.topGames[0].pgn).toBeTruthy();

      // 4. Legacy alias /api/openings/explorer returns same contract
      const aliasRes = await app.inject({
        method: 'GET',
        url: `/api/openings/explorer?fen=${encodeURIComponent(START_FEN)}&source=lichess`,
      });
      expect(aliasRes.statusCode).toBe(200);
      expect(JSON.parse(aliasRes.body).topGames.length).toBeGreaterThanOrEqual(2);
    } finally {
      fetchSpy.mockRestore();
      clearExplorerCache();
    }
  });

  it('construye openingBreakdown y moveTree en POST /api/opponents/scout y GET /api/games/opponent-prep', async () => {
    const mockScoutNdjson = [
      JSON.stringify({
        winner: 'white',
        moves: 'e4 c5 Nf3 d6 d4 cxd4',
        opening: { eco: 'B90', name: 'Sicilian Defense: Najdorf' },
        players: {
          white: { user: { name: 'RivalGM' }, rating: 2250 },
          black: { user: { name: 'Opp1' }, rating: 2210 },
        },
      }),
      JSON.stringify({
        winner: 'white',
        moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5',
        opening: { eco: 'C50', name: 'Italian Game' },
        players: {
          white: { user: { name: 'RivalGM' }, rating: 2260 },
          black: { user: { name: 'Opp2' }, rating: 2190 },
        },
      }),
      JSON.stringify({
        moves: 'e4 c5 Nf3 Nc6 Bb5 g6',
        opening: { eco: 'B30', name: 'Sicilian Defense: Rossolimo' },
        players: {
          white: { user: { name: 'RivalGM' }, rating: 2255 },
          black: { user: { name: 'Opp3' }, rating: 2290 },
        },
      }),
      JSON.stringify({
        winner: 'black',
        moves: 'd4 Nf6 c4 g6 Nc3 Bg7',
        opening: { eco: 'E60', name: "King's Indian Defense" },
        players: {
          white: { user: { name: 'Opp4' }, rating: 2300 },
          black: { user: { name: 'RivalGM' }, rating: 2265 },
        },
      }),
    ].join('\n');

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(mockScoutNdjson, {
        status: 200,
        headers: { 'content-type': 'application/x-ndjson' },
      })
    );

    try {
      const scoutRes = await app.inject({
        method: 'POST',
        url: '/api/opponents/scout',
        payload: { username: 'RivalGM', platform: 'lichess', max: 20 },
      });
      expect(scoutRes.statusCode).toBe(200);
      const report = JSON.parse(scoutRes.body);
      expect(report.username).toBe('RivalGM');
      expect(report.gamesAnalyzed).toBe(4);
      expect(report.source).toBe('lichess');

      // Backwards-compatible fields
      expect(report.asWhite.length).toBeGreaterThanOrEqual(2);
      expect(report.asBlack).toHaveLength(1);
      expect(report.recommendations.length).toBeGreaterThanOrEqual(1);

      // New structured openingBreakdown
      expect(report.openingBreakdown.asWhite.length).toBeGreaterThanOrEqual(2);
      expect(report.openingBreakdown.asWhite[0].firstMove).toBe('e4');
      expect(report.openingBreakdown.asWhite[0].averageElo).toBeGreaterThan(2100);
      expect(
        report.openingBreakdown.asWhite[0].winPct +
          report.openingBreakdown.asWhite[0].drawPct +
          report.openingBreakdown.asWhite[0].lossPct
      ).toBe(100);

      // New hierarchical moveTree
      expect(report.moveTree.asWhite).toHaveLength(1);
      expect(report.moveTree.asWhite[0].san).toBe('e4');
      expect(report.moveTree.asWhite[0].games).toBe(3);
      expect(report.moveTree.asWhite[0].wins).toBe(2);
      expect(report.moveTree.asWhite[0].draws).toBe(1);
      expect(report.moveTree.asWhite[0].children.map((c: { san: string }) => c.san)).toContain('c5');
      expect(report.moveTree.asBlack[0].san).toBe('d4');
      expect(report.moveTree.asBlack[0].children[0].san).toBe('Nf6');
      expect(report.moveTree.asBlack[0].averageElo).toBe(2300);

      // Missing username returns 400
      const badReq = await app.inject({
        method: 'POST',
        url: '/api/opponents/scout',
        payload: {},
      });
      expect(badReq.statusCode).toBe(400);
    } finally {
      fetchSpy.mockRestore();
    }

    // Also verify GET /api/games/opponent-prep local-db fallback returns moveTree & openingBreakdown
    const failSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    try {
      const localRes = await app.inject({
        method: 'GET',
        url: '/api/games/opponent-prep?username=Jair&platform=lichess',
      });
      expect(localRes.statusCode).toBe(200);
      const localReport = JSON.parse(localRes.body);
      expect(localReport.source).toBe('local-db');
      expect(localReport.gamesAnalyzed).toBeGreaterThanOrEqual(1);
      expect(localReport.openingBreakdown.asWhite.length).toBeGreaterThanOrEqual(1);
      expect(localReport.moveTree.asWhite.length).toBeGreaterThanOrEqual(1);
      expect(localReport.moveTree.asWhite[0].san).toBe('e4');
    } finally {
      failSpy.mockRestore();
    }
  });
});

describe('Performance & Caching Invariants (SQLite Pragmas, Cache-Control, Compression, Hot Caches, WS Coalescer)', () => {
  it('activa todos los PRAGMAs de rendimiento en SQLite WAL', () => {
    const db = getDb();
    const journal = db.prepare('PRAGMA journal_mode').get() as { journal_mode?: string } | undefined;
    const sync = db.prepare('PRAGMA synchronous').get() as { synchronous?: number } | undefined;
    const cacheSize = db.prepare('PRAGMA cache_size').get() as { cache_size?: number } | undefined;
    const tempStore = db.prepare('PRAGMA temp_store').get() as { temp_store?: number } | undefined;
    const mmap = db.prepare('PRAGMA mmap_size').get() as { mmap_size?: number } | undefined;

    expect(String(journal?.journal_mode ?? '').toLowerCase()).toBe('wal');
    expect(Number(sync?.synchronous)).toBe(1); // NORMAL
    expect(Number(cacheSize?.cache_size)).toBe(-16000);
    expect(Number(tempStore?.temp_store)).toBe(2); // MEMORY
    if (mmap?.mmap_size !== undefined) {
      expect(Number(mmap.mmap_size)).toBe(67108864);
    }
  });

  it('mantiene caché write-through en /api/profile e invalida limpiamente en mutaciones y cachés calientes de puzzles/ECO', async () => {
    const db = getDb();

    // 1. GET /api/profile populates the in-memory write-through cache
    const first = await app.inject({ method: 'GET', url: '/api/profile' });
    expect(first.statusCode).toBe(200);
    const firstProfile = JSON.parse(first.body);
    expect(getCachedProfile(db.dbPath)?.displayName).toBe(firstProfile.displayName);

    // 2. PATCH /api/profile writes through immediately so next GET reflects the new value
    const nextName = 'PerfCheckPlayer';
    const patchRes = await app.inject({
      method: 'PATCH',
      url: '/api/profile',
      payload: { displayName: nextName },
    });
    expect(patchRes.statusCode).toBe(200);
    expect(getCachedProfile(db.dbPath)?.displayName).toBe(nextName);

    const afterPatch = await app.inject({ method: 'GET', url: '/api/profile' });
    expect(afterPatch.statusCode).toBe(200);
    expect(JSON.parse(afterPatch.body).displayName).toBe(nextName);

    // 3. Puzzle attempt mutates tactical_rating + daily_logs and invalidates both profile & puzzle stats caches
    const statsBefore = JSON.parse((await app.inject({ method: 'GET', url: '/api/puzzles/stats' })).body);
    const attemptRes = await app.inject({
      method: 'POST',
      url: '/api/puzzles/attempt',
      payload: {
        puzzleId: 'perf-cache-puz-1',
        mode: 'adaptive',
        solved: true,
        timeMs: 1200,
        puzzleRating: 1200,
      },
    });
    expect(attemptRes.statusCode).toBe(200);
    const attemptBody = JSON.parse(attemptRes.body);
    expect(getCachedProfile(db.dbPath)).toBeNull();

    const statsAfter = JSON.parse((await app.inject({ method: 'GET', url: '/api/puzzles/stats' })).body);
    expect(statsAfter.solvedToday).toBe(statsBefore.solvedToday + 1);
    expect(statsAfter.tacticalRating).toBe(attemptBody.ratingAfter);

    const profileAfterAttempt = JSON.parse((await app.inject({ method: 'GET', url: '/api/profile' })).body);
    expect(profileAfterAttempt.tacticalRating).toBe(attemptBody.ratingAfter);

    // 4. ECO lookup & prefix search hit hot in-memory LRU cache (queryMs === 0 on repeat)
    const ecoUrl = '/api/openings/eco/search?eco=C5&limit=10';
    const ecoCold = JSON.parse((await app.inject({ method: 'GET', url: ecoUrl })).body);
    expect(ecoCold.openings.length).toBeGreaterThan(0);
    const ecoHot = JSON.parse((await app.inject({ method: 'GET', url: ecoUrl })).body);
    expect(ecoHot.totalCount).toBe(ecoCold.totalCount);
    expect(ecoHot.queryMs).toBe(0);

    const italianFen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
    const lookupUrl = `/api/openings/eco/lookup?fen=${encodeURIComponent(italianFen)}`;
    const lookupCold = JSON.parse((await app.inject({ method: 'GET', url: lookupUrl })).body);
    expect(lookupCold.opening).not.toBeNull();
    const lookupHot = JSON.parse((await app.inject({ method: 'GET', url: lookupUrl })).body);
    expect(lookupHot.opening.eco).toBe(lookupCold.opening.eco);
    expect(lookupHot.queryMs).toBe(0);

    // Restore display name cleanly
    await app.inject({
      method: 'PATCH',
      url: '/api/profile',
      payload: { displayName: firstProfile.displayName },
    });
  });

  it('aplica Cache-Control diferenciado (/assets, /pieces, /brand, index/SPA) y compresión Brotli/Gzip segura', async () => {
    // 1. JSON > 1 KB compresses with Brotli & Gzip and sets Vary: Accept-Encoding
    const plainEndgames = await app.inject({
      method: 'GET',
      url: '/api/endgames',
      headers: { 'accept-encoding': 'identity' },
    });
    expect(plainEndgames.statusCode).toBe(200);
    expect(plainEndgames.headers['content-encoding']).toBeUndefined();
    expect(String(plainEndgames.headers.vary ?? '').toLowerCase()).toContain('accept-encoding');

    const brEndgames = await app.inject({
      method: 'GET',
      url: '/api/endgames',
      headers: { 'accept-encoding': 'br, gzip' },
    });
    expect(brEndgames.statusCode).toBe(200);
    expect(brEndgames.headers['content-encoding']).toBe('br');
    expect(brEndgames.rawPayload.byteLength).toBeLessThan(plainEndgames.rawPayload.byteLength);
    expect(zlib.brotliDecompressSync(brEndgames.rawPayload).toString('utf8')).toBe(plainEndgames.body);

    const gzEndgames = await app.inject({
      method: 'GET',
      url: '/api/endgames',
      headers: { 'accept-encoding': 'gzip' },
    });
    expect(gzEndgames.statusCode).toBe(200);
    expect(gzEndgames.headers['content-encoding']).toBe('gzip');
    expect(zlib.gunzipSync(gzEndgames.rawPayload).toString('utf8')).toBe(plainEndgames.body);

    // 2. Small JSON (< 1 KB) is NOT unnecessarily compressed
    const smallHealth = await app.inject({
      method: 'GET',
      url: '/api/health',
      headers: { 'accept-encoding': 'br, gzip' },
    });
    expect(smallHealth.statusCode).toBe(200);
    expect(smallHealth.headers['content-encoding']).toBeUndefined();

    // 3. Static asset Cache-Control headers & binary/text compression safety (when apps/web/dist exists)
    if (fs.existsSync(WEB_DIST_DIR)) {
      const pieceRes = await app.inject({
        method: 'GET',
        url: '/pieces/cburnett/wK.svg',
        headers: { 'accept-encoding': 'br, gzip' },
      });
      expect(pieceRes.statusCode).toBe(200);
      expect(pieceRes.headers['cache-control']).toBe('public, max-age=31536000, immutable');

      const brandRes = await app.inject({
        method: 'GET',
        url: '/brand/favicon-64.png',
        headers: { 'accept-encoding': 'br, gzip' },
      });
      expect(brandRes.statusCode).toBe(200);
      expect(brandRes.headers['cache-control']).toBe('public, max-age=86400');
      // Binary PNG must NEVER be re-compressed
      expect(brandRes.headers['content-encoding']).toBeUndefined();

      const assetsDir = path.join(WEB_DIST_DIR, 'assets');
      if (fs.existsSync(assetsDir)) {
        const jsAsset = fs.readdirSync(assetsDir).find((f) => f.endsWith('.js'));
        if (jsAsset) {
          const assetRes = await app.inject({
            method: 'GET',
            url: `/assets/${jsAsset}`,
            headers: { 'accept-encoding': 'br' },
          });
          expect(assetRes.statusCode).toBe(200);
          expect(assetRes.headers['cache-control']).toBe('public, max-age=31536000, immutable');
          expect(assetRes.headers['content-encoding']).toBe('br');
          expect(zlib.brotliDecompressSync(assetRes.rawPayload).byteLength).toBeGreaterThan(1024);
        }
      }

      const rootRes = await app.inject({ method: 'GET', url: '/' });
      expect(rootRes.statusCode).toBe(200);
      expect(rootRes.headers['cache-control']).toBe('no-cache');

      const spaFallbackRes = await app.inject({ method: 'GET', url: '/analyze' });
      expect(spaFallbackRes.statusCode).toBe(200);
      expect(spaFallbackRes.headers['cache-control']).toBe('no-cache');
    }
  });

  it('coalesce ráfagas UCI en createEvalCoalescer y vacía bestmove inmediatamente sin perder la última profundidad', async () => {
    const emitted: EngineWsServerMsg[] = [];
    const coalescer = createEvalCoalescer('stockfish', 40, (msg) => emitted.push(msg));
    const makeEval = (depth: number): EngineEvaluation => ({
      fen: START_FEN,
      depth,
      nodes: depth * 1000,
      nps: 5_000_000,
      lines: [],
      bestMoveUci: 'e2e4',
      engineName: 'Stockfish 19 NNUE',
      engineKind: 'stockfish',
      backend: 'cpu-avx2',
    });

    // Simulate a 20-frame burst within < 2ms
    for (let d = 1; d <= 20; d++) {
      coalescer.enqueue('req-burst', makeEval(d));
    }
    // Leading frame (depth 1) emitted immediately; depths 2..20 coalesced into pending trailing timer
    expect(emitted).toHaveLength(1);
    expect(emitted[0].type === 'eval' && emitted[0].data.depth).toBe(1);

    // Wait for trailing flush -> only latest depth (20) arrives, NOT 19 intermediate frames!
    await new Promise((r) => setTimeout(r, 70));
    expect(emitted).toHaveLength(2);
    expect(emitted[1].type === 'eval' && emitted[1].data.depth).toBe(20);
    expect(emitted[1].type === 'eval' && emitted[1].done).toBe(false);

    // Queue another update then immediately flush final bestmove -> final flushes immediately, pending cancelled
    coalescer.enqueue('req-burst', makeEval(21));
    coalescer.flushFinal('req-burst', makeEval(22));
    expect(emitted).toHaveLength(3);
    expect(emitted[2].type === 'eval' && emitted[2].done).toBe(true);
    expect(emitted[2].type === 'eval' && emitted[2].data.depth).toBe(22);

    await new Promise((r) => setTimeout(r, 60));
    expect(emitted).toHaveLength(3);
  });

  it('materializa puzzles_v y eco_v como BASE TABLE en memoria (no VIEW) con consultas ultrarrápidas', async () => {
    await duckdb.prewarm();
    const status = duckdb.getStatus();
    expect(status.ready).toBe(true);
    expect(status.materialized).toBe(true);
    expect(status.warmed).toBe(true);

    const tables = await duckdb.inspectTables();
    expect(tables).toEqual([
      { tableName: 'eco_v', tableType: 'BASE TABLE' },
      { tableName: 'puzzles_v', tableType: 'BASE TABLE' },
    ]);

    // Warm puzzle queries on materialized RAM table
    const t0 = performance.now();
    const adaptive = await duckdb.queryNextPuzzles({
      mode: 'adaptive',
      minRating: 900,
      maxRating: 1300,
      limit: 1,
    });
    const adaptiveMs = performance.now() - t0;
    expect(adaptive.puzzles).toHaveLength(1);
    expect(adaptiveMs).toBeLessThan(30);

    const themed = await duckdb.queryNextPuzzles({
      mode: 'theme',
      minRating: 900,
      maxRating: 1500,
      theme: 'fork',
      limit: 3,
    });
    expect(themed.puzzles).toHaveLength(3);
    expect(themed.puzzles.every((p) => p.themes.includes('fork'))).toBe(true);

    const blindfold = await duckdb.queryNextPuzzles({
      mode: 'blindfold',
      minRating: 700,
      maxRating: 1200,
      limit: 2,
    });
    expect(blindfold.puzzles).toHaveLength(2);

    const storm = await duckdb.queryNextPuzzles({
      mode: 'storm',
      minRating: 600,
      maxRating: 1400,
      limit: 5,
    });
    expect(storm.puzzles).toHaveLength(5);
    for (let i = 1; i < storm.puzzles.length; i++) {
      expect(storm.puzzles[i].rating).toBeGreaterThanOrEqual(storm.puzzles[i - 1].rating);
    }

    const wpBatch = await duckdb.sampleWoodpeckerPuzzles({
      count: 15,
      minRating: 900,
      maxRating: 1400,
      themes: ['fork', 'pin'],
    });
    expect(wpBatch).toHaveLength(15);

    const byIds = await duckdb.getPuzzlesByIds(wpBatch.slice(0, 5).map((p) => p.id));
    expect(byIds).toHaveLength(5);
    expect(byIds[0].id).toBe(wpBatch[0].id);

    // ECO search + batch EPD lookup backed by RAM catalog
    const ecoSearch = await duckdb.searchEco({ q: 'sicilian', limit: 10 });
    expect(ecoSearch.openings.length).toBe(10);
    expect(ecoSearch.totalCount).toBeGreaterThan(50);
    expect(ecoSearch.queryMs).toBeLessThan(15);

    const ecoSearchWarm = await duckdb.searchEco({ q: 'sicilian', limit: 10 });
    expect(ecoSearchWarm.queryMs).toBe(0);
  });

  it('sirve ETag + 304 Not Modified y Cache-Control en /api/games, /api/broadcasts y endpoints estáticos', async () => {
    // 1. GET /api/games emits weak ETag + Cache-Control and returns 304 on If-None-Match
    const games1 = await app.inject({ method: 'GET', url: '/api/games?limit=20' });
    expect(games1.statusCode).toBe(200);
    const etag1 = String(games1.headers.etag ?? '');
    expect(etag1).toMatch(/^W\/"[0-9a-f]{16}"$/);
    expect(games1.headers['cache-control']).toBe('private, no-cache');

    const games304 = await app.inject({
      method: 'GET',
      url: '/api/games?limit=20',
      headers: { 'if-none-match': etag1 },
    });
    expect(games304.statusCode).toBe(304);
    expect(games304.body).toBe('');

    // Mutating games invalidates the list cache and rotates the ETag immediately
    const createdRes = await app.inject({
      method: 'POST',
      url: '/api/games',
      payload: {
        pgn: '1. d4 d5 2. c4 e6 3. Nc3 Nf6 1-0',
        white: 'ETagWhite',
        black: 'ETagBlack',
      },
    });
    expect(createdRes.statusCode).toBe(200);
    const created = JSON.parse(createdRes.body);

    const games2 = await app.inject({
      method: 'GET',
      url: '/api/games?limit=20',
      headers: { 'if-none-match': etag1 },
    });
    expect(games2.statusCode).toBe(200);
    expect(String(games2.headers.etag ?? '')).not.toBe(etag1);

    await app.inject({ method: 'DELETE', url: `/api/games/${created.id}` });

    // 2. GET /api/broadcasts/:roundId emits ETag + Cache-Control and returns 304 on repeat
    const bRound1 = await app.inject({ method: 'GET', url: '/api/broadcasts/offline-torre-mx-r1' });
    expect(bRound1.statusCode).toBe(200);
    const bEtag = String(bRound1.headers.etag ?? '');
    expect(bEtag).toMatch(/^W\/"[0-9a-f]{16}"$/);
    expect(String(bRound1.headers['cache-control'] ?? '')).toContain('max-age=300');

    const bRound304 = await app.inject({
      method: 'GET',
      url: '/api/broadcasts/offline-torre-mx-r1',
      headers: { 'if-none-match': bEtag },
    });
    expect(bRound304.statusCode).toBe(304);

    // 3. Static ECO & themes endpoints advertise long Cache-Control
    const themesRes = await app.inject({ method: 'GET', url: '/api/puzzles/themes' });
    expect(themesRes.headers['cache-control']).toBe('public, max-age=3600');

    const ecoRes = await app.inject({ method: 'GET', url: '/api/openings/eco/search?limit=5' });
    expect(ecoRes.headers['cache-control']).toBe('public, max-age=3600');

    // 4. Maia-3 deterministic LRU cache returns 0ms on repeat prediction
    const maia1 = await app.inject({
      method: 'POST',
      url: '/api/engines/maia/predict',
      payload: {
        fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
        elo: 1500,
        topK: 4,
      },
    });
    expect(maia1.statusCode).toBe(200);
    const maia2 = await app.inject({
      method: 'POST',
      url: '/api/engines/maia/predict',
      payload: {
        fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
        elo: 1500,
        topK: 4,
      },
    });
    expect(maia2.statusCode).toBe(200);
    expect(JSON.parse(maia2.body).inferenceMs).toBe(0);
    expect(JSON.parse(maia2.body).bestMoveUci).toBe(JSON.parse(maia1.body).bestMoveUci);
  }, 25000);

  it('persists bespoke board styling, split piece sets, and individual per-piece overrides in SQLite', async () => {
    const patchRes = await app.inject({
      method: 'PATCH',
      url: '/api/profile',
      payload: {
        customLightSquare: '#F4EFE4',
        customDarkSquare: '#1F3A5F',
        boardTexture: 'hatch',
        boardFrame: 'classic',
        highlightStyle: 'emerald',
        whitePieceSet: 'bauhaus',
        blackPieceSet: 'inkbit',
        pieceScale: 106,
        pieceShadow: 'crisp',
        whitePieceTint: 'gold',
        blackPieceTint: 'navy',
        pieceOverrides: {
          wQ: { set: 'pixel', tint: 'rose', scale: 112 },
          bN: { set: 'riohacha', scale: 92 },
        },
      },
    });
    expect(patchRes.statusCode).toBe(200);
    const updated = JSON.parse(patchRes.body);
    expect(updated.customLightSquare).toBe('#f4efe4');
    expect(updated.customDarkSquare).toBe('#1f3a5f');
    expect(updated.boardTexture).toBe('hatch');
    expect(updated.boardFrame).toBe('classic');
    expect(updated.highlightStyle).toBe('emerald');
    expect(updated.whitePieceSet).toBe('bauhaus');
    expect(updated.blackPieceSet).toBe('inkbit');
    expect(updated.pieceScale).toBe(106);
    expect(updated.pieceShadow).toBe('crisp');
    expect(updated.whitePieceTint).toBe('gold');
    expect(updated.blackPieceTint).toBe('navy');
    expect(updated.pieceOverrides).toEqual({
      wQ: { set: 'pixel', tint: 'rose', scale: 112 },
      bN: { set: 'riohacha', scale: 92 },
    });

    const getRes = await app.inject({ method: 'GET', url: '/api/profile' });
    expect(getRes.statusCode).toBe(200);
    expect(JSON.parse(getRes.body).pieceOverrides.wQ).toEqual({ set: 'pixel', tint: 'rose', scale: 112 });

    // Validation rejects malformed hex colors & out-of-range scales cleanly
    const badHex = await app.inject({
      method: 'PATCH',
      url: '/api/profile',
      payload: { customLightSquare: 'red' },
    });
    expect(badHex.statusCode).toBe(400);

    const badScale = await app.inject({
      method: 'PATCH',
      url: '/api/profile',
      payload: { pieceScale: 250 },
    });
    expect(badScale.statusCode).toBe(400);

    // Clean reset back to defaults
    const resetRes = await app.inject({
      method: 'PATCH',
      url: '/api/profile',
      payload: {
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
      },
    });
    expect(resetRes.statusCode).toBe(200);
    expect(JSON.parse(resetRes.body).pieceOverrides).toEqual({});
  });

  it('computes null-move opponent threat via POST /api/engines/threat and caches repeat lookups', async () => {
    // Scholar's mate threat position: White threatens Qxf7# if Black passes turn!
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3';
    const res1 = await app.inject({
      method: 'POST',
      url: '/api/engines/threat',
      payload: { fen, depth: 10 },
    });
    expect(res1.statusCode).toBe(200);
    const body1 = JSON.parse(res1.body);
    expect(body1.available).toBe(true);
    expect(body1.threatMoveUci).toBe('h5f7');
    expect(body1.threatMoveSan).toContain('Qxf7');

    // In-check position cleanly returns available: false
    const inCheckRes = await app.inject({
      method: 'POST',
      url: '/api/engines/threat',
      payload: { fen: '4k3/4Q3/4K3/8/8/8/8/8 b - - 0 1', depth: 10 },
    });
    expect(inCheckRes.statusCode).toBe(200);
    expect(JSON.parse(inCheckRes.body).available).toBe(false);
  }, 15000);

  it('indexes game_positions on save/delete, lazily backfills legacy rows, and serves GET /api/games/position', async () => {
    const db = getDb();
    const saveRes = await app.inject({
      method: 'POST',
      url: '/api/games',
      payload: {
        pgn: '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 1-0',
        white: 'IndexWhite',
        black: 'IndexBlack',
        result: '1-0',
        date: '2026-05-12',
      },
    });
    expect(saveRes.statusCode).toBe(200);
    const saved = JSON.parse(saveRes.body);

    const indexedCount = db
      .prepare('SELECT COUNT(*) AS cnt FROM game_positions WHERE game_id = ?')
      .get(saved.id) as { cnt: number };
    expect(Number(indexedCount.cnt)).toBe(10);

    // Query starting position -> returns e4 move stats and the saved game hit
    const startPosRes = await app.inject({
      method: 'GET',
      url: `/api/games/position?fen=${encodeURIComponent(START_FEN)}`,
    });
    expect(startPosRes.statusCode).toBe(200);
    const startPos = JSON.parse(startPosRes.body);
    expect(startPos.epd).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -');
    expect(startPos.totalGames).toBeGreaterThanOrEqual(1);
    const e4Stat = startPos.moves.find((m: { san: string }) => m.san === 'e4');
    expect(e4Stat).toBeDefined();
    expect(e4Stat.whiteWins).toBeGreaterThanOrEqual(1);
    const hit = startPos.games.find((g: { gameId: string }) => g.gameId === saved.id);
    expect(hit).toBeDefined();
    expect(hit.white).toBe('IndexWhite');
    expect(hit.black).toBe('IndexBlack');
    expect(hit.result).toBe('1-0');
    expect(hit.ply).toBe(1);
    expect(hit.moveSan).toBe('e4');

    // Query deeper Najdorf position (after 4... Nf6 -> 5. Nc3)
    const preNc3Fen = 'rnbqkb1r/pp2pppp/3p1n2/8/3NP3/8/PPP2PPP/RNBQKB1R w KQkq - 1 5';
    const deepRes = await app.inject({
      method: 'GET',
      url: `/api/games/position?fen=${encodeURIComponent(preNc3Fen)}`,
    });
    expect(deepRes.statusCode).toBe(200);
    const deepPos = JSON.parse(deepRes.body);
    expect(deepPos.totalGames).toBe(1);
    expect(deepPos.moves).toEqual([{ san: 'Nc3', games: 1, whiteWins: 1, draws: 0, blackWins: 0 }]);
    expect(deepPos.games[0].gameId).toBe(saved.id);
    expect(deepPos.games[0].ply).toBe(9);
    expect(deepPos.games[0].moveSan).toBe('Nc3');

    // Unindexed legacy row inserted directly into `games` is backfilled lazily on query
    const legacyId = `legacy-pos-${Date.now()}`;
    db.prepare(`
      INSERT INTO games (id, source, white, black, result, date, event, time_control, eco, opening_name, pgn, tags)
      VALUES (?, 'local', 'LegacyW', 'LegacyB', '0-1', '2026-05-11', 'Test', '', 'A00', 'Bird Opening', '1. f4 d5 2. Nf3 Nf6 0-1', '[]')
    `).run(legacyId);

    const afterBackfillRes = await app.inject({
      method: 'GET',
      url: `/api/games/position?fen=${encodeURIComponent(START_FEN)}`,
    });
    expect(afterBackfillRes.statusCode).toBe(200);
    const afterBackfill = JSON.parse(afterBackfillRes.body);
    const f4Stat = afterBackfill.moves.find((m: { san: string }) => m.san === 'f4');
    expect(f4Stat).toEqual({ san: 'f4', games: 1, whiteWins: 0, draws: 0, blackWins: 1 });

    // Deleting a game removes its indexed positions immediately
    const delRes = await app.inject({ method: 'DELETE', url: `/api/games/${saved.id}` });
    expect(delRes.statusCode).toBe(200);
    const afterDelCount = db
      .prepare('SELECT COUNT(*) AS cnt FROM game_positions WHERE game_id = ?')
      .get(saved.id) as { cnt: number };
    expect(Number(afterDelCount.cnt)).toBe(0);

    const deepAfterDel = JSON.parse(
      (
        await app.inject({
          method: 'GET',
          url: `/api/games/position?fen=${encodeURIComponent(preNc3Fen)}`,
        })
      ).body
    );
    expect(deepAfterDel.totalGames).toBe(0);
    expect(deepAfterDel.moves).toEqual([]);
    expect(deepAfterDel.games).toEqual([]);

    // Cleanup legacy row
    await app.inject({ method: 'DELETE', url: `/api/games/${legacyId}` });
  });

  it('fast-rejects >7 pieces in <5ms without network and caches/normalizes <=7 pieces in GET /api/endgames/tablebase', async () => {
    clearTablebaseCache();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    try {
      // 1. > 7 pieces (32-piece start position) fast-rejects in < 5ms with zero network calls
      const t0 = performance.now();
      const rejectRes = await app.inject({
        method: 'GET',
        url: `/api/endgames/tablebase?fen=${encodeURIComponent(START_FEN)}`,
      });
      const elapsedMs = performance.now() - t0;
      expect(rejectRes.statusCode).toBe(200);
      expect(elapsedMs).toBeLessThan(5);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(JSON.parse(rejectRes.body)).toEqual({
        available: false,
        pieceCount: 32,
        category: 'unknown',
        dtz: null,
        dtm: null,
        moves: [],
      });

      // 2. <= 7 pieces queries Lichess tablebase, normalizes move perspectives, caps at 8 moves, and caches in LRU
      const endgameFen = '8/4k3/8/4PK2/8/8/8/8 w - - 0 1';
      fetchSpy.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            category: 'win',
            dtz: 13,
            dtm: 15,
            checkmate: false,
            stalemate: false,
            moves: [
              { uci: 'f5g6', san: 'Kg6', category: 'loss', dtz: -12, dtm: -14, zeroing: false },
              { uci: 'e5e6', san: 'e6', category: 'draw', dtz: 0, dtm: null, zeroing: true },
              { uci: 'f5f4', san: 'Kf4', category: 'win', dtz: 10, dtm: 12, zeroing: false },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      );

      const tbRes1 = await app.inject({
        method: 'GET',
        url: `/api/endgames/tablebase?fen=${encodeURIComponent(endgameFen)}`,
      });
      expect(tbRes1.statusCode).toBe(200);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(JSON.parse(tbRes1.body)).toEqual({
        available: true,
        pieceCount: 3,
        category: 'win',
        dtz: 13,
        dtm: 15,
        checkmate: false,
        stalemate: false,
        moves: [
          { uci: 'f5g6', san: 'Kg6', category: 'win', dtz: 12, dtm: 14, zeroing: false },
          { uci: 'e5e6', san: 'e6', category: 'draw', dtz: 0, dtm: null, zeroing: true },
          { uci: 'f5f4', san: 'Kf4', category: 'loss', dtz: -10, dtm: -12, zeroing: false },
        ],
      });

      // Repeat call serves directly from bounded 512-entry LRU without touching fetch
      const tbRes2 = await app.inject({
        method: 'GET',
        url: `/api/endgames/tablebase?fen=${encodeURIComponent(endgameFen)}`,
      });
      expect(tbRes2.statusCode).toBe(200);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(JSON.parse(tbRes2.body).moves[0].san).toBe('Kg6');

      // 3. Offline / network error gracefully returns HTTP 200 available: false (never 500s)
      const offlineFen = '8/8/8/4k3/4P3/4K3/8/8 w - - 0 1';
      fetchSpy.mockRejectedValueOnce(new Error('network down'));
      const offlineRes = await app.inject({
        method: 'GET',
        url: `/api/endgames/tablebase?fen=${encodeURIComponent(offlineFen)}`,
      });
      expect(offlineRes.statusCode).toBe(200);
      expect(JSON.parse(offlineRes.body)).toEqual({
        available: false,
        pieceCount: 3,
        category: 'unknown',
        dtz: null,
        dtm: null,
        moves: [],
      });
    } finally {
      fetchSpy.mockRestore();
      clearTablebaseCache();
      getDb().prepare('DELETE FROM syzygy_cache').run();
    }
  });

  it('persiste soundPack, voiceAnnouncer y soundVolume en /api/profile con validación estricta', async () => {
    const patchOk = await app.inject({
      method: 'PATCH',
      url: '/api/profile',
      payload: { soundPack: 'marble', voiceAnnouncer: false, soundVolume: 64 },
    });
    expect(patchOk.statusCode).toBe(200);
    const updated = JSON.parse(patchOk.body);
    expect(updated.soundPack).toBe('marble');
    expect(updated.voiceAnnouncer).toBe(false);
    expect(updated.soundVolume).toBe(64);

    const badPack = await app.inject({
      method: 'PATCH',
      url: '/api/profile',
      payload: { soundPack: 'chiptune' },
    });
    expect(badPack.statusCode).toBe(400);

    const badVol = await app.inject({
      method: 'PATCH',
      url: '/api/profile',
      payload: { soundVolume: 250 },
    });
    expect(badVol.statusCode).toBe(400);

    // Restore defaults cleanly
    const restore = await app.inject({
      method: 'PATCH',
      url: '/api/profile',
      payload: { soundPack: 'wood', voiceAnnouncer: true, soundVolume: 82 },
    });
    expect(restore.statusCode).toBe(200);
  });

  it('sirve /sounds/* (foley WAV y voces Gemini TTS MP3) con 200, MIME de audio y Cache-Control immutable', async () => {
    const wavRes = await app.inject({ method: 'GET', url: '/sounds/sfx/wood/move_a.wav' });
    expect(wavRes.statusCode).toBe(200);
    expect(wavRes.headers['content-type']).toBe('audio/wav');
    expect(wavRes.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(wavRes.rawPayload.byteLength).toBeGreaterThan(1024);

    const enRes = await app.inject({ method: 'GET', url: '/sounds/voice/en/check.mp3' });
    expect(enRes.statusCode).toBe(200);
    expect(enRes.headers['content-type']).toBe('audio/mpeg');
    expect(enRes.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(enRes.rawPayload.byteLength).toBeGreaterThan(1024);

    const esRes = await app.inject({ method: 'GET', url: '/sounds/voice/es/check.mp3' });
    expect(esRes.statusCode).toBe(200);
    expect(esRes.headers['content-type']).toBe('audio/mpeg');
    expect(esRes.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(esRes.rawPayload.byteLength).toBeGreaterThan(1024);
  });
});

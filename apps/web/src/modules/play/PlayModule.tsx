import { formatSan, type TournamentMatch, type TournamentRecord } from '@escaque/shared';
import { Chess } from 'chess.js';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Flag,
  Infinity as InfinityIcon,
  Microscope,
  Play,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-solid';
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  lazy,
  onCleanup,
  onMount,
  Show,
  Suspense,
} from 'solid-js';
import { type BoardArrow, ChessboardSolid } from '../../components/board/ChessboardSolid';
import {
  DuIconSwapButton,
  DuMagneticSlider,
  DuMatrixThinking,
  DuModal,
  DuPrettyChoice,
  DuSwitch,
} from '../../components/devand/DevandPrimitives';
import { api, apiRequest, isAbortError } from '../../lib/api';
import { lang, tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, openInAnalysis, profile, showToast } from '../../store/appStore';

const LocalTournamentsView = lazy(() =>
  import('./LocalTournamentsView').then((m) => ({ default: m.LocalTournamentsView }))
);

type SparringEngine = 'maia3' | 'stockfish' | 'lc0';
type SkillPresetId = 'casual' | 'club' | 'strong' | 'master' | 'custom';

interface SkillPreset {
  id: Exclude<SkillPresetId, 'custom'>;
  labelEn: string;
  labelEs: string;
  elo: number;
  engine: SparringEngine;
}

const SKILL_TIERS: readonly SkillPreset[] = [
  { id: 'casual', labelEn: 'Casual', labelEs: 'Casual', elo: 1000, engine: 'maia3' },
  { id: 'club', labelEn: 'Club', labelEs: 'Club', elo: 1400, engine: 'maia3' },
  { id: 'strong', labelEn: 'Strong', labelEs: 'Fuerte', elo: 1800, engine: 'maia3' },
  { id: 'master', labelEn: 'Master', labelEs: 'Maestro', elo: 2200, engine: 'stockfish' },
];

interface QuickOpeningPreset {
  id: string;
  eco: string;
  nameEn: string;
  nameEs: string;
  movesEn: string;
  movesEs: string;
  fen: string;
}

const QUICK_OPENINGS: readonly QuickOpeningPreset[] = [
  {
    id: 'start',
    eco: '',
    nameEn: 'Standard',
    nameEs: 'Estándar',
    movesEn: 'Full game from move 1',
    movesEs: 'Partida desde jugada 1',
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  },
  {
    id: 'sicilian',
    eco: 'B30',
    nameEn: 'Sicilian',
    nameEs: 'Siciliana',
    movesEn: '1. e4 c5 2. Nf3 Nc6',
    movesEs: '1. e4 c5 2. Cf3 Cc6',
    fen: 'r1bqkbnr/pp1ppppp/2n5/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
  },
  {
    id: 'italian',
    eco: 'C50',
    nameEn: 'Italian',
    nameEs: 'Italiana',
    movesEn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5',
    movesEs: '1. e4 e5 2. Cf3 Cc6 3. Ac4 Ac5',
    fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
  },
  {
    id: 'qgd',
    eco: 'D37',
    nameEn: "Queen's Gambit",
    nameEs: 'Gambito de Dama',
    movesEn: '1. d4 d5 2. c4 e6 3. Nc3 Nf6',
    movesEs: '1. d4 d5 2. c4 e6 3. Cc3 Cf6',
    fen: 'rnbqkb1r/ppp2ppp/4pn2/3p4/2PP4/2N5/PP2PPPP/R1BQKBNR w KQkq - 2 4',
  },
  {
    id: 'carokann',
    eco: 'B15',
    nameEn: 'Caro-Kann',
    nameEs: 'Caro-Kann',
    movesEn: '1. e4 c6 2. d4 d5 3. Nc3 dxe4',
    movesEs: '1. e4 c6 2. d4 d5 3. Cc3 dxe4',
    fen: 'rnbqkbnr/pp2pppp/2p5/8/3Pp3/2N5/PPP2PPP/R1BQKBNR w KQkq - 0 4',
  },
] as const;

const TIME_CONTROLS = [
  { id: '3+2', code: '3+2', tagEn: 'Blitz', tagEs: 'Blitz', baseSec: 180, incSec: 2 },
  { id: '5+3', code: '5+3', tagEn: 'Blitz', tagEs: 'Blitz', baseSec: 300, incSec: 3 },
  { id: '10+5', code: '10+5', tagEn: 'Rapid', tagEs: 'Rápida', baseSec: 600, incSec: 5 },
  { id: '15+10', code: '15+10', tagEn: 'Rapid', tagEs: 'Rápida', baseSec: 900, incSec: 10 },
  { id: 'none', code: '∞', tagEn: 'Unlimited', tagEs: 'Sin límite', baseSec: 0, incSec: 0 },
] as const;

const START_PIECE_COUNTS: Record<'q' | 'r' | 'b' | 'n' | 'p', number> = {
  q: 1,
  r: 2,
  b: 2,
  n: 2,
  p: 8,
};
const PIECE_VALUES: Record<'q' | 'r' | 'b' | 'n' | 'p', number> = {
  q: 9,
  r: 5,
  b: 3,
  n: 3,
  p: 1,
};
const PIECE_GLYPHS_BLACK: Record<'q' | 'r' | 'b' | 'n' | 'p', string> = {
  q: '♛',
  r: '♜',
  b: '♝',
  n: '♞',
  p: '♟',
};
const PIECE_GLYPHS_WHITE: Record<'q' | 'r' | 'b' | 'n' | 'p', string> = {
  q: '♕',
  r: '♖',
  b: '♗',
  n: '♘',
  p: '♙',
};
const PIECE_ORDER = ['q', 'r', 'b', 'n', 'p'] as const;

interface MaterialSummary {
  capturedByWhite: string;
  capturedByBlack: string;
  whiteAdvantage: number;
}

function computeMaterialSummary(fen: string): MaterialSummary {
  const boardPart = fen.split(' ')[0] ?? '';
  const whiteCount: Record<'q' | 'r' | 'b' | 'n' | 'p', number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };
  const blackCount: Record<'q' | 'r' | 'b' | 'n' | 'p', number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };

  for (const ch of boardPart) {
    const lower = ch.toLowerCase();
    if (lower === 'q' || lower === 'r' || lower === 'b' || lower === 'n' || lower === 'p') {
      if (ch === lower) blackCount[lower] += 1;
      else whiteCount[lower] += 1;
    }
  }

  let capturedByWhite = '';
  let capturedByBlack = '';
  let whiteMat = 0;
  let blackMat = 0;

  for (const p of PIECE_ORDER) {
    whiteMat += whiteCount[p] * PIECE_VALUES[p];
    blackMat += blackCount[p] * PIECE_VALUES[p];

    const missingBlack = Math.max(0, START_PIECE_COUNTS[p] - blackCount[p]);
    const missingWhite = Math.max(0, START_PIECE_COUNTS[p] - whiteCount[p]);
    if (missingBlack > 0) capturedByWhite += PIECE_GLYPHS_BLACK[p].repeat(missingBlack);
    if (missingWhite > 0) capturedByBlack += PIECE_GLYPHS_WHITE[p].repeat(missingWhite);
  }

  return {
    capturedByWhite,
    capturedByBlack,
    whiteAdvantage: whiteMat - blackMat,
  };
}

interface MovePairRow {
  moveNumber: number;
  white?: { san: string; idx: number };
  black?: { san: string; idx: number };
}

function buildMovePairs(moves: readonly string[], startFen: string): MovePairRow[] {
  const parts = startFen.split(' ');
  const startsBlack = parts[1] === 'b';
  let moveNum = Math.max(1, Number.parseInt(parts[5] ?? '1', 10) || 1);
  const rows: MovePairRow[] = [];

  for (let i = 0; i < moves.length; i++) {
    const isBlackPly = startsBlack ? i % 2 === 0 : i % 2 === 1;
    if (!isBlackPly) {
      rows.push({ moveNumber: moveNum, white: { san: moves[i], idx: i } });
    } else if (rows.length > 0 && !rows[rows.length - 1].black) {
      rows[rows.length - 1].black = { san: moves[i], idx: i };
      moveNum += 1;
    } else {
      rows.push({ moveNumber: moveNum, black: { san: moves[i], idx: i } });
      moveNum += 1;
    }
  }
  return rows;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function localizedPlayerName(raw: string | null | undefined): string {
  const trimmed = raw?.trim();
  if (!trimmed || trimmed === 'Jugador' || trimmed === 'Player') {
    return tr('Player', 'Jugador');
  }
  return trimmed;
}

export function PlayModule() {
  const notation = () => profile()?.notation ?? 'en';
  const soundOn = () => boardPrefs().soundEnabled;

  let disposed = false;
  let gameSessionId = 0;
  let moveAbort: AbortController | null = null;
  let movesScrollEl: HTMLDivElement | undefined;

  const cancelMoveRequest = () => {
    moveAbort?.abort();
    moveAbort = null;
  };

  const [tab, setTab] = createSignal<'sparring' | 'tournaments'>('sparring');
  const [tournamentsCount, setTournamentsCount] = createSignal<number>(0);

  // Compact 1-click presets + optional custom engine settings
  const [skillPreset, setSkillPreset] = createSignal<SkillPresetId>('club');
  const [engineKind, setEngineKind] = createSignal<SparringEngine>('maia3');
  const [botElo, setBotElo] = createSignal<number>(1400);
  const [lc0Nodes, setLc0Nodes] = createSignal<number>(400);
  const [playerColor, setPlayerColor] = createSignal<'white' | 'black'>('white');
  const [timeControlId, setTimeControlId] = createSignal<string>('15+10');
  const [presetId, setPresetId] = createSignal<string>('start');
  const [coachMode, setCoachMode] = createSignal(true);
  const [botLabel, setBotLabel] = createSignal('Maia-3');
  const [setupOpen, setSetupOpen] = createSignal(true);

  // Active game
  const [active, setActive] = createSignal(false);
  const [fen, setFen] = createSignal<string>(QUICK_OPENINGS[0].fen);
  const [baseFen, setBaseFen] = createSignal<string>(QUICK_OPENINGS[0].fen);
  const [movesSan, setMovesSan] = createSignal<string[]>([]);
  const [movesUci, setMovesUci] = createSignal<string[]>([]);
  const [lastMove, setLastMove] = createSignal<[string, string] | null>(null);
  const [thinking, setThinking] = createSignal(false);
  const [result, setResult] = createSignal<'1-0' | '0-1' | '1/2-1/2' | null>(null);
  const [resultReason, setResultReason] = createSignal('');
  const [savedGameId, setSavedGameId] = createSignal<string | null>(null);

  const [resignModalOpen, setResignModalOpen] = createSignal(false);
  const [resignOriginEl, setResignOriginEl] = createSignal<HTMLElement | null>(null);

  const [whiteSec, setWhiteSec] = createSignal(900);
  const [blackSec, setBlackSec] = createSignal(900);
  let incSeconds = 10;

  const [coachAlert, setCoachAlert] = createSignal<{
    from: string;
    to: string;
    promotion?: string;
    advice: string;
    bestMoveSan: string;
    bestMoveUci: string;
    cpDrop: number;
  } | null>(null);
  const [hintArrows, setHintArrows] = createSignal<BoardArrow[]>([]);

  const [activeTournamentMatch, setActiveTournamentMatch] = createSignal<{
    tournamentId: string;
    matchId: string;
    opponentName: string;
  } | null>(null);

  onMount(() => {
    onCleanup(() => {
      disposed = true;
      gameSessionId++;
      cancelMoveRequest();
    });
  });

  // Auto-scroll live move list when new moves arrive
  createEffect(() => {
    const count = movesSan().length;
    if (count === 0) return;
    const raf = requestAnimationFrame(() => {
      if (movesScrollEl) movesScrollEl.scrollTop = movesScrollEl.scrollHeight;
    });
    onCleanup(() => cancelAnimationFrame(raf));
  });

  const selectSkillPreset = (id: SkillPresetId) => {
    setSkillPreset(id);
    if (id !== 'custom') {
      const found = SKILL_TIERS.find((p) => p.id === id);
      if (found) {
        setEngineKind(found.engine);
        setBotElo(found.elo);
        setBotLabel(found.engine === 'stockfish' ? 'Stockfish 19' : 'Maia-3');
      }
    }
  };

  const finishGame = async (
    finalRes: '1-0' | '0-1' | '1/2-1/2',
    reason: string,
    sanHistory: string[],
    startFen: string
  ) => {
    if (disposed) return;
    cancelMoveRequest();
    setResult(finalRes);
    setResultReason(reason);
    setActive(false);
    setThinking(false);
    playChessSound('finish', soundOn());

    const chess = new Chess(startFen);
    for (const s of sanHistory) {
      try {
        chess.move(s);
      } catch {
        break;
      }
    }
    const pgn = chess.pgn();
    const eloDesc = engineKind() === 'lc0' ? `Lc0 GPU (${lc0Nodes()}n)` : `${botLabel()} (${botElo()} Elo)`;
    const humanName = localizedPlayerName(profile()?.displayName);
    const whiteName = playerColor() === 'white' ? humanName : eloDesc;
    const blackName = playerColor() === 'black' ? humanName : eloDesc;

    try {
      const tMatch = activeTournamentMatch();
      const saved = await api.post<{ id: string }>('/api/games', {
        source: tMatch ? 'tournament' : 'sparring',
        white: whiteName,
        black: blackName,
        whiteElo: playerColor() === 'white' ? profile()?.estimatedElo : botElo(),
        blackElo: playerColor() === 'black' ? profile()?.estimatedElo : botElo(),
        result: finalRes,
        event: tMatch
          ? tr(`Local Tournament vs ${tMatch.opponentName}`, `Torneo local vs ${tMatch.opponentName}`)
          : tr(`Game vs ${eloDesc}`, `Partida vs ${eloDesc}`),
        timeControl: timeControlId(),
        pgn,
      });
      if (disposed) return;
      setSavedGameId(saved.id);

      if (tMatch) {
        await api.post(`/api/tournaments/${tMatch.tournamentId}/matches/${tMatch.matchId}/result`, {
          result: finalRes,
          pgn,
          gameId: saved.id,
        });
        setActiveTournamentMatch(null);
        showToast(tr('Match result saved to tournament table.', 'Resultado guardado en la tabla.'), 'ok');
      }
    } catch {
      // ignore save error
    }
  };

  createEffect(() => {
    if (!active() || result() || timeControlId() === 'none') return;
    const turn = fen().split(' ')[1];
    const id = window.setInterval(() => {
      if (turn === 'w') {
        setWhiteSec((s) => {
          if (s <= 1) {
            void finishGame(
              '0-1',
              tr('White ran out of time', 'Tiempo agotado de Blancas'),
              movesSan(),
              baseFen()
            );
            return 0;
          }
          return s - 1;
        });
      } else {
        setBlackSec((s) => {
          if (s <= 1) {
            void finishGame(
              '1-0',
              tr('Black ran out of time', 'Tiempo agotado de Negras'),
              movesSan(),
              baseFen()
            );
            return 0;
          }
          return s - 1;
        });
      }
    }, 1000);
    onCleanup(() => window.clearInterval(id));
  });

  const requestBotMove = async (
    currentFen: string,
    currentSan: string[],
    currentUci: string[],
    startFen: string,
    eng: SparringEngine,
    elo: number,
    sessionId: number
  ) => {
    cancelMoveRequest();
    const ac = new AbortController();
    moveAbort = ac;
    setThinking(true);
    try {
      const res = await apiRequest<{ moveUci: string | null }>('/api/sparring/move', {
        method: 'POST',
        signal: ac.signal,
        body: JSON.stringify({
          fen: currentFen,
          opponentKind: eng,
          engine: eng,
          elo,
          nodesLimit: eng === 'lc0' ? lc0Nodes() : undefined,
          priorMoves: startFen === QUICK_OPENINGS[0].fen ? currentUci : undefined,
        }),
      });
      if (disposed || ac.signal.aborted || sessionId !== gameSessionId) return;

      if (res.moveUci && res.moveUci.length >= 4) {
        const chess = new Chess(currentFen);
        const mv = chess.move({
          from: res.moveUci.slice(0, 2),
          to: res.moveUci.slice(2, 4),
          promotion: res.moveUci[4] ?? 'q',
        });
        if (mv) {
          const nextSan = [...currentSan, mv.san];
          const nextUci = [...currentUci, `${mv.from}${mv.to}${mv.promotion ?? ''}`];
          setFen(chess.fen());
          setMovesSan(nextSan);
          setMovesUci(nextUci);
          setLastMove([mv.from, mv.to]);
          if (mv.color === 'w') setWhiteSec((s) => s + incSeconds);
          else setBlackSec((s) => s + incSeconds);

          playChessSound(chess.inCheck() ? 'check' : mv.captured ? 'capture' : 'move', soundOn());

          if (chess.isCheckmate()) {
            await finishGame(
              mv.color === 'w' ? '1-0' : '0-1',
              tr('Checkmate', 'Jaque mate'),
              nextSan,
              startFen
            );
          } else if (chess.isDraw() || chess.isStalemate()) {
            await finishGame('1/2-1/2', tr('Draw', 'Tablas'), nextSan, startFen);
          }
        }
      }
    } catch (err) {
      if (!isAbortError(err)) {
        showToast(tr('Engine move failed. Try again.', 'No se pudo obtener respuesta del motor.'), 'err');
      }
    } finally {
      if (!disposed && sessionId === gameSessionId) setThinking(false);
    }
  };

  const startSparring = (overrides?: {
    presetId?: string;
    color?: 'white' | 'black';
    engine?: SparringEngine;
    elo?: number;
    label?: string;
    tournamentMatch?: { tournamentId: string; matchId: string; opponentName: string } | null;
  }) => {
    cancelMoveRequest();
    const sessionId = ++gameSessionId;
    const chosenPresetId = overrides?.presetId ?? presetId();
    const preset = QUICK_OPENINGS.find((p) => p.id === chosenPresetId) ?? QUICK_OPENINGS[0];
    const tc = TIME_CONTROLS.find((item) => item.id === timeControlId()) ?? TIME_CONTROLS[3];
    const col = overrides?.color ?? playerColor();
    const eng = overrides?.engine ?? engineKind();
    const elo = overrides?.elo ?? botElo();
    const label =
      overrides?.label ?? (eng === 'maia3' ? 'Maia-3' : eng === 'lc0' ? 'Lc0 GPU' : 'Stockfish 19');

    setPresetId(preset.id);
    setPlayerColor(col);
    setEngineKind(eng);
    setBotElo(elo);
    setBotLabel(label);
    setActiveTournamentMatch(overrides?.tournamentMatch ?? null);

    setBaseFen(preset.fen);
    setFen(preset.fen);
    setMovesSan([]);
    setMovesUci([]);
    setLastMove(null);
    setResult(null);
    setResultReason('');
    setSavedGameId(null);
    setCoachAlert(null);
    setHintArrows([]);
    setThinking(false);
    setWhiteSec(tc.baseSec);
    setBlackSec(tc.baseSec);
    incSeconds = tc.incSec;
    setActive(true);
    setSetupOpen(false);
    setTab('sparring');

    const turnIsWhite = preset.fen.split(' ')[1] === 'w';
    if ((col === 'black' && turnIsWhite) || (col === 'white' && !turnIsWhite)) {
      void requestBotMove(preset.fen, [], [], preset.fen, eng, elo, sessionId);
    }
  };

  const commitPlayerMove = async (from: string, to: string, promotion?: string) => {
    const sessionId = gameSessionId;
    const chess = new Chess(fen());
    const mv = chess.move({ from, to, promotion: promotion ?? 'q' });
    if (!mv) return;

    const uci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
    const nextSan = [...movesSan(), mv.san];
    const nextUci = [...movesUci(), uci];
    const nextFen = chess.fen();

    setFen(nextFen);
    setMovesSan(nextSan);
    setMovesUci(nextUci);
    setLastMove([mv.from, mv.to]);
    setCoachAlert(null);
    setHintArrows([]);
    if (mv.color === 'w') setWhiteSec((s) => s + incSeconds);
    else setBlackSec((s) => s + incSeconds);

    playChessSound(chess.inCheck() ? 'check' : mv.captured ? 'capture' : 'move', soundOn());

    if (chess.isCheckmate()) {
      await finishGame(mv.color === 'w' ? '1-0' : '0-1', tr('Checkmate', 'Jaque mate'), nextSan, baseFen());
      return;
    }
    if (chess.isDraw() || chess.isStalemate()) {
      await finishGame('1/2-1/2', tr('Draw', 'Tablas'), nextSan, baseFen());
      return;
    }

    await requestBotMove(nextFen, nextSan, nextUci, baseFen(), engineKind(), botElo(), sessionId);
  };

  const handleBoardMove = async (from: string, to: string, promotion?: string) => {
    if (!active() || thinking() || result()) return;
    const sessionId = gameSessionId;
    if (coachMode()) {
      cancelMoveRequest();
      const ac = new AbortController();
      moveAbort = ac;
      setThinking(true);
      try {
        const uci = `${from}${to}${promotion ?? ''}`;
        const check = await apiRequest<{
          isBlunder?: boolean;
          warning?: boolean;
          cpLoss?: number;
          cpDrop?: number;
          bestMoveUci: string;
          bestMoveSan: string;
          advice?: string;
          coach?: { headline?: string; explanation?: string; actionTip?: string };
        }>('/api/sparring/coach-check', {
          method: 'POST',
          signal: ac.signal,
          body: JSON.stringify({
            fenBefore: fen(),
            candidateMoveUci: uci,
            userMoveUci: uci,
            notation: notation(),
          }),
        });
        if (disposed || ac.signal.aborted || sessionId !== gameSessionId) return;

        if (check.isBlunder || check.warning) {
          playChessSound('wrong', soundOn());
          setCoachAlert({
            from,
            to,
            promotion,
            advice:
              check.coach?.explanation ||
              check.advice ||
              tr(
                'That move gives away tactical advantage. Check your opponent’s threats.',
                'Esta jugada cede ventaja táctica. Revisa las amenazas del rival.'
              ),
            bestMoveSan: check.bestMoveSan,
            bestMoveUci: check.bestMoveUci,
            cpDrop: check.cpLoss ?? check.cpDrop ?? 200,
          });
          setThinking(false);
          return;
        }
      } catch (err) {
        if (isAbortError(err)) return;
        // continue if coach check fails
      }
      if (disposed || sessionId !== gameSessionId) return;
      setThinking(false);
    }
    await commitPlayerMove(from, to, promotion);
  };

  const launchTournamentMatch = (tourn: TournamentRecord, m: TournamentMatch) => {
    const humanIsWhite = m.whiteId === 'human';
    const oppId = humanIsWhite ? m.blackId : m.whiteId;
    const opp = tourn.participants.find((p) => p.id === oppId);
    if (!opp) return;
    setCoachMode(false);
    startSparring({
      presetId: 'start',
      color: humanIsWhite ? 'white' : 'black',
      engine: opp.engineKind === 'stockfish' ? 'stockfish' : opp.engineKind === 'lc0' ? 'lc0' : 'maia3',
      elo: opp.elo,
      label: opp.name,
      tournamentMatch: { tournamentId: tourn.id, matchId: m.id, opponentName: opp.name },
    });
  };

  const currentPgn = createMemo(() => {
    const c = new Chess(baseFen());
    for (const s of movesSan()) c.move(s);
    return c.pgn();
  });

  const material = createMemo(() => computeMaterialSummary(fen()));
  const movePairs = createMemo(() => buildMovePairs(movesSan(), baseFen()));
  const latestPlyIdx = () => movesSan().length - 1;
  const turnChar = () => fen().split(' ')[1];
  const hasLiveSession = () => active() || movesSan().length > 0 || Boolean(result());

  const topIsWhite = () => playerColor() === 'black';
  const topClock = () => (topIsWhite() ? whiteSec() : blackSec());
  const bottomClock = () => (topIsWhite() ? blackSec() : whiteSec());
  const topTurn = () => active() && !result() && (topIsWhite() ? turnChar() === 'w' : turnChar() === 'b');
  const bottomTurn = () => active() && !result() && (topIsWhite() ? turnChar() === 'b' : turnChar() === 'w');

  const topCaptured = () => (topIsWhite() ? material().capturedByWhite : material().capturedByBlack);
  const bottomCaptured = () => (topIsWhite() ? material().capturedByBlack : material().capturedByWhite);
  const topAdv = () => (topIsWhite() ? material().whiteAdvantage : -material().whiteAdvantage);
  const bottomAdv = () => (topIsWhite() ? -material().whiteAdvantage : material().whiteAdvantage);

  const selectedTimeControl = createMemo(
    () => TIME_CONTROLS.find((item) => item.id === timeControlId()) ?? TIME_CONTROLS[3]
  );

  const activeOpening = createMemo(
    () => QUICK_OPENINGS.find((o) => o.id === presetId()) ?? QUICK_OPENINGS[0]
  );

  const sideOptions = createMemo<ReadonlyArray<{ id: 'white' | 'black'; label: string }>>(() => [
    { id: 'white', label: tr('White', 'Blancas') },
    { id: 'black', label: tr('Black', 'Negras') },
  ]);

  return (
    <div class="space-y-2.5">
      {/* Whisper-quiet 28px segmented mode strip (ZERO bulky double-deck tab bar!) */}
      <div class="flex flex-wrap items-center justify-between gap-2">
        <fieldset
          aria-label={tr('Play modes', 'Modos de juego')}
          class="dc-toggle-group h-7 border-0 m-0 min-w-0 max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <button
            type="button"
            class="dc-toggle-pill shrink-0 whitespace-nowrap"
            data-active={tab() === 'sparring' ? 'true' : 'false'}
            aria-pressed={tab() === 'sparring' ? 'true' : 'false'}
            onClick={() => setTab('sparring')}
          >
            {tr('Quick Game', 'Partida rápida')}
          </button>
          <button
            type="button"
            class="dc-toggle-pill shrink-0 whitespace-nowrap"
            data-active={tab() === 'tournaments' ? 'true' : 'false'}
            aria-pressed={tab() === 'tournaments' ? 'true' : 'false'}
            onPointerOver={() => void LocalTournamentsView.preload()}
            onFocus={() => void LocalTournamentsView.preload()}
            onClick={() => setTab('tournaments')}
          >
            <span>{tr('Local Tournaments', 'Torneos locales')}</span>
            <Show when={tournamentsCount() > 0}>
              <span class="rounded px-1 text-[10px] font-semibold bg-[var(--bg-surface)] text-[var(--text-secondary)] tabular-nums">
                {tournamentsCount()}
              </span>
            </Show>
          </button>
        </fieldset>

        <Show when={tab() === 'sparring' && hasLiveSession()}>
          <span class="text-[12px] text-[var(--text-muted)] tabular-nums">
            {lang() === 'es' ? activeOpening().nameEs : activeOpening().nameEn}
            <Show when={activeOpening().eco}>{` · ${activeOpening().eco}`}</Show>
          </span>
        </Show>
      </div>

      <Show
        when={tab() === 'sparring'}
        fallback={
          <Suspense
            fallback={
              <div
                role="status"
                aria-busy="true"
                class="grid grid-cols-1 gap-4 lg:grid-cols-12"
                aria-label={tr('Loading tournaments…', 'Cargando torneos…')}
              >
                <div class="rounded-[14px] bg-[var(--bg-surface)] h-64 opacity-70 lg:col-span-4" />
                <div class="rounded-[14px] bg-[var(--bg-surface)] h-64 opacity-55 lg:col-span-8" />
              </div>
            }
          >
            <LocalTournamentsView
              timeControlId={timeControlId()}
              onLaunchMatch={launchTournamentMatch}
              onCountChange={setTournamentsCount}
            />
          </Suspense>
        }
      >
        {/* QUICK GAME — LUSH 600px BOARD + USEFUL RIGHT RAIL (ZERO EMPTY BLACK PLACEHOLDER!) */}
        <div class="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
          {/* Left column: Opponent strip + Lush Chessboard + Player strip */}
          <div class="flex flex-col items-center xl:col-span-7">
            <div
              class="flex w-full flex-col gap-2"
              style={{ 'max-width': 'min(calc(100dvh - 180px), 600px)' }}
            >
              {/* Top Opponent Bar */}
              <div class="flex w-full items-center justify-between gap-2 rounded-[11px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] px-3.5 py-2">
                <div class="flex min-w-0 items-center gap-2">
                  <span
                    class="inline-block h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-[var(--border-strong)]"
                    style={{ background: topIsWhite() ? '#f4f2ec' : '#23262c' }}
                    aria-hidden="true"
                  />
                  <span class="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                    {botLabel()}
                  </span>
                  <span class="rounded-[6px] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] tabular-nums shrink-0">
                    {engineKind() === 'lc0' ? `${lc0Nodes()} ${tr('nodes', 'nodos')}` : `${botElo()} Elo`}
                  </span>
                  <Show when={topCaptured()}>
                    <span
                      class="hidden sm:inline-flex items-center gap-1 text-[13px] leading-none tracking-[-0.08em] text-[var(--text-secondary)]"
                      title={tr('Captured pieces', 'Piezas capturadas')}
                    >
                      <span>{topCaptured()}</span>
                      <Show when={topAdv() > 0}>
                        <span class="ml-0.5 text-[11px] font-semibold tracking-normal text-[var(--text-muted)] tabular-nums">
                          +{topAdv()}
                        </span>
                      </Show>
                    </span>
                  </Show>
                  <Show when={thinking()}>
                    <DuMatrixThinking label={tr('Thinking…', 'Pensando…')} />
                  </Show>
                </div>
                <Show when={timeControlId() !== 'none'}>
                  <span
                    class={`rounded-[7px] px-2.5 py-0.5 text-[14px] font-semibold tabular-nums shrink-0 transition-colors ${
                      topTurn()
                        ? 'bg-[var(--dc-active-bg)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--dc-active-border)]'
                        : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                    style={{ 'font-family': 'var(--app-mono-font)' }}
                  >
                    {formatClock(topClock())}
                  </span>
                </Show>
              </div>

              <ChessboardSolid
                fen={fen()}
                orientation={playerColor()}
                interactive={active() && !thinking() && !result() && !coachAlert()}
                movableColor={playerColor()}
                lastMove={lastMove()}
                arrows={hintArrows()}
                onMove={(f, t, p) => void handleBoardMove(f, t, p)}
                maxWidth={600}
              />

              {/* Bottom Player Bar */}
              <div class="flex w-full items-center justify-between gap-2 rounded-[11px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] px-3.5 py-2">
                <div class="flex min-w-0 items-center gap-2">
                  <span
                    class="inline-block h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-[var(--border-strong)]"
                    style={{ background: topIsWhite() ? '#23262c' : '#f4f2ec' }}
                    aria-hidden="true"
                  />
                  <span class="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                    {localizedPlayerName(profile()?.displayName)}
                  </span>
                  <Show when={coachMode()}>
                    <span
                      class="inline-flex items-center gap-1 rounded-[6px] px-1.5 py-0.5 text-[11px] font-medium shrink-0"
                      style={{
                        background: 'color-mix(in oklab, var(--state-good) 12%, var(--bg-elevated))',
                        color: 'var(--state-good)',
                      }}
                    >
                      <ShieldCheck class="h-3 w-3" aria-hidden="true" />
                      <span>{tr('Coach', 'Coach')}</span>
                    </span>
                  </Show>
                  <Show when={bottomCaptured()}>
                    <span
                      class="hidden sm:inline-flex items-center gap-1 text-[13px] leading-none tracking-[-0.08em] text-[var(--text-secondary)]"
                      title={tr('Captured pieces', 'Piezas capturadas')}
                    >
                      <span>{bottomCaptured()}</span>
                      <Show when={bottomAdv() > 0}>
                        <span class="ml-0.5 text-[11px] font-semibold tracking-normal text-[var(--text-muted)] tabular-nums">
                          +{bottomAdv()}
                        </span>
                      </Show>
                    </span>
                  </Show>
                </div>
                <Show when={timeControlId() !== 'none'}>
                  <span
                    class={`rounded-[7px] px-2.5 py-0.5 text-[14px] font-semibold tabular-nums shrink-0 transition-colors ${
                      bottomTurn()
                        ? 'bg-[var(--dc-active-bg)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--dc-active-border)]'
                        : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                    style={{ 'font-family': 'var(--app-mono-font)' }}
                  >
                    {formatClock(bottomClock())}
                  </span>
                </Show>
              </div>
            </div>
          </div>

          {/* Right column: Pre-game = Setup + Quick Opening Starter; Live = Active Controls + Material + Coach + Move List */}
          <div
            class={`flex flex-col gap-3 xl:col-span-5 ${
              hasLiveSession() ? 'xl:h-[min(calc(100dvh-116px),692px)]' : ''
            }`}
          >
            {/* Collapsible Match Setup Surface */}
            <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-3.5 space-y-3 shrink-0">
              <div class="flex items-center justify-between gap-2">
                <span class="text-[13px] font-semibold tracking-[-0.01em] text-[var(--text-primary)] truncate">
                  {active() && !setupOpen()
                    ? `${botLabel()} · ${engineKind() === 'lc0' ? `${lc0Nodes()}n` : `${botElo()} Elo`} · ${selectedTimeControl().code}`
                    : tr('Match Setup', 'Configurar partida')}
                </span>

                <div class="flex items-center gap-1.5 shrink-0">
                  <Show when={setupOpen()}>
                    <button
                      type="button"
                      aria-pressed={skillPreset() === 'custom' ? 'true' : 'false'}
                      onClick={() => selectSkillPreset(skillPreset() === 'custom' ? 'club' : 'custom')}
                      class={`inline-flex h-7 items-center gap-1 rounded-[7px] px-2 text-[11.5px] font-medium cursor-pointer transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.97] ${
                        skillPreset() === 'custom'
                          ? 'bg-[var(--dc-active-bg)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--dc-active-border)]'
                          : 'bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <SlidersHorizontal class="h-3 w-3" aria-hidden="true" />
                      <span>{tr('Custom', 'A medida')}</span>
                    </button>
                  </Show>
                  <Show when={hasLiveSession()}>
                    <button
                      type="button"
                      onClick={() => setSetupOpen((open) => !open)}
                      class="inline-flex h-7 items-center gap-1 rounded-[7px] bg-transparent px-2 text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-[background-color,color,transform] duration-150 active:scale-[0.97] cursor-pointer"
                      aria-expanded={setupOpen() ? 'true' : 'false'}
                    >
                      <span>{setupOpen() ? tr('Hide', 'Ocultar') : tr('Setup', 'Ajustes')}</span>
                      <Show
                        when={setupOpen()}
                        fallback={<ChevronDown class="h-3.5 w-3.5" aria-hidden="true" />}
                      >
                        <ChevronUp class="h-3.5 w-3.5" aria-hidden="true" />
                      </Show>
                    </button>
                  </Show>
                </div>
              </div>

              <Show
                when={setupOpen()}
                fallback={
                  /* Compact Active-Game Controls */
                  <div class="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => startSparring()}
                      class="inline-flex h-8 items-center justify-center gap-1.5 rounded-[8px] bg-[var(--bg-elevated)] px-3 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-[background-color,transform] duration-150 active:scale-[0.97] cursor-pointer"
                    >
                      <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{tr('New Game', 'Nueva partida')}</span>
                    </button>
                    <Show when={active() && !result()}>
                      <button
                        type="button"
                        onClick={(e) => {
                          setResignOriginEl(e.currentTarget);
                          setResignModalOpen(true);
                        }}
                        class="inline-flex h-8 items-center justify-center gap-1.5 rounded-[8px] px-3 text-[12.5px] font-medium transition-[background-color,transform] duration-150 active:scale-[0.97] cursor-pointer"
                        style={{
                          background: 'color-mix(in oklab, var(--state-danger) 12%, var(--bg-elevated))',
                          color: 'var(--state-danger)',
                        }}
                      >
                        <Flag class="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tr('Resign', 'Rendirse')}</span>
                      </button>
                    </Show>
                    <div class="ml-auto">
                      <DuSwitch checked={coachMode()} onChange={setCoachMode} label={tr('Coach', 'Coach')} />
                    </div>
                  </div>
                }
              >
                {/* Opponent Skill Tiers — Smooth Tonal Tiles */}
                <div class="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  <For each={SKILL_TIERS}>
                    {(preset) => {
                      const selected = () => skillPreset() === preset.id;
                      return (
                        <button
                          type="button"
                          aria-pressed={selected() ? 'true' : 'false'}
                          onClick={() => selectSkillPreset(preset.id)}
                          class={`flex flex-col items-start gap-0.5 rounded-[10px] border-0 px-2.5 py-2 text-left cursor-pointer transition-[background-color,box-shadow,transform] duration-150 active:scale-[0.97] ${
                            selected()
                              ? 'bg-[var(--dc-active-soft)] ring-1 ring-inset ring-[var(--accent)]'
                              : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          <span class="text-[12.5px] font-semibold text-[var(--text-primary)] leading-tight">
                            {lang() === 'es' ? preset.labelEs : preset.labelEn}
                          </span>
                          <span class="text-[11px] text-[var(--text-muted)] tabular-nums leading-tight">
                            {preset.elo}
                          </span>
                        </button>
                      );
                    }}
                  </For>
                </div>

                {/* Optional Custom Engine & Strength */}
                <Show when={skillPreset() === 'custom'}>
                  <div class="space-y-2.5 rounded-[10px] bg-[var(--bg-elevated)] p-3">
                    <DuPrettyChoice
                      ariaLabel={tr('Opponent engine', 'Motor rival')}
                      value={engineKind()}
                      onChange={(val) => {
                        setEngineKind(val);
                        if (val === 'stockfish' && botElo() < 1320) setBotElo(1400);
                      }}
                      options={[
                        { id: 'maia3', label: 'Maia-3', accent: 'var(--engine-maia)' },
                        { id: 'stockfish', label: 'Stockfish 19', accent: 'var(--engine-sf)' },
                        { id: 'lc0', label: 'Lc0 GPU', accent: 'var(--engine-lc0)' },
                      ]}
                    />

                    <Show
                      when={engineKind() !== 'lc0'}
                      fallback={
                        <DuMagneticSlider
                          label={tr('GPU nodes', 'Nodos GPU')}
                          min={100}
                          max={2000}
                          step={100}
                          value={lc0Nodes()}
                          unit={tr('nodes', 'nodos')}
                          accentColor="var(--engine-lc0)"
                          onChange={setLc0Nodes}
                        />
                      }
                    >
                      <DuMagneticSlider
                        label={tr('Strength', 'Fuerza')}
                        min={engineKind() === 'stockfish' ? 1320 : 600}
                        max={engineKind() === 'stockfish' ? 3190 : 2600}
                        step={50}
                        value={botElo()}
                        unit="Elo"
                        onChange={setBotElo}
                      />
                    </Show>
                  </div>
                </Show>

                {/* Time Control Segmented Chips */}
                <div class="space-y-1.5">
                  <span class="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                    {tr('Time control', 'Ritmo de juego')}
                  </span>
                  <fieldset
                    aria-label={tr('Time control', 'Ritmo de juego')}
                    class="grid grid-cols-3 gap-1.5 sm:grid-cols-5 border-0 m-0 p-0 min-w-0"
                  >
                    <For each={TIME_CONTROLS}>
                      {(tc) => {
                        const selected = () => timeControlId() === tc.id;
                        return (
                          <button
                            type="button"
                            aria-pressed={selected() ? 'true' : 'false'}
                            onClick={() => setTimeControlId(tc.id)}
                            class={`flex flex-col items-center justify-center gap-0.5 rounded-[9px] border-0 px-1.5 py-1.5 cursor-pointer transition-[background-color,box-shadow,transform] duration-150 active:scale-[0.97] ${
                              selected()
                                ? 'bg-[var(--dc-active-soft)] ring-1 ring-inset ring-[var(--accent)]'
                                : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)]'
                            }`}
                          >
                            <span class="text-[12.5px] font-semibold text-[var(--text-primary)] tabular-nums leading-tight flex items-center">
                              <Show when={tc.id !== 'none'} fallback={<InfinityIcon class="h-3.5 w-3.5" />}>
                                {tc.code}
                              </Show>
                            </span>
                            <span class="text-[10.5px] text-[var(--text-muted)] leading-tight truncate max-w-full">
                              {lang() === 'es' ? tc.tagEs : tc.tagEn}
                            </span>
                          </button>
                        );
                      }}
                    </For>
                  </fieldset>
                </div>

                {/* Play As + Coach Switch */}
                <div class="flex flex-wrap items-center justify-between gap-2.5">
                  <div class="flex items-center gap-2">
                    <span class="text-[11.5px] font-medium text-[var(--text-secondary)]">
                      {tr('Side', 'Color')}
                    </span>
                    <fieldset
                      aria-label={tr('Your piece color', 'Tu color')}
                      class="inline-flex items-center gap-0.5 rounded-[8px] bg-[var(--bg-elevated)] p-0.5 border-0 m-0 min-w-0"
                    >
                      <For each={sideOptions()}>
                        {(opt) => {
                          const selected = () => playerColor() === opt.id;
                          return (
                            <button
                              type="button"
                              aria-pressed={selected() ? 'true' : 'false'}
                              onClick={() => setPlayerColor(opt.id)}
                              class={`inline-flex h-7 items-center gap-1.5 rounded-[6px] px-2.5 text-[12px] font-medium cursor-pointer transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.97] ${
                                selected()
                                  ? 'bg-[var(--dc-active-bg)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--dc-active-border)]'
                                  : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <span
                                class="inline-block h-2 w-2 rounded-full ring-1 ring-[var(--border-strong)]"
                                style={{ background: opt.id === 'white' ? '#f4f2ec' : '#23262c' }}
                                aria-hidden="true"
                              />
                              <span>{opt.label}</span>
                            </button>
                          );
                        }}
                      </For>
                    </fieldset>
                  </div>

                  <DuSwitch
                    checked={coachMode()}
                    onChange={setCoachMode}
                    label={tr('Coach hints', 'Pistas Coach')}
                  />
                </div>

                {/* Calm Primary Action Row */}
                <div class="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => startSparring()}
                    class="inline-flex h-9 items-center justify-center gap-1.5 rounded-[9px] px-4 text-[13px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.98]"
                    style={{
                      background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                      color: 'var(--md-sys-color-on-primary)',
                    }}
                  >
                    <Play class="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {active() ? tr('New Game', 'Nueva partida') : tr('Start Game', 'Iniciar partida')}
                    </span>
                  </button>
                  <Show when={active() && !result()}>
                    <button
                      type="button"
                      onClick={(e) => {
                        setResignOriginEl(e.currentTarget);
                        setResignModalOpen(true);
                      }}
                      class="inline-flex h-9 items-center justify-center gap-1.5 rounded-[9px] px-3.5 text-[12.5px] font-medium transition-[background-color,transform] duration-150 active:scale-[0.97] cursor-pointer"
                      style={{
                        background: 'color-mix(in oklab, var(--state-danger) 12%, var(--bg-elevated))',
                        color: 'var(--state-danger)',
                      }}
                    >
                      <Flag class="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{tr('Resign', 'Rendirse')}</span>
                    </button>
                  </Show>
                </div>
              </Show>
            </div>

            {/* BEFORE GAME STARTS -> Calm 1-Click Quick Opening Starter (ZERO empty placeholder box!) */}
            <Show
              when={hasLiveSession()}
              fallback={
                <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] overflow-hidden">
                  <div class="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[var(--border-subtle)]">
                    <span class="text-[12.5px] font-semibold text-[var(--text-primary)]">
                      {tr('Quick Opening Starter', 'Inicio rápido por apertura')}
                    </span>
                    <span class="text-[11px] text-[var(--text-muted)]">
                      {tr('1-click play', '1 clic para jugar')}
                    </span>
                  </div>
                  <div class="divide-y divide-[var(--border-subtle)]">
                    <For each={QUICK_OPENINGS}>
                      {(opening) => (
                        <button
                          type="button"
                          onClick={() => startSparring({ presetId: opening.id })}
                          class="group flex w-full items-center justify-between gap-3 bg-transparent px-3.5 py-2.5 text-left transition-[background-color,transform] duration-150 hover:bg-[var(--dc-row-hover)] active:scale-[0.99] cursor-pointer border-0"
                        >
                          <div class="min-w-0 flex-1">
                            <div class="flex items-center gap-2">
                              <span class="text-[13px] font-medium text-[var(--text-primary)]">
                                {lang() === 'es' ? opening.nameEs : opening.nameEn}
                              </span>
                              <Show when={opening.eco}>
                                <span class="rounded-[5px] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--text-secondary)] tabular-nums">
                                  {opening.eco}
                                </span>
                              </Show>
                            </div>
                            <div
                              class="truncate text-[11.5px] text-[var(--text-muted)] mt-0.5"
                              style={{
                                'font-family': opening.eco ? 'var(--app-mono-font)' : undefined,
                              }}
                            >
                              {lang() === 'es' ? opening.movesEs : opening.movesEn}
                            </div>
                          </div>
                          <span class="inline-flex h-7 items-center gap-1 rounded-[7px] bg-[var(--bg-elevated)] px-2 text-[11.5px] font-medium text-[var(--text-secondary)] group-hover:bg-[var(--dc-active-bg)] group-hover:text-[var(--text-primary)] transition-colors shrink-0">
                            <span>{tr('Play', 'Jugar')}</span>
                            <ChevronRight class="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        </button>
                      )}
                    </For>
                  </div>
                </div>
              }
            >
              {/* ONCE GAME STARTS -> Coach Feed + Result + Captured Material + Live Move List */}
              <Show when={coachAlert()}>
                {(alert) => (
                  <div
                    class="rounded-[12px] p-3.5 space-y-2.5 shrink-0"
                    style={{
                      background: 'color-mix(in oklab, var(--state-warn) 10%, var(--bg-surface))',
                      'box-shadow': '0 0 0 1px color-mix(in oklab, var(--state-warn) 32%, transparent) inset',
                    }}
                    aria-live="polite"
                  >
                    <div class="flex items-start gap-2.5">
                      <AlertTriangle
                        class="mt-0.5 h-4 w-4 shrink-0"
                        style={{ color: 'var(--state-warn)' }}
                        aria-hidden="true"
                      />
                      <div class="min-w-0">
                        <div class="text-[12.5px] font-semibold text-[var(--text-primary)] tabular-nums">
                          {tr(`Coach Hint (−${alert().cpDrop} cp)`, `Aviso Coach (−${alert().cpDrop} cp)`)}
                        </div>
                        <p class="text-[12px] text-[var(--text-secondary)] mt-0.5 m-0">{alert().advice}</p>
                      </div>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setCoachAlert(null);
                          setHintArrows([]);
                        }}
                        class="inline-flex h-7 items-center rounded-[7px] px-2.5 text-[12px] font-semibold cursor-pointer transition-[filter,transform] duration-150 active:scale-[0.97]"
                        style={{
                          background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                          color: 'var(--md-sys-color-on-primary)',
                        }}
                      >
                        {tr('Take back', 'Reconsiderar')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const best = alert().bestMoveUci;
                          if (best.length >= 4) {
                            setHintArrows([{ from: best.slice(0, 2), to: best.slice(2, 4), brush: 'green' }]);
                          }
                          showToast(
                            tr(
                              `Suggested move: ${formatSan(alert().bestMoveSan, notation())}`,
                              `Pista: revisa ${formatSan(alert().bestMoveSan, notation())}`
                            ),
                            'info'
                          );
                        }}
                        class="inline-flex h-7 items-center rounded-[7px] bg-[var(--bg-elevated)] px-2.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer transition-[background-color,transform] duration-150 active:scale-[0.97]"
                      >
                        {tr('Show hint', 'Ver pista')}
                      </button>
                      <button
                        type="button"
                        onClick={() => void commitPlayerMove(alert().from, alert().to, alert().promotion)}
                        class="inline-flex h-7 items-center rounded-[7px] bg-transparent px-2.5 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer transition-[background-color,color]"
                      >
                        {tr('Play anyway', 'Jugar igual')}
                      </button>
                    </div>
                  </div>
                )}
              </Show>

              <Show when={result()}>
                {(res) => (
                  <div
                    class="rounded-[12px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--dc-active-border)] p-3.5 space-y-2.5 shrink-0"
                    aria-live="polite"
                  >
                    <div class="text-[13px] font-semibold text-[var(--text-primary)] tabular-nums">
                      {tr('Game over:', 'Partida finalizada:')} {res()} · {resultReason()}
                    </div>
                    <div class="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          openInAnalysis({
                            pgn: currentPgn(),
                            gameId: savedGameId() ?? undefined,
                            title: `vs ${botLabel()}`,
                            autoReview: true,
                          })
                        }
                        class="inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-semibold cursor-pointer transition-[filter,transform] duration-150 active:scale-[0.97]"
                        style={{
                          background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                          color: 'var(--md-sys-color-on-primary)',
                        }}
                      >
                        <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tr('Analyze Game', 'Analizar partida')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => startSparring()}
                        class="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--bg-elevated)] px-3 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer transition-[background-color,transform] duration-150 active:scale-[0.97]"
                      >
                        <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tr('Rematch', 'Revancha')}</span>
                      </button>
                    </div>
                  </div>
                )}
              </Show>

              {/* Unified Live Move List + Captured Material + Quiet Coach Feed */}
              <div class="flex flex-1 min-h-[200px] flex-col overflow-hidden rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)]">
                <div class="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[var(--border-subtle)] shrink-0">
                  <div class="flex items-center gap-2">
                    <span class="text-[12.5px] font-semibold text-[var(--text-primary)]">
                      {tr('Move List', 'Planilla de jugadas')}
                    </span>
                    <Show when={movesSan().length > 0}>
                      <span class="rounded-[6px] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                        {Math.ceil(movesSan().length / 2)} {tr('moves', 'jug.')}
                      </span>
                    </Show>
                  </div>

                  <Show when={movesSan().length > 0}>
                    <div class="flex items-center gap-1">
                      <DuIconSwapButton
                        icon={() => <Copy class="h-3.5 w-3.5" aria-hidden="true" />}
                        label="PGN"
                        swappedLabel={tr('Copied', 'Copiado')}
                        title={tr('Copy PGN', 'Copiar PGN')}
                        class="inline-flex h-7 items-center gap-1 rounded-[7px] bg-transparent px-2 text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(currentPgn());
                          } catch {
                            // ignore clipboard permission error
                          }
                        }}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          openInAnalysis({
                            pgn: currentPgn(),
                            gameId: savedGameId() ?? undefined,
                            title: `vs ${botLabel()}`,
                            newTab: true,
                          })
                        }
                        class="inline-flex h-7 items-center gap-1 rounded-[7px] bg-transparent px-2 text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                      >
                        <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tr('Analyze', 'Analizar')}</span>
                      </button>
                    </div>
                  </Show>
                </div>

                {/* Captured Material Summary Bar (appears as soon as pieces are traded) */}
                <Show when={material().capturedByWhite || material().capturedByBlack}>
                  <div class="flex flex-wrap items-center justify-between gap-2 px-3.5 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 text-[12px] text-[var(--text-secondary)] shrink-0">
                    <div class="flex items-center gap-1.5 min-w-0">
                      <span
                        class="inline-block h-2 w-2 rounded-full ring-1 ring-[var(--border-strong)] shrink-0"
                        style={{ background: '#f4f2ec' }}
                        aria-hidden="true"
                      />
                      <span class="tracking-[-0.06em] truncate">{material().capturedByWhite || '—'}</span>
                      <Show when={material().whiteAdvantage > 0}>
                        <span class="text-[11px] font-semibold text-[var(--text-primary)] tabular-nums">
                          +{material().whiteAdvantage}
                        </span>
                      </Show>
                    </div>
                    <div class="flex items-center gap-1.5 min-w-0">
                      <span
                        class="inline-block h-2 w-2 rounded-full ring-1 ring-[var(--border-strong)] shrink-0"
                        style={{ background: '#23262c' }}
                        aria-hidden="true"
                      />
                      <span class="tracking-[-0.06em] truncate">{material().capturedByBlack || '—'}</span>
                      <Show when={material().whiteAdvantage < 0}>
                        <span class="text-[11px] font-semibold text-[var(--text-primary)] tabular-nums">
                          +{Math.abs(material().whiteAdvantage)}
                        </span>
                      </Show>
                    </div>
                  </div>
                </Show>

                <div ref={movesScrollEl} class="flex-1 min-h-0 overflow-y-auto px-2 py-2">
                  <Show
                    when={movePairs().length > 0}
                    fallback={
                      <div class="flex items-center justify-between gap-2 px-2 py-2 text-[12px] text-[var(--text-secondary)]">
                        <span>
                          {thinking()
                            ? tr('Opponent is playing the opening move…', 'El rival está respondiendo…')
                            : tr(
                                'Your move — drag or click a piece on the board.',
                                'Tu turno — mueve una pieza en el tablero.'
                              )}
                        </span>
                      </div>
                    }
                  >
                    <div class="space-y-0.5">
                      <For each={movePairs()}>
                        {(row) => (
                          <div class="grid grid-cols-[34px_1fr_1fr] items-center gap-1 rounded-[7px] px-2 py-1 text-[12.5px] tabular-nums odd:bg-[var(--bg-elevated)]/45">
                            <span
                              class="text-[11.5px] text-[var(--text-muted)] select-none"
                              style={{ 'font-family': 'var(--app-mono-font)' }}
                            >
                              {row.moveNumber}.
                            </span>
                            <span
                              class={`rounded-[5px] px-1.5 py-0.5 ${
                                row.white?.idx === latestPlyIdx()
                                  ? 'bg-[var(--dc-active-bg)] text-[var(--text-primary)] font-semibold'
                                  : 'text-[var(--text-primary)]'
                              }`}
                              style={{ 'font-family': 'var(--app-mono-font)' }}
                            >
                              {row.white ? formatSan(row.white.san, notation()) : '…'}
                            </span>
                            <span
                              class={`rounded-[5px] px-1.5 py-0.5 ${
                                row.black?.idx === latestPlyIdx()
                                  ? 'bg-[var(--dc-active-bg)] text-[var(--text-primary)] font-semibold'
                                  : 'text-[var(--text-primary)]'
                              }`}
                              style={{ 'font-family': 'var(--app-mono-font)' }}
                            >
                              {row.black ? formatSan(row.black.san, notation()) : ''}
                            </span>
                          </div>
                        )}
                      </For>
                    </div>
                  </Show>
                </div>

                {/* Quiet Coach Status Footer */}
                <Show when={coachMode() && !result()}>
                  <div class="flex items-center gap-2 px-3.5 py-2 border-t border-[var(--border-subtle)] text-[11.5px] text-[var(--text-muted)] shrink-0">
                    <ShieldCheck
                      class="h-3.5 w-3.5 shrink-0"
                      style={{ color: 'var(--state-good)' }}
                      aria-hidden="true"
                    />
                    <span>
                      {coachAlert()
                        ? tr(
                            'Coach paused your move — review the warning above.',
                            'El Coach detuvo tu jugada — revisa el aviso arriba.'
                          )
                        : tr(
                            'Coach active — watches quietly for tactical blunders.',
                            'Coach activo — vigila discretamente errores tácticos graves.'
                          )}
                    </span>
                  </div>
                </Show>
              </div>
            </Show>
          </div>
        </div>
      </Show>

      {/* Danger-pop Resign confirm */}
      <DuModal
        open={resignModalOpen()}
        onClose={() => setResignModalOpen(false)}
        originEl={resignOriginEl()}
        variant="danger-pop"
        size="mini"
        title={tr('Confirm resignation', 'Confirmar abandono')}
      >
        <div class="d2-confirm-dialog">
          <div class="d2-confirm-copy">
            <h2 class="title-large on-surface-text">{tr('Resign this game?', '¿Confirmas rendirte?')}</h2>
            <p class="body-medium on-surface-variant-text">
              {tr(
                'Your game will be saved locally so you can review it anytime in Analyze.',
                'La partida se guardará localmente para revisarla después en Analizar.'
              )}
            </p>
          </div>
          <div class="d2-confirm-actions">
            <button
              type="button"
              onClick={() => setResignModalOpen(false)}
              class="style-7 slim rounded surface-container"
            >
              {tr('Keep playing', 'Seguir jugando')}
            </button>
            <button
              type="button"
              onClick={() => {
                setResignModalOpen(false);
                void finishGame(
                  playerColor() === 'white' ? '0-1' : '1-0',
                  tr('Resignation', 'Abandono'),
                  movesSan(),
                  baseFen()
                );
              }}
              class="style-7 slim rounded error-container on-error-container-text d2-danger-btn"
            >
              {tr('Resign', 'Rendirse')}
            </button>
          </div>
        </div>
      </DuModal>
    </div>
  );
}

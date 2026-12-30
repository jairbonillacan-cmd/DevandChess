import { formatSan, type TournamentMatch, type TournamentRecord } from '@escaque/shared';
import { Chess } from 'chess.js';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Flag,
  Lightbulb,
  Microscope,
  Play,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Trophy,
  Undo2,
  X,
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
  DuAsyncButton,
  DuBadge,
  type DuBadgeTone,
  DuHoldButton,
  DuIconSwapButton,
  DuMagneticSlider,
  DuMatrixThinking,
  DuModal,
  DuPrettyChoice,
  DuPrettySelect,
  DuPrettyTabs,
  DuRollingNumber,
  type DuSelectOption,
  DuSkeletonReveal,
  DuSlotText,
  DuSwitch,
  DuTag,
  DuTooltip,
  type PrettyChoiceOption,
  type PrettyTabOption,
  triggerErrorShake,
  triggerSpringPop,
} from '../../components/devand/DevandPrimitives';
import { api, apiRequest, isAbortError } from '../../lib/api';
import { formatPlayerDisplayName, lang, tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, consumePlayTransfer, openInAnalysis, profile, showToast } from '../../store/appStore';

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

const SIDE_DOT_BORDER = '1.5px solid color-mix(in oklab, var(--md-sys-color-on-surface) 38%, transparent)';

export function PlayModule() {
  const notation = () => profile()?.notation ?? 'en';
  const soundOn = () => boardPrefs().soundEnabled;

  let disposed = false;
  let gameSessionId = 0;
  let moveAbort: AbortController | null = null;
  let movesScrollEl: HTMLDivElement | undefined;
  let boardWrapEl: HTMLDivElement | undefined;
  let coachAlertEl: HTMLDivElement | undefined;
  let resultCardEl: HTMLDivElement | undefined;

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
  const [pendingFen, setPendingFen] = createSignal<string | null>(null);
  const [pendingLastMove, setPendingLastMove] = createSignal<[string, string] | null>(null);
  const [thinking, setThinking] = createSignal(false);
  const [hintLoading, setHintLoading] = createSignal(false);
  const [result, setResult] = createSignal<'1-0' | '0-1' | '1/2-1/2' | null>(null);
  const [resultReason, setResultReason] = createSignal('');
  const [savedGameId, setSavedGameId] = createSignal<string | null>(null);

  // Post-game summary modal (liquid-goo / radial-origin)
  const [summaryModalOpen, setSummaryModalOpen] = createSignal(false);
  const [summaryOriginEl, setSummaryOriginEl] = createSignal<HTMLElement | null>(null);
  const [summaryVariant, setSummaryVariant] = createSignal<'liquid-goo' | 'radial-origin'>('liquid-goo');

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

  const [customPositionTitle, setCustomPositionTitle] = createSignal<string | null>(null);

  const [activeTournamentMatch, setActiveTournamentMatch] = createSignal<{
    tournamentId: string;
    matchId: string;
    opponentName: string;
  } | null>(null);

  onMount(() => {
    const transfer = consumePlayTransfer();
    if (transfer?.fen) {
      const fenTurn = transfer.fen.split(' ')[1] === 'b' ? 'black' : 'white';
      const chosenColor = transfer.color ?? fenTurn;
      setCustomPositionTitle(transfer.title || tr('Custom Position', 'Posición personalizada'));
      setPlayerColor(chosenColor);
      setBaseFen(transfer.fen);
      setFen(transfer.fen);
      setMovesSan([]);
      setMovesUci([]);
      setLastMove(null);
      setPendingFen(null);
      setPendingLastMove(null);
      setResult(null);
      setResultReason('');
      setSavedGameId(null);
      setSummaryModalOpen(false);
      setCoachAlert(null);
      setHintArrows([]);
      setActive(true);
      setSetupOpen(false);
      setTab('sparring');
      const tc = TIME_CONTROLS.find((item) => item.id === timeControlId()) ?? TIME_CONTROLS[3];
      setWhiteSec(tc.baseSec);
      setBlackSec(tc.baseSec);
      incSeconds = tc.incSec;
      const sessionId = ++gameSessionId;
      showToast(
        tr('Position loaded from Analyze — ready to play!', 'Posición cargada desde Analizar — ¡a jugar!'),
        'ok',
        { duration: 2200 }
      );
      if (chosenColor !== fenTurn) {
        void requestBotMove(transfer.fen, [], [], transfer.fen, engineKind(), botElo(), sessionId);
      }
    }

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

  // Shake Coach alert + board frame whenever Coach catches a tactical blunder
  createEffect(() => {
    const alert = coachAlert();
    if (!alert) return;
    const raf = requestAnimationFrame(() => {
      triggerErrorShake(coachAlertEl);
      triggerErrorShake(boardWrapEl);
    });
    onCleanup(() => cancelAnimationFrame(raf));
  });

  // Pop result card subtly when match ends
  createEffect(() => {
    const finalRes = result();
    if (!finalRes) return;
    const raf = requestAnimationFrame(() => {
      triggerSpringPop(resultCardEl);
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

  const handleSelectOpeningPreset = (id: string) => {
    setPresetId(id);
    const chosen = QUICK_OPENINGS.find((o) => o.id === id);
    if (chosen && !hasLiveSession()) {
      setBaseFen(chosen.fen);
      setFen(chosen.fen);
      setLastMove(null);
      setCustomPositionTitle(null);
    }
  };

  const finishGame = async (
    finalRes: '1-0' | '0-1' | '1/2-1/2',
    reason: string,
    sanHistory: string[],
    startFen: string,
    originEl?: HTMLElement | null
  ) => {
    if (disposed) return;
    cancelMoveRequest();
    setResult(finalRes);
    setResultReason(reason);
    setActive(false);
    setThinking(false);
    setSummaryOriginEl(originEl ?? boardWrapEl ?? null);
    setSummaryVariant('liquid-goo');
    setSummaryModalOpen(true);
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
    const humanName = formatPlayerDisplayName(profile()?.displayName, lang());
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
    setCustomPositionTitle(null);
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
    setPendingFen(null);
    setPendingLastMove(null);
    setResult(null);
    setResultReason('');
    setSavedGameId(null);
    setSummaryModalOpen(false);
    setCoachAlert(null);
    setHintArrows([]);
    setThinking(false);
    setHintLoading(false);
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
    if (!mv) {
      setPendingFen(null);
      setPendingLastMove(null);
      return;
    }

    const uci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
    const nextSan = [...movesSan(), mv.san];
    const nextUci = [...movesUci(), uci];
    const nextFen = chess.fen();

    setPendingFen(null);
    setPendingLastMove(null);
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
    if (thinking() || result()) return;

    // Auto-start session seamlessly when user plays their first move directly on the board!
    if (!active()) {
      cancelMoveRequest();
      gameSessionId += 1;
      const preset = QUICK_OPENINGS.find((p) => p.id === presetId()) ?? QUICK_OPENINGS[0];
      const tc = TIME_CONTROLS.find((item) => item.id === timeControlId()) ?? TIME_CONTROLS[3];
      const eng = engineKind();
      setBotLabel(eng === 'maia3' ? 'Maia-3' : eng === 'lc0' ? 'Lc0 GPU' : 'Stockfish 19');
      setActiveTournamentMatch(null);
      setBaseFen(preset.fen);
      setFen(preset.fen);
      setMovesSan([]);
      setMovesUci([]);
      setLastMove(null);
      setResult(null);
      setResultReason('');
      setSavedGameId(null);
      setSummaryModalOpen(false);
      setCoachAlert(null);
      setHintArrows([]);
      setWhiteSec(tc.baseSec);
      setBlackSec(tc.baseSec);
      incSeconds = tc.incSec;
      setActive(true);
      setSetupOpen(false);
    }

    const sessionId = gameSessionId;
    if (coachMode()) {
      // Optimistically keep the user's piece on its destination square while coach-check evaluates (zero snap-back flicker)
      try {
        const previewChess = new Chess(fen());
        const previewMv = previewChess.move({ from, to, promotion: promotion ?? 'q' });
        if (previewMv) {
          setPendingFen(previewChess.fen());
          setPendingLastMove([previewMv.from, previewMv.to]);
        }
      } catch {
        // ignore invalid preview
      }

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

  const handleTakeback = () => {
    if (!active() || result() || activeTournamentMatch()) return;
    if (coachAlert()) {
      setCoachAlert(null);
      setPendingFen(null);
      setPendingLastMove(null);
      setHintArrows([]);
      return;
    }
    const sanList = movesSan();
    if (sanList.length === 0) return;

    cancelMoveRequest();
    gameSessionId += 1;
    setThinking(false);
    setPendingFen(null);
    setPendingLastMove(null);
    setHintArrows([]);

    const currentTurnColor = fen().split(' ')[1] === 'w' ? 'white' : 'black';
    const pliesToPop = currentTurnColor === playerColor() && sanList.length >= 2 ? 2 : 1;
    const nextSan = sanList.slice(0, Math.max(0, sanList.length - pliesToPop));
    const nextUci = movesUci().slice(0, nextSan.length);

    const chess = new Chess(baseFen());
    let lastPair: [string, string] | null = null;
    for (const san of nextSan) {
      const mv = chess.move(san);
      if (mv) lastPair = [mv.from, mv.to];
    }

    setFen(chess.fen());
    setMovesSan(nextSan);
    setMovesUci(nextUci);
    setLastMove(lastPair);
    showToast(tr('Move taken back.', 'Jugada deshecha.'), 'info', { duration: 1400 });
  };

  const handleRequestHint = async (): Promise<boolean> => {
    if (!active() || thinking() || hintLoading() || result() || coachAlert()) return false;
    const currentTurnColor = fen().split(' ')[1] === 'w' ? 'white' : 'black';
    if (currentTurnColor !== playerColor()) return false;

    setHintLoading(true);
    try {
      const res = await api.post<{ moveUci: string | null; moveSan?: string | null }>('/api/sparring/move', {
        fen: fen(),
        opponentKind: 'stockfish',
        engine: 'stockfish',
        elo: 2600,
      });
      if (disposed) return false;
      if (res.moveUci && res.moveUci.length >= 4) {
        setHintArrows([{ from: res.moveUci.slice(0, 2), to: res.moveUci.slice(2, 4), brush: 'green' }]);
        if (res.moveSan) {
          showToast(
            tr(`Hint: ${formatSan(res.moveSan, notation())}`, `Pista: ${formatSan(res.moveSan, notation())}`),
            'info',
            { duration: 2400 }
          );
        }
        return true;
      }
      return false;
    } catch {
      showToast(tr('Could not fetch hint.', 'No se pudo obtener una pista.'), 'warn');
      return false;
    } finally {
      if (!disposed) setHintLoading(false);
    }
  };

  const handleResignConfirm = (originEl?: HTMLElement | null) => {
    if (!active() || result()) return;
    void finishGame(
      playerColor() === 'white' ? '0-1' : '1-0',
      tr('Resignation', 'Abandono'),
      movesSan(),
      baseFen(),
      originEl
    );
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

  const material = createMemo(() => computeMaterialSummary(pendingFen() ?? fen()));
  const movePairs = createMemo(() => buildMovePairs(movesSan(), baseFen()));
  const fullMoveCount = () => Math.ceil(movesSan().length / 2);
  const moveCountSuffix = () => ` ${fullMoveCount() === 1 ? tr('move', 'jugada') : tr('moves', 'jugadas')}`;
  const latestPlyIdx = () => movesSan().length - 1;
  const displayFen = () => pendingFen() ?? fen();
  const displayLastMove = () => pendingLastMove() ?? lastMove();
  const turnChar = () => displayFen().split(' ')[1];
  const hasLiveSession = () => active() || movesSan().length > 0 || Boolean(result());
  const isPlayerTurnOnBoard = () =>
    (playerColor() === 'white' && turnChar() === 'w') || (playerColor() === 'black' && turnChar() === 'b');
  const boardInteractive = () => !thinking() && !result() && !coachAlert() && isPlayerTurnOnBoard();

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

  const engineBadgeTone = createMemo<DuBadgeTone>(() =>
    engineKind() === 'stockfish' ? 'sf' : engineKind() === 'lc0' ? 'lc0' : 'maia'
  );

  const statusSlotText = createMemo(() => {
    if (result()) return `${result()} · ${resultReason()}`;
    if (coachAlert()) return tr('Coach alert', 'Aviso del Coach');
    if (!active()) {
      return isPlayerTurnOnBoard()
        ? tr('Move any piece to start', 'Mueve una pieza para empezar')
        : tr('Press Start for White’s move', 'Pulsa Iniciar para Blancas');
    }
    if (thinking()) return tr('Opponent thinking…', 'Rival pensando…');
    return bottomTurn() ? tr('Your turn', 'Tu turno') : tr('Waiting…', 'Esperando…');
  });

  const playTabs = createMemo<readonly PrettyTabOption<'sparring' | 'tournaments'>[]>(() => [
    { id: 'sparring', label: tr('Quick Game', 'Partida rápida') },
    {
      id: 'tournaments',
      label: tr('Local Tournaments', 'Torneos locales'),
      badge: tournamentsCount() > 0 ? tournamentsCount() : undefined,
    },
  ]);

  const engineChoiceOptions = createMemo<readonly PrettyChoiceOption<SparringEngine>[]>(() => [
    { id: 'maia3', label: 'Maia-3' },
    { id: 'stockfish', label: 'Stockfish 19' },
    { id: 'lc0', label: 'Lc0 GPU' },
  ]);

  const timeControlChoices = createMemo<readonly PrettyChoiceOption<string>[]>(() =>
    TIME_CONTROLS.map((tc) => ({
      id: tc.id,
      label: tc.code,
    }))
  );

  const openingSelectOptions = createMemo<readonly DuSelectOption<string>[]>(() =>
    QUICK_OPENINGS.map((o) => ({
      value: o.id,
      label: lang() === 'es' ? o.nameEs : o.nameEn,
      meta: lang() === 'es' ? o.movesEs : o.movesEn,
      badge: o.eco || undefined,
    }))
  );

  const sideChoices = createMemo<readonly PrettyChoiceOption<'white' | 'black'>[]>(() => [
    {
      id: 'white',
      label: tr('White', 'Blancas'),
      icon: () => (
        <span
          class="inline-block h-2 w-2 rounded-full shrink-0"
          style={{ background: '#f4f2ec', border: SIDE_DOT_BORDER }}
          aria-hidden="true"
        />
      ),
    },
    {
      id: 'black',
      label: tr('Black', 'Negras'),
      icon: () => (
        <span
          class="inline-block h-2 w-2 rounded-full shrink-0"
          style={{ background: '#1e2127', border: SIDE_DOT_BORDER }}
          aria-hidden="true"
        />
      ),
    },
  ]);

  const playerWon = createMemo(() => {
    const r = result();
    if (!r || r === '1/2-1/2') return null;
    return (r === '1-0' && playerColor() === 'white') || (r === '0-1' && playerColor() === 'black');
  });

  return (
    <div class="space-y-3 dc-view-enter">
      {/* Crisp devand-ui PrettyTabs header */}
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div
          onPointerOver={() => void LocalTournamentsView.preload()}
          onFocusIn={() => void LocalTournamentsView.preload()}
        >
          <DuPrettyTabs
            size="sm"
            ariaLabel={tr('Play modes', 'Modos de juego')}
            options={playTabs()}
            value={tab()}
            onChange={setTab}
          />
        </div>

        <Show when={tab() === 'sparring' && hasLiveSession()}>
          <div class="flex items-center gap-1.5 text-[12px] text-[var(--text-muted)] tabular-nums truncate max-w-[280px]">
            <Show when={activeOpening().eco && !customPositionTitle()}>
              <DuTag tone="neutral" size="xs" mono>
                {activeOpening().eco}
              </DuTag>
            </Show>
            <span class="truncate">
              {customPositionTitle() ?? (lang() === 'es' ? activeOpening().nameEs : activeOpening().nameEn)}
            </span>
          </div>
        </Show>
      </div>

      <Show
        when={tab() === 'sparring'}
        fallback={
          <Suspense
            fallback={
              <div class="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <DuSkeletonReveal
                  variant="card"
                  rows={4}
                  class="lg:col-span-4"
                  ariaLabel={tr('Loading tournament builder…', 'Cargando configurador…')}
                />
                <DuSkeletonReveal
                  variant="list"
                  rows={4}
                  class="lg:col-span-8"
                  ariaLabel={tr('Loading tournaments…', 'Cargando torneos…')}
                />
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
        {/* QUICK GAME — LUSH 600px INTERACTIVE BOARD + UNIFIED TONAL STUDIO RAIL */}
        <div class="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
          {/* Left column: Opponent strip + Interactive Chessboard + Player strip */}
          <div class="flex flex-col items-center xl:col-span-7">
            <div
              class="flex w-full flex-col gap-2"
              style={{ 'max-width': 'min(calc(100dvh - 180px), 600px)' }}
            >
              {/* Top Opponent Bar */}
              <div
                class="content-box surface-container-low w-full"
                style={{
                  padding: '8px 14px',
                  'flex-direction': 'row',
                  'align-items': 'center',
                  'justify-content': 'space-between',
                  gap: '8px',
                }}
              >
                <div class="flex min-w-0 items-center gap-2">
                  <span
                    class="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{
                      background: topIsWhite() ? '#f4f2ec' : '#1e2127',
                      border: SIDE_DOT_BORDER,
                    }}
                    aria-hidden="true"
                  />
                  <span class="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                    {botLabel()}
                  </span>
                  <DuTag tone={engineBadgeTone()} size="xs" mono class="shrink-0">
                    {engineKind() === 'lc0' ? `${lc0Nodes()} ${tr('nodes', 'nodos')}` : `${botElo()} Elo`}
                  </DuTag>
                  <Show when={topCaptured()}>
                    <span
                      class="hidden sm:inline-flex items-center gap-1 text-[13px] leading-none tracking-[-0.08em] text-[var(--text-secondary)]"
                      title={tr('Captured pieces', 'Piezas capturadas')}
                    >
                      <span>{topCaptured()}</span>
                      <Show when={topAdv() > 0}>
                        <DuRollingNumber
                          value={topAdv()}
                          prefix="+"
                          class="ml-0.5 text-[11px] font-semibold tracking-normal text-[var(--text-muted)]"
                        />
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
                        ? 'bg-[var(--dc-active-bg)] text-[var(--text-primary)]'
                        : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                    style={{
                      'font-family': 'var(--app-mono-font)',
                      'box-shadow': topTurn() ? '0 0 0 1px var(--dc-active-border) inset' : undefined,
                    }}
                  >
                    {formatClock(topClock())}
                  </span>
                </Show>
              </div>

              <div ref={boardWrapEl} class="w-full">
                <ChessboardSolid
                  fen={displayFen()}
                  orientation={playerColor()}
                  interactive={boardInteractive()}
                  movableColor={playerColor()}
                  lastMove={displayLastMove()}
                  arrows={hintArrows()}
                  onMove={(f, t, p) => void handleBoardMove(f, t, p)}
                  maxWidth={600}
                />
              </div>

              {/* Bottom Player Bar */}
              <div
                class="content-box surface-container-low w-full"
                style={{
                  padding: '8px 14px',
                  'flex-direction': 'row',
                  'align-items': 'center',
                  'justify-content': 'space-between',
                  gap: '8px',
                }}
              >
                <div class="flex min-w-0 items-center gap-2">
                  <span
                    class="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{
                      background: topIsWhite() ? '#1e2127' : '#f4f2ec',
                      border: SIDE_DOT_BORDER,
                    }}
                    aria-hidden="true"
                  />
                  <span class="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                    {formatPlayerDisplayName(profile()?.displayName, lang())}
                  </span>
                  <Show when={active() && coachMode()}>
                    <DuBadge
                      tone="success"
                      size="xs"
                      icon={() => <ShieldCheck class="h-3 w-3" aria-hidden="true" />}
                      class="shrink-0"
                    >
                      {tr('Coach', 'Coach')}
                    </DuBadge>
                  </Show>
                  <Show when={bottomCaptured()}>
                    <span
                      class="hidden sm:inline-flex items-center gap-1 text-[13px] leading-none tracking-[-0.08em] text-[var(--text-secondary)]"
                      title={tr('Captured pieces', 'Piezas capturadas')}
                    >
                      <span>{bottomCaptured()}</span>
                      <Show when={bottomAdv() > 0}>
                        <DuRollingNumber
                          value={bottomAdv()}
                          prefix="+"
                          class="ml-0.5 text-[11px] font-semibold tracking-normal text-[var(--text-muted)]"
                        />
                      </Show>
                    </span>
                  </Show>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  <DuSlotText
                    text={statusSlotText()}
                    class={`text-[11px] font-medium ${
                      coachAlert()
                        ? 'text-[var(--state-warn)]'
                        : bottomTurn()
                          ? 'text-[var(--text-primary)]'
                          : 'text-[var(--text-muted)]'
                    }`}
                  />
                  <Show when={timeControlId() !== 'none'}>
                    <span
                      class={`rounded-[7px] px-2.5 py-0.5 text-[14px] font-semibold tabular-nums shrink-0 transition-colors ${
                        bottomTurn()
                          ? 'bg-[var(--dc-active-bg)] text-[var(--text-primary)]'
                          : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                      }`}
                      style={{
                        'font-family': 'var(--app-mono-font)',
                        'box-shadow': bottomTurn() ? '0 0 0 1px var(--dc-active-border) inset' : undefined,
                      }}
                    >
                      {formatClock(bottomClock())}
                    </span>
                  </Show>
                </div>
              </div>
            </div>
          </div>

          {/* Right column: Pre-game = Setup + Quick Opening Starter; Live = Active Controls + Coach + Move List */}
          <div
            class={`flex flex-col gap-3 xl:col-span-5 ${
              hasLiveSession() ? 'xl:h-[min(calc(100dvh-116px),692px)]' : ''
            }`}
          >
            {/* Collapsible Match Setup Surface */}
            <section
              class="content-box surface-container-low shrink-0"
              style={{ padding: '14px', gap: '12px' }}
            >
              <div class="flex items-center justify-between gap-2">
                <span class="text-[13px] font-semibold tracking-[-0.01em] text-[var(--text-primary)] truncate">
                  {active() && !setupOpen()
                    ? `${botLabel()} · ${engineKind() === 'lc0' ? `${lc0Nodes()}n` : `${botElo()} Elo`} · ${selectedTimeControl().code}`
                    : tr('Match Setup', 'Configurar partida')}
                </span>

                <div class="flex items-center gap-1.5 shrink-0">
                  <Show when={setupOpen()}>
                    <DuTooltip text={tr('Choose custom engine and exact Elo', 'Motor y Elo exacto')}>
                      {(hintId) => (
                        <button
                          type="button"
                          {...({ interestfor: hintId } as Record<string, string>)}
                          aria-pressed={skillPreset() === 'custom' ? 'true' : 'false'}
                          onClick={() => selectSkillPreset(skillPreset() === 'custom' ? 'club' : 'custom')}
                          class={`dc-tool-btn dc-tool-btn--compact ${
                            skillPreset() === 'custom' ? 'dc-tool-btn--tonal' : ''
                          }`}
                          style={
                            skillPreset() === 'custom'
                              ? {
                                  background: 'var(--dc-active-soft)',
                                  'border-color': 'var(--dc-active-border)',
                                  color: 'var(--text-primary)',
                                }
                              : undefined
                          }
                        >
                          <SlidersHorizontal class="h-3 w-3" aria-hidden="true" />
                          <span>{tr('Custom', 'A medida')}</span>
                        </button>
                      )}
                    </DuTooltip>
                  </Show>
                  <Show when={hasLiveSession()}>
                    <DuTooltip
                      text={
                        setupOpen()
                          ? tr('Collapse match setup', 'Ocultar configuración')
                          : tr('Adjust opponent or time control', 'Ajustar rival o ritmo')
                      }
                    >
                      {(hintId) => (
                        <button
                          type="button"
                          {...({ interestfor: hintId } as Record<string, string>)}
                          onClick={() => setSetupOpen((open) => !open)}
                          class="dc-tool-btn dc-tool-btn--compact"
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
                      )}
                    </DuTooltip>
                  </Show>
                </div>
              </div>

              <Show
                when={setupOpen()}
                fallback={
                  /* Compact Active-Game Controls with Tooltips, Async Hint & Hold-to-Resign */
                  <div class="flex flex-wrap items-center gap-1.5">
                    <DuTooltip text={tr('Start a fresh rematch', 'Iniciar nueva partida')}>
                      {(hintId) => (
                        <button
                          type="button"
                          {...({ interestfor: hintId } as Record<string, string>)}
                          onClick={() => startSparring()}
                          class="dc-tool-btn dc-tool-btn--tonal"
                        >
                          <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{tr('New', 'Nueva')}</span>
                        </button>
                      )}
                    </DuTooltip>

                    <Show when={active() && !result() && !activeTournamentMatch()}>
                      <DuTooltip text={tr('Take back last move', 'Deshacer última jugada')}>
                        {(hintId) => (
                          <button
                            type="button"
                            {...({ interestfor: hintId } as Record<string, string>)}
                            disabled={movesSan().length === 0 && !coachAlert()}
                            onClick={handleTakeback}
                            class="dc-tool-btn dc-tool-btn--tonal disabled:opacity-40"
                          >
                            <Undo2 class="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{tr('Undo', 'Deshacer')}</span>
                          </button>
                        )}
                      </DuTooltip>

                      <DuAsyncButton
                        compact
                        disabled={
                          thinking() || hintLoading() || Boolean(coachAlert()) || !isPlayerTurnOnBoard()
                        }
                        label={tr('Hint', 'Pista')}
                        loadingLabel={tr('Thinking…', 'Pensando…')}
                        successLabel={tr('Shown', 'Lista')}
                        title={tr('Show best move arrow', 'Mostrar flecha de mejor jugada')}
                        icon={() => <Lightbulb class="h-3.5 w-3.5" aria-hidden="true" />}
                        onAction={handleRequestHint}
                        class="dc-tool-btn dc-tool-btn--tonal disabled:opacity-40"
                      />
                    </Show>

                    <Show when={active() && !result()}>
                      <DuHoldButton
                        compact
                        holdDurationMs={750}
                        label={tr('Hold: Resign', 'Mantén: Rendirse')}
                        confirmedLabel={tr('Resigned', 'Rendido')}
                        title={tr('Hold to resign the game', 'Mantén presionado para rendirte')}
                        icon={() => <Flag class="h-3.5 w-3.5" aria-hidden="true" />}
                        onConfirm={() => handleResignConfirm(boardWrapEl)}
                      />
                    </Show>

                    <div class="ml-auto">
                      <DuSwitch checked={coachMode()} onChange={setCoachMode} label={tr('Coach', 'Coach')} />
                    </div>
                  </div>
                }
              >
                {/* Opponent Skill Tiers — Unified Tonal Row Cards */}
                <div class="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  <For each={SKILL_TIERS}>
                    {(preset) => {
                      const selected = () => skillPreset() === preset.id;
                      return (
                        <button
                          type="button"
                          data-active={selected() ? 'true' : 'false'}
                          aria-pressed={selected() ? 'true' : 'false'}
                          onClick={() => selectSkillPreset(preset.id)}
                          class="dc-row-card flex flex-col items-start gap-0.5 text-left cursor-pointer"
                          style={{ padding: '8px 10px' }}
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

                {/* Optional Custom Engine & Strength (DuPrettyChoice + DuMagneticSlider with snap detents) */}
                <Show when={skillPreset() === 'custom'}>
                  <div class="dc-row-card space-y-2.5" style={{ padding: '12px' }}>
                    <DuPrettyChoice
                      compact
                      ariaLabel={tr('Opponent engine', 'Motor rival')}
                      options={engineChoiceOptions()}
                      value={engineKind()}
                      onChange={(eng) => {
                        setEngineKind(eng);
                        setBotLabel(eng === 'maia3' ? 'Maia-3' : eng === 'lc0' ? 'Lc0 GPU' : 'Stockfish 19');
                        if (eng === 'stockfish' && botElo() < 1320) setBotElo(1400);
                      }}
                      class="w-full justify-between"
                    />

                    <Show
                      when={engineKind() !== 'lc0'}
                      fallback={
                        <DuMagneticSlider
                          label={tr('GPU nodes', 'Nodos GPU')}
                          min={100}
                          max={2000}
                          step={100}
                          snapPoints={[200, 400, 800, 1600]}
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
                        snapPoints={
                          engineKind() === 'stockfish' ? [1500, 2000, 2500, 3000] : [1000, 1400, 1800, 2200]
                        }
                        value={botElo()}
                        unit="Elo"
                        accentColor={engineKind() === 'stockfish' ? 'var(--engine-sf)' : 'var(--engine-maia)'}
                        onChange={setBotElo}
                      />
                    </Show>
                  </div>
                </Show>

                {/* Time Control + Starting Opening Selector */}
                <div class="space-y-2">
                  <div class="space-y-1.5">
                    <span class="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                      {tr('Time control', 'Ritmo de juego')}
                    </span>
                    <DuPrettyChoice
                      compact
                      ariaLabel={tr('Time control', 'Ritmo de juego')}
                      options={timeControlChoices()}
                      value={timeControlId()}
                      onChange={setTimeControlId}
                      class="w-full justify-between"
                    />
                  </div>

                  <div class="space-y-1.5">
                    <span class="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                      {tr('Starting position', 'Posición inicial')}
                    </span>
                    <DuPrettySelect
                      compact
                      ariaLabel={tr('Starting position', 'Posición inicial')}
                      options={openingSelectOptions()}
                      value={presetId()}
                      onChange={handleSelectOpeningPreset}
                      class="w-full"
                    />
                  </div>
                </div>

                {/* Play As + Coach Switch */}
                <div class="flex flex-wrap items-center justify-between gap-2.5">
                  <div class="flex items-center gap-2">
                    <span class="text-[11.5px] font-medium text-[var(--text-secondary)]">
                      {tr('Side', 'Color')}
                    </span>
                    <DuPrettyChoice
                      compact
                      ariaLabel={tr('Your piece color', 'Tu color')}
                      options={sideChoices()}
                      value={playerColor()}
                      onChange={setPlayerColor}
                    />
                  </div>

                  <DuSwitch
                    checked={coachMode()}
                    onChange={setCoachMode}
                    label={tr('Coach hints', 'Pistas Coach')}
                  />
                </div>

                {/* Balanced Full-Width Primary CTA Row */}
                <div class="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => startSparring()}
                    class="style-7 slim rounded primary-container on-primary-container-text animation-spring-pop anim-ripple flex-1 justify-center"
                    style={{ 'min-block-size': '36px' }}
                  >
                    <Play class="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {active() ? tr('New Game', 'Nueva partida') : tr('Start Game', 'Iniciar partida')}
                    </span>
                  </button>
                  <Show when={active() && !result()}>
                    <DuHoldButton
                      compact
                      holdDurationMs={750}
                      label={tr('Hold: Resign', 'Mantén: Rendirse')}
                      confirmedLabel={tr('Resigned', 'Rendido')}
                      title={tr('Hold to resign the game', 'Mantén presionado para rendirte')}
                      icon={() => <Flag class="h-3.5 w-3.5" aria-hidden="true" />}
                      onConfirm={() => handleResignConfirm(boardWrapEl)}
                    />
                  </Show>
                </div>
              </Show>
            </section>

            {/* BEFORE GAME STARTS -> Calm 1-Click Quick Opening Starter */}
            <Show
              when={hasLiveSession()}
              fallback={
                <section
                  class="content-box surface-container-low"
                  style={{ padding: 0, gap: 0, overflow: 'hidden' }}
                >
                  <div
                    class="flex items-center justify-between gap-2 px-3.5 py-2.5"
                    style={{ 'border-block-end': '1px solid var(--border-subtle)' }}
                  >
                    <span class="text-[12.5px] font-semibold text-[var(--text-primary)]">
                      {tr('Quick Opening Starter', 'Inicio rápido por apertura')}
                    </span>
                    <span class="text-[11px] text-[var(--text-muted)]">
                      {tr('1-click play', '1 clic para jugar')}
                    </span>
                  </div>
                  <div>
                    <For each={QUICK_OPENINGS}>
                      {(opening) => (
                        <button
                          type="button"
                          onClick={() => startSparring({ presetId: opening.id })}
                          class="dc-list-row group w-full bg-transparent text-left cursor-pointer border-x-0 border-b-0"
                        >
                          <div class="min-w-0 flex-1">
                            <div class="flex items-center gap-2">
                              <span class="text-[13px] font-medium text-[var(--text-primary)]">
                                {lang() === 'es' ? opening.nameEs : opening.nameEn}
                              </span>
                              <Show when={opening.eco}>
                                <DuTag tone="neutral" size="xs" mono>
                                  {opening.eco}
                                </DuTag>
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
                          <span class="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--text-muted)] group-hover:text-[var(--text-primary)] transition-colors shrink-0">
                            <span class="opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity">
                              {tr('Play', 'Jugar')}
                            </span>
                            <ChevronRight
                              class="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                              aria-hidden="true"
                            />
                          </span>
                        </button>
                      )}
                    </For>
                  </div>
                </section>
              }
            >
              {/* ONCE GAME STARTS -> Coach Feed + Result + Captured Material + Live Move List */}
              <Show when={coachAlert()}>
                {(alert) => (
                  <div
                    ref={coachAlertEl}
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
                        <div class="flex flex-wrap items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-primary)] tabular-nums">
                          <span>{tr('Coach Blunder Alert', 'Aviso táctico del Coach')}</span>
                          <DuBadge tone="warning" size="xs" mono>
                            −{alert().cpDrop} cp
                          </DuBadge>
                        </div>
                        <p class="text-[12px] text-[var(--text-secondary)] mt-0.5 m-0">{alert().advice}</p>
                      </div>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setCoachAlert(null);
                          setPendingFen(null);
                          setPendingLastMove(null);
                          setHintArrows([]);
                        }}
                        class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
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
                        class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                      >
                        {tr('Show hint', 'Ver pista')}
                      </button>
                      <button
                        type="button"
                        onClick={() => void commitPlayerMove(alert().from, alert().to, alert().promotion)}
                        class="dc-tool-btn dc-tool-btn--compact"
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
                    ref={resultCardEl}
                    class="content-box surface-container-low shrink-0"
                    style={{
                      padding: '14px',
                      gap: '10px',
                      'box-shadow': '0 0 0 1px var(--dc-active-border) inset',
                    }}
                    aria-live="polite"
                  >
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div class="flex items-center gap-2 text-[13px] font-semibold text-[var(--text-primary)] tabular-nums">
                        <DuBadge
                          tone={
                            playerWon() === true ? 'success' : playerWon() === false ? 'danger' : 'primary'
                          }
                          size="xs"
                          mono
                        >
                          {res()}
                        </DuBadge>
                        <span>{resultReason()}</span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          setSummaryOriginEl(e.currentTarget);
                          setSummaryVariant('radial-origin');
                          setSummaryModalOpen(true);
                        }}
                        class="dc-tool-btn dc-tool-btn--compact"
                      >
                        <Trophy class="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tr('Summary', 'Resumen')}</span>
                      </button>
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
                        class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
                      >
                        <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tr('Analyze Game', 'Analizar partida')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => startSparring()}
                        class="dc-tool-btn dc-tool-btn--tonal"
                      >
                        <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tr('Rematch', 'Revancha')}</span>
                      </button>
                    </div>
                  </div>
                )}
              </Show>

              {/* Unified Live Move List + Captured Material + Quiet Coach Feed */}
              <section
                class="content-box surface-container-low flex-1 min-h-[200px]"
                style={{ padding: 0, gap: 0, overflow: 'hidden' }}
              >
                <div
                  class="flex items-center justify-between gap-2 px-3.5 py-2.5 shrink-0"
                  style={{ 'border-block-end': '1px solid var(--border-subtle)' }}
                >
                  <div class="flex items-center gap-2">
                    <span class="text-[12.5px] font-semibold text-[var(--text-primary)]">
                      {tr('Move List', 'Planilla de jugadas')}
                    </span>
                    <Show when={movesSan().length > 0}>
                      <DuTag tone="neutral" size="xs" mono>
                        <DuRollingNumber value={fullMoveCount()} suffix={moveCountSuffix()} />
                      </DuTag>
                    </Show>
                  </div>

                  <Show when={movesSan().length > 0}>
                    <div class="flex items-center gap-1">
                      <DuTooltip text={tr('Copy game PGN', 'Copiar PGN de la partida')}>
                        {(hintId) => (
                          <DuIconSwapButton
                            interestFor={hintId}
                            icon={() => <Copy class="h-3.5 w-3.5" aria-hidden="true" />}
                            label="PGN"
                            swappedLabel={tr('Copied', 'Copiado')}
                            class="dc-tool-btn dc-tool-btn--compact"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(currentPgn());
                              } catch {
                                // ignore clipboard permission error
                              }
                            }}
                          />
                        )}
                      </DuTooltip>
                      <DuTooltip text={tr('Open this game in Analyze', 'Abrir partida en Analizar')}>
                        {(hintId) => (
                          <button
                            type="button"
                            {...({ interestfor: hintId } as Record<string, string>)}
                            onClick={() =>
                              openInAnalysis({
                                pgn: currentPgn(),
                                gameId: savedGameId() ?? undefined,
                                title: `vs ${botLabel()}`,
                                newTab: true,
                              })
                            }
                            class="dc-tool-btn dc-tool-btn--compact"
                          >
                            <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{tr('Analyze', 'Analizar')}</span>
                          </button>
                        )}
                      </DuTooltip>
                    </div>
                  </Show>
                </div>

                {/* Captured Material Summary Bar */}
                <Show when={material().capturedByWhite || material().capturedByBlack}>
                  <div
                    class="flex flex-wrap items-center justify-between gap-2 px-3.5 py-1.5 bg-[var(--bg-elevated)]/40 text-[12px] text-[var(--text-secondary)] shrink-0"
                    style={{ 'border-block-end': '1px solid var(--border-subtle)' }}
                  >
                    <div class="flex items-center gap-1.5 min-w-0">
                      <span
                        class="inline-block h-2 w-2 rounded-full shrink-0"
                        style={{ background: '#f4f2ec', border: SIDE_DOT_BORDER }}
                        aria-hidden="true"
                      />
                      <span class="tracking-[-0.06em] truncate">{material().capturedByWhite || '—'}</span>
                      <Show when={material().whiteAdvantage > 0}>
                        <DuRollingNumber
                          value={material().whiteAdvantage}
                          prefix="+"
                          class="text-[11px] font-semibold text-[var(--text-primary)]"
                        />
                      </Show>
                    </div>
                    <div class="flex items-center gap-1.5 min-w-0">
                      <span
                        class="inline-block h-2 w-2 rounded-full shrink-0"
                        style={{ background: '#1e2127', border: SIDE_DOT_BORDER }}
                        aria-hidden="true"
                      />
                      <span class="tracking-[-0.06em] truncate">{material().capturedByBlack || '—'}</span>
                      <Show when={material().whiteAdvantage < 0}>
                        <DuRollingNumber
                          value={Math.abs(material().whiteAdvantage)}
                          prefix="+"
                          class="text-[11px] font-semibold text-[var(--text-primary)]"
                        />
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
                  <div
                    class="flex items-center gap-2 px-3.5 py-2 text-[11.5px] text-[var(--text-muted)] shrink-0"
                    style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
                  >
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
              </section>
            </Show>
          </div>
        </div>
      </Show>

      {/* Post-Game Summary Modal (liquid-goo / radial-origin) */}
      <DuModal
        open={summaryModalOpen()}
        onClose={() => setSummaryModalOpen(false)}
        originEl={summaryOriginEl()}
        variant={summaryVariant()}
        size="mini"
        title={tr('Match summary', 'Resumen de partida')}
      >
        <div class="d2-confirm-dialog">
          <div class="d2-confirm-copy space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <DuBadge
                  tone={playerWon() === true ? 'success' : playerWon() === false ? 'danger' : 'primary'}
                  size="sm"
                  mono
                >
                  {result() ?? '*'}
                </DuBadge>
                <span class="body-small outline-text">{resultReason()}</span>
              </div>
              <button
                type="button"
                onClick={() => setSummaryModalOpen(false)}
                class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon"
                aria-label={tr('Close summary', 'Cerrar resumen')}
              >
                <X class="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            <h2 class="title-large on-surface-text">
              {playerWon() === true
                ? tr('Victory!', '¡Victoria!')
                : playerWon() === false
                  ? tr('Game over', 'Partida finalizada')
                  : tr('Draw agreed', 'Tablas')}
            </h2>
            <p class="body-medium on-surface-variant-text">
              {tr('vs', 'vs')} {botLabel()} ({engineKind() === 'lc0' ? `${lc0Nodes()}n` : `${botElo()} Elo`})
              · <DuRollingNumber value={fullMoveCount()} suffix={moveCountSuffix()} />.{' '}
              {tr('Saved locally for full engine review.', 'Guardada localmente para análisis completo.')}
            </p>
          </div>
          <div class="d2-confirm-actions">
            <button
              type="button"
              onClick={() => {
                setSummaryModalOpen(false);
                startSparring();
              }}
              class="style-7 slim rounded surface-container"
            >
              <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tr('Rematch', 'Revancha')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSummaryModalOpen(false);
                openInAnalysis({
                  pgn: currentPgn(),
                  gameId: savedGameId() ?? undefined,
                  title: `vs ${botLabel()}`,
                  autoReview: true,
                });
              }}
              class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
            >
              <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tr('Analyze Game', 'Analizar partida')}</span>
            </button>
          </div>
        </div>
      </DuModal>
    </div>
  );
}

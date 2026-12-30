import {
  formatSan,
  type TournamentMatch,
  type TournamentParticipant,
  type TournamentRecord,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Copy,
  Flag,
  Infinity as InfinityIcon,
  Microscope,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Swords,
  Trash2,
  Trophy,
} from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { type BoardArrow, ChessboardSolid } from '../../components/board/ChessboardSolid';
import {
  DuIconSwapButton,
  DuMagneticSlider,
  DuMatrixThinking,
  DuModal,
  DuPrettyChoice,
  DuPrettyTabs,
  DuSwitch,
} from '../../components/devand/DevandPrimitives';
import { api, apiRequest, isAbortError } from '../../lib/api';
import { lang, tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, openInAnalysis, profile, showToast } from '../../store/appStore';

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

const PRESET_POSITIONS = [
  {
    id: 'start',
    shortEn: 'Standard',
    shortEs: 'Estándar',
    labelEn: 'Standard starting position',
    labelEs: 'Posición inicial estándar',
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  },
  {
    id: 'italiana',
    shortEn: 'Italian',
    shortEs: 'Italiana',
    labelEn: 'Italian Game (after 3…Bc5)',
    labelEs: 'Apertura Italiana (tras 3…Ac5)',
    fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
  },
  {
    id: 'londres',
    shortEn: 'London',
    shortEs: 'Londres',
    labelEn: 'London System (3.Bf4 Nf6)',
    labelEs: 'Sistema Londres (3.Af4 Cf6)',
    fen: 'rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR w KQkq - 2 3',
  },
  {
    id: 'carokann',
    shortEn: 'Caro-Kann',
    shortEs: 'Caro-Kann',
    labelEn: 'Caro-Kann Defense (3.Nc3 dxe4)',
    labelEs: 'Defensa Caro-Kann (3.Cc3 dxe4)',
    fen: 'rnbqkbnr/pp2pppp/2p5/8/3Pp3/2N5/PPP2PPP/R1BQKBNR w KQkq - 0 4',
  },
  {
    id: 'gdd',
    shortEn: 'QGD',
    shortEs: 'GDD',
    labelEn: "Queen's Gambit Declined (3.Nc3 Nf6)",
    labelEs: 'Gambito de Dama Declinado (3.Cc3 Cf6)',
    fen: 'rnbqkb1r/ppp2ppp/4pn2/3p4/2PP4/2N5/PP2PPPP/R1BQKBNR w KQkq - 2 4',
  },
] as const;

const TIME_CONTROLS = [
  { id: '3+2', code: '3+2', tagEn: 'Blitz', tagEs: 'Blitz', baseSec: 180, incSec: 2 },
  { id: '5+3', code: '5+3', tagEn: 'Blitz', tagEs: 'Blitz', baseSec: 300, incSec: 3 },
  { id: '10+5', code: '10+5', tagEn: 'Rapid', tagEs: 'Rápida', baseSec: 600, incSec: 5 },
  { id: '15+10', code: '15+10', tagEn: 'Rapid', tagEs: 'Rápida', baseSec: 900, incSec: 10 },
  { id: 'none', code: '∞', tagEn: 'Unlimited', tagEs: 'Sin límite', baseSec: 0, incSec: 0 },
] as const;

const TOURNAMENT_OPPONENT_COUNTS = [3, 5, 7] as const;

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
  let tournamentsAbort: AbortController | null = null;
  let movesScrollEl: HTMLDivElement | undefined;

  const cancelMoveRequest = () => {
    moveAbort?.abort();
    moveAbort = null;
  };

  const [tab, setTab] = createSignal<'sparring' | 'tournaments'>('sparring');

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
  const [fen, setFen] = createSignal<string>(PRESET_POSITIONS[0].fen);
  const [baseFen, setBaseFen] = createSignal<string>(PRESET_POSITIONS[0].fen);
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
  const [tournaments, setTournaments] = createSignal<TournamentRecord[]>([]);
  const [newTournName, setNewTournName] = createSignal('DevandChess Cup');
  const [newTournElo, setNewTournElo] = createSignal(profile()?.estimatedElo ?? 1200);
  const [newTournOppCount, setNewTournOppCount] = createSignal<number>(3);

  const loadTournaments = async () => {
    tournamentsAbort?.abort();
    const ac = new AbortController();
    tournamentsAbort = ac;
    try {
      const res = await apiRequest<{ tournaments: TournamentRecord[] }>('/api/tournaments', {
        signal: ac.signal,
      });
      if (!disposed && !ac.signal.aborted) setTournaments(res.tournaments);
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore offline error
      }
    }
  };

  onMount(() => {
    void loadTournaments();
    onCleanup(() => {
      disposed = true;
      gameSessionId++;
      cancelMoveRequest();
      tournamentsAbort?.abort();
      tournamentsAbort = null;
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
        await loadTournaments();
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
          priorMoves: startFen === PRESET_POSITIONS[0].fen ? currentUci : undefined,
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
    color?: 'white' | 'black';
    engine?: SparringEngine;
    elo?: number;
    label?: string;
    tournamentMatch?: { tournamentId: string; matchId: string; opponentName: string } | null;
  }) => {
    cancelMoveRequest();
    const sessionId = ++gameSessionId;
    const preset = PRESET_POSITIONS.find((p) => p.id === presetId()) ?? PRESET_POSITIONS[0];
    const tc = TIME_CONTROLS.find((item) => item.id === timeControlId()) ?? TIME_CONTROLS[3];
    const col = overrides?.color ?? playerColor();
    const eng = overrides?.engine ?? engineKind();
    const elo = overrides?.elo ?? botElo();
    const label =
      overrides?.label ?? (eng === 'maia3' ? 'Maia-3' : eng === 'lc0' ? 'Lc0 GPU' : 'Stockfish 19');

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

  const createTournament = async () => {
    if (!newTournName().trim()) return;
    await api.post('/api/tournaments', {
      name: newTournName().trim(),
      format: 'round_robin',
      playerElo: newTournElo(),
      baseElo: newTournElo(),
      opponentCount: newTournOppCount(),
      opponentsCount: newTournOppCount(),
      timeControl: timeControlId(),
    });
    await loadTournaments();
    showToast(tr('Local tournament created.', 'Torneo local creado.'), 'ok');
  };

  const launchTournamentMatch = (tourn: TournamentRecord, m: TournamentMatch) => {
    const humanIsWhite = m.whiteId === 'human';
    const oppId = humanIsWhite ? m.blackId : m.whiteId;
    const opp = tourn.participants.find((p) => p.id === oppId);
    if (!opp) return;
    setPresetId('start');
    setCoachMode(false);
    startSparring({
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

  const sideOptions = createMemo<ReadonlyArray<{ id: 'white' | 'black'; label: string }>>(() => [
    { id: 'white', label: tr('White', 'Blancas') },
    { id: 'black', label: tr('Black', 'Negras') },
  ]);

  return (
    <div class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <DuPrettyTabs
          size="sm"
          ariaLabel={tr('Play modes', 'Modos de juego')}
          value={tab()}
          onChange={setTab}
          options={[
            {
              id: 'sparring',
              label: tr('Quick Game', 'Partida rápida'),
              icon: () => <Swords class="h-3.5 w-3.5" aria-hidden="true" />,
            },
            {
              id: 'tournaments',
              label: tr('Local Tournaments', 'Torneos locales'),
              icon: () => <Trophy class="h-3.5 w-3.5" aria-hidden="true" />,
              badge: tournaments().length || undefined,
            },
          ]}
        />
      </div>

      <Show
        when={tab() === 'sparring'}
        fallback={
          /* LOCAL TOURNAMENTS — TONAL ELEVATION */
          <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
            <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)] p-4 space-y-3.5 lg:col-span-4">
              <h3 class="text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] m-0">
                {tr('New Round-Robin Tournament', 'Nuevo torneo local')}
              </h3>

              <div class="space-y-1.5">
                <label class="block text-[11.5px] font-medium text-[var(--text-secondary)]" for="tourn-name">
                  {tr('Tournament name', 'Nombre del torneo')}
                </label>
                <input
                  id="tourn-name"
                  type="text"
                  autocomplete="off"
                  value={newTournName()}
                  onInput={(e) => setNewTournName(e.currentTarget.value)}
                  class="w-full h-9 rounded-[9px] bg-[var(--bg-elevated)] px-3 text-[13px] text-[var(--text-primary)] border-0 ring-1 ring-inset ring-transparent focus:ring-[var(--accent)] focus:outline-none transition-[box-shadow]"
                />
              </div>

              <div class="grid grid-cols-2 gap-3">
                <div class="space-y-1.5">
                  <label class="block text-[11.5px] font-medium text-[var(--text-secondary)]" for="tourn-elo">
                    {tr('Average Elo', 'ELO promedio')}
                  </label>
                  <input
                    id="tourn-elo"
                    type="number"
                    step={50}
                    value={newTournElo()}
                    onInput={(e) => setNewTournElo(Number(e.currentTarget.value))}
                    class="w-full h-9 rounded-[9px] bg-[var(--bg-elevated)] px-3 text-[13px] text-[var(--text-primary)] tabular-nums border-0 ring-1 ring-inset ring-transparent focus:ring-[var(--accent)] focus:outline-none transition-[box-shadow]"
                  />
                </div>
                <div class="space-y-1.5">
                  <span class="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                    {tr('Opponents', 'Rivales')}
                  </span>
                  <fieldset
                    aria-label={tr('Number of opponents', 'Número de rivales')}
                    class="grid grid-cols-3 gap-1 rounded-[9px] bg-[var(--bg-elevated)] p-0.5 h-9 border-0 m-0 min-w-0"
                  >
                    <For each={TOURNAMENT_OPPONENT_COUNTS}>
                      {(cnt) => {
                        const isSelected = () => newTournOppCount() === cnt;
                        return (
                          <button
                            type="button"
                            aria-pressed={isSelected() ? 'true' : 'false'}
                            onClick={() => setNewTournOppCount(cnt)}
                            class={`rounded-[7px] text-[12.5px] font-medium tabular-nums cursor-pointer transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.97] ${
                              isSelected()
                                ? 'bg-[var(--dc-active-bg)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--dc-active-border)]'
                                : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {cnt}
                          </button>
                        );
                      }}
                    </For>
                  </fieldset>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void createTournament()}
                class="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[9px] px-4 text-[13px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.98]"
                style={{
                  background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                  color: 'var(--md-sys-color-on-primary)',
                }}
              >
                <Plus class="h-4 w-4" aria-hidden="true" />
                <span>{tr('Create Tournament', 'Crear torneo')}</span>
              </button>
            </div>

            <div class="space-y-3 lg:col-span-8">
              <Show
                when={tournaments().length > 0}
                fallback={
                  <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)] p-8 text-center">
                    <span class="text-[13px] text-[var(--text-muted)]">
                      {tr(
                        'No local tournaments yet. Create one on the left to play rounds.',
                        'Aún no hay torneos locales. Crea uno a la izquierda para empezar.'
                      )}
                    </span>
                  </div>
                }
              >
                <For each={tournaments()}>
                  {(tourn) => {
                    const sorted = () => [...tourn.participants].sort((a, b) => b.points - a.points);
                    const myNextMatch = () =>
                      tourn.matches.find(
                        (m) => m.result === '*' && (m.whiteId === 'human' || m.blackId === 'human')
                      );
                    const nameOf = (id: string) => tourn.participants.find((p) => p.id === id)?.name ?? id;

                    return (
                      <div
                        class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)] p-4 space-y-3"
                        style={{
                          'content-visibility': 'auto',
                          'contain-intrinsic-size': 'auto 220px',
                        }}
                      >
                        <div class="flex flex-wrap items-center justify-between gap-2">
                          <div class="min-w-0">
                            <h4 class="text-[14px] font-semibold text-[var(--text-primary)] truncate m-0">
                              {tourn.name}
                            </h4>
                            <p class="text-[12px] text-[var(--text-muted)] mt-0.5 tabular-nums m-0">
                              {tr('Round', 'Ronda')} {tourn.currentRound}/{tourn.totalRounds} ·{' '}
                              {tourn.timeControl} ·{' '}
                              {tourn.status === 'completed'
                                ? tr('Completed', 'Finalizado')
                                : tr('In progress', 'En curso')}
                            </p>
                          </div>
                          <div class="flex items-center gap-2">
                            <Show when={myNextMatch()}>
                              {(match) => (
                                <button
                                  type="button"
                                  onClick={() => launchTournamentMatch(tourn, match())}
                                  class="inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.98]"
                                  style={{
                                    background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                                    color: 'var(--md-sys-color-on-primary)',
                                  }}
                                >
                                  <Swords class="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>
                                    {tr('Round', 'Ronda')} {match().round}: {nameOf(match().whiteId)} vs{' '}
                                    {nameOf(match().blackId)}
                                  </span>
                                </button>
                              )}
                            </Show>
                            <button
                              type="button"
                              onClick={async () => {
                                await api.delete(`/api/tournaments/${tourn.id}`);
                                await loadTournaments();
                              }}
                              class="inline-flex h-8 w-8 items-center justify-center rounded-[8px] bg-transparent text-[var(--text-muted)] hover:bg-[var(--dc-err-hover)] hover:text-[var(--state-danger)] transition-[background-color,color,transform] duration-150 active:scale-[0.96] cursor-pointer"
                              aria-label={tr('Delete tournament', 'Eliminar torneo')}
                            >
                              <Trash2 class="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        <div class="du-table-wrap rounded-[10px]" style={{ 'max-block-size': 'none' }}>
                          <table class="du-table tabular-nums">
                            <thead>
                              <tr>
                                <th>#</th>
                                <th>{tr('Player', 'Jugador')}</th>
                                <th>Elo</th>
                                <th>{tr('Style', 'Estilo')}</th>
                                <th style={{ 'text-align': 'end' }}>{tr('W/D/L', 'V/E/D')}</th>
                                <th style={{ 'text-align': 'end' }}>{tr('Pts', 'Pts')}</th>
                              </tr>
                            </thead>
                            <tbody>
                              <For each={sorted()}>
                                {(p: TournamentParticipant, idx) => (
                                  <tr aria-selected={p.isHuman ? 'true' : undefined}>
                                    <td>{idx() + 1}</td>
                                    <th class={p.isHuman ? 'primary-text' : ''}>{p.name}</th>
                                    <td>{p.elo}</td>
                                    <td class="on-surface-variant-text">{p.style}</td>
                                    <td style={{ 'text-align': 'end' }}>
                                      {p.wins}/{p.draws}/{p.losses}
                                    </td>
                                    <td style={{ 'text-align': 'end', 'font-weight': '700' }}>{p.points}</td>
                                  </tr>
                                )}
                              </For>
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  }}
                </For>
              </Show>
            </div>
          </div>
        }
      >
        {/* QUICK GAME — BOARD + FULL-HEIGHT ALIGNED COMPANION RAIL */}
        <div class="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
          {/* Left column: Opponent strip + Board + Player strip */}
          <div class="flex flex-col items-center gap-2 xl:col-span-7">
            {/* Top Opponent Bar */}
            <div class="flex w-full max-w-[540px] items-center justify-between gap-2 rounded-[11px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)] px-3.5 py-2">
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
              maxWidth={540}
            />

            {/* Bottom Player Bar */}
            <div class="flex w-full max-w-[540px] items-center justify-between gap-2 rounded-[11px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)] px-3.5 py-2">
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

          {/* Right column: Full-height aligned companion rail matching board + strips (~636px) */}
          <div class="flex flex-col gap-3 xl:col-span-5 xl:h-[636px] xl:max-h-[calc(100dvh-132px)]">
            {/* Collapsible Setup Surface */}
            <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)] p-3.5 space-y-3 shrink-0">
              <div class="flex items-center justify-between gap-2">
                <div class="flex min-w-0 items-center gap-2">
                  <span class="text-[13px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                    {active() && !setupOpen()
                      ? `${botLabel()} · ${engineKind() === 'lc0' ? `${lc0Nodes()}n` : `${botElo()} Elo`} · ${selectedTimeControl().code}`
                      : tr('Match Setup', 'Configurar partida')}
                  </span>
                </div>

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
                  <Show when={active() || movesSan().length > 0}>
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
                {/* Opponent Skill Tiers — Smooth Tonal Tiles (zero wireframe cage!) */}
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

                {/* Optional Custom Engine & Starting Position */}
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

                    <div class="space-y-1.5">
                      <span class="block text-[11px] font-medium text-[var(--text-secondary)]">
                        {tr('Starting position', 'Posición inicial')}
                      </span>
                      <fieldset
                        aria-label={tr('Starting position', 'Posición inicial')}
                        class="flex flex-wrap gap-1 border-0 m-0 p-0 min-w-0"
                      >
                        <For each={PRESET_POSITIONS}>
                          {(p) => {
                            const selected = () => presetId() === p.id;
                            return (
                              <button
                                type="button"
                                title={lang() === 'es' ? p.labelEs : p.labelEn}
                                aria-pressed={selected() ? 'true' : 'false'}
                                onClick={() => setPresetId(p.id)}
                                class={`h-7 rounded-[7px] px-2.5 text-[11.5px] font-medium cursor-pointer transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.97] ${
                                  selected()
                                    ? 'bg-[var(--dc-active-bg)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--accent)]'
                                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                }`}
                              >
                                {lang() === 'es' ? p.shortEs : p.shortEn}
                              </button>
                            );
                          }}
                        </For>
                      </fieldset>
                    </div>
                  </div>
                </Show>

                {/* Time Control Segmented Chips (Zero Native <select>!) */}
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

            {/* Coach Blunder Warning (inline when triggered) */}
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

            {/* Game Result Summary Banner */}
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

            {/* Full-Height Live Move List (2-Column Algebraic) + Coach Status */}
            <div class="flex flex-1 min-h-[180px] flex-col overflow-hidden rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)]">
              <div class="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[var(--border-hairline)] shrink-0">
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

              <div ref={movesScrollEl} class="flex-1 min-h-0 overflow-y-auto px-2 py-2">
                <Show
                  when={movePairs().length > 0}
                  fallback={
                    <div class="flex h-full flex-col items-center justify-center gap-1.5 px-4 py-6 text-center">
                      <span class="text-[12.5px] font-medium text-[var(--text-secondary)]">
                        {active()
                          ? tr(
                              'Your move — drag or click pieces on the board.',
                              'Tu turno — mueve una pieza en el tablero.'
                            )
                          : tr('Ready to play', 'Listo para jugar')}
                      </span>
                      <span class="text-[11.5px] text-[var(--text-muted)]">
                        {active()
                          ? coachMode()
                            ? tr(
                                'Coach watches quietly for major blunders.',
                                'El Coach vigila discretamente errores graves.'
                              )
                            : tr(
                                'Moves will appear here in algebraic notation.',
                                'Las jugadas aparecerán aquí.'
                              )
                          : tr(
                              'Pick an opponent tier and time control above, then press Start Game.',
                              'Elige nivel y ritmo arriba, y pulsa Iniciar partida.'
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
            </div>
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

import {
  formatSan,
  type TournamentMatch,
  type TournamentParticipant,
  type TournamentRecord,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import {
  AlertTriangle,
  Flag,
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
  DuMagneticSlider,
  DuMatrixThinking,
  DuModal,
  DuPrettyChoice,
  DuPrettyTabs,
  DuSwitch,
} from '../../components/devand/DevandPrimitives';
import { api } from '../../lib/api';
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
    labelEn: 'Standard starting position',
    labelEs: 'Posición inicial estándar',
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  },
  {
    id: 'italiana',
    labelEn: 'Italian Game (after 3…Bc5)',
    labelEs: 'Apertura Italiana (tras 3…Ac5)',
    fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
  },
  {
    id: 'londres',
    labelEn: 'London System (3.Bf4 Nf6)',
    labelEs: 'Sistema Londres (3.Af4 Cf6)',
    fen: 'rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR w KQkq - 2 3',
  },
  {
    id: 'carokann',
    labelEn: 'Caro-Kann Defense (3.Nc3 dxe4)',
    labelEs: 'Defensa Caro-Kann (3.Cc3 dxe4)',
    fen: 'rnbqkbnr/pp2pppp/2p5/8/3Pp3/2N5/PPP2PPP/R1BQKBNR w KQkq - 0 4',
  },
  {
    id: 'gdd',
    labelEn: "Queen's Gambit Declined (3.Nc3 Nf6)",
    labelEs: 'Gambito de Dama Declinado (3.Cc3 Cf6)',
    fen: 'rnbqkb1r/ppp2ppp/4pn2/3p4/2PP4/2N5/PP2PPPP/R1BQKBNR w KQkq - 2 4',
  },
] as const;

const TIME_CONTROLS = [
  {
    id: '15+10',
    labelEn: '15+10 Rapid',
    labelEs: '15+10 Rápida',
    baseSec: 900,
    incSec: 10,
  },
  { id: '10+5', labelEn: '10+5 Rapid', labelEs: '10+5 Rápida', baseSec: 600, incSec: 5 },
  { id: '30+0', labelEn: '30+0 Classical', labelEs: '30+0 Clásica', baseSec: 1800, incSec: 0 },
  { id: '5+3', labelEn: '5+3 Blitz', labelEs: '5+3 Blitz', baseSec: 300, incSec: 3 },
  { id: 'none', labelEn: 'No clock', labelEs: 'Sin reloj', baseSec: 0, incSec: 0 },
] as const;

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

  const [tab, setTab] = createSignal<'sparring' | 'tournaments'>('sparring');

  // Compact 1-click presets + optional custom engine settings
  const [skillPreset, setSkillPreset] = createSignal<SkillPresetId>('club');
  const [engineKind, setEngineKind] = createSignal<SparringEngine>('maia3');
  const [botElo, setBotElo] = createSignal<number>(1400);
  const [lc0Nodes, setLc0Nodes] = createSignal<number>(400);
  const [playerColor, setPlayerColor] = createSignal<'white' | 'black'>('white');
  const [timeControlId, setTimeControlId] = createSignal('15+10');
  const [presetId, setPresetId] = createSignal('start');
  const [coachMode, setCoachMode] = createSignal(true);
  const [botLabel, setBotLabel] = createSignal('Maia-3');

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
  const [newTournOppCount, setNewTournOppCount] = createSignal(3);

  const loadTournaments = async () => {
    try {
      const res = await api.get<{ tournaments: TournamentRecord[] }>('/api/tournaments');
      if (!disposed) setTournaments(res.tournaments);
    } catch {
      // ignore offline error
    }
  };

  onMount(() => {
    void loadTournaments();
    onCleanup(() => {
      disposed = true;
      gameSessionId++;
    });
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
    setResult(finalRes);
    setResultReason(reason);
    setActive(false);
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
    setThinking(true);
    try {
      const res = await api.post<{ moveUci: string | null }>('/api/sparring/move', {
        fen: currentFen,
        opponentKind: eng,
        engine: eng,
        elo,
        nodesLimit: eng === 'lc0' ? lc0Nodes() : undefined,
        priorMoves: startFen === PRESET_POSITIONS[0].fen ? currentUci : undefined,
      });
      if (disposed || sessionId !== gameSessionId) return;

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
    const sessionId = ++gameSessionId;
    const preset = PRESET_POSITIONS.find((p) => p.id === presetId()) ?? PRESET_POSITIONS[0];
    const tc = TIME_CONTROLS.find((t) => t.id === timeControlId()) ?? TIME_CONTROLS[0];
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
      setThinking(true);
      try {
        const uci = `${from}${to}${promotion ?? ''}`;
        const check = await api.post<{
          isBlunder?: boolean;
          warning?: boolean;
          cpLoss?: number;
          cpDrop?: number;
          bestMoveUci: string;
          bestMoveSan: string;
          advice?: string;
          coach?: { headline?: string; explanation?: string; actionTip?: string };
        }>('/api/sparring/coach-check', {
          fenBefore: fen(),
          candidateMoveUci: uci,
          userMoveUci: uci,
          notation: notation(),
        });
        if (disposed || sessionId !== gameSessionId) return;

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
      } catch {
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

  const topClock = () => (playerColor() === 'white' ? blackSec() : whiteSec());
  const bottomClock = () => (playerColor() === 'white' ? whiteSec() : blackSec());

  const sideOptions = createMemo<ReadonlyArray<{ id: 'white' | 'black'; label: string }>>(() => [
    { id: 'white', label: tr('White', 'Blancas') },
    { id: 'black', label: tr('Black', 'Negras') },
  ]);

  return (
    <div class="space-y-3.5">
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
          /* LOCAL TOURNAMENTS */
          <div class="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-4 gap-3 lg:col-span-4">
              <h3 class="title-small on-surface-text" style={{ margin: 0 }}>
                {tr('New Round-Robin Tournament', 'Nuevo torneo local')}
              </h3>
              <div class="du-field-group">
                <label class="du-field-label" for="tourn-name">
                  {tr('Tournament name', 'Nombre del torneo')}
                </label>
                <input
                  id="tourn-name"
                  type="text"
                  autocomplete="off"
                  value={newTournName()}
                  onInput={(e) => setNewTournName(e.currentTarget.value)}
                  class="style-2 full-width"
                />
              </div>
              <div class="grid grid-cols-2 gap-2.5">
                <div class="du-field-group">
                  <label class="du-field-label" for="tourn-elo">
                    {tr('Average Elo', 'ELO promedio')}
                  </label>
                  <input
                    id="tourn-elo"
                    type="number"
                    step={50}
                    value={newTournElo()}
                    onInput={(e) => setNewTournElo(Number(e.currentTarget.value))}
                    class="style-2 full-width tabular-nums"
                  />
                </div>
                <div class="du-field-group">
                  <label class="du-field-label" for="tourn-opps">
                    {tr('Opponents', 'Rivales')}
                  </label>
                  <select
                    id="tourn-opps"
                    value={newTournOppCount()}
                    onChange={(e) => setNewTournOppCount(Number(e.currentTarget.value))}
                    class="du-custom-select full-width"
                  >
                    <option value={3}>{tr('3 opponents', '3 rivales')}</option>
                    <option value={5}>{tr('5 opponents', '5 rivales')}</option>
                    <option value={7}>{tr('7 opponents', '7 rivales')}</option>
                  </select>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void createTournament()}
                class="style-7 rounded primary-container on-primary-container-text variant-bright full-width anim-ripple"
              >
                <Plus class="h-4 w-4" aria-hidden="true" />
                <span>{tr('Create Tournament', 'Crear torneo')}</span>
              </button>
            </div>

            <div class="space-y-3 lg:col-span-8">
              <Show
                when={tournaments().length > 0}
                fallback={
                  <div class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-8 text-center">
                    <span class="body-medium outline-text">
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
                        class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-4 gap-3"
                        style={{
                          'content-visibility': 'auto',
                          'contain-intrinsic-size': 'auto 220px',
                        }}
                      >
                        <div class="flex flex-wrap items-center justify-between gap-2">
                          <div class="min-w-0">
                            <h4 class="title-small on-surface-text truncate" style={{ margin: 0 }}>
                              {tourn.name}
                            </h4>
                            <p class="body-small outline-text mt-0.5 tabular-nums" style={{ margin: 0 }}>
                              {tr('Round', 'Ronda')} {tourn.currentRound}/{tourn.totalRounds} ·{' '}
                              {tourn.timeControl} ·{' '}
                              {tourn.status === 'completed'
                                ? tr('Completed', 'Finalizado')
                                : tr('In progress', 'En curso')}
                            </p>
                          </div>
                          <div class="simple-container align-center gap-8">
                            <Show when={myNextMatch()}>
                              {(match) => (
                                <button
                                  type="button"
                                  onClick={() => launchTournamentMatch(tourn, match())}
                                  class="style-7 slim rounded primary-container on-primary-container-text variant-bright anim-ripple"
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
                              class="style-7 for-icon small rounded clear error-text"
                              aria-label={tr('Delete tournament', 'Eliminar torneo')}
                            >
                              <Trash2 class="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        <div class="du-table-wrap" style={{ 'max-block-size': 'none' }}>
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
        {/* INSTANT PLAY — BOARD FIRST, COMPACT SETUP RAIL */}
        <div class="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
          <div class="flex flex-col items-center gap-2.5 xl:col-span-7">
            <div class="content-box surface-container-low rounded-xl border border-[var(--border-hairline)] px-3.5 py-2.5 w-full max-w-[560px]">
              <div class="simple-container justify-between align-center gap-8">
                <div class="simple-container align-center gap-8 min-w-0">
                  <span class="label-large on-surface-text truncate">{botLabel()}</span>
                  <span class="status-chip tabular-nums" data-tone="primary">
                    {engineKind() === 'lc0' ? `${lc0Nodes()} ${tr('nodes', 'nodos')}` : `${botElo()} Elo`}
                  </span>
                  <Show when={thinking()}>
                    <DuMatrixThinking label={tr('Thinking…', 'Pensando…')} />
                  </Show>
                </div>
                <Show when={timeControlId() !== 'none'}>
                  <span
                    class="title-small on-surface-text tabular-nums shrink-0"
                    style={{ 'font-family': 'var(--app-mono-font)' }}
                  >
                    {formatClock(topClock())}
                  </span>
                </Show>
              </div>
            </div>

            <ChessboardSolid
              fen={fen()}
              orientation={playerColor()}
              interactive={active() && !thinking() && !result() && !coachAlert()}
              movableColor={playerColor()}
              lastMove={lastMove()}
              arrows={hintArrows()}
              onMove={(f, t, p) => void handleBoardMove(f, t, p)}
              maxWidth={560}
            />

            <div class="content-box surface-container-low rounded-xl border border-[var(--border-hairline)] px-3.5 py-2.5 w-full max-w-[560px]">
              <div class="simple-container justify-between align-center gap-8">
                <div class="simple-container align-center gap-8 min-w-0">
                  <span class="label-large on-surface-text truncate">
                    {localizedPlayerName(profile()?.displayName)}
                  </span>
                  <Show when={coachMode()}>
                    <span class="status-chip" data-tone="success">
                      <ShieldCheck class="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{tr('Coach hints', 'Pistas Coach')}</span>
                    </span>
                  </Show>
                </div>
                <Show when={timeControlId() !== 'none'}>
                  <span
                    class="title-small primary-text tabular-nums shrink-0"
                    style={{ 'font-family': 'var(--app-mono-font)' }}
                  >
                    {formatClock(bottomClock())}
                  </span>
                </Show>
              </div>
            </div>
          </div>

          <div class="space-y-3 xl:col-span-5">
            <Show when={coachAlert()}>
              {(alert) => (
                <div class="du-banner flex-col items-stretch gap-3" data-tone="warning" aria-live="polite">
                  <div class="flex items-start gap-2.5">
                    <AlertTriangle
                      class="mt-0.5 h-4 w-4 shrink-0"
                      style={{ color: 'var(--md-sys-color-alert)' }}
                      aria-hidden="true"
                    />
                    <div class="min-w-0">
                      <div class="label-large on-surface-text tabular-nums">
                        {tr(`Coach Hint (−${alert().cpDrop} cp)`, `Aviso Coach (−${alert().cpDrop} cp)`)}
                      </div>
                      <p class="body-small on-surface-variant-text mt-1" style={{ margin: 0 }}>
                        {alert().advice}
                      </p>
                    </div>
                  </div>
                  <div class="simple-container wrap gap-8">
                    <button
                      type="button"
                      onClick={() => {
                        setCoachAlert(null);
                        setHintArrows([]);
                      }}
                      class="style-7 slim rounded primary-container on-primary-container-text variant-bright"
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
                      class="style-7 slim rounded surface-container"
                    >
                      {tr('Show hint', 'Ver pista')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void commitPlayerMove(alert().from, alert().to, alert().promotion)}
                      class="style-7 slim rounded clear"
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
                  class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-4 gap-3"
                  aria-live="polite"
                >
                  <div class="title-small on-surface-text tabular-nums">
                    {tr('Game over:', 'Partida finalizada:')} {res()} · {resultReason()}
                  </div>
                  <div class="simple-container wrap gap-8">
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
                      class="style-7 slim rounded primary-container on-primary-container-text variant-bright anim-ripple"
                    >
                      <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{tr('Analyze Game', 'Analizar partida')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => startSparring()}
                      class="style-7 slim rounded surface-container anim-ripple"
                    >
                      <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{tr('Rematch', 'Revancha')}</span>
                    </button>
                  </div>
                </div>
              )}
            </Show>

            {/* Compact Setup Rail */}
            <div class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-4 gap-3.5">
              <div class="flex items-center justify-between gap-2">
                <span class="label-large on-surface-text">{tr('Opponent', 'Rival')}</span>
                <button
                  type="button"
                  aria-pressed={skillPreset() === 'custom' ? 'true' : 'false'}
                  onClick={() => selectSkillPreset(skillPreset() === 'custom' ? 'club' : 'custom')}
                  class="dc-toggle-pill"
                  data-active={skillPreset() === 'custom' ? 'true' : 'false'}
                >
                  <SlidersHorizontal class="h-3 w-3" aria-hidden="true" />
                  <span>{tr('Custom', 'A medida')}</span>
                </button>
              </div>

              <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <For each={SKILL_TIERS}>
                  {(preset) => {
                    const selected = () => skillPreset() === preset.id;
                    return (
                      <button
                        type="button"
                        data-active={selected() ? 'true' : 'false'}
                        aria-pressed={selected() ? 'true' : 'false'}
                        onClick={() => selectSkillPreset(preset.id)}
                        class="dc-swatch-card anim-ripple"
                        style={{ padding: '8px 10px', gap: '1px', 'border-radius': '10px' }}
                      >
                        <span class="label-medium on-surface-text">
                          {lang() === 'es' ? preset.labelEs : preset.labelEn}
                        </span>
                        <span class="body-small outline-text tabular-nums">{preset.elo}</span>
                      </button>
                    );
                  }}
                </For>
              </div>

              <Show when={skillPreset() === 'custom'}>
                <div class="space-y-3 rounded-xl background border border-[var(--border-hairline)] p-3">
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

                  <div class="du-field-group">
                    <label class="du-field-label" for="play-preset">
                      {tr('Starting position', 'Posición inicial')}
                    </label>
                    <select
                      id="play-preset"
                      value={presetId()}
                      onChange={(e) => setPresetId(e.currentTarget.value)}
                      class="du-custom-select full-width"
                    >
                      <For each={PRESET_POSITIONS}>
                        {(p) => <option value={p.id}>{lang() === 'es' ? p.labelEs : p.labelEn}</option>}
                      </For>
                    </select>
                  </div>
                </div>
              </Show>

              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div class="space-y-1">
                  <span class="body-small on-surface-variant-text">{tr('Play as', 'Jugar con')}</span>
                  <DuPrettyChoice
                    ariaLabel={tr('Your piece color', 'Tu color')}
                    value={playerColor()}
                    onChange={setPlayerColor}
                    options={sideOptions()}
                  />
                </div>
                <div class="du-field-group">
                  <label class="du-field-label" for="play-tc">
                    {tr('Time control', 'Ritmo')}
                  </label>
                  <select
                    id="play-tc"
                    value={timeControlId()}
                    onChange={(e) => setTimeControlId(e.currentTarget.value)}
                    class="du-custom-select full-width"
                  >
                    <For each={TIME_CONTROLS}>
                      {(tc) => <option value={tc.id}>{lang() === 'es' ? tc.labelEs : tc.labelEn}</option>}
                    </For>
                  </select>
                </div>
              </div>

              <DuSwitch
                checked={coachMode()}
                onChange={setCoachMode}
                label={tr('Coach hints', 'Pistas Coach')}
              />

              <div class="simple-container gap-8">
                <button
                  type="button"
                  onClick={() => startSparring()}
                  class="style-7 rounded primary-container on-primary-container-text variant-bright flex-1 anim-ripple"
                >
                  <Play class="h-4 w-4" aria-hidden="true" />
                  <span>{tr('Start Game', 'Iniciar partida')}</span>
                </button>
                <Show when={active() && !result()}>
                  <button
                    type="button"
                    onClick={(e) => {
                      setResignOriginEl(e.currentTarget);
                      setResignModalOpen(true);
                    }}
                    class="style-7 rounded error-container on-error-container-text anim-ripple"
                  >
                    <Flag class="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{tr('Resign', 'Rendirse')}</span>
                  </button>
                </Show>
              </div>
            </div>

            {/* Compact Move Strip */}
            <div class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-3.5 gap-2">
              <div class="flex items-center justify-between gap-2">
                <span class="label-medium on-surface-variant-text">{tr('Moves', 'Jugadas')}</span>
                <Show when={movesSan().length > 0}>
                  <span class="body-small outline-text tabular-nums">
                    {Math.ceil(movesSan().length / 2)} {tr('moves', 'jug.')}
                  </span>
                </Show>
              </div>
              <div class="max-h-36 overflow-y-auto body-small on-surface-text leading-relaxed tabular-nums">
                <Show
                  when={movesSan().length > 0}
                  fallback={
                    <span class="outline-text">
                      {tr(
                        'Start a game to begin recording moves.',
                        'Inicia una partida para registrar jugadas.'
                      )}
                    </span>
                  }
                >
                  <For each={movesSan()}>
                    {(s, i) => (
                      <span class="mr-1.5 inline-block">
                        <Show when={i() % 2 === 0}>
                          <span class="mr-0.5 outline-text">{Math.floor(i() / 2) + 1}.</span>
                        </Show>
                        {formatSan(s, notation())}
                      </span>
                    )}
                  </For>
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

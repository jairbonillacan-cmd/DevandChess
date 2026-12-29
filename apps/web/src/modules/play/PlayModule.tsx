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
  Swords,
  Trash2,
  Trophy,
} from 'lucide-solid';
import { createEffect, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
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
import { playChessSound } from '../../lib/sound';
import { boardPrefs, openInAnalysis, profile, showToast } from '../../store/appStore';

type SparringEngine = 'maia3' | 'stockfish' | 'lc0';

const PRESET_POSITIONS = [
  {
    id: 'start',
    label: 'Posición inicial estándar',
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  },
  {
    id: 'italiana',
    label: 'Apertura Italiana (tras 3...Ac5)',
    fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
  },
  {
    id: 'londres',
    label: 'Sistema Londres (3.Af4 Cf6)',
    fen: 'rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR w KQkq - 2 3',
  },
  {
    id: 'carokann',
    label: 'Defensa Caro-Kann (3.Cc3 dxe4)',
    fen: 'rnbqkbnr/pp2pppp/2p5/8/3Pp3/2N5/PPP2PPP/R1BQKBNR w KQkq - 0 4',
  },
  {
    id: 'gdd',
    label: 'Gambito de Dama Declinado (3.Cc3 Cf6)',
    fen: 'rnbqkb1r/ppp2ppp/4pn2/3p4/2PP4/2N5/PP2PPPP/R1BQKBNR w KQkq - 2 4',
  },
];

const TIME_CONTROLS = [
  { id: '15+10', label: '15+10 (Rápida recomendada)', baseSec: 900, incSec: 10 },
  { id: '10+5', label: '10+5 (Rápida ágil)', baseSec: 600, incSec: 5 },
  { id: '30+0', label: '30+0 (Clásica de club)', baseSec: 1800, incSec: 0 },
  { id: '5+3', label: '5+3 (Blitz)', baseSec: 300, incSec: 3 },
  { id: 'none', label: 'Sin reloj (Estudio)', baseSec: 0, incSec: 0 },
];

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function PlayModule() {
  const notation = () => profile()?.notation ?? 'es';
  const soundOn = () => boardPrefs().soundEnabled;

  const [tab, setTab] = createSignal<'sparring' | 'tournaments'>('sparring');

  // Configuración sparring
  const [engineKind, setEngineKind] = createSignal<SparringEngine>('maia3');
  const [botElo, setBotElo] = createSignal<number>(profile()?.estimatedElo ?? 1200);
  const [lc0Nodes, setLc0Nodes] = createSignal<number>(400);
  const [playerColor, setPlayerColor] = createSignal<'white' | 'black'>('white');
  const [timeControlId, setTimeControlId] = createSignal('15+10');
  const [presetId, setPresetId] = createSignal('start');
  const [coachMode, setCoachMode] = createSignal(true);
  const [botLabel, setBotLabel] = createSignal('Maia-3');

  // Partida activa
  const [active, setActive] = createSignal(false);
  const [fen, setFen] = createSignal(PRESET_POSITIONS[0].fen);
  const [baseFen, setBaseFen] = createSignal(PRESET_POSITIONS[0].fen);
  const [movesSan, setMovesSan] = createSignal<string[]>([]);
  const [movesUci, setMovesUci] = createSignal<string[]>([]);
  const [lastMove, setLastMove] = createSignal<[string, string] | null>(null);
  const [thinking, setThinking] = createSignal(false);
  const [result, setResult] = createSignal<'1-0' | '0-1' | '1/2-1/2' | null>(null);
  const [resultReason, setResultReason] = createSignal('');
  const [savedGameId, setSavedGameId] = createSignal<string | null>(null);

  // Confirmación danger-pop de rendición
  const [resignModalOpen, setResignModalOpen] = createSignal(false);
  const [resignOriginEl, setResignOriginEl] = createSignal<HTMLElement | null>(null);

  // Relojes
  const [whiteSec, setWhiteSec] = createSignal(900);
  const [blackSec, setBlackSec] = createSignal(900);
  let incSeconds = 10;

  // Coach anti-blunder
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

  // Torneo
  const [activeTournamentMatch, setActiveTournamentMatch] = createSignal<{
    tournamentId: string;
    matchId: string;
    opponentName: string;
  } | null>(null);
  const [tournaments, setTournaments] = createSignal<TournamentRecord[]>([]);
  const [newTournName, setNewTournName] = createSignal('Copa DevandChess');
  const [newTournElo, setNewTournElo] = createSignal(profile()?.estimatedElo ?? 1200);
  const [newTournOppCount, setNewTournOppCount] = createSignal(3);

  const loadTournaments = async () => {
    const res = await api.get<{ tournaments: TournamentRecord[] }>('/api/tournaments');
    setTournaments(res.tournaments);
  };

  onMount(() => {
    void loadTournaments();
  });

  const finishGame = async (
    finalRes: '1-0' | '0-1' | '1/2-1/2',
    reason: string,
    sanHistory: string[],
    startFen: string
  ) => {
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
    const eloDesc = engineKind() === 'lc0' ? `Lc0 GPU (${lc0Nodes()}n)` : `${botLabel()} (${botElo()} ELO)`;
    const whiteName = playerColor() === 'white' ? profile()?.displayName || 'Tú' : eloDesc;
    const blackName = playerColor() === 'black' ? profile()?.displayName || 'Tú' : eloDesc;

    try {
      const tMatch = activeTournamentMatch();
      const saved = await api.post<{ id: string }>('/api/games', {
        source: tMatch ? 'tournament' : 'sparring',
        white: whiteName,
        black: blackName,
        whiteElo: playerColor() === 'white' ? profile()?.estimatedElo : botElo(),
        blackElo: playerColor() === 'black' ? profile()?.estimatedElo : botElo(),
        result: finalRes,
        event: tMatch ? `Torneo local vs ${tMatch.opponentName}` : `Sparring vs ${eloDesc}`,
        timeControl: timeControlId(),
        pgn,
      });
      setSavedGameId(saved.id);

      if (tMatch) {
        await api.post(`/api/tournaments/${tMatch.tournamentId}/matches/${tMatch.matchId}/result`, {
          result: finalRes,
          pgn,
          gameId: saved.id,
        });
        await loadTournaments();
        setActiveTournamentMatch(null);
        showToast('Resultado registrado en la tabla del torneo.', 'ok');
      }
    } catch {
      // ignore save error
    }
  };

  // Reloj en vivo
  createEffect(() => {
    if (!active() || result() || timeControlId() === 'none') return;
    const turn = fen().split(' ')[1];
    const id = window.setInterval(() => {
      if (turn === 'w') {
        setWhiteSec((s) => {
          if (s <= 1) {
            void finishGame('0-1', 'Tiempo agotado de las Blancas', movesSan(), baseFen());
            return 0;
          }
          return s - 1;
        });
      } else {
        setBlackSec((s) => {
          if (s <= 1) {
            void finishGame('1-0', 'Tiempo agotado de las Negras', movesSan(), baseFen());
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
    elo: number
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
            await finishGame(mv.color === 'w' ? '1-0' : '0-1', 'Jaque mate', nextSan, startFen);
          } else if (chess.isDraw() || chess.isStalemate()) {
            await finishGame('1/2-1/2', 'Tablas', nextSan, startFen);
          }
        }
      }
    } finally {
      setThinking(false);
    }
  };

  const startSparring = (overrides?: {
    color?: 'white' | 'black';
    engine?: SparringEngine;
    elo?: number;
    label?: string;
    tournamentMatch?: { tournamentId: string; matchId: string; opponentName: string } | null;
  }) => {
    const preset = PRESET_POSITIONS.find((p) => p.id === presetId()) ?? PRESET_POSITIONS[0];
    const tc = TIME_CONTROLS.find((t) => t.id === timeControlId()) ?? TIME_CONTROLS[0];
    const col = overrides?.color ?? playerColor();
    const eng = overrides?.engine ?? engineKind();
    const elo = overrides?.elo ?? botElo();
    const label =
      overrides?.label ?? (eng === 'maia3' ? 'Maia-3' : eng === 'lc0' ? 'Lc0 DirectML GPU' : 'Stockfish 19');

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
    setWhiteSec(tc.baseSec);
    setBlackSec(tc.baseSec);
    incSeconds = tc.incSec;
    setActive(true);
    setTab('sparring');

    const turnIsWhite = preset.fen.split(' ')[1] === 'w';
    if ((col === 'black' && turnIsWhite) || (col === 'white' && !turnIsWhite)) {
      void requestBotMove(preset.fen, [], [], preset.fen, eng, elo);
    }
  };

  const commitPlayerMove = async (from: string, to: string, promotion?: string) => {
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
      await finishGame(mv.color === 'w' ? '1-0' : '0-1', 'Jaque mate', nextSan, baseFen());
      return;
    }
    if (chess.isDraw() || chess.isStalemate()) {
      await finishGame('1/2-1/2', 'Tablas', nextSan, baseFen());
      return;
    }

    await requestBotMove(nextFen, nextSan, nextUci, baseFen(), engineKind(), botElo());
  };

  const handleBoardMove = async (from: string, to: string, promotion?: string) => {
    if (!active() || thinking() || result()) return;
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

        if (check.isBlunder || check.warning) {
          playChessSound('wrong', soundOn());
          setCoachAlert({
            from,
            to,
            promotion,
            advice:
              check.coach?.explanation ||
              check.advice ||
              'Esta jugada cede ventaja táctica importante. Revisa amenazas del rival.',
            bestMoveSan: check.bestMoveSan,
            bestMoveUci: check.bestMoveUci,
            cpDrop: check.cpLoss ?? check.cpDrop ?? 200,
          });
          setThinking(false);
          return;
        }
      } catch {
        // continuar si falla el coach check
      }
      setThinking(false);
    }
    await commitPlayerMove(from, to, promotion);
  };

  const createTournament = async () => {
    await api.post('/api/tournaments', {
      name: newTournName(),
      format: 'round_robin',
      playerElo: newTournElo(),
      baseElo: newTournElo(),
      opponentCount: newTournOppCount(),
      opponentsCount: newTournOppCount(),
      timeControl: timeControlId(),
    });
    await loadTournaments();
    showToast('Torneo Round-Robin local creado.', 'ok');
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

  const currentPgn = () => {
    const c = new Chess(baseFen());
    for (const s of movesSan()) c.move(s);
    return c.pgn();
  };

  const topClock = () => (playerColor() === 'white' ? blackSec() : whiteSec());
  const bottomClock = () => (playerColor() === 'white' ? whiteSec() : blackSec());

  return (
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <DuPrettyTabs
          size="sm"
          ariaLabel="Modos de juego local"
          value={tab()}
          onChange={setTab}
          options={[
            { id: 'sparring', label: 'Arena de Sparring', icon: () => <Swords class="h-3.5 w-3.5" /> },
            {
              id: 'tournaments',
              label: 'Torneos locales',
              icon: () => <Trophy class="h-3.5 w-3.5" />,
              badge: tournaments().length,
            },
          ]}
        />
      </div>

      <Show
        when={tab() === 'sparring'}
        fallback={
          /* TORNEOS LOCALES */
          <div class="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div class="content-box surface-container-low border-radius-24 padding-20 gap-12 lg:col-span-4">
              <h3 class="title-medium on-surface-text" style={{ margin: 0 }}>
                Crear torneo Round-Robin
              </h3>
              <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
                Simula un torneo presencial contra perfiles locales con estilos distintos para entrenar
                constancia bajo reloj.
              </p>
              <div class="du-field-group">
                <label class="du-field-label" for="tourn-name">
                  Nombre del torneo
                </label>
                <input
                  id="tourn-name"
                  type="text"
                  value={newTournName()}
                  onInput={(e) => setNewTournName(e.currentTarget.value)}
                  class="style-2 full-width"
                />
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div class="du-field-group">
                  <label class="du-field-label" for="tourn-elo">
                    ELO promedio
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
                    Rivales
                  </label>
                  <select
                    id="tourn-opps"
                    value={newTournOppCount()}
                    onChange={(e) => setNewTournOppCount(Number(e.currentTarget.value))}
                    class="du-custom-select full-width"
                  >
                    <option value={3}>3 rivales</option>
                    <option value={5}>5 rivales</option>
                    <option value={7}>7 rivales</option>
                  </select>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void createTournament()}
                class="style-7 rounded primary-container on-primary-container-text variant-bright full-width animation-spring-pop anim-ripple"
              >
                <Plus class="h-4 w-4" />
                <span>Crear torneo</span>
              </button>
            </div>

            <div class="space-y-4 lg:col-span-8">
              <Show
                when={tournaments().length > 0}
                fallback={
                  <div class="content-box surface-container-low border-radius-24 padding-32 text-center">
                    <span class="body-medium outline-text">
                      Aún no hay torneos locales. Crea tu primera Copa DevandChess a la izquierda.
                    </span>
                  </div>
                }
              >
                <For each={tournaments()}>
                  {(t) => {
                    const sorted = () => [...t.participants].sort((a, b) => b.points - a.points);
                    const myNextMatch = () =>
                      t.matches.find(
                        (m) => m.result === '*' && (m.whiteId === 'human' || m.blackId === 'human')
                      );
                    const nameOf = (id: string) => t.participants.find((p) => p.id === id)?.name ?? id;

                    return (
                      <div class="content-box surface-container-low border-radius-24 padding-20 gap-16">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 class="title-medium on-surface-text" style={{ margin: 0 }}>
                              {t.name}
                            </h4>
                            <p class="body-small outline-text mt-0.5" style={{ margin: 0 }}>
                              Ronda {t.currentRound}/{t.totalRounds} · Ritmo {t.timeControl} ·{' '}
                              {t.status === 'completed' ? 'Finalizado' : 'En curso'}
                            </p>
                          </div>
                          <div class="simple-container align-center gap-8">
                            <Show when={myNextMatch()}>
                              {(match) => (
                                <button
                                  type="button"
                                  onClick={() => launchTournamentMatch(t, match())}
                                  class="style-7 slim rounded primary-container on-primary-container-text variant-bright anim-ripple"
                                >
                                  <Swords class="h-3.5 w-3.5" />
                                  <span>
                                    Ronda {match().round}: {nameOf(match().whiteId)} vs{' '}
                                    {nameOf(match().blackId)}
                                  </span>
                                </button>
                              )}
                            </Show>
                            <button
                              type="button"
                              onClick={async () => {
                                await api.delete(`/api/tournaments/${t.id}`);
                                await loadTournaments();
                              }}
                              class="style-7 for-icon small rounded clear error-text"
                              aria-label="Eliminar torneo"
                            >
                              <Trash2 class="h-4 w-4" />
                            </button>
                          </div>
                        </div>

                        <div class="du-table-wrap" style={{ 'max-block-size': 'none' }}>
                          <table class="du-table tabular-nums">
                            <thead>
                              <tr>
                                <th>#</th>
                                <th>Jugador</th>
                                <th>ELO</th>
                                <th>Estilo</th>
                                <th style={{ 'text-align': 'end' }}>V/E/D</th>
                                <th style={{ 'text-align': 'end' }}>Pts</th>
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
        {/* ARENA DE SPARRING */}
        <div class="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
          <div class="flex flex-col items-center gap-3 xl:col-span-7">
            <div class="content-box surface-container-low border-radius-20 padding-12 w-full max-w-[540px]">
              <div class="simple-container justify-between align-center gap-8">
                <div class="simple-container align-center gap-8">
                  <span class="title-small on-surface-text">{botLabel()}</span>
                  <span class="status-chip tabular-nums" data-tone="primary">
                    {engineKind() === 'lc0' ? `${lc0Nodes()} nodos GPU` : `${botElo()} ELO`}
                  </span>
                  <Show when={thinking()}>
                    <DuMatrixThinking label="Pensando..." />
                  </Show>
                </div>
                <Show when={timeControlId() !== 'none'}>
                  <span
                    class="title-medium on-surface-text tabular-nums"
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
              maxWidth={540}
            />

            <div class="content-box surface-container-low border-radius-20 padding-12 w-full max-w-[540px]">
              <div class="simple-container justify-between align-center gap-8">
                <div class="simple-container align-center gap-8">
                  <span class="title-small on-surface-text">{profile()?.displayName || 'Tú'}</span>
                  <Show when={coachMode()}>
                    <span class="status-chip" data-tone="success">
                      <ShieldCheck class="h-3.5 w-3.5" /> Coach anti-blunder
                    </span>
                  </Show>
                </div>
                <Show when={timeControlId() !== 'none'}>
                  <span
                    class="title-medium primary-text tabular-nums"
                    style={{ 'font-family': 'var(--app-mono-font)' }}
                  >
                    {formatClock(bottomClock())}
                  </span>
                </Show>
              </div>
            </div>
          </div>

          <div class="space-y-4 xl:col-span-5">
            <Show when={coachAlert()}>
              {(alert) => (
                <div class="du-banner animation-spring-pop flex-col items-stretch gap-3" data-tone="warning">
                  <div class="flex items-start gap-2.5">
                    <AlertTriangle
                      class="mt-0.5 h-4 w-4 shrink-0"
                      style={{ color: 'var(--md-sys-color-alert)' }}
                    />
                    <div>
                      <div class="title-small on-surface-text">
                        Aviso del Coach (pérdida estimada: -{alert().cpDrop} cp)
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
                      Reconsiderar jugada
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const best = alert().bestMoveUci;
                        if (best.length >= 4) {
                          setHintArrows([{ from: best.slice(0, 2), to: best.slice(2, 4), brush: 'green' }]);
                        }
                        showToast(
                          `Pista del Coach: revisa ${formatSan(alert().bestMoveSan, notation())}`,
                          'info'
                        );
                      }}
                      class="style-7 slim rounded surface-container"
                    >
                      Ver pista
                    </button>
                    <button
                      type="button"
                      onClick={() => void commitPlayerMove(alert().from, alert().to, alert().promotion)}
                      class="style-7 slim rounded clear"
                    >
                      Jugarla igualmente
                    </button>
                  </div>
                </div>
              )}
            </Show>

            <Show when={result()}>
              {(res) => (
                <div class="settings-agent-card animation-spring-pop">
                  <div class="title-small on-surface-text">
                    Partida finalizada: {res()} · {resultReason()}
                  </div>
                  <div class="simple-container wrap gap-8">
                    <button
                      type="button"
                      onClick={() =>
                        openInAnalysis({
                          pgn: currentPgn(),
                          gameId: savedGameId() ?? undefined,
                          title: `Sparring vs ${botLabel()}`,
                          autoReview: true,
                        })
                      }
                      class="style-7 slim rounded primary-container on-primary-container-text variant-bright anim-ripple"
                    >
                      <Microscope class="h-3.5 w-3.5" />
                      <span>Revisar en Laboratorio</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => startSparring()}
                      class="style-7 slim rounded surface-container anim-ripple"
                    >
                      <RotateCcw class="h-3.5 w-3.5" />
                      <span>Revancha</span>
                    </button>
                  </div>
                </div>
              )}
            </Show>

            {/* Configuración de Sparring con PrettyChoice + MagneticSlider + DuSwitch */}
            <div class="content-box surface-container-low border-radius-24 padding-20 gap-16">
              <h3 class="title-medium on-surface-text" style={{ margin: 0 }}>
                Configurar rival
              </h3>

              <DuPrettyChoice
                ariaLabel="Motor rival de sparring"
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
                    label="Presupuesto de nodos GPU"
                    min={100}
                    max={2000}
                    step={100}
                    value={lc0Nodes()}
                    unit="nodos"
                    accentColor="var(--engine-lc0)"
                    onChange={setLc0Nodes}
                  />
                }
              >
                <DuMagneticSlider
                  label="Fuerza del rival"
                  min={engineKind() === 'stockfish' ? 1320 : 600}
                  max={engineKind() === 'stockfish' ? 3190 : 2600}
                  step={50}
                  value={botElo()}
                  unit="ELO"
                  onChange={setBotElo}
                />
              </Show>

              <div class="grid grid-cols-2 gap-3">
                <div class="du-field-group">
                  <label class="du-field-label" for="play-color">
                    Tu color
                  </label>
                  <select
                    id="play-color"
                    value={playerColor()}
                    onChange={(e) => setPlayerColor(e.currentTarget.value as 'white' | 'black')}
                    class="du-custom-select full-width"
                  >
                    <option value="white">Blancas</option>
                    <option value="black">Negras</option>
                  </select>
                </div>
                <div class="du-field-group">
                  <label class="du-field-label" for="play-tc">
                    Ritmo
                  </label>
                  <select
                    id="play-tc"
                    value={timeControlId()}
                    onChange={(e) => setTimeControlId(e.currentTarget.value)}
                    class="du-custom-select full-width"
                  >
                    <For each={TIME_CONTROLS}>{(tc) => <option value={tc.id}>{tc.label}</option>}</For>
                  </select>
                </div>
              </div>

              <div class="du-field-group">
                <label class="du-field-label" for="play-preset">
                  Posición inicial o temática
                </label>
                <select
                  id="play-preset"
                  value={presetId()}
                  onChange={(e) => setPresetId(e.currentTarget.value)}
                  class="du-custom-select full-width"
                >
                  <For each={PRESET_POSITIONS}>{(p) => <option value={p.id}>{p.label}</option>}</For>
                </select>
              </div>

              <DuSwitch
                checked={coachMode()}
                onChange={setCoachMode}
                label="Activar Modo Coach anti-blunder"
              />

              <div class="simple-container gap-8">
                <button
                  type="button"
                  onClick={() => startSparring()}
                  class="style-7 rounded primary-container on-primary-container-text variant-bright flex-1 animation-spring-pop anim-ripple"
                >
                  <Play class="h-4 w-4" />
                  <span>Iniciar partida</span>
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
                    <Flag class="h-3.5 w-3.5" />
                    <span>Rendirse</span>
                  </button>
                </Show>
              </div>
            </div>

            {/* Planilla */}
            <div class="content-box surface-container-low border-radius-24 padding-16 gap-8">
              <div class="label-medium on-surface-variant-text">Planilla de la partida</div>
              <div class="max-h-36 overflow-y-auto body-small on-surface-text leading-relaxed">
                <Show
                  when={movesSan().length > 0}
                  fallback={
                    <span class="outline-text">
                      Pulsa Iniciar partida y ejecuta tu primera jugada en el tablero.
                    </span>
                  }
                >
                  <For each={movesSan()}>
                    {(s, i) => (
                      <span class="mr-1.5 inline-block">
                        <Show when={i() % 2 === 0}>
                          <span class="mr-0.5 tabular-nums outline-text">{Math.floor(i() / 2) + 1}.</span>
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

      {/* Modal danger-pop para confirmar rendición */}
      <DuModal
        open={resignModalOpen()}
        onClose={() => setResignModalOpen(false)}
        originEl={resignOriginEl()}
        variant="danger-pop"
        size="mini"
        title="Confirmar abandono"
      >
        <div class="d2-confirm-dialog">
          <div class="d2-confirm-copy">
            <h2 class="title-large on-surface-text">¿Confirmas rendirte?</h2>
            <p class="body-medium on-surface-variant-text">
              La partida se guardará en tu historial local SQLite para que puedas revisarla después en el
              Laboratorio.
            </p>
          </div>
          <div class="d2-confirm-actions">
            <button
              type="button"
              onClick={() => setResignModalOpen(false)}
              class="style-7 slim rounded surface-container"
            >
              Seguir jugando
            </button>
            <button
              type="button"
              onClick={() => {
                setResignModalOpen(false);
                void finishGame(playerColor() === 'white' ? '0-1' : '1-0', 'Abandono', movesSan(), baseFen());
              }}
              class="style-7 slim rounded error-container on-error-container-text d2-danger-btn"
            >
              Confirmar abandono
            </button>
          </div>
        </div>
      </DuModal>
    </div>
  );
}

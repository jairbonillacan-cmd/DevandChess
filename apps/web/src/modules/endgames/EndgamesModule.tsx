import { countPiecesOnBoard, type EndgameLesson, formatSan, type SyzygyResult } from '@escaque/shared';
import { Chess } from 'chess.js';
import { CheckCircle2, Crown, HelpCircle, Microscope, RotateCcw, Sparkles, Table2 } from 'lucide-solid';
import { createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { type BoardArrow, ChessboardSolid } from '../../components/board/ChessboardSolid';
import { DuMatrixThinking, DuPrettyTabs, DuRollingNumber } from '../../components/devand/DevandPrimitives';
import { api } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, openInAnalysis, profile, showToast } from '../../store/appStore';

export function EndgamesModule() {
  const notation = () => profile()?.notation ?? 'en';
  const soundOn = () => boardPrefs().soundEnabled;

  let disposed = false;
  let lessonSessionId = 0;

  const [lessons, setLessons] = createSignal<EndgameLesson[]>([]);
  const [category, setCategory] = createSignal<string>('all');
  const [selected, setSelected] = createSignal<EndgameLesson | null>(null);

  const [fen, setFen] = createSignal('');
  const [movesCount, setMovesCount] = createSignal(0);
  const [lastMove, setLastMove] = createSignal<[string, string] | null>(null);
  const [thinking, setThinking] = createSignal(false);
  const [statusMsg, setStatusMsg] = createSignal('');
  const [hintIdx, setHintIdx] = createSignal(-1);
  const [arrows, setArrows] = createSignal<BoardArrow[]>([]);
  const [botElo, setBotElo] = createSignal(1900);

  const [syzygy, setSyzygy] = createSignal<{
    available?: boolean;
    cached?: boolean;
    offline?: boolean;
    reason?: string;
    data?: SyzygyResult | null;
  } | null>(null);
  const [loadingSyzygy, setLoadingSyzygy] = createSignal(false);

  const categories = createMemo(() => [
    { id: 'all', label: tr('All (32)', 'Todos (32)') },
    { id: 'mates', label: tr('Checkmates', 'Mates') },
    { id: 'peones', label: tr('Pawns', 'Peones') },
    { id: 'torres', label: tr('Rooks', 'Torres') },
    { id: 'menores', label: tr('Minor pieces', 'Piezas menores') },
    { id: 'dama', label: tr('Queen & practical', 'Dama y prácticos') },
  ]);

  const selectLesson = (lesson: EndgameLesson) => {
    lessonSessionId++;
    setSelected(lesson);
    setFen(lesson.fen);
    setMovesCount(0);
    setLastMove(null);
    setThinking(false);
    setStatusMsg('');
    setHintIdx(-1);
    setArrows([]);
    setSyzygy(null);
  };

  const loadLessons = async () => {
    try {
      const res = await api.get<{ lessons: EndgameLesson[] }>('/api/endgames');
      if (disposed) return;
      setLessons(res.lessons);
      if (!selected() && res.lessons[0]) {
        selectLesson(res.lessons[0]);
      }
    } catch {
      // ignore
    }
  };

  onMount(() => {
    void loadLessons();
    onCleanup(() => {
      disposed = true;
      lessonSessionId++;
    });
  });

  const checkLessonOutcome = async (chess: Chess, totalPlayerMoves: number) => {
    const cur = selected();
    if (!cur || disposed) return false;
    const playerTurnChar = cur.playerColor === 'white' ? 'w' : 'b';

    if (chess.isCheckmate()) {
      const playerWon = chess.turn() !== playerTurnChar;
      if (playerWon && cur.goal === 'win') {
        setStatusMsg(
          tr(
            `Checkmate in ${totalPlayerMoves} moves. Endgame mastered.`,
            `Jaque mate en ${totalPlayerMoves} jugadas. Final dominado.`
          )
        );
        playChessSound('finish', soundOn());
        await api.post(`/api/endgames/${cur.id}/progress`, {
          completed: true,
          movesCount: totalPlayerMoves,
          movesUsed: totalPlayerMoves,
        });
        await loadLessons();
        return true;
      }
      setStatusMsg(
        tr('Checkmated. Reset and apply the key idea.', 'Recibiste mate. Reinicia e intenta de nuevo.')
      );
      playChessSound('wrong', soundOn());
      await api.post(`/api/endgames/${cur.id}/progress`, {
        completed: false,
        movesCount: totalPlayerMoves,
      });
      return true;
    }

    if (chess.isDraw() || chess.isStalemate() || chess.isInsufficientMaterial()) {
      if (cur.goal === 'draw') {
        setStatusMsg(
          tr('Draw held accurately. Defensive endgame mastered.', 'Tablas conseguidas con precisión.')
        );
        playChessSound('finish', soundOn());
        await api.post(`/api/endgames/${cur.id}/progress`, {
          completed: true,
          movesCount: totalPlayerMoves,
          movesUsed: totalPlayerMoves,
        });
        await loadLessons();
        return true;
      }
      setStatusMsg(
        tr(
          'Ended in a draw, but the goal is to win. Try again.',
          'Terminó en tablas, pero el objetivo era ganar.'
        )
      );
      playChessSound('wrong', soundOn());
      await api.post(`/api/endgames/${cur.id}/progress`, {
        completed: false,
        movesCount: totalPlayerMoves,
      });
      return true;
    }

    if (cur.goal === 'draw' && totalPlayerMoves >= 18) {
      setStatusMsg(
        tr('Held the fortress for 18 moves. Defensive goal complete.', '18 jugadas sosteniendo la fortaleza.')
      );
      playChessSound('finish', soundOn());
      await api.post(`/api/endgames/${cur.id}/progress`, {
        completed: true,
        movesCount: totalPlayerMoves,
        movesUsed: totalPlayerMoves,
      });
      await loadLessons();
      return true;
    }
    return false;
  };

  const handleMove = async (from: string, to: string, promotion?: string) => {
    const cur = selected();
    if (!cur || thinking()) return;
    const session = lessonSessionId;
    const chess = new Chess(fen());
    const mv = chess.move({ from, to, promotion: promotion ?? 'q' });
    if (!mv) return;

    const nextMoves = movesCount() + 1;
    setFen(chess.fen());
    setLastMove([from, to]);
    setMovesCount(nextMoves);
    setArrows([]);
    setSyzygy(null);
    playChessSound(chess.inCheck() ? 'check' : mv.captured ? 'capture' : 'move', soundOn());

    if (await checkLessonOutcome(chess, nextMoves)) return;

    setThinking(true);
    try {
      const botRes = await api.post<{ moveUci: string | null }>('/api/sparring/move', {
        fen: chess.fen(),
        opponentKind: 'stockfish',
        engine: 'stockfish',
        elo: botElo(),
      });
      if (disposed || session !== lessonSessionId) return;
      if (botRes.moveUci && botRes.moveUci.length >= 4) {
        const reply = chess.move({
          from: botRes.moveUci.slice(0, 2),
          to: botRes.moveUci.slice(2, 4),
          promotion: botRes.moveUci[4] ?? 'q',
        });
        if (reply) {
          setFen(chess.fen());
          setLastMove([reply.from, reply.to]);
          playChessSound(chess.inCheck() ? 'check' : reply.captured ? 'capture' : 'move', soundOn());
          await checkLessonOutcome(chess, nextMoves);
        }
      }
    } finally {
      if (!disposed && session === lessonSessionId) setThinking(false);
    }
  };

  const querySyzygy = async () => {
    if (!fen()) return;
    const session = lessonSessionId;
    setLoadingSyzygy(true);
    try {
      const res = await api.get<{
        available?: boolean;
        cached?: boolean;
        offline?: boolean;
        reason?: string;
        data?: SyzygyResult | null;
      }>(`/api/endgames/syzygy?fen=${encodeURIComponent(fen())}`);
      if (disposed || session !== lessonSessionId) return;
      setSyzygy(res);
      if (res.data?.moves?.[0]) {
        const best = res.data.moves[0].uci;
        setArrows([{ from: best.slice(0, 2), to: best.slice(2, 4), brush: 'green' }]);
      }
    } catch {
      showToast(tr('Could not query Syzygy tablebase.', 'Error consultando Tablebase Syzygy.'), 'err');
    } finally {
      if (!disposed && session === lessonSessionId) setLoadingSyzygy(false);
    }
  };

  const filtered = createMemo(() =>
    category() === 'all' ? lessons() : lessons().filter((l) => l.category === category())
  );
  const completedCount = createMemo(() => lessons().filter((l) => l.completed).length);
  const piecesNow = createMemo(() => (fen() ? countPiecesOnBoard(fen()) : 0));

  return (
    <div class="space-y-3.5">
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <DuPrettyTabs
          size="sm"
          ariaLabel={tr('Endgame categories', 'Categorías de finales')}
          value={category()}
          onChange={setCategory}
          options={categories()}
        />

        <span class="status-chip tabular-nums" data-tone="primary">
          {tr('Mastered:', 'Dominados:')} <DuRollingNumber value={completedCount()} /> / {lessons().length}
        </span>
      </div>

      <div class="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
        <div class="surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-2 max-h-[620px] overflow-y-auto space-y-1 xl:col-span-3">
          <For each={filtered()}>
            {(lesson) => {
              const isActive = () => selected()?.id === lesson.id;
              return (
                <button
                  type="button"
                  onClick={() => selectLesson(lesson)}
                  aria-pressed={isActive() ? 'true' : 'false'}
                  class={`flex h-auto w-full flex-col items-start gap-0.5 rounded-[10px] px-3 py-2 text-left transition-colors cursor-pointer ${
                    isActive()
                      ? 'secondary-container on-secondary-container-text'
                      : 'bg-transparent on-surface-variant-text hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                  style={{ border: 'none' }}
                >
                  <div class="flex w-full min-w-0 items-center justify-between gap-2">
                    <span class="block min-w-0 flex-1 truncate text-[13.5px] font-medium leading-[1.35]">
                      {lesson.title}
                    </span>
                    <Show when={lesson.completed}>
                      <CheckCircle2
                        class="h-4 w-4 shrink-0"
                        style={{ color: 'var(--md-sys-color-success)' }}
                        aria-hidden="true"
                      />
                    </Show>
                  </div>
                  <div class="block w-full truncate text-[11.5px] leading-[1.35] opacity-75 tabular-nums">
                    {lesson.goal === 'win' ? tr('Win', 'Ganar') : tr('Draw', 'Tablas')} ·{' '}
                    {tr('Level', 'Nivel')} {lesson.difficulty}/4
                  </div>
                </button>
              );
            }}
          </For>
        </div>

        <div class="flex flex-col items-center gap-2.5 xl:col-span-5">
          <Show when={selected()}>
            {(lesson) => (
              <ChessboardSolid
                fen={fen()}
                orientation={lesson().playerColor}
                movableColor={thinking() ? null : lesson().playerColor}
                lastMove={lastMove()}
                arrows={arrows()}
                onMove={(f, t, p) => void handleMove(f, t, p)}
                maxWidth={530}
              />
            )}
          </Show>

          <div class="content-box surface-container-low rounded-xl border border-[var(--border-hairline)] p-2.5 w-full max-w-[530px]">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="simple-container align-center gap-8">
                <span class="body-small on-surface-variant-text">Stockfish:</span>
                <select
                  value={String(botElo())}
                  aria-label={tr('Stockfish endgame strength', 'Fuerza de Stockfish')}
                  onChange={(e) => setBotElo(Number(e.currentTarget.value))}
                  class="du-custom-select"
                  style={{ 'min-inline-size': '165px', padding: '6px 10px' }}
                >
                  <option value="1500" selected={botElo() === 1500}>
                    {tr('1500 Elo (Friendly)', '1500 ELO (Accesible)')}
                  </option>
                  <option value="1900" selected={botElo() === 1900}>
                    {tr('1900 Elo (Club)', '1900 ELO (Club)')}
                  </option>
                  <option value="2400" selected={botElo() === 2400}>
                    {tr('2400 Elo (Master)', '2400 ELO (Maestro)')}
                  </option>
                  <option value="3190" selected={botElo() === 3190}>
                    {tr('Stockfish Max', 'Stockfish Máximo')}
                  </option>
                </select>
              </div>
              <div class="simple-container gap-6">
                <button
                  type="button"
                  onClick={() => {
                    const s = selected();
                    if (s) selectLesson(s);
                  }}
                  class="style-7 slim rounded surface-container anim-ripple"
                >
                  <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tr('Reset', 'Reiniciar')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const s = selected();
                    if (s) openInAnalysis({ fen: fen(), title: s.title });
                  }}
                  class="style-7 slim rounded surface-container anim-ripple"
                >
                  <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tr('Analyze', 'Analizar')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div class="space-y-3 xl:col-span-4">
          <Show when={selected()}>
            {(lesson) => (
              <>
                <div class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-4 gap-3">
                  <div class="simple-container justify-between align-center gap-8">
                    <span class="status-chip" data-tone="primary">
                      <Crown class="h-3.5 w-3.5" aria-hidden="true" />
                      {lesson().goal === 'win'
                        ? tr('Goal: Win', 'Objetivo: Ganar')
                        : tr('Goal: Hold draw', 'Objetivo: Sostener tablas')}
                    </span>
                    <span class="body-small outline-text tabular-nums">
                      {tr('Moves:', 'Jugadas:')} <DuRollingNumber value={movesCount()} />
                    </span>
                  </div>

                  <h3 class="title-medium on-surface-text" style={{ margin: 0 }}>
                    {lesson().title}
                  </h3>
                  <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
                    {lesson().summary}
                  </p>

                  <div class="settings-agent-card">
                    <div class="simple-container align-center gap-6 label-medium primary-text">
                      <Sparkles class="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{tr('Key technique', 'Idea técnica clave')}</span>
                    </div>
                    <p class="body-small on-surface-text" style={{ margin: 0 }}>
                      {lesson().keyIdea}
                    </p>
                  </div>

                  <div aria-live="polite">
                    <Show when={statusMsg()}>
                      <div class="du-banner">
                        <span class="body-small on-surface-text">{statusMsg()}</span>
                      </div>
                    </Show>
                  </div>

                  <div class="simple-container wrap gap-8">
                    <button
                      type="button"
                      onClick={() => setHintIdx((i) => Math.min(lesson().hints.length - 1, i + 1))}
                      class="style-7 slim rounded surface-container anim-ripple"
                    >
                      <HelpCircle class="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {hintIdx() < 0
                          ? tr('Show hint 1', 'Ver pista 1')
                          : `${tr('Next hint', 'Siguiente pista')} (${hintIdx() + 1}/${lesson().hints.length})`}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={loadingSyzygy()}
                      onClick={() => void querySyzygy()}
                      class={`style-7 slim rounded primary-container on-primary-container-text variant-bright anim-ripple ${
                        loadingSyzygy() ? 'anim-shimmer-sweep' : ''
                      }`}
                    >
                      <Table2 class="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {loadingSyzygy()
                          ? tr('Querying…', 'Consultando…')
                          : `Syzygy (${piecesNow()} ${tr('pieces', 'piezas')})`}
                      </span>
                    </button>
                  </div>

                  <Show when={hintIdx() >= 0}>
                    <div class="content-box background rounded-xl border border-[var(--border-hairline)] p-3 gap-1.5">
                      <For each={lesson().hints.slice(0, hintIdx() + 1)}>
                        {(h, idx) => (
                          <div class="body-small on-surface-variant-text">
                            <strong class="primary-text">
                              {tr('Hint', 'Pista')} {idx() + 1}:
                            </strong>{' '}
                            {h}
                          </div>
                        )}
                      </For>
                    </div>
                  </Show>
                </div>

                <Show when={loadingSyzygy()}>
                  <div class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-3.5">
                    <DuMatrixThinking label={tr('Querying Syzygy tablebase…', 'Consultando Syzygy…')} />
                  </div>
                </Show>

                <Show when={syzygy()}>
                  {(syz) => (
                    <div class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-4 gap-2.5">
                      <h4 class="label-large on-surface-text" style={{ margin: 0 }}>
                        {tr('Syzygy Tablebase (up to 7 pieces)', 'Tablebase Syzygy (hasta 7 piezas)')}
                      </h4>
                      <Show
                        when={syz().data}
                        fallback={
                          <p class="body-small outline-text" style={{ margin: 0 }}>
                            {syz().reason ||
                              (syz().offline
                                ? tr(
                                    'Offline — previously queried positions remain cached.',
                                    'Sin conexión para consultar Syzygy (posiciones previas siguen en caché).'
                                  )
                                : tr(
                                    'Syzygy covers positions with 7 pieces or fewer.',
                                    'Syzygy solo cubre posiciones de 7 piezas o menos.'
                                  ))}
                          </p>
                        }
                      >
                        {(data) => (
                          <div class="space-y-2">
                            <div class="body-small on-surface-variant-text">
                              {tr('Exact result:', 'Evaluación exacta:')}{' '}
                              <span class="status-chip" data-tone="primary">
                                {data().category}
                                <Show when={data().dtm !== null}>
                                  {` · ${tr('Mate in', 'Mate en')} ${Math.abs(data().dtm!)}`}
                                </Show>
                              </span>
                            </div>
                            <div class="simple-container direction-column gap-4">
                              <For each={data().moves.slice(0, 6)}>
                                {(m) => (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setArrows([
                                        {
                                          from: m.uci.slice(0, 2),
                                          to: m.uci.slice(2, 4),
                                          brush: 'green',
                                        },
                                      ])
                                    }
                                    class="style-7 slim surface-container full-width justify-between anim-ripple"
                                  >
                                    <span class="label-large on-surface-text">
                                      {formatSan(m.san, notation())}
                                    </span>
                                    <span class="body-small outline-text tabular-nums">
                                      {m.category}
                                      {m.dtm !== null ? ` · M${Math.abs(m.dtm)}` : ''}
                                    </span>
                                  </button>
                                )}
                              </For>
                            </div>
                          </div>
                        )}
                      </Show>
                    </div>
                  )}
                </Show>
              </>
            )}
          </Show>
        </div>
      </div>
    </div>
  );
}

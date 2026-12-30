import { countPiecesOnBoard, type EndgameLesson, formatSan, type SyzygyResult } from '@escaque/shared';
import { Chess } from 'chess.js';
import { CheckCircle2, Crown, HelpCircle, Microscope, RotateCcw, Sparkles, Table2 } from 'lucide-solid';
import { createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { type BoardArrow, ChessboardSolid } from '../../components/board/ChessboardSolid';
import { DuMatrixThinking, DuRollingNumber } from '../../components/devand/DevandPrimitives';
import { api, apiRequest, isAbortError } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, openInAnalysis, profile, showToast } from '../../store/appStore';

const STOCKFISH_LEVELS = [
  { elo: 1500, label: '1500', titleEn: '1500 Elo (Friendly)', titleEs: '1500 ELO (Accesible)' },
  { elo: 1900, label: '1900', titleEn: '1900 Elo (Club)', titleEs: '1900 ELO (Club)' },
  { elo: 2400, label: '2400', titleEn: '2400 Elo (Master)', titleEs: '2400 ELO (Maestro)' },
  { elo: 3190, label: 'Max', titleEn: 'Stockfish Max', titleEs: 'Stockfish Máximo' },
] as const;

export function EndgamesModule() {
  const notation = () => profile()?.notation ?? 'en';
  const soundOn = () => boardPrefs().soundEnabled;

  let disposed = false;
  let lessonSessionId = 0;
  let lessonsAbort: AbortController | null = null;
  let moveAbort: AbortController | null = null;
  let syzygyAbort: AbortController | null = null;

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
  const [botElo, setBotElo] = createSignal<number>(1900);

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
    moveAbort?.abort();
    syzygyAbort?.abort();
    setSelected(lesson);
    setFen(lesson.fen);
    setMovesCount(0);
    setLastMove(null);
    setThinking(false);
    setLoadingSyzygy(false);
    setStatusMsg('');
    setHintIdx(-1);
    setArrows([]);
    setSyzygy(null);
  };

  const loadLessons = async () => {
    lessonsAbort?.abort();
    const ac = new AbortController();
    lessonsAbort = ac;
    try {
      const res = await apiRequest<{ lessons: EndgameLesson[] }>('/api/endgames', {
        signal: ac.signal,
      });
      if (disposed || ac.signal.aborted) return;
      setLessons(res.lessons);
      if (!selected() && res.lessons[0]) {
        selectLesson(res.lessons[0]);
      }
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore transient error
      }
    }
  };

  onMount(() => {
    void loadLessons();
    onCleanup(() => {
      disposed = true;
      lessonSessionId++;
      lessonsAbort?.abort();
      moveAbort?.abort();
      syzygyAbort?.abort();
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

    moveAbort?.abort();
    const ac = new AbortController();
    moveAbort = ac;
    setThinking(true);
    try {
      const botRes = await apiRequest<{ moveUci: string | null }>('/api/sparring/move', {
        method: 'POST',
        signal: ac.signal,
        body: JSON.stringify({
          fen: chess.fen(),
          opponentKind: 'stockfish',
          engine: 'stockfish',
          elo: botElo(),
        }),
      });
      if (disposed || ac.signal.aborted || session !== lessonSessionId) return;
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
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore transient error
      }
    } finally {
      if (!disposed && session === lessonSessionId) setThinking(false);
    }
  };

  const querySyzygy = async () => {
    if (!fen()) return;
    const session = lessonSessionId;
    syzygyAbort?.abort();
    const ac = new AbortController();
    syzygyAbort = ac;
    setLoadingSyzygy(true);
    try {
      const res = await apiRequest<{
        available?: boolean;
        cached?: boolean;
        offline?: boolean;
        reason?: string;
        data?: SyzygyResult | null;
      }>(`/api/endgames/syzygy?fen=${encodeURIComponent(fen())}`, { signal: ac.signal });
      if (disposed || ac.signal.aborted || session !== lessonSessionId) return;
      setSyzygy(res);
      if (res.data?.moves?.[0]) {
        const best = res.data.moves[0].uci;
        setArrows([{ from: best.slice(0, 2), to: best.slice(2, 4), brush: 'green' }]);
      }
    } catch (err) {
      if (!isAbortError(err)) {
        showToast(tr('Could not query Syzygy tablebase.', 'Error consultando Tablebase Syzygy.'), 'err');
      }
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
    <div class="space-y-3">
      {/* Whisper-quiet 28px inline category filter pills — ZERO double-nested DuPrettyTabs! */}
      <div class="flex flex-wrap items-center justify-between gap-2">
        <fieldset
          aria-label={tr('Endgame categories', 'Categorías de finales')}
          class="dc-toggle-group h-7 border-0 m-0 min-w-0 max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <For each={categories()}>
            {(cat) => {
              const active = () => category() === cat.id;
              return (
                <button
                  type="button"
                  class="dc-toggle-pill shrink-0 whitespace-nowrap"
                  data-active={active() ? 'true' : 'false'}
                  aria-pressed={active() ? 'true' : 'false'}
                  onClick={() => setCategory(cat.id)}
                >
                  {cat.label}
                </button>
              );
            }}
          </For>
        </fieldset>

        <span class="rounded-[7px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--text-secondary)] tabular-nums">
          {tr('Mastered', 'Dominados')}{' '}
          <strong class="ml-0.5 text-[var(--accent)]">
            <DuRollingNumber value={completedCount()} /> / {lessons().length}
          </strong>
        </span>
      </div>

      <div class="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
        {/* Lesson List Sidebar — Tonal Elevation, Zero Wireframe */}
        <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-2 max-h-[590px] overflow-y-auto space-y-0.5 xl:col-span-3">
          <For each={filtered()}>
            {(lesson) => {
              const isActive = () => selected()?.id === lesson.id;
              return (
                <button
                  type="button"
                  onClick={() => selectLesson(lesson)}
                  aria-pressed={isActive() ? 'true' : 'false'}
                  class={`flex h-auto w-full flex-col items-start gap-0.5 rounded-[9px] border-0 px-3 py-2 text-left transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.98] cursor-pointer ${
                    isActive()
                      ? 'bg-[var(--dc-active-bg)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--dc-active-border)]'
                      : 'bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <div class="flex w-full min-w-0 items-center justify-between gap-2">
                    <span class="block min-w-0 flex-1 truncate text-[13px] font-medium leading-[1.35]">
                      {lesson.title}
                    </span>
                    <Show when={lesson.completed}>
                      <CheckCircle2
                        class="h-3.5 w-3.5 shrink-0"
                        style={{ color: 'var(--state-good)' }}
                        aria-hidden="true"
                      />
                    </Show>
                  </div>
                  <div class="block w-full truncate text-[11px] leading-[1.35] text-[var(--text-muted)] tabular-nums">
                    {lesson.goal === 'win' ? tr('Win', 'Ganar') : tr('Draw', 'Tablas')} ·{' '}
                    {tr('Level', 'Nivel')} {lesson.difficulty}/4
                  </div>
                </button>
              );
            }}
          </For>
        </div>

        {/* Center Board + Compact Segmented Strength & Action Bar */}
        <div class="flex flex-col items-center gap-2.5 xl:col-span-5">
          <div
            class="flex w-full flex-col gap-2.5"
            style={{ 'max-width': 'min(calc(100dvh - 210px), 540px)' }}
          >
            <Show when={selected()}>
              {(lesson) => (
                <ChessboardSolid
                  fen={fen()}
                  orientation={lesson().playerColor}
                  movableColor={thinking() ? null : lesson().playerColor}
                  lastMove={lastMove()}
                  arrows={arrows()}
                  onMove={(f, t, p) => void handleMove(f, t, p)}
                  maxWidth={540}
                />
              )}
            </Show>

            <div class="flex w-full flex-wrap items-center justify-between gap-2 rounded-[11px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] px-3 py-2">
              <div class="flex items-center gap-2">
                <span class="text-[11.5px] font-medium text-[var(--text-secondary)]">Stockfish</span>
                <fieldset
                  aria-label={tr('Stockfish endgame strength', 'Fuerza de Stockfish')}
                  class="inline-flex items-center gap-0.5 rounded-[8px] bg-[var(--bg-elevated)] p-0.5 border-0 m-0 min-w-0"
                >
                  <For each={STOCKFISH_LEVELS}>
                    {(lvl) => {
                      const isSelected = () => botElo() === lvl.elo;
                      return (
                        <button
                          type="button"
                          title={tr(lvl.titleEn, lvl.titleEs)}
                          aria-pressed={isSelected() ? 'true' : 'false'}
                          onClick={() => setBotElo(lvl.elo)}
                          class={`h-7 rounded-[6px] px-2 text-[11.5px] font-medium tabular-nums cursor-pointer transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.97] ${
                            isSelected()
                              ? 'bg-[var(--dc-active-bg)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--dc-active-border)]'
                              : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {lvl.label}
                        </button>
                      );
                    }}
                  </For>
                </fieldset>
              </div>

              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const s = selected();
                    if (s) selectLesson(s);
                  }}
                  class="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] px-2.5 text-[12px] font-medium text-[var(--text-primary)] transition-[background-color,transform] duration-150 active:scale-[0.97] cursor-pointer"
                >
                  <RotateCcw class="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                  <span>{tr('Reset', 'Reiniciar')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const s = selected();
                    if (s) openInAnalysis({ fen: fen(), title: s.title });
                  }}
                  class="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] px-2.5 text-[12px] font-medium text-[var(--text-primary)] transition-[background-color,transform] duration-150 active:scale-[0.97] cursor-pointer"
                >
                  <Microscope class="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                  <span>{tr('Analyze', 'Analizar')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right Technique & Syzygy Panel */}
        <div class="space-y-3 xl:col-span-4">
          <Show when={selected()}>
            {(lesson) => (
              <>
                <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-4 space-y-3">
                  <div class="flex items-center justify-between gap-2">
                    <span class="inline-flex items-center gap-1.5 rounded-[7px] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--accent)]">
                      <Crown class="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {lesson().goal === 'win'
                          ? tr('Goal: Win', 'Objetivo: Ganar')
                          : tr('Goal: Hold draw', 'Objetivo: Sostener tablas')}
                      </span>
                    </span>
                    <span class="text-[12px] text-[var(--text-muted)] tabular-nums">
                      {tr('Moves:', 'Jugadas:')} <DuRollingNumber value={movesCount()} />
                    </span>
                  </div>

                  <h3 class="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] m-0">
                    {lesson().title}
                  </h3>
                  <p class="text-[12.5px] text-[var(--text-secondary)] m-0 leading-relaxed">
                    {lesson().summary}
                  </p>

                  <div class="rounded-[10px] bg-[var(--bg-elevated)] p-3 space-y-1">
                    <div class="flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--accent)]">
                      <Sparkles class="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{tr('Key technique', 'Idea técnica clave')}</span>
                    </div>
                    <p class="text-[12.5px] text-[var(--text-primary)] m-0 leading-relaxed">
                      {lesson().keyIdea}
                    </p>
                  </div>

                  <div aria-live="polite">
                    <Show when={statusMsg()}>
                      <div class="rounded-[10px] bg-[var(--dc-active-soft)] ring-1 ring-inset ring-[var(--dc-active-border)] px-3 py-2.5 text-[12.5px] text-[var(--text-primary)]">
                        {statusMsg()}
                      </div>
                    </Show>
                  </div>

                  <div class="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setHintIdx((i) => Math.min(lesson().hints.length - 1, i + 1))}
                      class="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] px-3 text-[12px] font-medium text-[var(--text-primary)] transition-[background-color,transform] duration-150 active:scale-[0.97] cursor-pointer"
                    >
                      <HelpCircle class="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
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
                      class={`inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.97] disabled:opacity-50 ${
                        loadingSyzygy() ? 'anim-shimmer-sweep' : ''
                      }`}
                      style={{
                        background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                        color: 'var(--md-sys-color-on-primary)',
                      }}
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
                    <div class="rounded-[10px] bg-[var(--bg-elevated)] p-3 space-y-1.5">
                      <For each={lesson().hints.slice(0, hintIdx() + 1)}>
                        {(h, idx) => (
                          <div class="text-[12px] text-[var(--text-secondary)] leading-relaxed">
                            <strong class="text-[var(--accent)]">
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
                  <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-3.5">
                    <DuMatrixThinking label={tr('Querying Syzygy tablebase…', 'Consultando Syzygy…')} />
                  </div>
                </Show>

                <Show when={syzygy()}>
                  {(syz) => (
                    <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-4 space-y-2.5">
                      <h4 class="text-[13px] font-semibold text-[var(--text-primary)] m-0">
                        {tr('Syzygy Tablebase (up to 7 pieces)', 'Tablebase Syzygy (hasta 7 piezas)')}
                      </h4>
                      <Show
                        when={syz().data}
                        fallback={
                          <p class="text-[12px] text-[var(--text-muted)] m-0">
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
                            <div class="flex items-center gap-2 text-[12px] text-[var(--text-secondary)]">
                              <span>{tr('Exact result:', 'Evaluación exacta:')}</span>
                              <span class="rounded-[6px] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--accent)] tabular-nums">
                                {data().category}
                                <Show when={data().dtm !== null}>
                                  {` · ${tr('Mate in', 'Mate en')} ${Math.abs(data().dtm!)}`}
                                </Show>
                              </span>
                            </div>
                            <div class="space-y-1">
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
                                    class="flex w-full items-center justify-between rounded-[8px] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] px-3 py-1.5 transition-colors cursor-pointer"
                                  >
                                    <span
                                      class="text-[12.5px] font-semibold text-[var(--text-primary)]"
                                      style={{ 'font-family': 'var(--app-mono-font)' }}
                                    >
                                      {formatSan(m.san, notation())}
                                    </span>
                                    <span class="text-[11.5px] text-[var(--text-muted)] tabular-nums">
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

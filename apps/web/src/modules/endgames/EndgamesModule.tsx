import { countPiecesOnBoard, type EndgameLesson, formatSan, type SyzygyResult } from '@escaque/shared';
import { Chess } from 'chess.js';
import {
  CheckCircle2,
  Copy,
  Crown,
  HelpCircle,
  Lightbulb,
  Microscope,
  RotateCcw,
  Table2,
} from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { type BoardArrow, ChessboardSolid } from '../../components/board/ChessboardSolid';
import {
  DuAsyncButton,
  DuBadge,
  DuIconSwapButton,
  DuMatrixThinking,
  DuPrettyChoice,
  DuPrettyDetails,
  DuRollingNumber,
  DuSkeletonReveal,
  DuSlotText,
  triggerErrorShake,
  triggerSpringPop,
} from '../../components/devand/DevandPrimitives';
import { api, apiRequest, isAbortError } from '../../lib/api';
import { lang, tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, openInAnalysis, profile, showToast } from '../../store/appStore';

const STOCKFISH_LEVELS = [
  { elo: 1500, label: '1500', titleEn: '1500 Elo (Friendly)', titleEs: '1500 Elo (Accesible)' },
  { elo: 1900, label: '1900', titleEn: '1900 Elo (Club)', titleEs: '1900 Elo (Club)' },
  { elo: 2400, label: '2400', titleEn: '2400 Elo (Master)', titleEs: '2400 Elo (Maestro)' },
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
  let boardWrapEl: HTMLDivElement | undefined;
  let outcomeEl: HTMLDivElement | undefined;
  let masteredBadgeEl: HTMLSpanElement | undefined;

  const [loadingLessons, setLoadingLessons] = createSignal(true);
  const [lessons, setLessons] = createSignal<EndgameLesson[]>([]);
  const [category, setCategory] = createSignal<string>('all');
  const [selected, setSelected] = createSignal<EndgameLesson | null>(null);

  const [fen, setFen] = createSignal('');
  const [movesCount, setMovesCount] = createSignal(0);
  const [lastMove, setLastMove] = createSignal<[string, string] | null>(null);
  const [thinking, setThinking] = createSignal(false);
  const [statusMsg, setStatusMsg] = createSignal('');
  const [outcomeTone, setOutcomeTone] = createSignal<'neutral' | 'good' | 'bad'>('neutral');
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
    setOutcomeTone('neutral');
    setHintIdx(-1);
    setArrows([]);
    setSyzygy(null);
  };

  const loadLessons = async (currentLang = lang()) => {
    lessonsAbort?.abort();
    const ac = new AbortController();
    lessonsAbort = ac;
    try {
      const res = await apiRequest<{ lessons: EndgameLesson[] }>(`/api/endgames?lang=${currentLang}`, {
        signal: ac.signal,
      });
      if (disposed || ac.signal.aborted) return;
      setLessons(res.lessons);
      const cur = selected();
      if (!cur && res.lessons[0]) {
        selectLesson(res.lessons[0]);
      } else if (cur) {
        const refreshed = res.lessons.find((l) => l.id === cur.id);
        if (refreshed) setSelected(refreshed);
      }
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore transient error
      }
    } finally {
      if (!disposed && !ac.signal.aborted) setLoadingLessons(false);
    }
  };

  onMount(() => {
    onCleanup(() => {
      disposed = true;
      lessonSessionId++;
      lessonsAbort?.abort();
      moveAbort?.abort();
      syzygyAbort?.abort();
    });
  });

  createEffect(() => {
    const currentLang = lang();
    void loadLessons(currentLang);
  });

  const checkLessonOutcome = async (chess: Chess, totalPlayerMoves: number) => {
    const cur = selected();
    if (!cur || disposed) return false;
    const playerTurnChar = cur.playerColor === 'white' ? 'w' : 'b';

    if (chess.isCheckmate()) {
      const playerWon = chess.turn() !== playerTurnChar;
      if (playerWon && cur.goal === 'win') {
        setOutcomeTone('good');
        setStatusMsg(
          tr(
            `Checkmate in ${totalPlayerMoves} moves. Endgame mastered.`,
            `Jaque mate en ${totalPlayerMoves} jugadas. Final dominado.`
          )
        );
        playChessSound('finish', soundOn());
        queueMicrotask(() => {
          triggerSpringPop(outcomeEl);
          triggerSpringPop(masteredBadgeEl);
        });
        await api.post(`/api/endgames/${cur.id}/progress`, {
          completed: true,
          movesCount: totalPlayerMoves,
          movesUsed: totalPlayerMoves,
        });
        await loadLessons();
        return true;
      }
      setOutcomeTone('bad');
      setStatusMsg(
        tr('Checkmated. Reset and apply the key idea.', 'Recibiste mate. Reinicia e intenta de nuevo.')
      );
      playChessSound('wrong', soundOn());
      triggerErrorShake(boardWrapEl);
      queueMicrotask(() => triggerErrorShake(outcomeEl));
      await api.post(`/api/endgames/${cur.id}/progress`, {
        completed: false,
        movesCount: totalPlayerMoves,
      });
      return true;
    }

    if (chess.isDraw() || chess.isStalemate() || chess.isInsufficientMaterial()) {
      if (cur.goal === 'draw') {
        setOutcomeTone('good');
        setStatusMsg(
          tr('Draw held accurately. Defensive endgame mastered.', 'Tablas conseguidas con precisión.')
        );
        playChessSound('finish', soundOn());
        queueMicrotask(() => {
          triggerSpringPop(outcomeEl);
          triggerSpringPop(masteredBadgeEl);
        });
        await api.post(`/api/endgames/${cur.id}/progress`, {
          completed: true,
          movesCount: totalPlayerMoves,
          movesUsed: totalPlayerMoves,
        });
        await loadLessons();
        return true;
      }
      setOutcomeTone('bad');
      setStatusMsg(
        tr(
          'Ended in a draw, but the goal is to win. Try again.',
          'Terminó en tablas, pero el objetivo era ganar.'
        )
      );
      playChessSound('wrong', soundOn());
      triggerErrorShake(boardWrapEl);
      queueMicrotask(() => triggerErrorShake(outcomeEl));
      await api.post(`/api/endgames/${cur.id}/progress`, {
        completed: false,
        movesCount: totalPlayerMoves,
      });
      return true;
    }

    if (cur.goal === 'draw' && totalPlayerMoves >= 18) {
      setOutcomeTone('good');
      setStatusMsg(
        tr('Held the fortress for 18 moves. Defensive goal complete.', '18 jugadas sosteniendo la fortaleza.')
      );
      playChessSound('finish', soundOn());
      queueMicrotask(() => {
        triggerSpringPop(outcomeEl);
        triggerSpringPop(masteredBadgeEl);
      });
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

  const querySyzygy = async (): Promise<boolean> => {
    if (!fen()) return false;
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
      }>(`/api/endgames/syzygy?fen=${encodeURIComponent(fen())}&lang=${lang()}`, { signal: ac.signal });
      if (disposed || ac.signal.aborted || session !== lessonSessionId) return false;
      setSyzygy(res);
      if (res.data?.moves?.[0]) {
        const best = res.data.moves[0].uci;
        setArrows([{ from: best.slice(0, 2), to: best.slice(2, 4), brush: 'green' }]);
      }
      return true;
    } catch (err) {
      if (!isAbortError(err)) {
        showToast(tr('Could not query Syzygy tablebase.', 'Error consultando Tablebase Syzygy.'), 'err');
      }
      return false;
    } finally {
      if (!disposed && session === lessonSessionId) setLoadingSyzygy(false);
    }
  };

  const filtered = createMemo(() =>
    category() === 'all' ? lessons() : lessons().filter((l) => l.category === category())
  );
  const completedCount = createMemo(() => lessons().filter((l) => l.completed).length);
  const piecesNow = createMemo(() => (fen() ? countPiecesOnBoard(fen()) : 0));

  const stockfishChoiceOptions = createMemo(() =>
    STOCKFISH_LEVELS.map((lvl) => ({
      id: String(lvl.elo),
      label: lvl.label,
    }))
  );

  return (
    <div class="space-y-3">
      {/* Sleek borderless underline sub-tabs (eliminates double stacked dark pill bar) */}
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label={tr('Endgame categories', 'Categorías de finales')} class="dc-subtabs">
          <For each={categories()}>
            {(cat) => {
              const active = () => category() === cat.id;
              return (
                <button
                  type="button"
                  role="tab"
                  class="dc-subtab"
                  aria-selected={active() ? 'true' : 'false'}
                  onClick={() => setCategory(cat.id)}
                >
                  {cat.label}
                </button>
              );
            }}
          </For>
        </div>

        <span ref={masteredBadgeEl} class="inline-flex">
          <DuBadge tone="primary" size="sm" mono>
            {tr('Mastered', 'Dominados')} <DuRollingNumber value={completedCount()} /> / {lessons().length}
          </DuBadge>
        </span>
      </div>

      <div class="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
        {/* Lesson List Sidebar — Unified Tonal Row Cards */}
        <div
          class="block max-h-[590px] overflow-y-auto space-y-1 rounded-[13px] bg-[var(--bg-surface)] p-2 xl:col-span-3"
          style={{ 'box-shadow': '0 0 0 1px var(--border-subtle) inset' }}
        >
          <DuSkeletonReveal loading={loadingLessons()} variant="list" rows={7}>
            <div class="space-y-1">
              <For each={filtered()}>
                {(lesson) => {
                  const isActive = () => selected()?.id === lesson.id;
                  return (
                    <button
                      type="button"
                      onClick={() => selectLesson(lesson)}
                      data-active={isActive() ? 'true' : 'false'}
                      aria-pressed={isActive() ? 'true' : 'false'}
                      class="dc-row-card flex h-auto w-full flex-col items-start gap-0.5 text-left cursor-pointer"
                      style={{
                        padding: '8px 10px',
                        background: isActive() ? undefined : 'transparent',
                      }}
                    >
                      <div class="flex w-full min-w-0 items-center justify-between gap-2">
                        <span class="block min-w-0 flex-1 truncate text-[13px] font-medium leading-[1.35] text-[var(--text-primary)]">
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
          </DuSkeletonReveal>
        </div>

        {/* Center Board + Compact Segmented Strength & Action Bar */}
        <div class="flex flex-col items-center gap-2.5 xl:col-span-5">
          <div
            ref={boardWrapEl}
            class="flex w-full flex-col gap-2.5"
            style={{ 'max-width': 'min(calc(100dvh - 210px), 540px)' }}
          >
            <DuSkeletonReveal loading={loadingLessons() && !selected()} variant="board">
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
            </DuSkeletonReveal>

            <div
              class="content-box surface-container-low w-full"
              style={{
                padding: '8px 12px',
                'flex-direction': 'row',
                'flex-wrap': 'wrap',
                'align-items': 'center',
                'justify-content': 'space-between',
                gap: '8px',
              }}
            >
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-[11.5px] font-medium text-[var(--text-secondary)]">Stockfish</span>
                <DuPrettyChoice
                  compact
                  ariaLabel={tr('Stockfish endgame strength', 'Fuerza de Stockfish')}
                  value={String(botElo())}
                  onChange={(val) => setBotElo(Number(val))}
                  options={stockfishChoiceOptions()}
                />
              </div>

              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const s = selected();
                    if (s) selectLesson(s);
                  }}
                  class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                >
                  <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tr('Reset', 'Reiniciar')}</span>
                </button>
                <DuIconSwapButton
                  icon={() => <Copy class="h-3.5 w-3.5" aria-hidden="true" />}
                  iconOnly
                  title={tr('Copy FEN', 'Copiar FEN')}
                  ariaLabel={tr('Copy endgame FEN', 'Copiar FEN del final')}
                  class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon dc-tool-btn--tonal"
                  onClick={async () => {
                    if (!fen()) return;
                    try {
                      await navigator.clipboard?.writeText(fen());
                      showToast(tr('FEN copied.', 'FEN copiada.'), 'ok');
                    } catch {
                      showToast(
                        tr('Could not access clipboard.', 'No se pudo acceder al portapapeles.'),
                        'info'
                      );
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    const s = selected();
                    if (s) openInAnalysis({ fen: fen(), title: s.title });
                  }}
                  class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                >
                  <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tr('Analyze', 'Analizar')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right Technique & Syzygy Panel */}
        <div class="space-y-3 xl:col-span-4">
          <DuSkeletonReveal loading={loadingLessons() && !selected()} variant="card" rows={5}>
            <Show when={selected()}>
              {(lesson) => (
                <div class="space-y-3">
                  <section class="content-box surface-container-low" style={{ padding: '16px', gap: '12px' }}>
                    <div class="flex items-center justify-between gap-2">
                      <DuBadge
                        tone={lesson().goal === 'win' ? 'primary' : 'info'}
                        size="sm"
                        icon={() => <Crown class="h-3 w-3" aria-hidden="true" />}
                      >
                        {lesson().goal === 'win'
                          ? tr('Goal: Win', 'Objetivo: Ganar')
                          : tr('Goal: Hold draw', 'Objetivo: Sostener tablas')}
                      </DuBadge>
                      <span class="text-[12px] text-[var(--text-muted)] tabular-nums">
                        {tr('Moves:', 'Jugadas:')} <DuRollingNumber value={movesCount()} />
                      </span>
                    </div>

                    <h3 class="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] m-0">
                      <DuSlotText text={lesson().title} />
                    </h3>
                    <p class="text-[12.5px] text-[var(--text-secondary)] m-0 leading-relaxed">
                      {lesson().summary}
                    </p>

                    <DuPrettyDetails
                      open
                      icon={() => <Lightbulb class="h-3.5 w-3.5 text-[var(--accent)]" />}
                      summary={tr('Key technique', 'Idea técnica clave')}
                    >
                      <p class="text-[12.5px] text-[var(--text-primary)] m-0 pt-1 leading-relaxed">
                        {lesson().keyIdea}
                      </p>
                    </DuPrettyDetails>

                    <div aria-live="polite">
                      <Show when={statusMsg()}>
                        <div
                          ref={outcomeEl}
                          class="dc-row-card text-[12.5px]"
                          data-active="true"
                          style={
                            outcomeTone() === 'good'
                              ? {
                                  background:
                                    'color-mix(in oklab, var(--state-good) 12%, var(--bg-elevated))',
                                  color: 'var(--text-primary)',
                                }
                              : outcomeTone() === 'bad'
                                ? {
                                    background:
                                      'color-mix(in oklab, var(--state-danger) 12%, var(--bg-elevated))',
                                    color: 'var(--state-danger)',
                                  }
                                : { color: 'var(--text-primary)' }
                          }
                        >
                          {statusMsg()}
                        </div>
                      </Show>
                    </div>

                    <div class="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setHintIdx((i) => Math.min(lesson().hints.length - 1, i + 1))}
                        class="dc-tool-btn dc-tool-btn--tonal"
                      >
                        <HelpCircle class="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {hintIdx() < 0
                            ? tr('Show hint 1', 'Ver pista 1')
                            : `${tr('Next hint', 'Siguiente pista')} (${hintIdx() + 1}/${lesson().hints.length})`}
                        </span>
                      </button>

                      <DuAsyncButton
                        compact
                        label={`Syzygy (${piecesNow()} ${tr('pieces', 'piezas')})`}
                        loadingLabel={tr('Querying…', 'Consultando…')}
                        successLabel={tr('Loaded', 'Listo')}
                        icon={() => <Table2 class="h-3.5 w-3.5" aria-hidden="true" />}
                        onAction={querySyzygy}
                        class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
                      />
                    </div>

                    <Show when={hintIdx() >= 0}>
                      <DuPrettyDetails
                        open
                        icon={() => <HelpCircle class="h-3.5 w-3.5 text-[var(--accent)]" />}
                        summary={tr('Unlocked hints', 'Pistas desbloqueadas')}
                        badge={`${hintIdx() + 1}/${lesson().hints.length}`}
                      >
                        <div class="space-y-1.5 pt-1">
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
                      </DuPrettyDetails>
                    </Show>
                  </section>

                  <Show when={loadingSyzygy()}>
                    <div class="content-box surface-container-low" style={{ padding: '14px' }}>
                      <DuMatrixThinking label={tr('Querying Syzygy tablebase…', 'Consultando Syzygy…')} />
                    </div>
                  </Show>

                  <Show when={syzygy()}>
                    {(syz) => (
                      <section
                        class="content-box surface-container-low"
                        style={{ padding: '16px', gap: '10px' }}
                      >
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
                                <DuBadge tone="primary" size="sm" mono>
                                  {data().category}
                                  <Show when={data().dtm !== null}>
                                    {` · ${tr('Mate in', 'Mate en')} ${Math.abs(data().dtm!)}`}
                                  </Show>
                                </DuBadge>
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
                                      class="dc-row-card flex w-full items-center justify-between cursor-pointer"
                                      style={{ padding: '7px 10px' }}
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
                      </section>
                    )}
                  </Show>
                </div>
              )}
            </Show>
          </DuSkeletonReveal>
        </div>
      </div>
    </div>
  );
}

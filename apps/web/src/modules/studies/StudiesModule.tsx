import { type ClassicGame, type ClassicGameSummary, formatSan } from '@escaque/shared';
import { Chess } from 'chess.js';
import { ChevronLeft, ChevronRight, HelpCircle, Microscope } from 'lucide-solid';
import { createMemo, createSignal, For, lazy, onCleanup, onMount, Show, Suspense } from 'solid-js';
import { type BoardArrow, ChessboardSolid } from '../../components/board/ChessboardSolid';
import { DuRollingNumber, DuSwitch } from '../../components/devand/DevandPrimitives';
import { apiRequest, isAbortError } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, openInAnalysis, profile, showToast } from '../../store/appStore';

const StudyNotebooksView = lazy(() =>
  import('./StudyNotebooksView').then((m) => ({ default: m.StudyNotebooksView }))
);

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function StudiesModule() {
  const notation = () => profile()?.notation ?? 'en';
  const soundOn = () => boardPrefs().soundEnabled;

  let disposed = false;
  let classicsAbort: AbortController | null = null;
  let classicDetailAbort: AbortController | null = null;

  const [tab, setTab] = createSignal<'classics' | 'studies'>('classics');
  const [studiesCount, setStudiesCount] = createSignal<number>(0);

  const [classics, setClassics] = createSignal<ClassicGameSummary[]>([]);
  const [activeClassic, setActiveClassic] = createSignal<ClassicGame | null>(null);
  const [classicPly, setClassicPly] = createSignal(0);
  const [classicFen, setClassicFen] = createSignal(START_FEN);
  const [classicLastMove, setClassicLastMove] = createSignal<[string, string] | null>(null);
  const [guessMode, setGuessMode] = createSignal(true);
  const [guessHits, setGuessHits] = createSignal(0);
  const [guessTries, setGuessTries] = createSignal(0);
  const [classicFeedback, setClassicFeedback] = createSignal('');
  const [classicArrows, setClassicArrows] = createSignal<BoardArrow[]>([]);

  const selectClassic = async (id: string) => {
    classicDetailAbort?.abort();
    const ac = new AbortController();
    classicDetailAbort = ac;
    try {
      const raw = await apiRequest<{ game?: ClassicGame } & Partial<ClassicGame>>(`/api/classics/${id}`, {
        signal: ac.signal,
      });
      if (disposed || ac.signal.aborted) return;
      const game = raw.game ?? (raw as ClassicGame);
      setActiveClassic(game);
      setClassicPly(0);
      setClassicFen(START_FEN);
      setClassicLastMove(null);
      setGuessHits(0);
      setGuessTries(0);
      setClassicFeedback(game.intro);
      setClassicArrows([]);
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore transient error
      }
    }
  };

  const loadClassics = async () => {
    classicsAbort?.abort();
    const ac = new AbortController();
    classicsAbort = ac;
    try {
      const res = await apiRequest<{ classics: ClassicGameSummary[] }>('/api/classics', {
        signal: ac.signal,
      });
      if (disposed || ac.signal.aborted) return;
      setClassics(res.classics);
      if (!activeClassic() && res.classics[0]) {
        void selectClassic(res.classics[0].id);
      }
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore transient error
      }
    }
  };

  const goClassicPly = (targetPly: number) => {
    const game = activeClassic();
    if (!game) return;
    const clamped = Math.max(0, Math.min(game.moves.length, targetPly));
    const chess = new Chess();
    let last: [string, string] | null = null;
    for (let i = 0; i < clamped; i++) {
      const mv = chess.move(game.moves[i].san);
      if (mv) last = [mv.from, mv.to];
    }
    setClassicPly(clamped);
    setClassicFen(chess.fen());
    setClassicLastMove(last);
    setClassicArrows([]);
    const comment = clamped > 0 ? game.moves[clamped - 1]?.comment : game.intro;
    setClassicFeedback(comment ?? '');
  };

  onMount(() => {
    void loadClassics();

    const onKeyDown = (e: KeyboardEvent) => {
      if (tab() !== 'classics') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goClassicPly(classicPly() - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goClassicPly(classicPly() + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    onCleanup(() => {
      disposed = true;
      window.removeEventListener('keydown', onKeyDown);
      classicsAbort?.abort();
      classicDetailAbort?.abort();
    });
  });

  const jumpToNextKeyMove = () => {
    const game = activeClassic();
    if (!game) return;
    const nextIdx = game.moves.findIndex((m, idx) => idx >= classicPly() && m.isKeyMove);
    if (nextIdx >= 0) {
      goClassicPly(nextIdx);
      const masterName = game.playerColor === 'white' ? game.white : game.black;
      setClassicFeedback(
        tr(`Key moment: find ${masterName}'s move.`, `Momento clave: encuentra la jugada de ${masterName}.`)
      );
    } else {
      showToast(
        tr('You reached the last key moment in this game.', 'Último momento clave alcanzado.'),
        'info'
      );
    }
  };

  const nextExpected = createMemo(() => activeClassic()?.moves[classicPly()]);
  const awaitingGuess = createMemo(() => Boolean(guessMode() && nextExpected()?.isKeyMove));

  const handleClassicMove = (from: string, to: string, promotion?: string) => {
    const game = activeClassic();
    const expected = nextExpected();
    if (!game || !expected) return;

    const chess = new Chess(classicFen());
    const mv = chess.move({ from, to, promotion: promotion ?? 'q' });
    if (!mv) return;

    setGuessTries((t) => t + 1);
    if (mv.san === expected.san) {
      setGuessHits((h) => h + 1);
      setClassicPly((p) => p + 1);
      setClassicFen(chess.fen());
      setClassicLastMove([mv.from, mv.to]);
      setClassicArrows([]);
      setClassicFeedback(
        `${tr('You found', 'Acertaste')} ${formatSan(mv.san, notation())}. ${expected.comment ?? ''}`
      );
      playChessSound('correct', soundOn());
    } else {
      playChessSound('wrong', soundOn());
      setClassicFeedback(
        tr(
          `You played ${formatSan(mv.san, notation())}, but the master found something stronger.${expected.hint ? ` Hint: ${expected.hint}` : ''}`,
          `Jugaste ${formatSan(mv.san, notation())}, pero el maestro encontró algo más fuerte.${expected.hint ? ` Pista: ${expected.hint}` : ''}`
        )
      );
    }
  };

  const revealClassicMove = () => {
    const expected = nextExpected();
    if (!activeClassic() || !expected) return;
    const chess = new Chess(classicFen());
    const mv = chess.move(expected.san);
    if (mv) {
      setClassicArrows([{ from: mv.from, to: mv.to, brush: 'green' }]);
      setClassicFeedback(
        `${tr('Master move:', 'Jugada maestra:')} ${formatSan(expected.san, notation())}. ${expected.comment ?? ''}`
      );
    }
  };

  return (
    <div class="space-y-3">
      {/* Whisper-quiet 28px inline mode pills — ZERO double-nested DuPrettyTabs! */}
      <div class="flex flex-wrap items-center justify-between gap-2">
        <fieldset
          aria-label={tr('Studies and classics', 'Estudios y clásicas')}
          class="dc-toggle-group h-7 border-0 m-0 min-w-0 max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <button
            type="button"
            class="dc-toggle-pill shrink-0 whitespace-nowrap"
            data-active={tab() === 'classics' ? 'true' : 'false'}
            aria-pressed={tab() === 'classics' ? 'true' : 'false'}
            onClick={() => setTab('classics')}
          >
            <span>{tr('Classics', 'Clásicas')}</span>
            <Show when={classics().length > 0}>
              <span class="rounded px-1 text-[10px] font-semibold bg-[var(--bg-surface)] text-[var(--text-secondary)] tabular-nums">
                {classics().length}
              </span>
            </Show>
          </button>
          <button
            type="button"
            class="dc-toggle-pill shrink-0 whitespace-nowrap"
            data-active={tab() === 'studies' ? 'true' : 'false'}
            aria-pressed={tab() === 'studies' ? 'true' : 'false'}
            onPointerOver={() => void StudyNotebooksView.preload()}
            onFocus={() => void StudyNotebooksView.preload()}
            onClick={() => setTab('studies')}
          >
            <span>{tr('My Studies', 'Mis estudios')}</span>
            <Show when={studiesCount() > 0}>
              <span class="rounded px-1 text-[10px] font-semibold bg-[var(--bg-surface)] text-[var(--text-secondary)] tabular-nums">
                {studiesCount()}
              </span>
            </Show>
          </button>
        </fieldset>

        <Show when={tab() === 'classics'}>
          <span class="text-[12px] text-[var(--text-muted)]">
            {tr('Guess the Move · ← → keys to step', 'Adivina la jugada · flechas ← → para recorrer')}
          </span>
        </Show>
      </div>

      <Show when={tab() === 'classics'}>
        <div class="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
          <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-2 max-h-[600px] overflow-y-auto space-y-0.5 xl:col-span-3">
            <For each={classics()}>
              {(c) => {
                const isActive = () => activeClassic()?.id === c.id;
                return (
                  <button
                    type="button"
                    onClick={() => void selectClassic(c.id)}
                    aria-pressed={isActive() ? 'true' : 'false'}
                    class={`flex h-auto w-full flex-col items-start gap-0.5 rounded-[9px] border-0 px-3 py-2 text-left transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.98] cursor-pointer ${
                      isActive()
                        ? 'bg-[var(--dc-active-bg)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--dc-active-border)]'
                        : 'bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span class="block w-full truncate text-[13px] font-medium leading-[1.35]">
                      {c.title}
                    </span>
                    <span class="block w-full truncate text-[11px] leading-[1.35] text-[var(--text-muted)] tabular-nums">
                      {c.year} · {c.event}
                      {c.keyMovesCount ? ` · ${c.keyMovesCount} ${tr('key moves', 'momentos')}` : ''}
                    </span>
                  </button>
                );
              }}
            </For>
          </div>

          <div class="flex flex-col items-center gap-2.5 xl:col-span-5">
            <Show when={activeClassic()}>
              {(game) => (
                <div
                  class="flex w-full flex-col gap-2.5"
                  style={{ 'max-width': 'min(calc(100dvh - 210px), 550px)' }}
                >
                  <ChessboardSolid
                    fen={classicFen()}
                    orientation={game().playerColor}
                    interactive={awaitingGuess()}
                    movableColor={game().playerColor}
                    lastMove={classicLastMove()}
                    arrows={classicArrows()}
                    onMove={handleClassicMove}
                    maxWidth={550}
                  />
                  <div class="flex w-full flex-wrap items-center justify-between gap-2 rounded-[11px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] px-3 py-2">
                    <div class="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => goClassicPly(classicPly() - 1)}
                        class="inline-flex h-8 w-8 items-center justify-center rounded-[8px] bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-[background-color,color,transform] duration-150 active:scale-[0.95] cursor-pointer"
                        aria-label={tr('Previous move', 'Jugada anterior')}
                      >
                        <ChevronLeft class="h-4 w-4" aria-hidden="true" />
                      </button>
                      <span class="px-2 text-[12px] font-medium text-[var(--text-primary)] tabular-nums">
                        {tr('Move', 'Jugada')} <DuRollingNumber value={classicPly()} />/{game().moves.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => goClassicPly(classicPly() + 1)}
                        class="inline-flex h-8 w-8 items-center justify-center rounded-[8px] bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-[background-color,color,transform] duration-150 active:scale-[0.95] cursor-pointer"
                        aria-label={tr('Next move', 'Jugada siguiente')}
                      >
                        <ChevronRight class="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={jumpToNextKeyMove}
                      class="inline-flex h-8 items-center rounded-[8px] px-3 text-[12px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.97]"
                      style={{
                        background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                        color: 'var(--md-sys-color-on-primary)',
                      }}
                    >
                      {tr('Next Key Moment', 'Siguiente momento clave')}
                    </button>
                  </div>
                </div>
              )}
            </Show>
          </div>

          <div class="space-y-3 xl:col-span-4">
            <Show when={activeClassic()}>
              {(game) => (
                <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-4 space-y-3">
                  <div class="flex items-center justify-between gap-2">
                    <span class="rounded-[7px] bg-[var(--bg-elevated)] px-2.5 py-0.5 text-[11.5px] font-medium text-[var(--accent)] tabular-nums">
                      {game().year} · {game().eco}
                    </span>
                    <span class="text-[12px] font-semibold text-[var(--accent)] tabular-nums">
                      {tr('Hits:', 'Aciertos:')} <DuRollingNumber value={guessHits()} />/{guessTries()}
                    </span>
                  </div>
                  <h3 class="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] m-0">
                    {game().title}
                  </h3>
                  <p class="text-[12.5px] text-[var(--text-secondary)] m-0">{game().theme}</p>

                  <DuSwitch
                    checked={guessMode()}
                    onChange={setGuessMode}
                    label={tr('Pause on master moves to guess', 'Pausar en jugadas maestras')}
                  />

                  <div
                    class={`rounded-[10px] p-3.5 text-[12.5px] leading-relaxed ${
                      awaitingGuess()
                        ? 'bg-[var(--dc-active-soft)] ring-1 ring-inset ring-[var(--dc-active-border)] text-[var(--text-primary)]'
                        : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                    aria-live="polite"
                  >
                    {classicFeedback() || game().intro}
                  </div>

                  <Show when={awaitingGuess()}>
                    <div class="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const h = nextExpected()?.hint;
                          if (h) setClassicFeedback(`${tr('Hint:', 'Pista:')} ${h}`);
                        }}
                        class="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] px-3 text-[12px] font-medium text-[var(--text-primary)] transition-[background-color,transform] duration-150 active:scale-[0.97] cursor-pointer"
                      >
                        <HelpCircle class="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                        <span>{tr('Hint', 'Pista')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={revealClassicMove}
                        class="inline-flex h-8 items-center rounded-[8px] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] px-3 text-[12px] font-medium text-[var(--text-primary)] transition-[background-color,transform] duration-150 active:scale-[0.97] cursor-pointer"
                      >
                        {tr('Reveal move', 'Revelar jugada')}
                      </button>
                    </div>
                  </Show>

                  <button
                    type="button"
                    onClick={() => {
                      const pgn = game()
                        .moves.map((m, i) => (i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ${m.san}` : m.san))
                        .join(' ');
                      openInAnalysis({ pgn, title: game().title, newTab: true });
                    }}
                    class="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[9px] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] px-3.5 text-[12.5px] font-medium text-[var(--text-primary)] transition-[background-color,transform] duration-150 active:scale-[0.98] cursor-pointer"
                  >
                    <Microscope class="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                    <span>{tr('Open in Analyze', 'Abrir en Analizar')}</span>
                  </button>
                </div>
              )}
            </Show>
          </div>
        </div>
      </Show>

      <Show when={tab() === 'studies'}>
        <Suspense
          fallback={
            <div
              role="status"
              aria-busy="true"
              class="grid grid-cols-1 gap-4 lg:grid-cols-12"
              aria-label={tr('Loading study notebooks…', 'Cargando cuadernos de estudio…')}
            >
              <div class="rounded-[14px] bg-[var(--bg-surface)] h-64 opacity-70 lg:col-span-4" />
              <div class="rounded-[14px] bg-[var(--bg-surface)] h-64 opacity-55 lg:col-span-8" />
            </div>
          }
        >
          <StudyNotebooksView onCountChange={setStudiesCount} />
        </Suspense>
      </Show>
    </div>
  );
}

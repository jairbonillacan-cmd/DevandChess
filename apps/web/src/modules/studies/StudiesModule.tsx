import { type ClassicGame, type ClassicGameSummary, formatSan } from '@escaque/shared';
import { Chess } from 'chess.js';
import { BookOpen, ChevronLeft, ChevronRight, Copy, FileText, HelpCircle, Microscope } from 'lucide-solid';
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
  DuBadge,
  DuIconSwapButton,
  DuPrettyDetails,
  DuRollingNumber,
  DuSkeletonReveal,
  DuSlotText,
  DuSwitch,
  triggerErrorShake,
  triggerSpringPop,
} from '../../components/devand/DevandPrimitives';
import { apiRequest, isAbortError } from '../../lib/api';
import { lang, tr } from '../../lib/i18n';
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
  let classicBoardEl: HTMLDivElement | undefined;
  let classicFeedbackEl: HTMLDivElement | undefined;
  let hitsBadgeEl: HTMLSpanElement | undefined;

  const [tab, setTab] = createSignal<'classics' | 'studies'>('classics');
  const [studiesCount, setStudiesCount] = createSignal<number>(0);

  const [loadingClassics, setLoadingClassics] = createSignal(true);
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

  const selectClassic = async (id: string, currentLang = lang(), preservePly = false) => {
    classicDetailAbort?.abort();
    const ac = new AbortController();
    classicDetailAbort = ac;
    try {
      const raw = await apiRequest<{ game?: ClassicGame } & Partial<ClassicGame>>(
        `/api/classics/${id}?lang=${currentLang}`,
        { signal: ac.signal }
      );
      if (disposed || ac.signal.aborted) return;
      const game = raw.game ?? (raw as ClassicGame);
      setActiveClassic(game);
      if (preservePly) {
        const ply = classicPly();
        const comment = ply > 0 ? game.moves[ply - 1]?.comment : game.intro;
        setClassicFeedback(comment ?? game.intro);
      } else {
        setClassicPly(0);
        setClassicFen(START_FEN);
        setClassicLastMove(null);
        setGuessHits(0);
        setGuessTries(0);
        setClassicFeedback(game.intro);
        setClassicArrows([]);
      }
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore transient error
      }
    }
  };

  const loadClassics = async (currentLang = lang()) => {
    classicsAbort?.abort();
    const ac = new AbortController();
    classicsAbort = ac;
    try {
      const res = await apiRequest<{ classics: ClassicGameSummary[] }>(`/api/classics?lang=${currentLang}`, {
        signal: ac.signal,
      });
      if (disposed || ac.signal.aborted) return;
      setClassics(res.classics);
      const current = activeClassic();
      if (!current && res.classics[0]) {
        void selectClassic(res.classics[0].id, currentLang, false);
      } else if (current) {
        void selectClassic(current.id, currentLang, true);
      }
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore transient error
      }
    } finally {
      if (!disposed && !ac.signal.aborted) setLoadingClassics(false);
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

  createEffect(() => {
    const currentLang = lang();
    void loadClassics(currentLang);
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

  const classicPgn = createMemo(() => {
    const game = activeClassic();
    if (!game) return '';
    return game.moves.map((m, i) => (i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ${m.san}` : m.san)).join(' ');
  });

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
      triggerSpringPop(classicFeedbackEl);
      triggerSpringPop(hitsBadgeEl);
    } else {
      playChessSound('wrong', soundOn());
      triggerErrorShake(classicBoardEl);
      triggerErrorShake(classicFeedbackEl);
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
      {/* Sleek borderless underline sub-tabs */}
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label={tr('Studies and classics', 'Estudios y clásicas')} class="dc-subtabs">
          <button
            type="button"
            role="tab"
            class="dc-subtab"
            aria-selected={tab() === 'classics' ? 'true' : 'false'}
            onClick={() => setTab('classics')}
          >
            <span>{tr('Classics', 'Clásicas')}</span>
            <Show when={classics().length > 0}>
              <DuBadge tone="neutral" size="xs" mono>
                {classics().length}
              </DuBadge>
            </Show>
          </button>
          <button
            type="button"
            role="tab"
            class="dc-subtab"
            aria-selected={tab() === 'studies' ? 'true' : 'false'}
            onPointerOver={() => void StudyNotebooksView.preload()}
            onFocus={() => void StudyNotebooksView.preload()}
            onClick={() => setTab('studies')}
          >
            <span>{tr('My Studies', 'Mis estudios')}</span>
            <Show when={studiesCount() > 0}>
              <DuBadge tone="neutral" size="xs" mono>
                {studiesCount()}
              </DuBadge>
            </Show>
          </button>
        </div>

        <Show when={tab() === 'classics'}>
          <span class="text-[12px] text-[var(--text-muted)]">
            {tr('Guess the Move · ← → keys to step', 'Adivina la jugada · flechas ← → para recorrer')}
          </span>
        </Show>
      </div>

      <Show when={tab() === 'classics'}>
        <div class="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
          <div
            class="block max-h-[600px] overflow-y-auto space-y-1 rounded-[13px] bg-[var(--bg-surface)] p-2 xl:col-span-3"
            style={{ 'box-shadow': '0 0 0 1px var(--border-subtle) inset' }}
          >
            <DuSkeletonReveal loading={loadingClassics()} variant="list" rows={6}>
              <div class="space-y-1">
                <For each={classics()}>
                  {(c) => {
                    const isActive = () => activeClassic()?.id === c.id;
                    return (
                      <button
                        type="button"
                        onClick={() => void selectClassic(c.id)}
                        data-active={isActive() ? 'true' : 'false'}
                        aria-pressed={isActive() ? 'true' : 'false'}
                        class="dc-row-card flex h-auto w-full flex-col items-start gap-0.5 text-left cursor-pointer"
                        style={{
                          padding: '8px 10px',
                          background: isActive() ? undefined : 'transparent',
                        }}
                      >
                        <span class="block w-full truncate text-[13px] font-medium leading-[1.35] text-[var(--text-primary)]">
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
            </DuSkeletonReveal>
          </div>

          <div class="flex flex-col items-center gap-2.5 xl:col-span-5">
            <div
              ref={classicBoardEl}
              class="flex w-full flex-col gap-2.5"
              style={{ 'max-width': 'min(calc(100dvh - 210px), 550px)' }}
            >
              <DuSkeletonReveal loading={loadingClassics() && !activeClassic()} variant="board">
                <Show when={activeClassic()}>
                  {(game) => (
                    <div class="flex w-full flex-col gap-2.5">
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
                        <div class="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => goClassicPly(classicPly() - 1)}
                            class="dc-tool-btn dc-tool-btn--icon"
                            aria-label={tr('Previous move', 'Jugada anterior')}
                          >
                            <ChevronLeft class="h-4 w-4" aria-hidden="true" />
                          </button>
                          <span class="px-2 text-[12px] font-medium text-[var(--text-primary)] tabular-nums">
                            {tr('Move', 'Jugada')} <DuRollingNumber value={classicPly()} />/
                            {game().moves.length}
                          </span>
                          <button
                            type="button"
                            onClick={() => goClassicPly(classicPly() + 1)}
                            class="dc-tool-btn dc-tool-btn--icon"
                            aria-label={tr('Next move', 'Jugada siguiente')}
                          >
                            <ChevronRight class="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={jumpToNextKeyMove}
                          class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
                        >
                          {tr('Next Key Moment', 'Siguiente momento clave')}
                        </button>
                      </div>
                    </div>
                  )}
                </Show>
              </DuSkeletonReveal>
            </div>
          </div>

          <div class="space-y-3 xl:col-span-4">
            <DuSkeletonReveal loading={loadingClassics() && !activeClassic()} variant="card" rows={4}>
              <Show when={activeClassic()}>
                {(game) => (
                  <section class="content-box surface-container-low" style={{ padding: '16px', gap: '12px' }}>
                    <div class="flex items-center justify-between gap-2">
                      <DuBadge tone="primary" size="sm" mono>
                        {game().year} · {game().eco}
                      </DuBadge>
                      <span ref={hitsBadgeEl} class="inline-flex">
                        <DuBadge tone={guessHits() > 0 ? 'success' : 'neutral'} size="sm" mono>
                          {tr('Hits:', 'Aciertos:')} <DuRollingNumber value={guessHits()} />/{guessTries()}
                        </DuBadge>
                      </span>
                    </div>
                    <h3 class="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] m-0">
                      <DuSlotText text={game().title} />
                    </h3>
                    <p class="text-[12.5px] text-[var(--text-secondary)] m-0">{game().theme}</p>

                    <DuSwitch
                      checked={guessMode()}
                      onChange={setGuessMode}
                      label={tr('Pause on master moves to guess', 'Pausar en jugadas maestras')}
                    />

                    <div
                      ref={classicFeedbackEl}
                      class="dc-row-card text-[12.5px] leading-relaxed"
                      data-active={awaitingGuess() ? 'true' : 'false'}
                      style={{
                        padding: '12px 14px',
                        color: awaitingGuess() ? 'var(--text-primary)' : 'var(--text-secondary)',
                      }}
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
                          class="dc-tool-btn dc-tool-btn--tonal"
                        >
                          <HelpCircle class="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{tr('Hint', 'Pista')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={revealClassicMove}
                          class="dc-tool-btn dc-tool-btn--tonal"
                        >
                          {tr('Reveal move', 'Revelar jugada')}
                        </button>
                      </div>
                    </Show>

                    <Show when={classicPly() > 0 && game().intro}>
                      <DuPrettyDetails
                        icon={() => <BookOpen class="h-3.5 w-3.5 text-[var(--accent)]" />}
                        summary={tr('Game introduction', 'Introducción de la partida')}
                      >
                        <p class="text-[12px] text-[var(--text-secondary)] m-0 pt-1 leading-relaxed">
                          {game().intro}
                        </p>
                      </DuPrettyDetails>
                    </Show>

                    <div class="flex flex-wrap items-center gap-1.5 pt-1">
                      <DuIconSwapButton
                        label="FEN"
                        swappedLabel={tr('Copied', 'Copiado')}
                        icon={() => <Copy class="h-3.5 w-3.5" aria-hidden="true" />}
                        class="dc-tool-btn dc-tool-btn--tonal"
                        onClick={async () => {
                          try {
                            await navigator.clipboard?.writeText(classicFen());
                            showToast(tr('FEN copied.', 'FEN copiada.'), 'ok');
                          } catch {
                            showToast(
                              tr('Could not access clipboard.', 'No se pudo acceder al portapapeles.'),
                              'info'
                            );
                          }
                        }}
                      />
                      <DuIconSwapButton
                        label="PGN"
                        swappedLabel={tr('Copied', 'Copiado')}
                        icon={() => <FileText class="h-3.5 w-3.5" aria-hidden="true" />}
                        class="dc-tool-btn dc-tool-btn--tonal"
                        onClick={async () => {
                          try {
                            await navigator.clipboard?.writeText(classicPgn());
                            showToast(tr('PGN copied.', 'PGN copiado.'), 'ok');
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
                        onClick={() =>
                          openInAnalysis({ pgn: classicPgn(), title: game().title, newTab: true })
                        }
                        class="ml-auto dc-tool-btn dc-tool-btn--tonal"
                      >
                        <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tr('Open in Analyze', 'Abrir en Analizar')}</span>
                      </button>
                    </div>
                  </section>
                )}
              </Show>
            </DuSkeletonReveal>
          </div>
        </div>
      </Show>

      <Show when={tab() === 'studies'}>
        <Suspense
          fallback={
            <div class="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div class="lg:col-span-4">
                <DuSkeletonReveal
                  variant="list"
                  rows={4}
                  ariaLabel={tr('Loading study notebooks…', 'Cargando cuadernos de estudio…')}
                />
              </div>
              <div class="lg:col-span-8">
                <DuSkeletonReveal variant="card" rows={5} />
              </div>
            </div>
          }
        >
          <StudyNotebooksView onCountChange={setStudiesCount} />
        </Suspense>
      </Show>
    </div>
  );
}

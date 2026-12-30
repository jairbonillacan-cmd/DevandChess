import {
  type ClassicGame,
  type ClassicGameSummary,
  formatSan,
  type StudyChapter,
  type StudyRecord,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import {
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Library,
  Microscope,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { type BoardArrow, ChessboardSolid } from '../../components/board/ChessboardSolid';
import {
  DuHoldConfirmButton,
  DuPrettyTabs,
  DuRollingNumber,
  DuSwitch,
} from '../../components/devand/DevandPrimitives';
import { api } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, openInAnalysis, profile, showToast } from '../../store/appStore';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function StudiesModule() {
  const notation = () => profile()?.notation ?? 'en';
  const soundOn = () => boardPrefs().soundEnabled;

  let disposed = false;

  const [tab, setTab] = createSignal<'classics' | 'studies'>('classics');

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

  const [studies, setStudies] = createSignal<StudyRecord[]>([]);
  const [selectedStudyId, setSelectedStudyId] = createSignal('');
  const [chapters, setChapters] = createSignal<StudyChapter[]>([]);
  const [activeChapter, setActiveChapter] = createSignal<StudyChapter | null>(null);
  const [newStudyTitle, setNewStudyTitle] = createSignal('');
  const [newChapTitle, setNewChapTitle] = createSignal('');
  const [chapNotes, setChapNotes] = createSignal('');

  const selectClassic = async (id: string) => {
    try {
      const raw = await api.get<{ game?: ClassicGame } & Partial<ClassicGame>>(`/api/classics/${id}`);
      if (disposed) return;
      const game = raw.game ?? (raw as ClassicGame);
      setActiveClassic(game);
      setClassicPly(0);
      setClassicFen(START_FEN);
      setClassicLastMove(null);
      setGuessHits(0);
      setGuessTries(0);
      setClassicFeedback(game.intro);
      setClassicArrows([]);
    } catch {
      // ignore
    }
  };

  const loadClassics = async () => {
    try {
      const res = await api.get<{ classics: ClassicGameSummary[] }>('/api/classics');
      if (disposed) return;
      setClassics(res.classics);
      if (!activeClassic() && res.classics[0]) {
        void selectClassic(res.classics[0].id);
      }
    } catch {
      // ignore
    }
  };

  const loadStudies = async () => {
    try {
      const res = await api.get<{ studies: StudyRecord[] }>('/api/studies');
      if (disposed) return;
      setStudies(res.studies);
      if (!selectedStudyId() && res.studies[0]) {
        setSelectedStudyId(res.studies[0].id);
      }
    } catch {
      // ignore
    }
  };

  const loadStudyDetail = async (id: string) => {
    if (!id) return;
    try {
      const res = await api.get<{ study: StudyRecord; chapters: StudyChapter[] }>(`/api/studies/${id}`);
      if (disposed) return;
      setChapters(res.chapters);
      if (res.chapters[0]) {
        setActiveChapter(res.chapters[0]);
        setChapNotes(res.chapters[0].notes);
      } else {
        setActiveChapter(null);
      }
    } catch {
      // ignore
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
    void loadStudies();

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
    });
  });

  createEffect(() => {
    const id = selectedStudyId();
    if (id) void loadStudyDetail(id);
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
    <div class="space-y-3.5">
      <DuPrettyTabs
        size="sm"
        ariaLabel={tr('Studies and classics', 'Estudios y clásicas')}
        value={tab()}
        onChange={setTab}
        options={[
          {
            id: 'classics',
            label: tr('Classics · Guess the Move', 'Clásicas · Adivina la Jugada'),
            icon: () => <Sparkles class="h-3.5 w-3.5" aria-hidden="true" />,
            badge: classics().length || undefined,
          },
          {
            id: 'studies',
            label: tr('My Study Notebooks', 'Mis cuadernos de estudio'),
            icon: () => <Library class="h-3.5 w-3.5" aria-hidden="true" />,
            badge: studies().length || undefined,
          },
        ]}
      />

      <Show when={tab() === 'classics'}>
        <div class="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
          <div class="surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-2 max-h-[620px] overflow-y-auto space-y-1 xl:col-span-3">
            <For each={classics()}>
              {(c) => {
                const isActive = () => activeClassic()?.id === c.id;
                return (
                  <button
                    type="button"
                    onClick={() => void selectClassic(c.id)}
                    aria-pressed={isActive() ? 'true' : 'false'}
                    class={`flex h-auto w-full flex-col items-start gap-0.5 rounded-[10px] px-3 py-2 text-left transition-colors cursor-pointer ${
                      isActive()
                        ? 'secondary-container on-secondary-container-text'
                        : 'bg-transparent on-surface-variant-text hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    }`}
                    style={{ border: 'none' }}
                  >
                    <span class="block w-full truncate text-[13.5px] font-medium leading-[1.35]">
                      {c.title}
                    </span>
                    <span class="block w-full truncate text-[11.5px] leading-[1.35] opacity-75 tabular-nums">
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
                <>
                  <ChessboardSolid
                    fen={classicFen()}
                    orientation={game().playerColor}
                    interactive={awaitingGuess()}
                    movableColor={game().playerColor}
                    lastMove={classicLastMove()}
                    arrows={classicArrows()}
                    onMove={handleClassicMove}
                    maxWidth={530}
                  />
                  <div class="content-box surface-container-low rounded-xl border border-[var(--border-hairline)] p-2.5 w-full max-w-[530px]">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div class="simple-container align-center gap-6">
                        <button
                          type="button"
                          onClick={() => goClassicPly(classicPly() - 1)}
                          class="style-7 for-icon small rounded surface-container"
                          aria-label={tr('Previous move', 'Jugada anterior')}
                        >
                          <ChevronLeft class="h-4 w-4" aria-hidden="true" />
                        </button>
                        <span class="body-small on-surface-text px-2 tabular-nums">
                          {tr('Move', 'Jugada')} <DuRollingNumber value={classicPly()} />/
                          {game().moves.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => goClassicPly(classicPly() + 1)}
                          class="style-7 for-icon small rounded surface-container"
                          aria-label={tr('Next move', 'Jugada siguiente')}
                        >
                          <ChevronRight class="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={jumpToNextKeyMove}
                        class="style-7 slim rounded primary-container on-primary-container-text variant-bright anim-ripple"
                      >
                        {tr('Next Key Moment', 'Siguiente momento clave')}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </Show>
          </div>

          <div class="space-y-3 xl:col-span-4">
            <Show when={activeClassic()}>
              {(game) => (
                <div class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-4 gap-3">
                  <div class="simple-container justify-between align-center">
                    <span class="status-chip tabular-nums" data-tone="primary">
                      {game().year} · {game().eco}
                    </span>
                    <span class="body-small primary-text tabular-nums" style={{ 'font-weight': '600' }}>
                      {tr('Hits:', 'Aciertos:')} <DuRollingNumber value={guessHits()} />/{guessTries()}
                    </span>
                  </div>
                  <h3 class="title-medium on-surface-text" style={{ margin: 0 }}>
                    {game().title}
                  </h3>
                  <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
                    {game().theme}
                  </p>

                  <DuSwitch
                    checked={guessMode()}
                    onChange={setGuessMode}
                    label={tr('Pause on master moves to guess', 'Pausar en jugadas maestras')}
                  />

                  <div
                    class={`rounded-xl border border-[var(--border-hairline)] p-3.5 body-small ${
                      awaitingGuess()
                        ? 'surface-container-highest on-surface-text'
                        : 'background on-surface-variant-text'
                    }`}
                    aria-live="polite"
                  >
                    {classicFeedback() || game().intro}
                  </div>

                  <Show when={awaitingGuess()}>
                    <div class="simple-container wrap gap-8">
                      <button
                        type="button"
                        onClick={() => {
                          const h = nextExpected()?.hint;
                          if (h) setClassicFeedback(`${tr('Hint:', 'Pista:')} ${h}`);
                        }}
                        class="style-7 slim rounded surface-container anim-ripple"
                      >
                        <HelpCircle class="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tr('Hint', 'Pista')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={revealClassicMove}
                        class="style-7 slim rounded surface-container anim-ripple"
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
                    class="style-7 slim rounded surface-container full-width anim-ripple"
                  >
                    <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{tr('Open in Analyze', 'Abrir en Analizar')}</span>
                  </button>
                </div>
              )}
            </Show>
          </div>
        </div>
      </Show>

      <Show when={tab() === 'studies'}>
        <div class="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div class="lg:col-span-4">
            <div class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-4 gap-3">
              <div class="label-large on-surface-text">{tr('Study notebooks', 'Cuadernos de estudio')}</div>
              <div class="simple-container direction-column gap-4">
                <For each={studies()}>
                  {(s) => (
                    <div
                      class={`rounded-xl border border-[var(--border-hairline)] px-3 py-2 ${
                        s.id === selectedStudyId() ? 'surface-container-highest' : 'background'
                      }`}
                      style={{
                        'content-visibility': 'auto',
                        'contain-intrinsic-size': 'auto 54px',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedStudyId(s.id)}
                        class="w-full min-w-0 text-left clear"
                        style={{ border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}
                      >
                        <div class="truncate label-medium on-surface-text">{s.title}</div>
                        <div class="body-small outline-text tabular-nums">
                          {s.chapterCount ?? 0} {tr('chapters', 'capítulos')}
                        </div>
                      </button>
                    </div>
                  )}
                </For>
              </div>

              <Show when={selectedStudyId()}>
                <DuHoldConfirmButton
                  label={tr('Hold to delete study', 'Mantén para borrar estudio')}
                  confirmedLabel={tr('Study deleted', 'Estudio eliminado')}
                  icon={() => <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />}
                  onConfirm={() => {
                    const id = selectedStudyId();
                    if (!id) return;
                    void api.delete(`/api/studies/${id}`).then(async () => {
                      setSelectedStudyId('');
                      await loadStudies();
                      showToast(tr('Study deleted.', 'Estudio eliminado.'), 'info');
                    });
                  }}
                  class="w-full justify-center py-2 text-xs"
                />
              </Show>

              <div class="simple-container gap-8 pt-1">
                <input
                  type="text"
                  autocomplete="off"
                  aria-label={tr('New study title', 'Título del nuevo estudio')}
                  value={newStudyTitle()}
                  onInput={(e) => setNewStudyTitle(e.currentTarget.value)}
                  onKeyDown={async (e) => {
                    if (e.key !== 'Enter' || !newStudyTitle().trim()) return;
                    const res = await api.post<{ id: string }>('/api/studies', {
                      title: newStudyTitle().trim(),
                    });
                    setNewStudyTitle('');
                    await loadStudies();
                    setSelectedStudyId(res.id);
                  }}
                  placeholder={tr('New study…', 'Nuevo estudio…')}
                  class="style-2 flex-1"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!newStudyTitle().trim()) return;
                    const res = await api.post<{ id: string }>('/api/studies', {
                      title: newStudyTitle().trim(),
                    });
                    setNewStudyTitle('');
                    await loadStudies();
                    setSelectedStudyId(res.id);
                  }}
                  class="style-7 for-icon rounded primary-container on-primary-container-text"
                  aria-label={tr('Create study', 'Crear estudio')}
                >
                  <Plus class="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          <div class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-4 gap-3.5 lg:col-span-8">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="simple-container wrap gap-6">
                <For each={chapters()}>
                  {(ch) => (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveChapter(ch);
                        setChapNotes(ch.notes);
                      }}
                      class="style-2 playful"
                      {...(activeChapter()?.id === ch.id ? { active: '' } : {})}
                    >
                      {ch.chapterOrder}. {ch.title}
                    </button>
                  )}
                </For>
              </div>

              <Show when={selectedStudyId()}>
                <div class="simple-container gap-6">
                  <input
                    type="text"
                    autocomplete="off"
                    aria-label={tr('New chapter title', 'Título del nuevo capítulo')}
                    value={newChapTitle()}
                    onInput={(e) => setNewChapTitle(e.currentTarget.value)}
                    placeholder={tr('Chapter title…', 'Título del capítulo…')}
                    class="style-2"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!newChapTitle().trim()) return;
                      await api.post(`/api/studies/${selectedStudyId()}/chapters`, {
                        title: newChapTitle().trim(),
                        initialFen: START_FEN,
                      });
                      setNewChapTitle('');
                      await loadStudyDetail(selectedStudyId());
                    }}
                    class="style-7 slim rounded primary-container on-primary-container-text"
                  >
                    {tr('Add', 'Añadir')}
                  </button>
                </div>
              </Show>
            </div>

            <Show
              when={activeChapter()}
              fallback={
                <p class="body-small outline-text" style={{ margin: 0 }}>
                  {tr(
                    'Add a chapter to start taking structured chess notes.',
                    'Añade un capítulo para comenzar tu cuaderno de estudio.'
                  )}
                </p>
              }
            >
              {(ch) => (
                <div class="space-y-3">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <h4 class="title-small on-surface-text" style={{ margin: 0 }}>
                      {ch().title}
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        openInAnalysis({
                          pgn: ch().pgn || undefined,
                          fen: ch().initialFen,
                          title: ch().title,
                          newTab: true,
                        })
                      }
                      class="style-7 slim rounded primary-container on-primary-container-text variant-bright anim-ripple"
                    >
                      <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{tr('Open in Analyze', 'Abrir en Analizar')}</span>
                    </button>
                  </div>
                  <textarea
                    rows={7}
                    aria-label={tr('Chapter notes', 'Notas del capítulo')}
                    value={chapNotes()}
                    onInput={(e) => setChapNotes(e.currentTarget.value)}
                    placeholder={tr(
                      'Write strategic plans, key ideas, or takeaways…',
                      'Anota planes estratégicos, ideas clave o conclusiones…'
                    )}
                    class="style-2 du-autogrow full-width"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await api.patch(`/api/studies/chapters/${ch().id}`, { notes: chapNotes() });
                      showToast(tr('Chapter notes saved.', 'Notas guardadas.'), 'ok');
                      await loadStudyDetail(selectedStudyId());
                    }}
                    class="style-7 slim rounded surface-container anim-ripple"
                  >
                    {tr('Save Notes', 'Guardar notas')}
                  </button>
                </div>
              )}
            </Show>
          </div>
        </div>
      </Show>
    </div>
  );
}

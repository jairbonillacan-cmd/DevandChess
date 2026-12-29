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
  Radio,
  Sparkles,
  Trash2,
} from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, onMount, Show } from 'solid-js';
import { type BoardArrow, ChessboardSolid } from '../../components/board/ChessboardSolid';
import { LiveBroadcastsSection } from '../../components/broadcasts/LiveBroadcastsSection';
import {
  DuHoldConfirmButton,
  DuPrettyTabs,
  DuRollingNumber,
  DuSwitch,
} from '../../components/devand/DevandPrimitives';
import { api } from '../../lib/api';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, openInAnalysis, profile, showToast } from '../../store/appStore';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function StudiesModule() {
  const notation = () => profile()?.notation ?? 'es';
  const soundOn = () => boardPrefs().soundEnabled;

  const [tab, setTab] = createSignal<'broadcasts' | 'classics' | 'studies'>('broadcasts');

  // 13 Clásicas ("Adivina la Jugada")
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

  // Estudios personales por capítulos
  const [studies, setStudies] = createSignal<StudyRecord[]>([]);
  const [selectedStudyId, setSelectedStudyId] = createSignal('');
  const [chapters, setChapters] = createSignal<StudyChapter[]>([]);
  const [activeChapter, setActiveChapter] = createSignal<StudyChapter | null>(null);
  const [newStudyTitle, setNewStudyTitle] = createSignal('');
  const [newChapTitle, setNewChapTitle] = createSignal('');
  const [chapNotes, setChapNotes] = createSignal('');

  const selectClassic = async (id: string) => {
    const raw = await api.get<{ game?: ClassicGame } & Partial<ClassicGame>>(`/api/classics/${id}`);
    const game = raw.game ?? (raw as ClassicGame);
    setActiveClassic(game);
    setClassicPly(0);
    setClassicFen(START_FEN);
    setClassicLastMove(null);
    setGuessHits(0);
    setGuessTries(0);
    setClassicFeedback(game.intro);
    setClassicArrows([]);
  };

  const loadClassics = async () => {
    const res = await api.get<{ classics: ClassicGameSummary[] }>('/api/classics');
    setClassics(res.classics);
    if (!activeClassic() && res.classics[0]) {
      void selectClassic(res.classics[0].id);
    }
  };

  const loadStudies = async () => {
    const res = await api.get<{ studies: StudyRecord[] }>('/api/studies');
    setStudies(res.studies);
    if (!selectedStudyId() && res.studies[0]) {
      setSelectedStudyId(res.studies[0].id);
    }
  };

  const loadStudyDetail = async (id: string) => {
    if (!id) return;
    const res = await api.get<{ study: StudyRecord; chapters: StudyChapter[] }>(`/api/studies/${id}`);
    setChapters(res.chapters);
    if (res.chapters[0]) {
      setActiveChapter(res.chapters[0]);
      setChapNotes(res.chapters[0].notes);
    } else {
      setActiveChapter(null);
    }
  };

  onMount(() => {
    void loadClassics();
    void loadStudies();
  });

  createEffect(() => {
    const id = selectedStudyId();
    if (id) void loadStudyDetail(id);
  });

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

  const jumpToNextKeyMove = () => {
    const game = activeClassic();
    if (!game) return;
    const nextIdx = game.moves.findIndex((m, idx) => idx >= classicPly() && m.isKeyMove);
    if (nextIdx >= 0) {
      goClassicPly(nextIdx);
      setClassicFeedback(
        `Momento clave: encuentra la jugada de ${game.playerColor === 'white' ? game.white : game.black}.`
      );
    } else {
      showToast('Llegaste al último momento clave de esta obra maestra.', 'info');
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
      setClassicFeedback(`Acertaste ${formatSan(mv.san, notation())}. ${expected.comment ?? ''}`);
      playChessSound('correct', soundOn());
    } else {
      playChessSound('wrong', soundOn());
      setClassicFeedback(
        `Jugaste ${formatSan(mv.san, notation())}, pero el maestro encontró algo más contundente.${
          expected.hint ? ` Pista: ${expected.hint}` : ''
        }`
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
        `La jugada del maestro fue ${formatSan(expected.san, notation())}. ${expected.comment ?? ''}`
      );
    }
  };

  return (
    <div class="space-y-5">
      <DuPrettyTabs
        size="sm"
        ariaLabel="Secciones de torneos en vivo, clásicas y estudios"
        value={tab()}
        onChange={setTab}
        options={[
          {
            id: 'broadcasts',
            label: 'Torneos en Vivo',
            icon: () => <Radio class="h-3.5 w-3.5" />,
          },
          {
            id: 'classics',
            label: 'Clásicas · Adivina la Jugada',
            icon: () => <Sparkles class="h-3.5 w-3.5" />,
            badge: 13,
          },
          {
            id: 'studies',
            label: 'Mis estudios por capítulos',
            icon: () => <Library class="h-3.5 w-3.5" />,
          },
        ]}
      />

      {/* TORNEOS EN VIVO (Lichess Live Broadcasts + Offline Cache) */}
      <Show when={tab() === 'broadcasts'}>
        <LiveBroadcastsSection />
      </Show>

      {/* CLÁSICAS */}
      <Show when={tab() === 'classics'}>
        <div class="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
          <div class="content-box surface-container-low border-radius-24 padding-12 max-h-[640px] overflow-y-auto gap-4 xl:col-span-3">
            <For each={classics()}>
              {(c) => (
                <button
                  type="button"
                  onClick={() => void selectClassic(c.id)}
                  class={`d2-select-opt ${activeClassic()?.id === c.id ? 'selected' : ''}`}
                  style={{ padding: '10px 14px' }}
                >
                  <span class="d2-select-opt-label">{c.title}</span>
                  <span class="d2-select-opt-desc">
                    {c.year} · {c.event}
                    {c.keyMovesCount
                      ? ` · ${c.keyMovesCount === 1 ? '1 momento clave' : `${c.keyMovesCount} momentos clave`}`
                      : ''}
                  </span>
                </button>
              )}
            </For>
          </div>

          <div class="flex flex-col items-center gap-3 xl:col-span-5">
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
                  <div class="content-box surface-container-low border-radius-20 padding-12 w-full max-w-[530px]">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div class="simple-container align-center gap-6">
                        <button
                          type="button"
                          onClick={() => goClassicPly(classicPly() - 1)}
                          class="style-7 for-icon small rounded surface-container"
                          aria-label="Jugada anterior"
                        >
                          <ChevronLeft class="h-4 w-4" />
                        </button>
                        <span class="body-small on-surface-text px-2 tabular-nums">
                          Jugada <DuRollingNumber value={classicPly()} />/{game().moves.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => goClassicPly(classicPly() + 1)}
                          class="style-7 for-icon small rounded surface-container"
                          aria-label="Jugada siguiente"
                        >
                          <ChevronRight class="h-4 w-4" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={jumpToNextKeyMove}
                        class="style-7 slim rounded primary-container on-primary-container-text variant-bright anim-ripple"
                      >
                        Ir al siguiente momento clave
                      </button>
                    </div>
                  </div>
                </>
              )}
            </Show>
          </div>

          <div class="space-y-4 xl:col-span-4">
            <Show when={activeClassic()}>
              {(game) => (
                <div class="content-box surface-container-low border-radius-24 padding-20 gap-12">
                  <div class="simple-container justify-between align-center">
                    <span class="status-chip" data-tone="primary">
                      {game().year} · {game().eco}
                    </span>
                    <span class="body-small primary-text tabular-nums" style={{ 'font-weight': '600' }}>
                      Aciertos: <DuRollingNumber value={guessHits()} />/{guessTries()}
                    </span>
                  </div>
                  <h3 class="headline-small on-surface-text" style={{ margin: 0 }}>
                    {game().title}
                  </h3>
                  <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
                    {game().theme}
                  </p>

                  <DuSwitch
                    checked={guessMode()}
                    onChange={setGuessMode}
                    label="Pausar en jugadas maestras para adivinar"
                  />

                  <div
                    class={`content-box border-radius-16 padding-16 body-medium ${
                      awaitingGuess()
                        ? 'surface-container-highest on-surface-text'
                        : 'background on-surface-variant-text'
                    }`}
                  >
                    {classicFeedback() || game().intro}
                  </div>

                  <Show when={awaitingGuess()}>
                    <div class="simple-container wrap gap-8">
                      <button
                        type="button"
                        onClick={() => {
                          const h = nextExpected()?.hint;
                          if (h) setClassicFeedback(`Pista: ${h}`);
                        }}
                        class="style-7 slim rounded surface-container anim-ripple"
                      >
                        <HelpCircle class="h-3.5 w-3.5" />
                        <span>Pista</span>
                      </button>
                      <button
                        type="button"
                        onClick={revealClassicMove}
                        class="style-7 slim rounded surface-container anim-ripple"
                      >
                        Revelar jugada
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
                    <Microscope class="h-3.5 w-3.5" />
                    <span>Abrir partida en Laboratorio</span>
                  </button>
                </div>
              )}
            </Show>
          </div>
        </div>
      </Show>

      {/* MIS ESTUDIOS */}
      <Show when={tab() === 'studies'}>
        <div class="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div class="lg:col-span-4">
            <div class="content-box surface-container-low border-radius-24 padding-20 gap-12">
              <div class="title-small on-surface-text">Cuadernos de estudio</div>
              <div class="simple-container direction-column gap-6">
                <For each={studies()}>
                  {(s) => (
                    <div
                      class={`simple-container align-center justify-between gap-8 content-box border-radius-16 padding-12 ${
                        s.id === selectedStudyId() ? 'surface-container-highest' : 'background'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedStudyId(s.id)}
                        class="min-w-0 flex-1 text-left clear"
                        style={{ border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}
                      >
                        <div class="truncate label-large on-surface-text">{s.title}</div>
                        <div class="body-small outline-text">{s.chapterCount ?? 0} capítulos</div>
                      </button>
                    </div>
                  )}
                </For>
              </div>

              <Show when={selectedStudyId()}>
                <DuHoldConfirmButton
                  label="Mantén para borrar estudio"
                  confirmedLabel="Estudio eliminado"
                  icon={() => <Trash2 class="h-3.5 w-3.5" />}
                  onConfirm={() => {
                    const id = selectedStudyId();
                    if (!id) return;
                    void api.delete(`/api/studies/${id}`).then(async () => {
                      setSelectedStudyId('');
                      await loadStudies();
                      showToast('Estudio eliminado.', 'info');
                    });
                  }}
                  class="w-full justify-center py-2 text-xs"
                />
              </Show>

              <div class="simple-container gap-8 pt-2">
                <input
                  type="text"
                  value={newStudyTitle()}
                  onInput={(e) => setNewStudyTitle(e.currentTarget.value)}
                  placeholder="Nuevo estudio..."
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
                  aria-label="Crear estudio"
                >
                  <Plus class="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          <div class="content-box surface-container-low border-radius-24 padding-20 gap-16 lg:col-span-8">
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
                    value={newChapTitle()}
                    onInput={(e) => setNewChapTitle(e.currentTarget.value)}
                    placeholder="Título del capítulo..."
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
                    Añadir
                  </button>
                </div>
              </Show>
            </div>

            <Show
              when={activeChapter()}
              fallback={
                <p class="body-medium outline-text">
                  Añade un capítulo para comenzar a redactar tu cuaderno de estudio.
                </p>
              }
            >
              {(ch) => (
                <div class="space-y-3">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <h4 class="title-medium on-surface-text" style={{ margin: 0 }}>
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
                      <Microscope class="h-3.5 w-3.5" />
                      <span>Abrir capítulo en Laboratorio</span>
                    </button>
                  </div>
                  <textarea
                    rows={7}
                    value={chapNotes()}
                    onInput={(e) => setChapNotes(e.currentTarget.value)}
                    placeholder="Anota planes estratégicos, ideas clave o conclusiones..."
                    class="style-2 du-autogrow full-width"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await api.patch(`/api/studies/chapters/${ch().id}`, { notes: chapNotes() });
                      showToast('Notas del capítulo guardadas.', 'ok');
                      await loadStudyDetail(selectedStudyId());
                    }}
                    class="style-7 slim rounded surface-container anim-ripple"
                  >
                    Guardar notas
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

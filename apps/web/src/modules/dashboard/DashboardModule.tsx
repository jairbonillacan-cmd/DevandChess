import type { GameRecord } from '@escaque/shared';
import { Chess } from 'chess.js';
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  Circle,
  Compass,
  Microscope,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Sparkles,
  Swords,
  Target,
} from 'lucide-solid';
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
import { ChessboardSolid } from '../../components/board/ChessboardSolid';
import { DuMatrixThinking } from '../../components/devand/DevandPrimitives';
import { api } from '../../lib/api';
import { lang, localeTag, tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import {
  activeAnalysisSnapshot,
  boardPrefs,
  FEATURED_CLASSIC_GAMES,
  loadProfile,
  type NavModule,
  openInAnalysis,
  prefetchDestination,
  refreshActiveAnalysisSnapshot,
  setModule,
  showToast,
  updateProfile,
} from '../../store/appStore';
import type {
  CurriculumData,
  CurriculumLesson,
  DiagnosticQuestion,
  DiagnosticResult,
} from './DashboardSubViews';

const LazyStudyRoadmapView = lazy(() =>
  import('./DashboardSubViews').then((m) => ({ default: m.StudyRoadmapView }))
);
const LazyLevelCheckView = lazy(() =>
  import('./DashboardSubViews').then((m) => ({ default: m.LevelCheckView }))
);

interface RoutineItem {
  id: string;
  title: string;
  description: string;
  minutes: number;
  done: boolean;
  progress: number;
  target: number;
  module: NavModule;
}

interface DashboardData {
  profile: {
    displayName: string;
    estimatedElo: number;
    tacticalRating: number;
    stage: 1 | 2 | 3 | 4;
    dailyGoalMinutes: 30 | 45 | 60;
    diagnosticCompleted: boolean;
    streakDays: number;
  };
  todayLog: {
    puzzles_solved?: number;
    puzzlesSolved?: number;
    fsrs_reviews?: number;
    fsrsReviews?: number;
    sparring_games?: number;
    sparringGames?: number;
  };
  routine?: RoutineItem[];
  dailyRoutine?: RoutineItem[];
  skillRadar: {
    tactica: number;
    aperturas: number;
    finales: number;
    calculo: number;
    precision: number;
    constancia: number;
  };
  counts?: {
    dueFsrsTotal: number;
    dueRepertoire: number;
    dueBlunders: number;
    completedEndgames: number;
    totalEndgames: number;
  };
  dueFsrsCount?: number;
}

interface QuickOpenGameItem {
  id: string;
  title: string;
  subtitle: string;
  eco: string;
  result: string;
  pgn: string;
  gameId?: string;
}

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function DashboardModule() {
  const [subView, setSubView] = createSignal<'home' | 'plan' | 'diagnostic'>('home');
  const [dash, setDash] = createSignal<DashboardData | null>(null);
  const [curriculum, setCurriculum] = createSignal<CurriculumData | null>(null);
  const [savedGames, setSavedGames] = createSignal<GameRecord[]>([]);
  const [selectedStage, setSelectedStage] = createSignal<1 | 2 | 3 | 4>(1);
  const [loadError, setLoadError] = createSignal('');

  const snapshot = activeAnalysisSnapshot;
  const [previewFen, setPreviewFen] = createSignal(snapshot().fen);
  const [previewLast, setPreviewLast] = createSignal<[string, string] | null>(snapshot().lastMove);
  const [previewLastSan, setPreviewLastSan] = createSignal<string | null>(snapshot().lastMoveSan);
  const [previewDirty, setPreviewDirty] = createSignal(false);

  createEffect(() => {
    const snap = snapshot();
    if (!previewDirty()) {
      setPreviewFen(snap.fen);
      setPreviewLast(snap.lastMove);
      setPreviewLastSan(snap.lastMoveSan);
    }
  });

  const [diagQuestions, setDiagQuestions] = createSignal<DiagnosticQuestion[]>([]);
  const [diagIndex, setDiagIndex] = createSignal(0);
  const [diagAnswers, setDiagAnswers] = createSignal<Array<{ id: string; moveUci: string; timeMs: number }>>(
    []
  );
  const [diagResult, setDiagResult] = createSignal<DiagnosticResult | null>(null);
  let diagStartAt = Date.now();
  let disposed = false;

  const refreshHome = async () => {
    try {
      setLoadError('');
      const [d, g] = await Promise.all([
        api.get<DashboardData>('/api/dashboard'),
        api.get<{ games?: GameRecord[] }>('/api/games?limit=5').catch(() => ({ games: [] })),
      ]);
      if (disposed) return;
      setDash(d);
      setSavedGames(Array.isArray(g.games) ? g.games.slice(0, 5) : []);
      setSelectedStage(d.profile.stage);
    } catch (err) {
      if (disposed) return;
      setLoadError(
        err instanceof Error
          ? err.message
          : tr('Could not load home overview.', 'No se pudo cargar el inicio.')
      );
    }
  };

  const ensureCurriculum = async () => {
    try {
      const c = await api.get<CurriculumData>('/api/curriculum');
      if (!disposed) setCurriculum(c);
    } catch {
      // ignore
    }
  };

  onMount(() => {
    refreshActiveAnalysisSnapshot();
    void refreshHome();
    onCleanup(() => {
      disposed = true;
    });
  });

  const routineList = () => dash()?.routine ?? dash()?.dailyRoutine ?? [];
  const allLessons = (): CurriculumLesson[] => {
    const cur = curriculum();
    if (!cur) return [];
    const doneSet = new Set(cur.completedLessonIds ?? []);
    if (cur.lessons && cur.lessons.length > 0) {
      return cur.lessons.map((l) => ({
        ...l,
        completed: l.completed ?? doneSet.has(l.id),
      }));
    }
    return cur.stages.flatMap((s) =>
      (s.lessons ?? []).map((l) => ({
        ...l,
        stage: l.stage ?? s.stage,
        completed: l.completed ?? doneSet.has(l.id),
      }))
    );
  };

  const quickOpenGames = createMemo<readonly QuickOpenGameItem[]>(() => {
    const real = savedGames();
    if (real.length > 0) {
      return real.slice(0, 5).map((g) => ({
        id: g.id,
        gameId: g.id,
        title: `${g.white} – ${g.black}`,
        subtitle: [g.openingName || g.event || tr('Local game', 'Partida local'), g.date]
          .filter(Boolean)
          .join(' · '),
        eco: g.eco || 'PGN',
        result: g.result || '*',
        pgn: g.pgn,
      }));
    }
    return FEATURED_CLASSIC_GAMES.map((c) => ({
      id: c.id,
      title: c.title,
      subtitle: lang() === 'es' ? c.openingEs : c.openingEn,
      eco: c.eco,
      result: c.result,
      pgn: c.pgn,
    }));
  });

  const showingSavedGames = () => savedGames().length > 0;

  const sideToMoveLabel = createMemo(() => {
    const turn = previewFen().split(' ')[1];
    return turn === 'b' ? tr('Black to move', 'Turno de negras') : tr('White to move', 'Turno de blancas');
  });

  const handleMiniBoardMove = (from: string, to: string, promo?: string) => {
    const chess = new Chess(previewFen());
    const mv = chess.move({ from, to, promotion: promo ?? 'q' });
    if (!mv) return;
    setPreviewFen(chess.fen());
    setPreviewLast([mv.from, mv.to]);
    setPreviewLastSan(mv.san);
    setPreviewDirty(true);
    playChessSound(
      chess.inCheck() ? 'check' : mv.captured ? 'capture' : mv.san.startsWith('O-O') ? 'castle' : 'move',
      boardPrefs().soundEnabled
    );
  };

  const resumeInAnalyze = () => {
    const info = snapshot();
    if (previewDirty()) {
      openInAnalysis({
        fen: previewFen(),
        title: tr('Quick Exploration', 'Exploración rápida'),
        newTab: true,
      });
    } else if (!info.fromSavedTab && info.pgn) {
      openInAnalysis({ pgn: info.pgn, title: info.title, newTab: true });
    } else if (!info.fromSavedTab) {
      openInAnalysis({ fen: previewFen(), title: info.title, newTab: true });
    } else {
      setModule('analyze');
    }
  };

  const startFreshAnalysis = () => {
    openInAnalysis({
      fen: START_FEN,
      title: tr('New Analysis', 'Nuevo Análisis'),
      newTab: true,
    });
  };

  const openStudyRoadmap = () => {
    setSubView('plan');
    if (!curriculum()) void ensureCurriculum();
  };

  const startDiagnostic = async () => {
    try {
      const data = await api.get<{ questions: DiagnosticQuestion[] }>('/api/diagnostic');
      setDiagQuestions(data.questions);
      setDiagIndex(0);
      setDiagAnswers([]);
      setDiagResult(null);
      diagStartAt = Date.now();
      setSubView('diagnostic');
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : tr('Could not start level check.', 'No se pudo iniciar la evaluación.'),
        'err'
      );
    }
  };

  const handleDiagnosticMove = async (from: string, to: string, promotion?: string) => {
    const list = diagQuestions();
    const idx = diagIndex();
    const q = list[idx];
    if (!q) return;

    const chess = new Chess(q.fen);
    const move = chess.move({ from, to, promotion: promotion ?? 'q' });
    if (!move) return;

    const uci = `${move.from}${move.to}${move.promotion ?? ''}`;
    const elapsed = Math.max(500, Date.now() - diagStartAt);
    diagStartAt = Date.now();

    playChessSound(q.acceptedUci.includes(uci) ? 'correct' : 'move', boardPrefs().soundEnabled);
    const nextAnswers = [...diagAnswers(), { id: q.id, moveUci: uci, timeMs: elapsed }];
    setDiagAnswers(nextAnswers);

    if (idx + 1 < list.length) {
      setDiagIndex(idx + 1);
    } else {
      const result = await api.post<DiagnosticResult>('/api/diagnostic/submit', {
        answers: nextAnswers,
      });
      setDiagResult(result);
      playChessSound('finish', boardPrefs().soundEnabled);
      await loadProfile();
      await refreshHome();
      showToast(
        tr(
          `Level check complete: ~${result.estimatedElo} Elo`,
          `Evaluación completada: ~${result.estimatedElo} ELO`
        ),
        'ok'
      );
    }
  };

  const toggleLesson = async (lessonId: string) => {
    await api.post(`/api/curriculum/${lessonId}/toggle`);
    await Promise.all([refreshHome(), ensureCurriculum()]);
  };

  const setGoalMinutes = async (mins: 30 | 45 | 60) => {
    await updateProfile({ dailyGoalMinutes: mins });
    await refreshHome();
  };

  const solvedToday = () => dash()?.todayLog.puzzles_solved ?? dash()?.todayLog.puzzlesSolved ?? 0;
  const dueFsrs = () => dash()?.counts?.dueFsrsTotal ?? dash()?.dueFsrsCount ?? 0;

  const routineTitle = (item: RoutineItem): string => {
    switch (item.id) {
      case 'daily-fsrs':
        return item.target > 0
          ? tr(`Spaced review (${item.target} due)`, `Repaso FSRS (${item.target} pendientes)`)
          : tr('Spaced review (caught up)', 'Repaso FSRS (al día)');
      case 'daily-tactics':
        return tr(`Tactics (${item.target} puzzles)`, `Táctica (${item.target} ejercicios)`);
      case 'daily-endgame':
        return tr(
          `Endgames (${item.target} ${item.target === 1 ? 'position' : 'positions'})`,
          `Finales (${item.target} ${item.target === 1 ? 'posición' : 'posiciones'})`
        );
      case 'daily-sparring':
        return tr('Focus game vs Maia-3', 'Partida vs Maia-3');
      default:
        return item.title;
    }
  };

  return (
    <Show
      when={dash()}
      fallback={
        <div class="content-box surface-container-low padding-32 align-center justify-center">
          <Show when={!loadError()} fallback={<p class="body-medium error-text">{loadError()}</p>}>
            <DuMatrixThinking label={tr('Loading workspace…', 'Cargando espacio de trabajo…')} />
          </Show>
        </div>
      }
    >
      {(data) => (
        <Show
          when={subView() === 'home'}
          fallback={
            <Suspense
              fallback={<div class="h-64 rounded-xl surface-container-low opacity-60" aria-busy="true" />}
            >
              <Show when={subView() === 'plan'}>
                <LazyStudyRoadmapView
                  skillRadar={data().skillRadar}
                  estimatedElo={data().profile.estimatedElo}
                  completedEndgames={data().counts?.completedEndgames ?? 0}
                  totalEndgames={data().counts?.totalEndgames ?? 32}
                  curriculum={curriculum()}
                  allLessons={allLessons()}
                  selectedStage={selectedStage()}
                  onSelectStage={setSelectedStage}
                  onToggleLesson={(id) => void toggleLesson(id)}
                  onOpenModule={(mod) => setModule(mod)}
                  onBack={() => setSubView('home')}
                />
              </Show>
              <Show when={subView() === 'diagnostic'}>
                <LazyLevelCheckView
                  questions={diagQuestions()}
                  index={diagIndex()}
                  result={diagResult()}
                  onStart={() => void startDiagnostic()}
                  onMove={(f, t, p) => void handleDiagnosticMove(f, t, p)}
                  onBack={() => setSubView('home')}
                />
              </Show>
            </Suspense>
          }
        >
          {/* ONE SERENE, BALANCED STUDIO CANVAS (ZERO TOP TAB BAR, ZERO ORPHAN STAT LINE) */}
          <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
            {/* LEFT (7 cols): Continue Analyzing Hero + Recent / Classic Games */}
            <div class="space-y-4 lg:col-span-7">
              <section class="content-box surface-container-low" style={{ padding: '16px', gap: '0' }}>
                <div class="grid grid-cols-1 items-center gap-5 sm:grid-cols-[260px_1fr]">
                  <div class="flex justify-center">
                    <ChessboardSolid
                      fen={previewFen()}
                      orientation={snapshot().orientation}
                      lastMove={previewLast()}
                      onMove={handleMiniBoardMove}
                      maxWidth={260}
                    />
                  </div>

                  <div class="flex min-w-0 flex-col justify-between gap-4 self-stretch py-0.5">
                    <div class="space-y-2">
                      <div class="flex items-center justify-between gap-2">
                        <div class="flex items-center gap-2 min-w-0">
                          <span class="text-[12px] font-medium text-[var(--text-secondary)]">
                            {snapshot().fromSavedTab
                              ? tr('Continue Analyzing', 'Continuar análisis')
                              : tr('Featured Classic Study', 'Estudio clásico destacado')}
                          </span>
                          <Show when={snapshot().eco}>
                            {(ecoCode) => (
                              <span
                                class="rounded-[5px] px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums text-[var(--text-secondary)]"
                                style={{
                                  background: 'var(--bg-elevated)',
                                  'font-family': 'var(--app-mono-font)',
                                }}
                              >
                                {ecoCode()}
                              </span>
                            )}
                          </Show>
                        </div>
                        <Show when={previewDirty()}>
                          <button
                            type="button"
                            onClick={() => {
                              const info = snapshot();
                              setPreviewFen(info.fen);
                              setPreviewLast(info.lastMove);
                              setPreviewLastSan(info.lastMoveSan);
                              setPreviewDirty(false);
                            }}
                            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon"
                            aria-label={tr('Reset preview position', 'Restaurar posición')}
                            title={tr('Reset position', 'Restaurar posición')}
                          >
                            <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </Show>
                      </div>

                      <h2
                        class="text-[20px] font-semibold tracking-[-0.02em] leading-snug text-[var(--text-primary)] truncate"
                        style={{ margin: 0 }}
                      >
                        {snapshot().title}
                      </h2>

                      <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-[var(--text-secondary)] tabular-nums">
                        <span>{sideToMoveLabel()}</span>
                        <Show when={previewLastSan()}>
                          {(san) => (
                            <>
                              <span class="opacity-35" aria-hidden="true">
                                ·
                              </span>
                              <span>
                                {tr('Last:', 'Última:')}{' '}
                                <strong
                                  class="font-semibold text-[var(--text-primary)]"
                                  style={{ 'font-family': 'var(--app-mono-font)' }}
                                >
                                  {san()}
                                </strong>
                              </span>
                            </>
                          )}
                        </Show>
                        <Show when={snapshot().moveCount > 0}>
                          <span class="opacity-35" aria-hidden="true">
                            ·
                          </span>
                          <span>
                            {snapshot().moveCount} {tr('ply', 'jug.')}
                          </span>
                        </Show>
                      </div>

                      <p class="text-[12.5px] text-[var(--text-muted)] leading-relaxed" style={{ margin: 0 }}>
                        {snapshot().openingName
                          ? `${snapshot().openingName} — ${tr(
                              'Move any piece here or launch Stockfish 19, Lc0 & Maia-3.',
                              'Mueve una pieza aquí o abre Stockfish 19, Lc0 y Maia-3.'
                            )}`
                          : tr(
                              'Play directly on the board, or launch Stockfish 19, Lc0 and Maia-3 in Analyze.',
                              'Mueve piezas directamente o abre el estudio multi-motor con Stockfish 19, Lc0 y Maia-3.'
                            )}
                      </p>
                    </div>

                    <div class="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onPointerEnter={() => prefetchDestination('analyze')}
                        onFocus={() => prefetchDestination('analyze')}
                        onClick={resumeInAnalyze}
                        class="style-7 slim rounded primary-container on-primary-container-text"
                      >
                        <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tr('Open in Analyze', 'Abrir en Analizar')}</span>
                      </button>

                      <button
                        type="button"
                        onPointerEnter={() => prefetchDestination('analyze')}
                        onClick={startFreshAnalysis}
                        class="dc-tool-btn dc-tool-btn--tonal"
                      >
                        <Plus class="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tr('New Analysis', 'Nuevo Análisis')}</span>
                      </button>

                      <button
                        type="button"
                        onPointerEnter={() => prefetchDestination('play')}
                        onClick={() => setModule('play')}
                        class="dc-tool-btn dc-tool-btn--tonal"
                      >
                        <Swords class="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tr('Play Maia-3', 'Jugar Maia-3')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              {/* Recent Games / Iconic Classics */}
              <section
                class="content-box surface-container-low"
                style={{ padding: 0, gap: 0, overflow: 'hidden' }}
              >
                <div
                  class="flex items-center justify-between gap-2 px-4 py-3"
                  style={{ 'border-block-end': '1px solid var(--border-subtle)' }}
                >
                  <div class="flex items-center gap-2 min-w-0">
                    <h3 class="title-small on-surface-text truncate" style={{ margin: 0 }}>
                      {showingSavedGames()
                        ? tr('Recent Games', 'Partidas recientes')
                        : tr('Iconic Classics', 'Partidas clásicas')}
                    </h3>
                    <span class="text-[11.5px] text-[var(--text-muted)]">
                      {showingSavedGames()
                        ? tr('Click to analyze', 'Clic para analizar')
                        : tr('Ready offline', 'Listas offline')}
                    </span>
                  </div>

                  <button
                    type="button"
                    onPointerEnter={() => prefetchDestination('library')}
                    onClick={() => setModule('database')}
                    class="dc-tool-btn dc-tool-btn--compact"
                  >
                    <span>{tr('Library', 'Biblioteca')}</span>
                    <ArrowUpRight class="h-3.5 w-3.5 opacity-65" aria-hidden="true" />
                  </button>
                </div>

                <div>
                  <For each={quickOpenGames()}>
                    {(item) => (
                      <button
                        type="button"
                        onPointerEnter={() => prefetchDestination('analyze')}
                        onClick={() =>
                          openInAnalysis({
                            pgn: item.pgn,
                            gameId: item.gameId,
                            title: item.title,
                            newTab: true,
                          })
                        }
                        class="dc-list-row w-full cursor-pointer border-0 bg-transparent text-left"
                      >
                        <div class="flex min-w-0 flex-1 items-center gap-3">
                          <span
                            class="shrink-0 rounded-[6px] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--text-secondary)]"
                            style={{
                              background: 'var(--bg-elevated)',
                              'font-family': 'var(--app-mono-font)',
                            }}
                          >
                            {item.eco}
                          </span>
                          <div class="min-w-0 flex-1">
                            <div class="truncate text-[13px] font-medium text-[var(--text-primary)]">
                              {item.title}
                            </div>
                            <div class="truncate text-[11.5px] text-[var(--text-muted)]">{item.subtitle}</div>
                          </div>
                        </div>

                        <div class="flex shrink-0 items-center gap-2.5">
                          <span
                            class="text-[12px] font-medium tabular-nums text-[var(--text-secondary)]"
                            style={{ 'font-family': 'var(--app-mono-font)' }}
                          >
                            {item.result}
                          </span>
                          <ChevronRight
                            class="h-3.5 w-3.5 text-[var(--text-muted)] opacity-60"
                            aria-hidden="true"
                          />
                        </div>
                      </button>
                    )}
                  </For>
                </div>
              </section>
            </div>

            {/* RIGHT (5 cols): Today's Practice (30m/45m/60m) + Quick Jumps */}
            <div class="space-y-4 lg:col-span-5">
              <section
                class="content-box surface-container-low"
                style={{ padding: 0, gap: 0, overflow: 'hidden' }}
              >
                <div
                  class="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                  style={{ 'border-block-end': '1px solid var(--border-subtle)' }}
                >
                  <h3 class="title-small on-surface-text" style={{ margin: 0 }}>
                    {tr("Today's Practice", 'Práctica de hoy')}
                  </h3>

                  <fieldset
                    class="dc-toggle-group"
                    aria-label={tr('Daily study pace', 'Ritmo diario de estudio')}
                  >
                    <For each={[30, 45, 60] as const}>
                      {(mins) => (
                        <button
                          type="button"
                          class="dc-toggle-chip tabular-nums"
                          data-active={data().profile.dailyGoalMinutes === mins ? 'true' : 'false'}
                          aria-pressed={data().profile.dailyGoalMinutes === mins ? 'true' : 'false'}
                          onClick={() => void setGoalMinutes(mins)}
                        >
                          {mins}m
                        </button>
                      )}
                    </For>
                  </fieldset>
                </div>

                <div>
                  <For each={routineList().slice(0, 4)}>
                    {(item) => {
                      const pct = () =>
                        Math.min(100, Math.round((item.progress / Math.max(1, item.target)) * 100));
                      return (
                        <div class="dc-list-row">
                          <div class="flex min-w-0 flex-1 items-center gap-3">
                            <Show
                              when={item.done}
                              fallback={<Circle class="h-4 w-4 shrink-0 outline-text" aria-hidden="true" />}
                            >
                              <CheckCircle2
                                class="h-4 w-4 shrink-0"
                                style={{ color: 'var(--md-sys-color-success)' }}
                                aria-hidden="true"
                              />
                            </Show>
                            <div class="min-w-0 flex-1 space-y-1.5">
                              <div class="flex items-center justify-between gap-2">
                                <span class="truncate text-[13px] font-medium text-[var(--text-primary)]">
                                  {routineTitle(item)}
                                </span>
                                <span class="text-[11.5px] text-[var(--text-muted)] tabular-nums shrink-0">
                                  {Math.min(item.progress, item.target)}/{item.target} · {item.minutes}m
                                </span>
                              </div>
                              <div class="du-linear-progress" style={{ 'block-size': '3px' }}>
                                <div class="du-linear-progress__bar" style={{ 'inline-size': `${pct()}%` }} />
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setModule(item.module)}
                            class="dc-tool-btn dc-tool-btn--compact shrink-0"
                          >
                            <Play class="h-3 w-3" aria-hidden="true" />
                            <span>{tr('Start', 'Iniciar')}</span>
                          </button>
                        </div>
                      );
                    }}
                  </For>
                </div>
              </section>

              {/* Quick Jumps + Quiet Inline Progress Footer */}
              <section
                class="content-box surface-container-low"
                style={{ padding: 0, gap: 0, overflow: 'hidden' }}
              >
                <div
                  class="flex items-center justify-between gap-2 px-4 py-2.5"
                  style={{ 'border-block-end': '1px solid var(--border-subtle)' }}
                >
                  <h3 class="title-small on-surface-text" style={{ margin: 0 }}>
                    {tr('Quick Jumps', 'Accesos directos')}
                  </h3>
                  <button type="button" onClick={openStudyRoadmap} class="dc-tool-btn dc-tool-btn--compact">
                    <span>{tr('Roadmap', 'Plan')}</span>
                    <ArrowUpRight class="h-3 w-3 opacity-65" aria-hidden="true" />
                  </button>
                </div>

                <div>
                  <button
                    type="button"
                    onPointerEnter={() => prefetchDestination('train')}
                    onClick={() => setModule('tactics')}
                    class="dc-list-row w-full cursor-pointer border-0 bg-transparent text-left"
                  >
                    <div class="flex min-w-0 items-center gap-3">
                      <Target class="h-4 w-4 shrink-0 primary-text" aria-hidden="true" />
                      <div class="min-w-0">
                        <div class="truncate text-[13px] font-medium text-[var(--text-primary)]">
                          {tr('Daily Puzzles · 50k', 'Puzzles diarios · 50k')}
                        </div>
                        <div class="truncate text-[11.5px] text-[var(--text-muted)]">
                          {tr('Offline tactics, Woodpecker & Storm', 'Táctica offline, Woodpecker y Storm')}
                        </div>
                      </div>
                    </div>
                    <ChevronRight
                      class="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] opacity-60"
                      aria-hidden="true"
                    />
                  </button>

                  <button
                    type="button"
                    onPointerEnter={() => prefetchDestination('library')}
                    onClick={() => setModule('broadcasts')}
                    class="dc-list-row w-full cursor-pointer border-0 bg-transparent text-left"
                  >
                    <div class="flex min-w-0 items-center gap-3">
                      <Radio class="h-4 w-4 shrink-0 primary-text" aria-hidden="true" />
                      <div class="min-w-0">
                        <div class="truncate text-[13px] font-medium text-[var(--text-primary)]">
                          {tr('Live GM Broadcasts', 'Torneos GM en vivo')}
                        </div>
                        <div class="truncate text-[11.5px] text-[var(--text-muted)]">
                          {tr('Follow elite rounds & open in Analyze', 'Sigue rondas y ábrelas en Analizar')}
                        </div>
                      </div>
                    </div>
                    <ChevronRight
                      class="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] opacity-60"
                      aria-hidden="true"
                    />
                  </button>

                  <button
                    type="button"
                    onPointerEnter={() => prefetchDestination('train')}
                    onClick={() => setModule('openings')}
                    class="dc-list-row w-full cursor-pointer border-0 bg-transparent text-left"
                  >
                    <div class="flex min-w-0 items-center gap-3">
                      <Compass class="h-4 w-4 shrink-0 primary-text" aria-hidden="true" />
                      <div class="min-w-0">
                        <div class="truncate text-[13px] font-medium text-[var(--text-primary)]">
                          {tr('Opening Repertoire', 'Repertorio de aperturas')}
                        </div>
                        <div class="truncate text-[11.5px] text-[var(--text-muted)]">
                          {tr('3,865 ECO lines & FSRS drills', '3,865 líneas ECO y práctica FSRS')}
                        </div>
                      </div>
                    </div>
                    <ChevronRight
                      class="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] opacity-60"
                      aria-hidden="true"
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => void startDiagnostic()}
                    class="dc-list-row w-full cursor-pointer border-0 bg-transparent text-left"
                  >
                    <div class="flex min-w-0 items-center gap-3">
                      <Sparkles class="h-4 w-4 shrink-0 primary-text" aria-hidden="true" />
                      <div class="min-w-0">
                        <div class="truncate text-[13px] font-medium text-[var(--text-primary)]">
                          {tr('Level Check', 'Evaluación de nivel')}
                        </div>
                        <div class="truncate text-[11.5px] text-[var(--text-muted)]">
                          {tr(
                            '12 positions · calibrate rating & plan',
                            '12 posiciones · calibrar nivel y plan'
                          )}
                        </div>
                      </div>
                    </div>
                    <ChevronRight
                      class="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] opacity-60"
                      aria-hidden="true"
                    />
                  </button>
                </div>

                {/* Quiet inline tabular-nums progress footer */}
                <div
                  class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 py-2.5 text-[12px] text-[var(--text-secondary)] tabular-nums"
                  style={{
                    background: 'var(--bg-elevated)',
                    'border-block-start': '1px solid var(--border-subtle)',
                  }}
                >
                  <span>
                    {tr('Rating', 'Rating')}{' '}
                    <strong class="font-semibold text-[var(--text-primary)]">
                      {data().profile.tacticalRating.toLocaleString(localeTag())}
                    </strong>
                  </span>
                  <span>
                    {tr('Streak', 'Racha')}{' '}
                    <strong class="font-semibold text-[var(--text-primary)]">
                      {data().profile.streakDays}d
                    </strong>
                  </span>
                  <span>
                    {tr('Today', 'Hoy')}{' '}
                    <strong class="font-semibold text-[var(--text-primary)]">{solvedToday()}</strong>
                  </span>
                  <button
                    type="button"
                    onPointerEnter={() => prefetchDestination('train')}
                    onClick={() => setModule('tactics')}
                    class="cursor-pointer border-0 bg-transparent p-0 text-inherit hover:underline"
                  >
                    {tr('Due', 'Pend.')}{' '}
                    <strong class="font-semibold primary-text">
                      {dueFsrs().toLocaleString(localeTag())}
                    </strong>
                  </button>
                </div>
              </section>
            </div>
          </div>
        </Show>
      )}
    </Show>
  );
}

import { Chess } from 'chess.js';
import {
  ArrowUpRight,
  CheckCircle2,
  Circle,
  Compass,
  Microscope,
  Play,
  Radio,
  RotateCcw,
  Sparkles,
  Swords,
  Target,
} from 'lucide-solid';
import { createMemo, createSignal, For, onMount, Show } from 'solid-js';
import { ChessboardSolid } from '../../components/board/ChessboardSolid';
import { SkillRadar } from '../../components/charts/SkillRadar';
import { DuMatrixThinking, DuPrettyTabs, DuRollingNumber } from '../../components/devand/DevandPrimitives';
import { api } from '../../lib/api';
import { localeTag, tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import {
  boardPrefs,
  loadProfile,
  type NavDestination,
  type NavModule,
  openInAnalysis,
  prefetchDestination,
  setModule,
  showToast,
  updateProfile,
} from '../../store/appStore';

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

interface CurriculumLesson {
  id: string;
  stage: 1 | 2 | 3 | 4;
  title: string;
  category: string;
  summary: string;
  actionModule: NavModule;
  actionLabel: string;
  estimatedMinutes: number;
  checklist: string[];
  completed?: boolean;
}

interface CurriculumStage {
  stage: 1 | 2 | 3 | 4;
  title: string;
  eloRange: string;
  focus: string;
  lessons?: CurriculumLesson[];
}

interface CurriculumData {
  stages: CurriculumStage[];
  lessons?: CurriculumLesson[];
  completedLessonIds?: string[];
}

interface DiagnosticQuestion {
  id: string;
  difficultyElo: number;
  category: string;
  title: string;
  prompt: string;
  fen: string;
  acceptedUci: string[];
  explanation: string;
}

interface DiagnosticResult {
  correct?: number;
  score?: number;
  total: number;
  estimatedElo: number;
  stage?: number;
  assignedStage?: number;
  details?: Array<{
    id: string;
    title: string;
    correct: boolean;
    explanation: string;
    difficultyElo: number;
  }>;
  breakdown?: Array<{
    id: string;
    title: string;
    correct: boolean;
    explanation: string;
    difficultyElo: number;
  }>;
}

interface StoredTabPreview {
  title: string;
  fen: string;
  lastMove: [string, string] | null;
  orientation: 'white' | 'black';
  moveCount: number;
  fromSavedTab: boolean;
}

const TABS_STORAGE_KEY = 'devandchess-analysis-tabs-v1';
const CLASSIC_RUY_FEN = 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';

function readRecentAnalysisPreview(): StoredTabPreview {
  try {
    const raw = localStorage.getItem(TABS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        activeId?: string;
        tabs?: Array<{
          id?: string;
          title?: string;
          baseFen?: string;
          currentPly?: number;
          orientation?: 'white' | 'black';
          moves?: Array<{ fen?: string; from?: string; to?: string }>;
        }>;
      };
      const list = Array.isArray(parsed.tabs) ? parsed.tabs : [];
      const active = list.find((item) => item.id === parsed.activeId) ?? list[0];
      if (active) {
        const moves = Array.isArray(active.moves) ? active.moves : [];
        const ply = Math.max(0, Math.min(moves.length, Number(active.currentPly ?? moves.length)));
        const current = ply > 0 ? moves[ply - 1] : null;
        const fen = current?.fen || active.baseFen || '';
        const hasRealPosition =
          moves.length > 0 ||
          (Boolean(active.baseFen) &&
            active.baseFen !== 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
        if (hasRealPosition && fen) {
          return {
            title: active.title || 'Analysis 1',
            fen,
            lastMove: current?.from && current?.to ? [current.from, current.to] : null,
            orientation: active.orientation === 'black' ? 'black' : 'white',
            moveCount: moves.length,
            fromSavedTab: true,
          };
        }
      }
    }
  } catch {
    // fallback to classic position
  }

  return {
    title: 'Ruy Lopez · C60',
    fen: CLASSIC_RUY_FEN,
    lastMove: ['f1', 'b5'],
    orientation: 'white',
    moveCount: 5,
    fromSavedTab: false,
  };
}

export function DashboardModule() {
  const [tab, setTab] = createSignal<'overview' | 'plan' | 'diagnostic'>('overview');
  const [dash, setDash] = createSignal<DashboardData | null>(null);
  const [curriculum, setCurriculum] = createSignal<CurriculumData | null>(null);
  const [selectedStage, setSelectedStage] = createSignal<1 | 2 | 3 | 4>(1);
  const [loadError, setLoadError] = createSignal('');

  const initialPreview = readRecentAnalysisPreview();
  const [previewInfo] = createSignal<StoredTabPreview>(initialPreview);
  const [previewFen, setPreviewFen] = createSignal(initialPreview.fen);
  const [previewLast, setPreviewLast] = createSignal<[string, string] | null>(initialPreview.lastMove);
  const [previewDirty, setPreviewDirty] = createSignal(false);

  const [diagQuestions, setDiagQuestions] = createSignal<DiagnosticQuestion[]>([]);
  const [diagIndex, setDiagIndex] = createSignal(0);
  const [diagAnswers, setDiagAnswers] = createSignal<Array<{ id: string; moveUci: string; timeMs: number }>>(
    []
  );
  const [diagResult, setDiagResult] = createSignal<DiagnosticResult | null>(null);
  let diagStartAt = Date.now();

  const refreshAll = async () => {
    try {
      setLoadError('');
      const [d, c] = await Promise.all([
        api.get<DashboardData>('/api/dashboard'),
        api.get<CurriculumData>('/api/curriculum'),
      ]);
      setDash(d);
      setCurriculum(c);
      setSelectedStage(d.profile.stage);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : tr('Could not load home overview.', 'No se pudo cargar el inicio.')
      );
    }
  };

  onMount(() => {
    void refreshAll();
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

  const handleMiniBoardMove = (from: string, to: string, promo?: string) => {
    const chess = new Chess(previewFen());
    const mv = chess.move({ from, to, promotion: promo ?? 'q' });
    if (!mv) return;
    setPreviewFen(chess.fen());
    setPreviewLast([mv.from, mv.to]);
    setPreviewDirty(true);
    playChessSound(
      chess.inCheck() ? 'check' : mv.captured ? 'capture' : mv.san.startsWith('O-O') ? 'castle' : 'move',
      boardPrefs().soundEnabled
    );
  };

  const resumeInAnalyze = () => {
    const info = previewInfo();
    if (previewDirty() || !info.fromSavedTab) {
      openInAnalysis({
        fen: previewFen(),
        title: previewDirty() ? tr('Quick Exploration', 'Exploración rápida') : info.title,
        newTab: !info.fromSavedTab || previewDirty(),
      });
    } else {
      setModule('analyze');
    }
  };

  const startDiagnostic = async () => {
    try {
      const data = await api.get<{ questions: DiagnosticQuestion[] }>('/api/diagnostic');
      setDiagQuestions(data.questions);
      setDiagIndex(0);
      setDiagAnswers([]);
      setDiagResult(null);
      diagStartAt = Date.now();
      setTab('diagnostic');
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
      await refreshAll();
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
    await refreshAll();
  };

  const setGoalMinutes = async (mins: 30 | 45 | 60) => {
    await updateProfile({ dailyGoalMinutes: mins });
    await refreshAll();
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
        return tr('Focus game vs Maia-3 + review', 'Partida seria vs Maia-3 + revisión');
      default:
        return item.title;
    }
  };

  const quickActions = createMemo<
    ReadonlyArray<{
      id: string;
      label: string;
      icon: typeof Microscope;
      prefetch: NavDestination;
      onClick: () => void;
    }>
  >(() => [
    {
      id: 'analyze',
      label: tr('New Analysis', 'Nuevo Análisis'),
      icon: Microscope,
      prefetch: 'analyze',
      onClick: () => setModule('analyze'),
    },
    {
      id: 'play',
      label: tr('Play Maia-3', 'Jugar Maia-3'),
      icon: Swords,
      prefetch: 'play',
      onClick: () => setModule('play'),
    },
    {
      id: 'puzzles',
      label: tr('Solve Puzzles', 'Resolver Puzzles'),
      icon: Target,
      prefetch: 'train',
      onClick: () => setModule('tactics'),
    },
    {
      id: 'broadcasts',
      label: tr('Live Broadcasts', 'Torneos en Vivo'),
      icon: Radio,
      prefetch: 'library',
      onClick: () => setModule('broadcasts'),
    },
  ]);

  const greetingName = () => {
    const raw = dash()?.profile.displayName?.trim();
    if (!raw || raw.toLowerCase() === 'jugador' || raw.toLowerCase() === 'player') return '';
    return `, ${raw}`;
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
        <div class="space-y-4">
          {/* Compact Greeting + View Switcher (zero marketing subtitle) */}
          <div class="flex flex-wrap items-center justify-between gap-3">
            <h2 class="title-large on-background-text" style={{ margin: 0, 'font-weight': '600' }}>
              {tr(`Welcome back${greetingName()}`, `Hola de nuevo${greetingName()}`)}
            </h2>

            <DuPrettyTabs
              size="sm"
              ariaLabel={tr('Home views', 'Vistas de inicio')}
              value={tab()}
              onChange={(next) =>
                next === 'diagnostic' && diagQuestions().length === 0 ? void startDiagnostic() : setTab(next)
              }
              options={[
                { id: 'overview', label: tr('Overview', 'Resumen') },
                { id: 'plan', label: tr('Daily Plan', 'Plan diario') },
                { id: 'diagnostic', label: tr('Level Check', 'Evaluación') },
              ]}
            />
          </div>

          {/* ==================== TAB 1: CALM, AUTHENTIC HOME ==================== */}
          <Show when={tab() === 'overview'}>
            <div class="space-y-4">
              {/* Quick Launch Strip — 4 crisp hairline action buttons, zero marketing copy */}
              <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <For each={quickActions()}>
                  {(act) => {
                    const Icon = act.icon;
                    return (
                      <button
                        type="button"
                        class="dc-quick-btn justify-between"
                        onPointerEnter={() => prefetchDestination(act.prefetch)}
                        onFocus={() => prefetchDestination(act.prefetch)}
                        onClick={act.onClick}
                      >
                        <span class="inline-flex items-center gap-2 min-w-0">
                          <Icon class="h-4 w-4 shrink-0 primary-text" aria-hidden="true" />
                          <span class="truncate">{act.label}</span>
                        </span>
                        <ArrowUpRight class="h-3.5 w-3.5 shrink-0 opacity-45" aria-hidden="true" />
                      </button>
                    );
                  }}
                </For>
              </div>

              {/* Quiet Inline Stats Bar — factual, single hairline row, tabular-nums */}
              <div class="dc-stats-bar">
                <span class="inline-flex items-center gap-1.5">
                  <span class="outline-text">{tr('Rating', 'Rating')}</span>
                  <strong class="on-surface-text">
                    {data().profile.tacticalRating.toLocaleString(localeTag())}
                  </strong>
                </span>
                <span class="opacity-30" aria-hidden="true">
                  ·
                </span>
                <span class="inline-flex items-center gap-1.5">
                  <span class="outline-text">{tr('Streak', 'Racha')}</span>
                  <strong class="on-surface-text">{data().profile.streakDays}d</strong>
                </span>
                <span class="opacity-30" aria-hidden="true">
                  ·
                </span>
                <span class="inline-flex items-center gap-1.5">
                  <span class="outline-text">{tr('Today', 'Hoy')}</span>
                  <strong class="on-surface-text">
                    {solvedToday()} {tr('puzzles', 'puzzles')}
                  </strong>
                </span>
                <span class="opacity-30" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  onPointerEnter={() => prefetchDestination('train')}
                  onClick={() => setModule('tactics')}
                  class="inline-flex items-center gap-1.5 bg-transparent border-0 p-0 cursor-pointer text-inherit hover:underline"
                >
                  <span class="outline-text">{tr('Due reviews', 'Repasos pendientes')}</span>
                  <strong class="primary-text">{dueFsrs().toLocaleString(localeTag())}</strong>
                </button>
              </div>

              {/* Two Balanced Workspace Columns: Today's Practice + Jump Back In */}
              <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
                {/* LEFT: Today's Practice — crisp hairline-divided rows, zero nested cards */}
                <section
                  class="content-box surface-container-low lg:col-span-7"
                  style={{ padding: 0, gap: 0, overflow: 'hidden' }}
                >
                  <div
                    class="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                    style={{ 'border-block-end': '1px solid var(--border-hairline)' }}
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
                                  <span class="truncate label-medium on-surface-text">
                                    {routineTitle(item)}
                                  </span>
                                  <span class="body-small outline-text tabular-nums shrink-0">
                                    {Math.min(item.progress, item.target)}/{item.target} · {item.minutes}m
                                  </span>
                                </div>
                                <div class="du-linear-progress" style={{ 'block-size': '3px' }}>
                                  <div
                                    class="du-linear-progress__bar"
                                    style={{ 'inline-size': `${pct()}%` }}
                                  />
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

                {/* RIGHT: Jump Back In (real interactive mini board) + subtle Level Check row */}
                <div class="space-y-3 lg:col-span-5">
                  <section class="content-box surface-container-low gap-12" style={{ padding: '14px' }}>
                    <div class="flex items-center justify-between gap-2">
                      <div class="min-w-0">
                        <h3 class="title-small on-surface-text truncate" style={{ margin: 0 }}>
                          {tr('Jump Back In', 'Retomar análisis')}
                        </h3>
                        <div class="body-small outline-text truncate tabular-nums">
                          {previewInfo().title}
                          {previewInfo().fromSavedTab
                            ? ` · ${previewInfo().moveCount} ${tr('ply', 'jug.')}`
                            : ''}
                        </div>
                      </div>

                      <div class="flex items-center gap-1.5 shrink-0">
                        <Show when={previewDirty()}>
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewFen(previewInfo().fen);
                              setPreviewLast(previewInfo().lastMove);
                              setPreviewDirty(false);
                            }}
                            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon"
                            aria-label={tr('Reset mini board', 'Restaurar tablero')}
                            title={tr('Reset position', 'Restaurar posición')}
                          >
                            <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </Show>
                        <button
                          type="button"
                          onPointerEnter={() => prefetchDestination('analyze')}
                          onClick={resumeInAnalyze}
                          class="style-7 slim rounded primary-container on-primary-container-text"
                        >
                          <span>{tr('Resume in Analyze', 'Abrir en Analizar')}</span>
                          <ArrowUpRight class="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div class="flex justify-center">
                      <ChessboardSolid
                        fen={previewFen()}
                        orientation={previewInfo().orientation}
                        lastMove={previewLast()}
                        onMove={handleMiniBoardMove}
                        maxWidth={300}
                      />
                    </div>
                  </section>

                  <Show when={!data().profile.diagnosticCompleted}>
                    <div
                      class="content-box surface-container-low flex-row items-center justify-between gap-3"
                      style={{ padding: '10px 14px' }}
                    >
                      <div class="flex items-center gap-2.5 min-w-0">
                        <Sparkles class="h-4 w-4 shrink-0 primary-text" aria-hidden="true" />
                        <div class="min-w-0">
                          <div class="label-medium on-surface-text truncate">
                            {tr('Level Check', 'Evaluación de nivel')}
                          </div>
                          <div class="body-small outline-text truncate">
                            {tr('12 positions · ~3 min', '12 posiciones · ~3 min')}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void startDiagnostic()}
                        class="dc-tool-btn dc-tool-btn--compact shrink-0"
                      >
                        {tr('Start', 'Iniciar')}
                      </button>
                    </div>
                  </Show>
                </div>
              </div>
            </div>
          </Show>

          {/* ==================== TAB 2: DAILY PLAN & 4-STAGE ROADMAP ==================== */}
          <Show when={tab() === 'plan'}>
            <div class="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div class="content-box surface-container-low gap-12 lg:col-span-4" style={{ padding: '16px' }}>
                <div>
                  <h3 class="title-small on-surface-text" style={{ margin: 0 }}>
                    {tr('Skill Profile', 'Perfil de habilidades')}
                  </h3>
                  <p class="body-small outline-text mt-0.5" style={{ margin: 0 }}>
                    {tr(
                      'Updated from puzzles, reviews and endgames.',
                      'Actualizado con puzzles, repasos y finales.'
                    )}
                  </p>
                </div>
                <SkillRadar skills={data().skillRadar} />
                <div class="body-small outline-text tabular-nums text-center">
                  {tr('Estimated:', 'Estimado:')}{' '}
                  <strong class="on-surface-text">
                    {data().profile.estimatedElo.toLocaleString(localeTag())}&nbsp;Elo
                  </strong>{' '}
                  · {tr('Endgames:', 'Finales:')} {data().counts?.completedEndgames ?? 0}/
                  {data().counts?.totalEndgames ?? 32}
                </div>
              </div>

              <div class="space-y-3 lg:col-span-8">
                <Show when={curriculum()}>
                  {(cur) => (
                    <>
                      <div
                        class="du-stepper flex-wrap"
                        role="tablist"
                        aria-label={tr('Learning stages', 'Etapas de aprendizaje')}
                      >
                        <For each={cur().stages}>
                          {(st) => {
                            const stageLessons = () => allLessons().filter((l) => l.stage === st.stage);
                            const doneCount = () => stageLessons().filter((l) => l.completed).length;
                            const isActive = () => selectedStage() === st.stage;
                            const isDone = () =>
                              stageLessons().length > 0 && doneCount() === stageLessons().length;
                            return (
                              <button
                                type="button"
                                onClick={() => setSelectedStage(st.stage)}
                                class={`du-step ${isActive() ? 'is-current' : isDone() ? 'is-done' : ''}`}
                                aria-current={isActive() ? 'step' : undefined}
                              >
                                <span>
                                  {tr('Stage', 'Etapa')} {st.stage}
                                </span>
                                <span class="tabular-nums">· {st.eloRange}</span>
                                <span class="du-badge">
                                  {doneCount()}/{stageLessons().length}
                                </span>
                              </button>
                            );
                          }}
                        </For>
                      </div>

                      <div
                        class="content-box surface-container-low"
                        style={{ padding: 0, gap: 0, overflow: 'hidden' }}
                      >
                        <For each={allLessons().filter((l) => l.stage === selectedStage())}>
                          {(lesson) => (
                            <div class="dc-list-row">
                              <div class="flex min-w-0 flex-1 items-start gap-2.5">
                                <button
                                  type="button"
                                  onClick={() => void toggleLesson(lesson.id)}
                                  class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon shrink-0"
                                  style={{ border: 'none' }}
                                  aria-label={tr('Toggle lesson completed', 'Marcar lección completada')}
                                >
                                  <Show
                                    when={lesson.completed}
                                    fallback={<Circle class="h-4 w-4 outline-text" aria-hidden="true" />}
                                  >
                                    <CheckCircle2
                                      class="h-4 w-4"
                                      style={{ color: 'var(--md-sys-color-success)' }}
                                      aria-hidden="true"
                                    />
                                  </Show>
                                </button>
                                <div class="min-w-0">
                                  <h4 class="label-large on-surface-text" style={{ margin: 0 }}>
                                    {lesson.title}
                                  </h4>
                                  <p class="body-small outline-text mt-0.5" style={{ margin: 0 }}>
                                    {lesson.summary}
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => setModule(lesson.actionModule)}
                                class="dc-tool-btn dc-tool-btn--compact shrink-0"
                              >
                                <Compass class="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{tr('Open', 'Abrir')}</span>
                              </button>
                            </div>
                          )}
                        </For>
                      </div>
                    </>
                  )}
                </Show>
              </div>
            </div>
          </Show>

          {/* ==================== TAB 3: LEVEL CHECK ==================== */}
          <Show when={tab() === 'diagnostic'}>
            <div class="content-box surface-container-low gap-16" style={{ padding: '16px' }}>
              <Show
                when={diagResult()}
                fallback={
                  <Show
                    when={diagQuestions()[diagIndex()]}
                    fallback={
                      <div class="py-8 text-center">
                        <button
                          type="button"
                          onClick={() => void startDiagnostic()}
                          class="style-7 rounded primary-container on-primary-container-text"
                        >
                          {tr('Start Level Check', 'Comenzar evaluación')}
                        </button>
                      </div>
                    }
                  >
                    {(q) => {
                      const side = () => (q().fen.split(' ')[1] === 'b' ? 'black' : 'white');
                      return (
                        <div class="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
                          <div class="flex justify-center lg:col-span-6">
                            <ChessboardSolid
                              fen={q().fen}
                              orientation={side()}
                              movableColor={side()}
                              onMove={(f, t, p) => void handleDiagnosticMove(f, t, p)}
                              maxWidth={480}
                            />
                          </div>
                          <div class="space-y-4 lg:col-span-6">
                            <div class="flex items-center justify-between body-small outline-text tabular-nums">
                              <span>
                                {tr('Position', 'Posición')} {diagIndex() + 1} / {diagQuestions().length}
                              </span>
                              <span class="status-chip" data-tone="primary">
                                ~{q().difficultyElo}&nbsp;Elo
                              </span>
                            </div>
                            <h3 class="title-large on-surface-text" style={{ margin: 0 }}>
                              {q().title}
                            </h3>
                            <p class="body-medium on-surface-variant-text">{q().prompt}</p>
                            <div class="du-linear-progress">
                              <div
                                class="du-linear-progress__bar"
                                style={{
                                  'inline-size': `${((diagIndex() + 1) / Math.max(1, diagQuestions().length)) * 100}%`,
                                }}
                              />
                            </div>
                            <p class="body-small outline-text">
                              {tr(
                                'Play the best move directly on the board. Untimed.',
                                'Mueve la pieza directamente sobre el tablero. Sin reloj.'
                              )}
                            </p>
                          </div>
                        </div>
                      );
                    }}
                  </Show>
                }
              >
                {(res) => {
                  const items = () => res().details ?? res().breakdown ?? [];
                  const hits = () => res().correct ?? res().score ?? 0;
                  return (
                    <div class="space-y-4">
                      <div class="flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <h3 class="title-large on-surface-text tabular-nums" style={{ margin: 0 }}>
                            {tr('Estimated level:', 'Nivel estimado:')}{' '}
                            <DuRollingNumber value={res().estimatedElo} /> Elo
                          </h3>
                          <p class="body-small outline-text mt-1" style={{ margin: 0 }}>
                            {tr(
                              `Solved ${hits()} of ${res().total} positions.`,
                              `Acertaste ${hits()} de ${res().total} posiciones.`
                            )}
                          </p>
                        </div>
                        <div class="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setTab('overview')}
                            class="style-7 slim rounded primary-container on-primary-container-text"
                          >
                            {tr('Back to Home', 'Volver al inicio')}
                          </button>
                          <button type="button" onClick={() => void startDiagnostic()} class="dc-tool-btn">
                            {tr('Retake', 'Repetir')}
                          </button>
                        </div>
                      </div>

                      <div class="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                        <For each={items()}>
                          {(d) => (
                            <div class="dc-row-card space-y-1">
                              <div class="flex items-center justify-between gap-2">
                                <span class="label-medium on-surface-text">{d.title}</span>
                                <span
                                  class="status-chip tabular-nums"
                                  data-tone={d.correct ? 'success' : 'error'}
                                >
                                  {d.correct ? tr('Correct', 'Correcto') : tr('Review', 'Reforzar')} ·{' '}
                                  {d.difficultyElo}
                                </span>
                              </div>
                              <p class="body-small outline-text" style={{ margin: 0 }}>
                                {d.explanation}
                              </p>
                            </div>
                          )}
                        </For>
                      </div>
                    </div>
                  );
                }}
              </Show>
            </div>
          </Show>
        </div>
      )}
    </Show>
  );
}

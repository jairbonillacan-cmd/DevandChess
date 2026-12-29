import { Chess } from 'chess.js';
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  Compass,
  Flame,
  Microscope,
  Palette,
  Play,
  Sparkles,
  Swords,
  Target,
} from 'lucide-solid';
import { createMemo, createSignal, For, onMount, Show } from 'solid-js';
import { ChessboardSolid } from '../../components/board/ChessboardSolid';
import { SkillRadar } from '../../components/charts/SkillRadar';
import {
  DuFlowGroup,
  DuMatrixThinking,
  DuPrettyChoice,
  DuPrettyTabs,
  DuRollingNumber,
  DuTiltCard,
} from '../../components/devand/DevandPrimitives';
import { api } from '../../lib/api';
import { localeTag, tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import {
  boardPrefs,
  loadProfile,
  type NavModule,
  openCustomizeTab,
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
  stageMeta?: {
    stage: number;
    title: string;
    eloRange: string;
    focus: string;
    weeklySplit: {
      tacticsPct: number;
      sparringAndReviewPct: number;
      endgamesPct: number;
      openingsAndStrategyPct: number;
    };
  };
  stageSummary?: {
    stage: number;
    title: string;
    eloRange: string;
    focus: string;
    weeklySplit: {
      tacticsPct: number;
      sparringAndReviewPct: number;
      endgamesPct: number;
      openingsAndStrategyPct: number;
    };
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

export function DashboardModule() {
  const [tab, setTab] = createSignal<'overview' | 'plan' | 'diagnostic'>('overview');
  const [dash, setDash] = createSignal<DashboardData | null>(null);
  const [curriculum, setCurriculum] = createSignal<CurriculumData | null>(null);
  const [selectedStage, setSelectedStage] = createSignal<1 | 2 | 3 | 4>(1);
  const [loadError, setLoadError] = createSignal('');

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
          : tr('Spaced review (all caught up)', 'Repaso FSRS (al día)');
      case 'daily-tactics':
        return tr(
          `Tactics & puzzles (${item.target} exercises)`,
          `Táctica / Woodpecker (${item.target} ejercicios)`
        );
      case 'daily-endgame':
        return tr(
          `Endgame practice (${item.target} ${item.target === 1 ? 'position' : 'positions'})`,
          `Práctica de finales (${item.target} ${item.target === 1 ? 'posición' : 'posiciones'})`
        );
      case 'daily-sparring':
        return tr('Play a focus game vs Maia-3 + review', '1 partida seria vs Maia-3 + revisión');
      default:
        return item.title;
    }
  };

  const quickStartCards = createMemo(() => [
    {
      id: 'analyze',
      title: tr('Analyze a Game', 'Analizar partida'),
      desc: tr(
        'Open a clean board with Stockfish, Lc0, Maia-3, and an opening explorer.',
        'Abre un tablero limpio con Stockfish, Lc0, Maia-3 y explorador de aperturas.'
      ),
      cta: tr('Open Analyze', 'Ir a Analizar'),
      icon: Microscope,
      onClick: () => setModule('analyze'),
    },
    {
      id: 'play',
      title: tr('Play a Game', 'Jugar una partida'),
      desc: tr(
        'Start a relaxed sparring match against human-like Maia-3 or Stockfish.',
        'Empieza una partida tranquila contra Maia-3 humano o Stockfish.'
      ),
      cta: tr('Play Now', 'Jugar ahora'),
      icon: Swords,
      onClick: () => setModule('play'),
    },
    {
      id: 'puzzles',
      title: tr('Solve Puzzles', 'Resolver puzzles'),
      desc: tr(
        'Sharpen your tactics offline with adaptive puzzles, Woodpecker, or Storm.',
        'Afina tu táctica sin conexión con puzzles adaptativos, Woodpecker o Storm.'
      ),
      cta: tr('Start Puzzles', 'Ir a Puzzles'),
      icon: Target,
      onClick: () => setModule('tactics'),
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
        <div class="content-box surface-container-low border-radius-24 padding-32 align-center justify-center">
          <Show when={!loadError()} fallback={<p class="body-medium error-text">{loadError()}</p>}>
            <DuMatrixThinking label={tr('Loading your chess studio...', 'Cargando tu estudio local...')} />
          </Show>
        </div>
      }
    >
      {(data) => (
        <div class="space-y-6">
          {/* Calm greeting + uncluttered view switcher */}
          <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 class="headline-small on-background-text" style={{ margin: 0 }}>
                {tr(`Welcome back${greetingName()}`, `Hola de nuevo${greetingName()}`)}
              </h2>
              <p class="body-medium on-surface-variant-text mt-1" style={{ margin: '4px 0 0' }}>
                {tr(
                  'Pick up a game, study a position, or solve a few puzzles at your own pace.',
                  'Analiza una posición, juega una partida o resuelve puzzles a tu ritmo.'
                )}
              </p>
            </div>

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

          {/* ==================== TAB 1: CALM OVERVIEW ==================== */}
          <Show when={tab() === 'overview'}>
            <div class="space-y-6">
              {/* 3 Clear Quick-Start Cards */}
              <DuFlowGroup class="grid grid-cols-1 gap-4 md:grid-cols-3" stagger={50}>
                <For each={quickStartCards()}>
                  {(card) => {
                    const Icon = card.icon;
                    return (
                      <DuTiltCard
                        class="padding-24 cursor-pointer flex flex-col justify-between gap-5"
                        onClick={card.onClick}
                      >
                        <div class="space-y-3">
                          <div
                            class="inline-flex h-10 w-10 items-center justify-center rounded-2xl"
                            style={{
                              background: 'var(--md-sys-color-primary-container)',
                              color: 'var(--md-sys-color-on-primary-container)',
                            }}
                          >
                            <Icon class="h-5 w-5" />
                          </div>
                          <div>
                            <h3 class="title-medium on-surface-text" style={{ margin: 0 }}>
                              {card.title}
                            </h3>
                            <p class="body-small on-surface-variant-text mt-1.5" style={{ margin: 0 }}>
                              {card.desc}
                            </p>
                          </div>
                        </div>

                        <div class="inline-flex items-center gap-1.5 label-large primary-text">
                          <span>{card.cta}</span>
                          <ArrowRight class="h-4 w-4" />
                        </div>
                      </DuTiltCard>
                    );
                  }}
                </For>
              </DuFlowGroup>

              {/* Lightweight Progress Strip */}
              <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div class="content-box surface-container-low border-radius-20 padding-16 gap-4">
                  <span class="body-small outline-text">{tr('Tactical rating', 'Rating táctico')}</span>
                  <span class="headline-small on-surface-text tabular-nums">
                    <DuRollingNumber value={data().profile.tacticalRating} />
                  </span>
                </div>

                <div class="content-box surface-container-low border-radius-20 padding-16 gap-4">
                  <span class="body-small outline-text">{tr('Puzzles today', 'Puzzles hoy')}</span>
                  <span class="headline-small on-surface-text tabular-nums">
                    <DuRollingNumber value={solvedToday()} />
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setModule('tactics')}
                  class="content-box surface-container-low border-radius-20 padding-16 gap-4 text-left cursor-pointer transition-colors hover:bg-[var(--md-sys-color-surface-container)]"
                  style={{ border: 'none' }}
                >
                  <span class="body-small outline-text">{tr('Due reviews', 'Repasos pendientes')}</span>
                  <span class="headline-small on-surface-text tabular-nums">
                    <DuRollingNumber value={dueFsrs()} />
                  </span>
                </button>

                <div class="content-box surface-container-low border-radius-20 padding-16 gap-4">
                  <span class="body-small outline-text">{tr('Daily streak', 'Racha diaria')}</span>
                  <span class="headline-small on-surface-text inline-flex items-center gap-1.5 tabular-nums">
                    <Flame class="h-5 w-5 primary-text" />
                    <DuRollingNumber value={data().profile.streakDays} />
                    <span class="title-small on-surface-variant-text">
                      {data().profile.streakDays === 1 ? tr('day', 'día') : tr('days', 'días')}
                    </span>
                  </span>
                </div>
              </div>

              {/* Quiet Personalize + Optional Level Check row */}
              <div class="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div class="content-box surface-container-low border-radius-24 padding-20 justify-between gap-12 lg:col-span-7">
                  <div class="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 class="title-medium on-surface-text" style={{ margin: 0 }}>
                        {tr("Today's focus", 'Enfoque de hoy')}
                      </h3>
                      <p class="body-small on-surface-variant-text mt-0.5" style={{ margin: 0 }}>
                        {tr(
                          'A gentle checklist that adapts to your chosen daily pace.',
                          'Una lista ligera adaptada al tiempo que quieras dedicar hoy.'
                        )}
                      </p>
                    </div>
                    <DuPrettyChoice
                      ariaLabel={tr('Daily study goal', 'Meta diaria de estudio')}
                      value={String(data().profile.dailyGoalMinutes)}
                      onChange={(val) => void setGoalMinutes(Number(val) as 30 | 45 | 60)}
                      options={[
                        { id: '30', label: '30 min' },
                        { id: '45', label: '45 min' },
                        { id: '60', label: '60 min' },
                      ]}
                    />
                  </div>

                  <div class="simple-container direction-column gap-8">
                    <For each={routineList().slice(0, 4)}>
                      {(item) => {
                        const pct = () =>
                          Math.min(100, Math.round((item.progress / Math.max(1, item.target)) * 100));
                        return (
                          <div
                            class="content-box background border-radius-16 padding-14 gap-8"
                            style={{ padding: '14px' }}
                          >
                            <div class="flex items-center justify-between gap-3">
                              <div class="flex items-center gap-2.5 min-w-0">
                                <Show
                                  when={item.done}
                                  fallback={<Circle class="h-4 w-4 shrink-0 outline-text" />}
                                >
                                  <CheckCircle2
                                    class="h-4 w-4 shrink-0"
                                    style={{ color: 'var(--md-sys-color-success)' }}
                                  />
                                </Show>
                                <div class="min-w-0">
                                  <div class="truncate label-large on-surface-text">{routineTitle(item)}</div>
                                  <div class="body-small outline-text tabular-nums">
                                    {item.minutes} min · {Math.min(item.progress, item.target)}/{item.target}
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => setModule(item.module)}
                                class="style-7 slim rounded surface-container anim-ripple shrink-0"
                              >
                                <Play class="h-3 w-3" />
                                <span>{tr('Start', 'Empezar')}</span>
                              </button>
                            </div>
                            <div class="du-linear-progress">
                              <div class="du-linear-progress__bar" style={{ 'inline-size': `${pct()}%` }} />
                            </div>
                          </div>
                        );
                      }}
                    </For>
                  </div>
                </div>

                <div class="space-y-4 lg:col-span-5">
                  <div class="content-box surface-container-low border-radius-24 padding-20 gap-12">
                    <div class="flex items-start justify-between gap-3">
                      <div>
                        <h3 class="title-medium on-surface-text" style={{ margin: 0 }}>
                          {tr('Make the board yours', 'Haz tuyo el tablero')}
                        </h3>
                        <p class="body-small on-surface-variant-text mt-1" style={{ margin: 0 }}>
                          {tr(
                            'Try 6 one-click presets, 14 offline piece sets, 18 boards, and 19 color themes.',
                            'Prueba 6 estilos en un clic, 14 sets de piezas offline, 18 tableros y 19 paletas.'
                          )}
                        </p>
                      </div>
                      <Palette class="h-5 w-5 shrink-0 primary-text" />
                    </div>
                    <button
                      type="button"
                      onClick={() => openCustomizeTab('board')}
                      class="style-7 slim rounded primary-container on-primary-container-text variant-bright anim-ripple self-start"
                    >
                      <span>{tr('Open Customize', 'Abrir Personalizar')}</span>
                      <ArrowRight class="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <Show when={!data().profile.diagnosticCompleted}>
                    <div class="content-box surface-container-low border-radius-24 padding-20 gap-12">
                      <div class="flex items-start justify-between gap-3">
                        <div>
                          <h3 class="title-medium on-surface-text" style={{ margin: 0 }}>
                            {tr('Optional 3-minute level check', 'Evaluación opcional de 3 minutos')}
                          </h3>
                          <p class="body-small on-surface-variant-text mt-1" style={{ margin: 0 }}>
                            {tr(
                              'Solve 12 quick positions to tailor puzzle difficulty and suggested opponents.',
                              'Resuelve 12 posiciones rápidas para ajustar tus puzzles y rivales sugeridos.'
                            )}
                          </p>
                        </div>
                        <Sparkles class="h-5 w-5 shrink-0 primary-text" />
                      </div>
                      <button
                        type="button"
                        onClick={() => void startDiagnostic()}
                        class="style-7 slim rounded surface-container anim-ripple self-start"
                      >
                        <span>{tr('Start Level Check', 'Iniciar evaluación')}</span>
                      </button>
                    </div>
                  </Show>
                </div>
              </div>
            </div>
          </Show>

          {/* ==================== TAB 2: DAILY PLAN & 4-STAGE ROADMAP ==================== */}
          <Show when={tab() === 'plan'}>
            <div class="space-y-6">
              <div class="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div class="content-box surface-container-low border-radius-24 padding-20 gap-12 lg:col-span-4">
                  <div>
                    <h3 class="title-medium on-surface-text" style={{ margin: 0 }}>
                      {tr('Skill profile', 'Perfil de habilidades')}
                    </h3>
                    <p class="body-small on-surface-variant-text mt-1" style={{ margin: 0 }}>
                      {tr(
                        'Updated automatically from your puzzles, reviews, and endgames.',
                        'Se actualiza con tus puzzles, repasos FSRS y finales.'
                      )}
                    </p>
                  </div>
                  <SkillRadar skills={data().skillRadar} />
                  <div class="body-small outline-text tabular-nums text-center">
                    {tr('Estimated level:', 'Nivel estimado:')}{' '}
                    <strong class="on-surface-text">
                      {data().profile.estimatedElo.toLocaleString(localeTag())} Elo
                    </strong>{' '}
                    · {tr('Endgames:', 'Finales:')} {data().counts?.completedEndgames ?? 0}/
                    {data().counts?.totalEndgames ?? 32}
                  </div>
                </div>

                <div class="space-y-4 lg:col-span-8">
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
                                  <span>· {st.eloRange}</span>
                                  <span class="du-badge">
                                    {doneCount()}/{stageLessons().length}
                                  </span>
                                </button>
                              );
                            }}
                          </For>
                        </div>

                        <div class="simple-container direction-column gap-10">
                          <For each={allLessons().filter((l) => l.stage === selectedStage())}>
                            {(lesson) => (
                              <div class="content-box surface-container-low border-radius-20 padding-16 gap-10">
                                <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                  <div class="flex items-start gap-3">
                                    <button
                                      type="button"
                                      onClick={() => void toggleLesson(lesson.id)}
                                      class="style-7 for-icon small rounded clear shrink-0"
                                      aria-label={tr('Toggle lesson completed', 'Marcar lección completada')}
                                    >
                                      <Show
                                        when={lesson.completed}
                                        fallback={<Circle class="h-5 w-5 outline-text" />}
                                      >
                                        <CheckCircle2
                                          class="h-5 w-5"
                                          style={{ color: 'var(--md-sys-color-success)' }}
                                        />
                                      </Show>
                                    </button>
                                    <div>
                                      <h4 class="title-small on-surface-text" style={{ margin: 0 }}>
                                        {lesson.title}
                                      </h4>
                                      <p
                                        class="body-small on-surface-variant-text mt-1"
                                        style={{ margin: 0 }}
                                      >
                                        {lesson.summary}
                                      </p>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setModule(lesson.actionModule)}
                                    class="style-7 slim rounded surface-container anim-ripple shrink-0"
                                  >
                                    <Compass class="h-3.5 w-3.5" />
                                    <span>{tr('Open', 'Abrir')}</span>
                                  </button>
                                </div>
                              </div>
                            )}
                          </For>
                        </div>
                      </>
                    )}
                  </Show>
                </div>
              </div>
            </div>
          </Show>

          {/* ==================== TAB 3: LEVEL CHECK ==================== */}
          <Show when={tab() === 'diagnostic'}>
            <div class="content-box surface-container-low border-radius-24 padding-20 gap-16">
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
                          class="style-7 rounded primary-container on-primary-container-text variant-bright animation-spring-pop"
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
                              maxWidth={500}
                            />
                          </div>
                          <div class="space-y-4 lg:col-span-6">
                            <div class="flex items-center justify-between body-small outline-text tabular-nums">
                              <span>
                                {tr('Position', 'Posición')} {diagIndex() + 1} / {diagQuestions().length}
                              </span>
                              <span class="status-chip" data-tone="primary">
                                ~{q().difficultyElo} Elo
                              </span>
                            </div>
                            <h3 class="headline-small on-surface-text" style={{ margin: 0 }}>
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
                                'Play the best move directly on the board. No timer — take your time.',
                                'Mueve la pieza directamente sobre el tablero. Sin reloj, calcula con calma.'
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
                    <div class="space-y-5">
                      <div class="flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <h3 class="headline-small on-surface-text" style={{ margin: 0 }}>
                            {tr('Estimated level:', 'Nivel estimado:')}{' '}
                            <DuRollingNumber value={res().estimatedElo} /> Elo
                          </h3>
                          <p class="body-medium on-surface-variant-text mt-1">
                            {tr(
                              `You solved ${hits()} of ${res().total} positions.`,
                              `Acertaste ${hits()} de ${res().total} posiciones.`
                            )}
                          </p>
                        </div>
                        <div class="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setTab('overview')}
                            class="style-7 rounded primary-container on-primary-container-text variant-bright"
                          >
                            {tr('Back to Home', 'Volver al inicio')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void startDiagnostic()}
                            class="style-7 rounded surface-container"
                          >
                            {tr('Retake', 'Repetir')}
                          </button>
                        </div>
                      </div>

                      <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <For each={items()}>
                          {(d) => (
                            <div class="content-box background border-radius-16 padding-12 gap-4">
                              <div class="flex items-center justify-between gap-2">
                                <span class="label-large on-surface-text">{d.title}</span>
                                <span class="status-chip" data-tone={d.correct ? 'success' : 'error'}>
                                  {d.correct ? tr('Correct', 'Correcto') : tr('Review', 'Reforzar')} ·{' '}
                                  {d.difficultyElo}
                                </span>
                              </div>
                              <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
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

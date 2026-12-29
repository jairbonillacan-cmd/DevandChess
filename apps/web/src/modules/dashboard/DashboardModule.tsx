import { Chess } from 'chess.js';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Circle,
  Compass,
  Flame,
  GraduationCap,
  Play,
  Sparkles,
} from 'lucide-solid';
import { createSignal, For, onMount, Show } from 'solid-js';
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
import { playChessSound } from '../../lib/sound';
import {
  bloodStatus,
  boardPrefs,
  loadProfile,
  type NavModule,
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
    mexicanContext: string;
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
    mexicanContext: string;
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
    puzzles_correct?: number;
    puzzlesCorrect?: number;
    fsrs_reviews?: number;
    fsrsReviews?: number;
    endgames_practiced?: number;
    endgamesPracticed?: number;
    sparring_games?: number;
    sparringGames?: number;
    study_minutes?: number;
    studyMinutes?: number;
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
    totalPuzzlesDb: number;
    totalEcoDb: number;
    totalGamesDb: number;
    completedEndgames: number;
    totalEndgames: number;
    completedCurriculum: number;
    totalCurriculum: number;
    woodpeckerActive: number;
  };
  dueFsrsCount?: number;
  mexicanGuide?: {
    title: string;
    ratingEquivalences: Array<{
      band: string;
      chesscomRapid: string;
      lichessRapid: string;
      fideFenamac: string;
    }>;
    otbTips: string[];
  };
  mexicoGuide?: {
    title: string;
    ratingEquivalences: Array<{
      band: string;
      chesscomRapid: string;
      lichessRapid: string;
      fideFenamac: string;
    }>;
    otbTips: string[];
  };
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
  mexicanContext: string;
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

const DEFAULT_STAGE_META = {
  stage: 1,
  title: 'Fundamentos sólidos y juego sin piezas sueltas',
  eloRange: '0 a 900 ELO',
  mexicanContext: 'Primera fuerza principiante',
  focus: 'Desarrollar con orden, enrocar temprano y eliminar descuidos tácticos de una jugada.',
  weeklySplit: {
    tacticsPct: 40,
    sparringAndReviewPct: 30,
    endgamesPct: 15,
    openingsAndStrategyPct: 15,
  },
};

export function DashboardModule() {
  const [tab, setTab] = createSignal<'today' | 'roadmap' | 'diagnostic' | 'mexico'>('today');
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
      setLoadError(err instanceof Error ? err.message : 'No se pudo cargar el panel.');
    }
  };

  onMount(() => {
    void refreshAll();
  });

  const stageMeta = () => dash()?.stageMeta ?? dash()?.stageSummary ?? DEFAULT_STAGE_META;
  const routineList = () => dash()?.routine ?? dash()?.dailyRoutine ?? [];
  const mxGuide = () => dash()?.mexicanGuide ?? dash()?.mexicoGuide;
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
      showToast(err instanceof Error ? err.message : 'No se pudo iniciar el diagnóstico.', 'err');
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
      const assigned = result.assignedStage ?? result.stage ?? 1;
      showToast(`Diagnóstico completado: ${result.estimatedElo} ELO estimado (Etapa ${assigned})`, 'ok');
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
  const fsrsToday = () => dash()?.todayLog.fsrs_reviews ?? dash()?.todayLog.fsrsReviews ?? 0;

  return (
    <Show
      when={dash()}
      fallback={
        <div class="content-box surface-container-low border-radius-24 padding-32 align-center justify-center">
          <Show when={!loadError()} fallback={<p class="body-medium error-text">{loadError()}</p>}>
            <DuMatrixThinking label="Cargando tu entorno de entrenamiento local..." />
          </Show>
        </div>
      }
    >
      {(data) => (
        <div class="space-y-6">
          {/* Cabecera editorial + PrettyTabs devand-ui */}
          <div class="flex flex-col gap-4 pb-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 class="headline-small on-background-text" style={{ margin: 0 }}>
                {stageMeta().title}
              </h2>
              <p class="body-medium on-surface-variant-text mt-1 max-w-2xl" style={{ margin: '4px 0 0' }}>
                {stageMeta().focus}
              </p>
            </div>

            <DuPrettyTabs
              size="sm"
              ariaLabel="Secciones del panel diario"
              value={tab()}
              onChange={(next) =>
                next === 'diagnostic' && diagQuestions().length === 0 ? void startDiagnostic() : setTab(next)
              }
              options={[
                { id: 'today', label: 'Hoy' },
                { id: 'roadmap', label: 'Ruta 4 etapas' },
                { id: 'diagnostic', label: 'Diagnóstico' },
                { id: 'mexico', label: 'Guía MX' },
              ]}
            />
          </div>

          {/* ==================== TAB HOY ==================== */}
          <Show when={tab() === 'today'}>
            <div class="space-y-6">
              <Show when={!data().profile.diagnosticCompleted}>
                <div class="pretty-bg" style={{ 'min-block-size': 'auto', '--energy': '0.55' }}>
                  <div class="pretty-bg__noise" aria-hidden="true" />
                  <div class="pretty-bg__content flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <span class="status-chip mb-2" data-tone="primary">
                        Calibración inicial recomendada
                      </span>
                      <h3 class="title-medium on-surface-text" style={{ margin: 0 }}>
                        Calibra tu punto de partida en 3 minutos
                      </h3>
                      <p class="body-medium on-surface-variant-text mt-1 max-w-2xl" style={{ margin: 0 }}>
                        Resuelve 12 posiciones progresivas (táctica, mates, finales y estrategia) para
                        calibrar tu ELO inicial, tu etapa y los puzzles automáticos de DuckDB.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void startDiagnostic()}
                      class="style-7 rounded primary-container on-primary-container-text variant-bright animation-spring-pop anim-shimmer-sweep anim-ripple shrink-0"
                    >
                      <Sparkles class="h-4 w-4" />
                      <span>Iniciar diagnóstico</span>
                    </button>
                  </div>
                </div>
              </Show>

              {/* 4 KPI Cards con DuTiltCard 3D + Glare + DuRollingNumber + flowIn stagger */}
              <DuFlowGroup class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" stagger={55}>
                <DuTiltCard class="padding-20">
                  <div class="label-medium outline-text">Nivel estimado</div>
                  <div class="mt-2 flex items-baseline justify-between gap-2">
                    <span class="headline-medium on-surface-text tabular-nums">
                      <DuRollingNumber value={data().profile.estimatedElo} />
                    </span>
                    <span class="status-chip" data-tone="primary">
                      Etapa {data().profile.stage}/4
                    </span>
                  </div>
                  <div class="body-small on-surface-variant-text mt-2">{stageMeta().eloRange}</div>
                </DuTiltCard>

                <DuTiltCard class="padding-20">
                  <div class="label-medium outline-text">Rating táctico Parquet</div>
                  <div class="mt-2 flex items-baseline justify-between gap-2">
                    <span class="headline-medium on-surface-text tabular-nums">
                      <DuRollingNumber value={data().profile.tacticalRating} />
                    </span>
                    <span class="body-small outline-text tabular-nums">
                      {(data().counts?.totalPuzzlesDb ?? 50000).toLocaleString('es-MX')} puzzles
                    </span>
                  </div>
                  <div class="body-small on-surface-variant-text mt-2 tabular-nums">
                    Hoy: {solvedToday()} resueltos
                  </div>
                </DuTiltCard>

                <DuTiltCard class="padding-20">
                  <div class="label-medium outline-text">Cola de repaso FSRS</div>
                  <div class="mt-2 flex items-baseline justify-between gap-2">
                    <span class="headline-medium on-surface-text tabular-nums">
                      <DuRollingNumber value={data().counts?.dueFsrsTotal ?? data().dueFsrsCount ?? 0} />
                    </span>
                    <span class="body-small outline-text tabular-nums">
                      {data().counts?.dueRepertoire ?? 0} apert. · {data().counts?.dueBlunders ?? 0} errores
                    </span>
                  </div>
                  <div class="body-small on-surface-variant-text mt-2 tabular-nums">
                    Repasadas hoy: {fsrsToday()}
                  </div>
                </DuTiltCard>

                <DuTiltCard class="padding-20">
                  <div class="label-medium outline-text">Constancia y núcleo</div>
                  <div class="mt-2 flex items-baseline justify-between gap-2">
                    <span class="headline-medium on-surface-text inline-flex items-center gap-1.5 tabular-nums">
                      <Flame class="h-5 w-5 primary-text" />
                      <DuRollingNumber value={data().profile.streakDays} />
                      <span class="title-medium">d</span>
                    </span>
                    <span class="body-small outline-text tabular-nums">
                      {(data().counts?.totalEcoDb ?? 3865).toLocaleString('es-MX')} ECO
                    </span>
                  </div>
                  <div class="body-small on-surface-variant-text mt-2 truncate tabular-nums">
                    {bloodStatus()?.mode === 'blood-native'
                      ? `Blood Core nativo (${bloodStatus()?.pingMs ?? 0} ms)`
                      : 'Núcleo local listo'}
                    {` · ${data().counts?.completedEndgames ?? 0}/${data().counts?.totalEndgames ?? 32} finales`}
                  </div>
                </DuTiltCard>
              </DuFlowGroup>

              {/* Rutina Diaria + SkillRadar */}
              <div class="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <section class="content-box surface-container-low border-radius-24 padding-20 gap-16 lg:col-span-8">
                  <div class="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 class="title-medium on-surface-text" style={{ margin: 0 }}>
                        Sesión guiada de hoy
                      </h3>
                      <p class="body-small on-surface-variant-text mt-1" style={{ margin: 0 }}>
                        Ciclo cerrado para adulto: memoria FSRS, patrones Woodpecker, finales prácticos y
                        sparring humano.
                      </p>
                    </div>

                    <DuPrettyChoice
                      ariaLabel="Duración de sesión diaria"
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
                    <For each={routineList()}>
                      {(item) => {
                        const pct = () =>
                          Math.min(100, Math.round((item.progress / Math.max(1, item.target)) * 100));
                        return (
                          <div class="content-box background border-radius-20 padding-16 gap-8">
                            <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                              <div class="flex items-start gap-3">
                                <Show
                                  when={item.done}
                                  fallback={<Circle class="mt-0.5 h-5 w-5 shrink-0 outline-text" />}
                                >
                                  <CheckCircle2
                                    class="mt-0.5 h-5 w-5 shrink-0"
                                    style={{ color: 'var(--md-sys-color-success)' }}
                                  />
                                </Show>
                                <div>
                                  <div class="title-small on-surface-text">{item.title}</div>
                                  <p class="body-small on-surface-variant-text mt-0.5" style={{ margin: 0 }}>
                                    {item.description}
                                  </p>
                                  <div class="mt-2 flex items-center gap-3 body-small outline-text tabular-nums">
                                    <span>{item.minutes} min</span>
                                    <span>
                                      Progreso: {Math.min(item.progress, item.target)}/{item.target}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => setModule(item.module)}
                                class="style-7 slim rounded surface-container anim-ripple shrink-0"
                              >
                                <Play class="h-3.5 w-3.5" />
                                <span>Entrenar</span>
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
                </section>

                <section class="content-box surface-container-low border-radius-24 padding-20 justify-between gap-16 lg:col-span-4">
                  <div>
                    <h3 class="title-medium on-surface-text" style={{ margin: 0 }}>
                      Perfil de habilidades
                    </h3>
                    <p class="body-small on-surface-variant-text mt-1" style={{ margin: 0 }}>
                      Actualizado con tus puzzles, repasos FSRS, finales y ejercicios de cálculo.
                    </p>
                    <div class="my-4">
                      <SkillRadar skills={data().skillRadar} />
                    </div>
                  </div>

                  <div class="content-box surface-container border-radius-16 padding-12 gap-8">
                    <div class="label-medium on-surface-text">
                      Distribución semanal (Etapa {data().profile.stage})
                    </div>
                    <div class="grid grid-cols-2 gap-1.5 body-small on-surface-variant-text tabular-nums">
                      <span>Táctica / Woodpecker: {stageMeta().weeklySplit.tacticsPct}%</span>
                      <span>Sparring y revisión: {stageMeta().weeklySplit.sparringAndReviewPct}%</span>
                      <span>Finales prácticos: {stageMeta().weeklySplit.endgamesPct}%</span>
                      <span>Aperturas / plan: {stageMeta().weeklySplit.openingsAndStrategyPct}%</span>
                    </div>
                  </div>
                </section>
              </div>

              {/* Accesos rápidos con DuTiltCard */}
              <DuFlowGroup class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" stagger={45}>
                <For
                  each={[
                    {
                      mod: 'analysis' as NavModule,
                      title: 'Laboratorio Multi-Pestaña',
                      desc: 'Stockfish 19, Lc0 GPU, Maia-3, Explorador embebido y editor de posición.',
                    },
                    {
                      mod: 'studies' as NavModule,
                      title: 'Torneos GM en Vivo y Clásicas',
                      desc: 'Retransmisiones FIDE/Lichess en vivo y 13 obras maestras comentadas.',
                    },
                    {
                      mod: 'books' as NavModule,
                      title: 'Lector PDF con Visión ONNX',
                      desc: 'Recorta diagramas de tus libros con rejilla 8×8 o pega con Ctrl+V.',
                    },
                    {
                      mod: 'settings' as NavModule,
                      title: 'Estudio de Tablero y Piezas',
                      desc: '7 sets SVG offline × 10 tableros curados + 19 temas devand-ui.',
                    },
                  ]}
                >
                  {(card) => (
                    <DuTiltCard
                      class="padding-20 cursor-pointer flex flex-col justify-between gap-3"
                      onClick={() => setModule(card.mod)}
                    >
                      <div>
                        <div class="title-small on-surface-text">{card.title}</div>
                        <p class="body-small on-surface-variant-text mt-1" style={{ margin: 0 }}>
                          {card.desc}
                        </p>
                      </div>
                      <div class="inline-flex items-center gap-1 label-medium primary-text">
                        <span>Abrir módulo</span>
                        <ArrowRight class="h-3.5 w-3.5" />
                      </div>
                    </DuTiltCard>
                  )}
                </For>
              </DuFlowGroup>
            </div>
          </Show>

          {/* ==================== TAB RUTA 4 ETAPAS (comp.stepper) ==================== */}
          <Show when={tab() === 'roadmap' && curriculum()}>
            {(cur) => (
              <div class="space-y-5">
                <div class="du-stepper flex-wrap" role="tablist" aria-label="Etapas del currículo">
                  <For each={cur().stages}>
                    {(st) => {
                      const stageLessons = () => allLessons().filter((l) => l.stage === st.stage);
                      const doneCount = () => stageLessons().filter((l) => l.completed).length;
                      const isActive = () => selectedStage() === st.stage;
                      const isDone = () => stageLessons().length > 0 && doneCount() === stageLessons().length;
                      return (
                        <button
                          type="button"
                          onClick={() => setSelectedStage(st.stage)}
                          class={`du-step ${isActive() ? 'is-current' : isDone() ? 'is-done' : ''}`}
                          aria-current={isActive() ? 'step' : undefined}
                        >
                          <span>Etapa {st.stage}</span>
                          <span>· {st.eloRange}</span>
                          <span class="du-badge">
                            {doneCount()}/{stageLessons().length}
                          </span>
                        </button>
                      );
                    }}
                  </For>
                </div>

                <DuFlowGroup class="simple-container direction-column gap-12" stagger={35}>
                  <For each={allLessons().filter((l) => l.stage === selectedStage())}>
                    {(lesson) => (
                      <div class="content-box surface-container-low border-radius-24 padding-20 gap-12">
                        <div class="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                          <div class="flex max-w-3xl items-start gap-3">
                            <button
                              type="button"
                              onClick={() => void toggleLesson(lesson.id)}
                              class="style-7 for-icon small rounded clear shrink-0"
                              aria-label="Marcar lección completada"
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
                              <div class="flex flex-wrap items-center gap-2">
                                <h4 class="title-small on-surface-text" style={{ margin: 0 }}>
                                  {lesson.title}
                                </h4>
                                <span class="status-chip" data-tone="primary">
                                  {lesson.category} · {lesson.estimatedMinutes} min
                                </span>
                              </div>
                              <p class="body-medium on-surface-variant-text mt-1" style={{ margin: 0 }}>
                                {lesson.summary}
                              </p>
                              <details class="pretty-details mt-3">
                                <summary>
                                  <span>Lista de verificación ({lesson.checklist.length} puntos)</span>
                                  <span class="pretty-details__chevron" aria-hidden="true">
                                    ▾
                                  </span>
                                </summary>
                                <div class="pretty-details__panel">
                                  <ul class="space-y-1.5" style={{ margin: 0, 'padding-left': '16px' }}>
                                    <For each={lesson.checklist}>
                                      {(c) => <li class="body-small on-surface-variant-text">{c}</li>}
                                    </For>
                                  </ul>
                                </div>
                              </details>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setModule(lesson.actionModule)}
                            class="style-7 slim rounded primary-container on-primary-container-text anim-ripple shrink-0"
                          >
                            <Compass class="h-3.5 w-3.5" />
                            <span>{lesson.actionLabel}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </For>
                </DuFlowGroup>
              </div>
            )}
          </Show>

          {/* ==================== TAB DIAGNÓSTICO ==================== */}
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
                          Comenzar evaluación diagnóstica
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
                                Posición {diagIndex() + 1} de {diagQuestions().length}
                              </span>
                              <span class="status-chip" data-tone="primary">
                                Referencia: {q().difficultyElo} ELO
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
                              Mueve la pieza directamente sobre el tablero. Sin límite de reloj: calcula con
                              calma la mejor continuación.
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
                  const stageNum = () => res().assignedStage ?? res().stage ?? 1;
                  return (
                    <div class="space-y-5">
                      <div class="flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <h3 class="headline-small on-surface-text" style={{ margin: 0 }}>
                            Resultado: <DuRollingNumber value={res().estimatedElo} /> ELO estimado
                          </h3>
                          <p class="body-medium on-surface-variant-text mt-1">
                            Acertaste {hits()} de {res().total} posiciones. Tu ruta se calibró a la Etapa{' '}
                            {stageNum()}.
                          </p>
                        </div>
                        <div class="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setTab('today')}
                            class="style-7 rounded primary-container on-primary-container-text variant-bright"
                          >
                            Ir a mi rutina diaria
                          </button>
                          <button
                            type="button"
                            onClick={() => void startDiagnostic()}
                            class="style-7 rounded surface-container"
                          >
                            Repetir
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
                                  {d.correct ? 'Correcto' : 'Por reforzar'} · {d.difficultyElo}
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

          {/* ==================== TAB GUÍA MX / FENAMAC (du-table-wrap) ==================== */}
          <Show when={tab() === 'mexico' && mxGuide()}>
            {(guide) => (
              <div class="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div class="content-box surface-container-low border-radius-24 padding-20 gap-16 lg:col-span-7">
                  <div>
                    <h3 class="title-medium on-surface-text flex items-center gap-2" style={{ margin: 0 }}>
                      <Award class="h-4 w-4 primary-text" />
                      Equivalencia aproximada de ratings en México
                    </h3>
                    <p class="body-small on-surface-variant-text mt-1" style={{ margin: 0 }}>
                      Referencia orientativa entre plataformas online y torneos presenciales avalados por
                      FENAMAC y FIDE.
                    </p>
                  </div>

                  <div class="du-table-wrap" style={{ 'max-block-size': 'none' }}>
                    <table
                      class="du-table"
                      style={{
                        '--label-1': '"Categoría"',
                        '--label-2': '"Chess.com"',
                        '--label-3': '"Lichess"',
                        '--label-4': '"FIDE / FENAMAC"',
                      }}
                    >
                      <thead>
                        <tr>
                          <th>Categoría</th>
                          <th>Chess.com Rápidas</th>
                          <th>Lichess Rápidas</th>
                          <th>FIDE / FENAMAC</th>
                        </tr>
                      </thead>
                      <tbody class="tabular-nums">
                        <For each={guide().ratingEquivalences}>
                          {(row) => (
                            <tr>
                              <th>{row.band}</th>
                              <td class="on-surface-variant-text">{row.chesscomRapid}</td>
                              <td class="on-surface-variant-text">{row.lichessRapid}</td>
                              <td class="primary-text" style={{ 'font-weight': '600' }}>
                                {row.fideFenamac}
                              </td>
                            </tr>
                          )}
                        </For>
                      </tbody>
                    </table>
                  </div>
                </div>

                <div class="content-box surface-container-low border-radius-24 padding-20 gap-12 lg:col-span-5">
                  <h3 class="title-medium on-surface-text flex items-center gap-2" style={{ margin: 0 }}>
                    <GraduationCap class="h-4 w-4 primary-text" />
                    Principios de mejora para adulto en México
                  </h3>
                  <ul
                    class="space-y-3 body-medium on-surface-variant-text"
                    style={{ margin: 0, padding: 0, 'list-style': 'none' }}
                  >
                    <For each={guide().otbTips}>
                      {(tip, i) => (
                        <li class="flex items-start gap-3">
                          <span class="du-badge shrink-0">{i() + 1}</span>
                          <span>{tip}</span>
                        </li>
                      )}
                    </For>
                  </ul>
                </div>
              </div>
            )}
          </Show>
        </div>
      )}
    </Show>
  );
}

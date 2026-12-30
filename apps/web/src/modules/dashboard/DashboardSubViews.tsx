import { Chess } from 'chess.js';
import { ArrowLeft, CheckCircle2, Circle, Compass, ListChecks } from 'lucide-solid';
import { createMemo, For, Show } from 'solid-js';
import { ChessboardSolid } from '../../components/board/ChessboardSolid';
import { SkillRadar } from '../../components/charts/SkillRadar';
import {
  DuBadge,
  DuPrettyChoice,
  DuPrettyDetails,
  DuRollingNumber,
  DuSkeletonReveal,
  DuSlotText,
  DuTag,
  type PrettyChoiceOption,
  triggerSpringPop,
} from '../../components/devand/DevandPrimitives';
import { tr } from '../../lib/i18n';
import type { NavModule } from '../../store/appStore';

export interface CurriculumLesson {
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

export interface CurriculumStage {
  stage: 1 | 2 | 3 | 4;
  title: string;
  eloRange: string;
  focus: string;
  lessons?: CurriculumLesson[];
}

export interface CurriculumData {
  stages: CurriculumStage[];
  lessons?: CurriculumLesson[];
  completedLessonIds?: string[];
}

export interface DiagnosticQuestion {
  id: string;
  difficultyElo: number;
  category: string;
  title: string;
  prompt: string;
  fen: string;
  acceptedUci: string[];
  explanation: string;
}

export interface DiagnosticResult {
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

export interface StudyRoadmapViewProps {
  skillRadar: {
    tactica: number;
    aperturas: number;
    finales: number;
    calculo: number;
    precision: number;
    constancia: number;
  };
  estimatedElo: number;
  completedEndgames: number;
  totalEndgames: number;
  curriculum: CurriculumData | null;
  allLessons: readonly CurriculumLesson[];
  selectedStage: 1 | 2 | 3 | 4;
  onSelectStage: (stage: 1 | 2 | 3 | 4) => void;
  onToggleLesson: (lessonId: string) => void;
  onOpenModule: (mod: NavModule) => void;
  onBack: () => void;
}

export function StudyRoadmapView(props: StudyRoadmapViewProps) {
  const stageChoiceOptions = createMemo<readonly PrettyChoiceOption<'1' | '2' | '3' | '4'>[]>(() => {
    const cur = props.curriculum;
    if (!cur) return [];
    return cur.stages.map((st) => {
      const stageLessons = props.allLessons.filter((l) => l.stage === st.stage);
      const doneCount = stageLessons.filter((l) => l.completed).length;
      return {
        id: String(st.stage) as '1' | '2' | '3' | '4',
        label: `${tr('Stage', 'Etapa')} ${st.stage}`,
        desc: `${st.eloRange} · ${doneCount}/${stageLessons.length}`,
      };
    });
  });

  const activeStageMeta = createMemo(() =>
    props.curriculum?.stages.find((s) => s.stage === props.selectedStage)
  );

  const visibleLessons = createMemo(() => props.allLessons.filter((l) => l.stage === props.selectedStage));

  return (
    <div class="space-y-4 dc-view-enter">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={props.onBack} class="dc-tool-btn dc-tool-btn--tonal">
          <ArrowLeft class="h-3.5 w-3.5" aria-hidden="true" />
          <span>{tr('Back to Studio', 'Volver al estudio')}</span>
        </button>
        <div class="flex items-center gap-2 body-small outline-text tabular-nums">
          <span>{tr('Study Roadmap', 'Plan de estudio')}</span>
          <DuBadge tone="primary" size="xs" mono>
            <DuRollingNumber value={props.estimatedElo} prefix="~" suffix=" Elo" />
          </DuBadge>
        </div>
      </div>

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
          <SkillRadar skills={props.skillRadar} />
          <div
            class="flex items-center justify-between gap-2 pt-2 text-[12px] text-[var(--text-secondary)] tabular-nums"
            style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
          >
            <span>
              {tr('Estimated', 'Estimado')}:{' '}
              <strong class="on-surface-text">
                <DuRollingNumber value={props.estimatedElo} suffix=" Elo" />
              </strong>
            </span>
            <span>
              {tr('Endgames', 'Finales')}:{' '}
              <strong class="on-surface-text">
                <DuRollingNumber value={props.completedEndgames} />/{props.totalEndgames}
              </strong>
            </span>
          </div>
        </div>

        <div class="space-y-3 lg:col-span-8">
          <DuSkeletonReveal
            loading={!props.curriculum}
            variant="list"
            rows={5}
            ariaLabel={tr('Loading study roadmap…', 'Cargando plan de estudio…')}
          >
            <div class="space-y-3">
              <DuPrettyChoice
                compact
                ariaLabel={tr('Learning stages', 'Etapas de aprendizaje')}
                options={stageChoiceOptions()}
                value={String(props.selectedStage) as '1' | '2' | '3' | '4'}
                onChange={(val) => props.onSelectStage(Number(val) as 1 | 2 | 3 | 4)}
              />

              <Show when={activeStageMeta()}>
                {(st) => (
                  <div class="flex flex-wrap items-center justify-between gap-2 px-1">
                    <span class="label-medium on-surface-text">{st().title}</span>
                    <span class="body-small outline-text">{st().focus}</span>
                  </div>
                )}
              </Show>

              <div
                class="content-box surface-container-low"
                style={{ padding: 0, gap: 0, overflow: 'hidden' }}
              >
                <For each={visibleLessons()}>
                  {(lesson) => (
                    <div class="dc-list-row flex-col items-stretch gap-2.5">
                      <div class="flex items-start justify-between gap-3">
                        <div class="flex min-w-0 flex-1 items-start gap-2.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              if (!lesson.completed) triggerSpringPop(e.currentTarget);
                              props.onToggleLesson(lesson.id);
                            }}
                            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon shrink-0"
                            aria-pressed={lesson.completed ? 'true' : 'false'}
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
                          <div class="min-w-0 space-y-1">
                            <div class="flex flex-wrap items-center gap-2">
                              <h4 class="label-large on-surface-text" style={{ margin: 0 }}>
                                {lesson.title}
                              </h4>
                              <Show when={lesson.estimatedMinutes > 0}>
                                <DuTag tone="neutral" size="xs" mono>
                                  {lesson.estimatedMinutes}m
                                </DuTag>
                              </Show>
                            </div>
                            <p class="body-small outline-text" style={{ margin: 0 }}>
                              {lesson.summary}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => props.onOpenModule(lesson.actionModule)}
                          class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal shrink-0"
                        >
                          <Compass class="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{tr('Open', 'Abrir')}</span>
                        </button>
                      </div>

                      <Show when={lesson.checklist.length > 0}>
                        <DuPrettyDetails
                          summary={tr('Practice checklist', 'Puntos clave')}
                          icon={() => <ListChecks class="h-3.5 w-3.5 opacity-70" aria-hidden="true" />}
                          badge={lesson.checklist.length}
                          class="ml-8"
                        >
                          <ul class="m-0 list-disc space-y-1 pl-4 text-[12px] text-[var(--text-secondary)]">
                            <For each={lesson.checklist}>{(point) => <li>{point}</li>}</For>
                          </ul>
                        </DuPrettyDetails>
                      </Show>
                    </div>
                  )}
                </For>
              </div>
            </div>
          </DuSkeletonReveal>
        </div>
      </div>
    </div>
  );
}

export interface LevelCheckViewProps {
  loading?: boolean;
  questions: readonly DiagnosticQuestion[];
  index: number;
  result: DiagnosticResult | null;
  onStart: () => void;
  onMove: (from: string, to: string, promotion?: string) => void;
  onBack: () => void;
}

export function LevelCheckView(props: LevelCheckViewProps) {
  return (
    <div class="space-y-4 dc-view-enter">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={props.onBack} class="dc-tool-btn dc-tool-btn--tonal">
          <ArrowLeft class="h-3.5 w-3.5" aria-hidden="true" />
          <span>{tr('Back to Studio', 'Volver al estudio')}</span>
        </button>
        <DuBadge tone="neutral" size="xs">
          {tr('Level Check · Untimed', 'Evaluación de nivel · Sin reloj')}
        </DuBadge>
      </div>

      <div class="content-box surface-container-low gap-16" style={{ padding: '16px' }}>
        <DuSkeletonReveal
          loading={Boolean(props.loading)}
          variant="card"
          rows={4}
          ariaLabel={tr('Loading level check positions…', 'Cargando evaluación de nivel…')}
        >
          <Show
            when={props.result}
            fallback={
              <Show
                when={props.questions[props.index]}
                fallback={
                  <div class="py-8 text-center">
                    <button
                      type="button"
                      onClick={props.onStart}
                      class="style-7 rounded primary-container on-primary-container-text animation-spring-pop anim-ripple"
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
                          onMove={(f, t, p) => {
                            const check = new Chess(q().fen);
                            if (check.move({ from: f, to: t, promotion: p ?? 'q' })) {
                              props.onMove(f, t, p);
                            }
                          }}
                          maxWidth={480}
                        />
                      </div>
                      <div class="space-y-4 lg:col-span-6">
                        <div class="flex items-center justify-between body-small outline-text tabular-nums">
                          <span>
                            {tr('Position', 'Posición')} <DuRollingNumber value={props.index + 1} /> /{' '}
                            {props.questions.length}
                          </span>
                          <DuBadge tone="primary" size="xs" mono>
                            ~{q().difficultyElo} Elo
                          </DuBadge>
                        </div>
                        <h3 class="title-large on-surface-text" style={{ margin: 0 }}>
                          <DuSlotText text={q().title} />
                        </h3>
                        <p class="body-medium on-surface-variant-text">{q().prompt}</p>
                        <div class="du-linear-progress">
                          <div
                            class="du-linear-progress__bar"
                            style={{
                              'inline-size': `${((props.index + 1) / Math.max(1, props.questions.length)) * 100}%`,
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
                        <DuRollingNumber value={res().estimatedElo} suffix=" Elo" />
                      </h3>
                      <p class="body-small outline-text mt-1" style={{ margin: 0 }}>
                        {tr('Solved', 'Acertaste')} <DuRollingNumber value={hits()} /> / {res().total}{' '}
                        {tr('positions.', 'posiciones.')}
                      </p>
                    </div>
                    <div class="flex gap-2">
                      <button
                        type="button"
                        onClick={props.onBack}
                        class="style-7 slim rounded primary-container on-primary-container-text animation-spring-pop anim-ripple"
                      >
                        {tr('Back to Studio', 'Volver al estudio')}
                      </button>
                      <button type="button" onClick={props.onStart} class="dc-tool-btn dc-tool-btn--tonal">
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
                            <DuBadge tone={d.correct ? 'success' : 'danger'} size="xs" mono>
                              {d.correct ? tr('Correct', 'Correcto') : tr('Review', 'Reforzar')} ·{' '}
                              {d.difficultyElo}
                            </DuBadge>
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
        </DuSkeletonReveal>
      </div>
    </div>
  );
}

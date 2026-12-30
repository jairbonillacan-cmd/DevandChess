import { Chess } from 'chess.js';
import { ArrowLeft, CheckCircle2, Circle, Compass } from 'lucide-solid';
import { For, Show } from 'solid-js';
import { ChessboardSolid } from '../../components/board/ChessboardSolid';
import { SkillRadar } from '../../components/charts/SkillRadar';
import { DuRollingNumber } from '../../components/devand/DevandPrimitives';
import { localeTag, tr } from '../../lib/i18n';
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
  return (
    <div class="space-y-4">
      <div class="flex items-center justify-between gap-3">
        <button type="button" onClick={props.onBack} class="dc-tool-btn dc-tool-btn--tonal">
          <ArrowLeft class="h-3.5 w-3.5" aria-hidden="true" />
          <span>{tr('Back to Home', 'Volver al inicio')}</span>
        </button>
        <span class="body-small outline-text tabular-nums">
          {tr('Study Roadmap', 'Plan de estudio')} · ~{props.estimatedElo.toLocaleString(localeTag())} Elo
        </span>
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
          <div class="body-small outline-text tabular-nums text-center">
            {tr('Estimated:', 'Estimado:')}{' '}
            <strong class="on-surface-text">{props.estimatedElo.toLocaleString(localeTag())}&nbsp;Elo</strong>{' '}
            · {tr('Endgames:', 'Finales:')} {props.completedEndgames}/{props.totalEndgames}
          </div>
        </div>

        <div class="space-y-3 lg:col-span-8">
          <Show when={props.curriculum}>
            {(cur) => (
              <>
                <div
                  class="du-stepper flex-wrap"
                  role="tablist"
                  aria-label={tr('Learning stages', 'Etapas de aprendizaje')}
                >
                  <For each={cur().stages}>
                    {(st) => {
                      const stageLessons = () => props.allLessons.filter((l) => l.stage === st.stage);
                      const doneCount = () => stageLessons().filter((l) => l.completed).length;
                      const isActive = () => props.selectedStage === st.stage;
                      const isDone = () => stageLessons().length > 0 && doneCount() === stageLessons().length;
                      return (
                        <button
                          type="button"
                          onClick={() => props.onSelectStage(st.stage)}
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
                  <For each={props.allLessons.filter((l) => l.stage === props.selectedStage)}>
                    {(lesson) => (
                      <div class="dc-list-row">
                        <div class="flex min-w-0 flex-1 items-start gap-2.5">
                          <button
                            type="button"
                            onClick={() => props.onToggleLesson(lesson.id)}
                            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon shrink-0"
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
                          onClick={() => props.onOpenModule(lesson.actionModule)}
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
    </div>
  );
}

export interface LevelCheckViewProps {
  questions: readonly DiagnosticQuestion[];
  index: number;
  result: DiagnosticResult | null;
  onStart: () => void;
  onMove: (from: string, to: string, promotion?: string) => void;
  onBack: () => void;
}

export function LevelCheckView(props: LevelCheckViewProps) {
  return (
    <div class="space-y-4">
      <div class="flex items-center justify-between gap-3">
        <button type="button" onClick={props.onBack} class="dc-tool-btn dc-tool-btn--tonal">
          <ArrowLeft class="h-3.5 w-3.5" aria-hidden="true" />
          <span>{tr('Back to Home', 'Volver al inicio')}</span>
        </button>
        <span class="body-small outline-text">{tr('Level Check · Untimed', 'Evaluación de nivel')}</span>
      </div>

      <div class="content-box surface-container-low gap-16" style={{ padding: '16px' }}>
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
                          {tr('Position', 'Posición')} {props.index + 1} / {props.questions.length}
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
                      onClick={props.onBack}
                      class="style-7 slim rounded primary-container on-primary-container-text"
                    >
                      {tr('Back to Home', 'Volver al inicio')}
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
                          <span class="status-chip tabular-nums" data-tone={d.correct ? 'success' : 'error'}>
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
    </div>
  );
}

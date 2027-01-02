import { formatSan } from '@escaque/shared';
import { Chess } from 'chess.js';
import { ArrowLeft, CheckCircle2, Circle, Compass, ListChecks, XCircle } from 'lucide-solid';
import { createEffect, createMemo, For, Show } from 'solid-js';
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
  triggerErrorShake,
  triggerSpringPop,
} from '../../components/devand/DevandPrimitives';
import { lang, tr } from '../../lib/i18n';
import { type NavModule, profile } from '../../store/appStore';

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

export interface DiagnosticFeedback {
  questionId: string;
  status: 'correct' | 'wrong';
  moveSan: string;
  fenAfter: string;
  lastMove: [string, string];
}

export interface DiagnosticAnswerSummary {
  id: string;
  correct: boolean;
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

interface StageEnCopy {
  title: string;
  eloRange: string;
  focus: string;
}

interface LessonEnCopy {
  title: string;
  category: string;
  summary: string;
  actionLabel: string;
  checklist: readonly string[];
}

interface DiagnosticEnCopy {
  title: string;
  prompt: string;
  explanation: string;
  category: string;
}

const STAGE_EN: Readonly<Record<1 | 2 | 3 | 4, StageEnCopy>> = {
  1: {
    title: 'Fundamentals & Tactical Survival',
    eloRange: '0–900 Elo',
    focus:
      'Eliminate hanging pieces, master elementary checkmates, and apply the Checks–Captures–Threats protocol.',
  },
  2: {
    title: 'Tactical Patterns & Essential Endgames',
    eloRange: '900–1300 Elo',
    focus:
      'Automate core tactical motifs (Woodpecker Cycle), build a solid repertoire, and master pawn opposition.',
  },
  3: {
    title: 'Strategy, Calculation & Solid Repertoire',
    eloRange: '1300–1700 Elo',
    focus:
      'Candidate-move tree, rook endgames (Lucena & Philidor), pawn structures, and engine-free analysis.',
  },
  4: {
    title: 'Positional Mastery & Tournament Prep',
    eloRange: '1700–2100+ Elo',
    focus:
      'Prophylaxis, positional sacrifices, complex endgames, Maia-3 opponent prep, and classical clock management.',
  },
};

const LESSON_EN: Readonly<Record<string, LessonEnCopy>> = {
  's1-seguridad': {
    title: 'Anti-Blunder Checklist: Checks, Captures & Threats',
    category: 'Tactics',
    summary:
      '75% of games under 1000 Elo are decided by hanging pieces. Learn to scan the board before every move.',
    actionLabel: 'Open Hanging-Piece Scanner',
    checklist: [
      'Before moving, ask: what does my opponent’s last move threaten?',
      'Check whether any of your pieces are left undefended after your move.',
      'Complete a Hanging-Piece Scanner round with 80%+ accuracy.',
    ],
  },
  's1-mates': {
    title: 'Elementary Checkmates Without Stalemate',
    category: 'Endgames',
    summary:
      'Automate Queen + King, Rook + King, and two-rook ladder mates so you never throw away a won game.',
    actionLabel: 'Practice Elementary Mates',
    checklist: [
      'Deliver Queen + King mate cleanly without stalemate.',
      'Deliver Rook + King mate by cutting off the enemy king rank by rank.',
      'Master back-rank mate patterns in practical positions.',
    ],
  },
  's1-apertura-principios': {
    title: 'The 4 Golden Opening Principles',
    category: 'Openings',
    summary:
      'No long lines to memorize: control the center, develop knights before bishops, castle early, and connect rooks.',
    actionLabel: 'Explore Starter Repertoire',
    checklist: [
      'Avoid moving the same piece twice in the first 8 moves without a tactical reason.',
      'Avoid bringing the Queen out early where enemy pieces can chase it.',
      'Practice the first 5 moves of the Italian Game and the London System.',
    ],
  },
  's1-coordenadas': {
    title: 'Algebraic Notation (K, Q, R, B, N) & Coordinates',
    category: 'Vision',
    summary:
      'Mastering coordinates lets you read chess books, keep scoresheets over the board, and calculate without mixing up squares.',
    actionLabel: 'Train Coordinate Speed',
    checklist: [
      'Score 18+ correct squares in 30 seconds in the Coordinate Trainer.',
      'Recognize algebraic piece letters fluently (K, Q, R, B, N) across ranks and files.',
    ],
  },
  's1-sparring-coach': {
    title: 'First Slow Game vs Maia-3 + Coach Mode',
    category: 'Sparring',
    summary:
      'Play a 15+10 game against Maia-3 (800–1000 Elo) with the anti-blunder Coach enabled and review your 3 critical moments.',
    actionLabel: 'Play vs Maia-3 with Coach',
    checklist: [
      'Play a complete game without time trouble (15+10).',
      'Analyze the game in the studio and save key blunders as FSRS review cards.',
    ],
  },
  's2-motivos': {
    title: 'The 6 Tactical Motifs That Win 80% of Games',
    category: 'Tactics',
    summary:
      'Pin, fork (double attack), discovered attack, deflection, removing the defender, and back-rank mate.',
    actionLabel: 'Train by Tactical Motif',
    checklist: [
      'Solve 10 pin puzzles and 10 fork puzzles.',
      'Solve 10 discovered-attack puzzles and 10 deflection puzzles.',
    ],
  },
  's2-woodpecker': {
    title: 'Your First Woodpecker Method Cycle',
    category: 'Tactics',
    summary:
      'Build a fixed set of 100 puzzles (900–1300 Elo) and repeat it in faster cycles to turn slow calculation into instant intuition.',
    actionLabel: 'Create Woodpecker Set',
    checklist: [
      'Create a 100-puzzle Woodpecker set tailored to your Elo.',
      'Complete Cycle 1 while tracking accuracy and total time.',
      'Repeat Cycle 2 aiming to cut your completion time in half.',
    ],
  },
  's2-peones': {
    title: 'Pawn Endgames: Opposition & Rule of the Square',
    category: 'Endgames',
    summary:
      'Instantly knowing whether a pawn endgame is won or drawn lets you decide when to simplify from the middlegame.',
    actionLabel: 'Practice Pawn Endgames',
    checklist: [
      'Master direct opposition both to promote and to hold draws.',
      'Apply the rule of the square at a glance without counting square by square.',
      'Solve key-square and rook-pawn positions in the Endgame trainer.',
    ],
  },
  's2-repertorio-fsrs': {
    title: 'Compact Repertoire with Spaced Repetition (FSRS)',
    category: 'Openings',
    summary:
      'Adopt a cohesive, easy-to-remember repertoire: Italian or London with White, Caro-Kann and Queen’s Gambit Declined with Black.',
    actionLabel: 'Train FSRS Repertoire',
    checklist: [
      'Complete one FSRS review session for White and one for Black.',
      'Check the Opening Explorer filtered to your rating band to see practical replies.',
    ],
  },
  's2-torre-repetto': {
    title: 'Classic Study: Carlos Torre Repetto vs. Lasker (The Windmill)',
    category: 'Classics',
    summary:
      'Study Mexican grandmaster Carlos Torre’s masterpiece against former World Champion Emanuel Lasker in Moscow 1925.',
    actionLabel: 'Guess the Move: Carlos Torre',
    checklist: [
      'Complete Guess the Move on Torre Repetto vs. Lasker (1925).',
      'Notice how bishop and rook coordination creates the famous Windmill theme.',
    ],
  },
  's3-torres': {
    title: 'Rook Endgames: Lucena & Philidor',
    category: 'Endgames',
    summary:
      'Rook endgames appear in over 50% of long games. Knowing Lucena (winning) and Philidor (drawing) is worth +150 Elo.',
    actionLabel: 'Practice Lucena & Philidor',
    checklist: [
      'Build the bridge cleanly in the Lucena Position against Stockfish.',
      'Hold the draw in the Philidor Position using third-rank defense and checks from behind.',
    ],
  },
  's3-candidatas': {
    title: 'Calculation Discipline: Candidate-Move Tree',
    category: 'Calculation',
    summary:
      'Stop moving on impulse. Before calculating deeply, list 2–3 candidate moves and verify each branch cleanly without jumping around.',
    actionLabel: 'Practice Candidate Moves',
    checklist: [
      'Complete 3 Candidate-Move drills writing your evaluation before checking the engine.',
      'Identify the opponent’s strongest defensive resource in every line.',
    ],
  },
  's3-postmortem': {
    title: 'Post-Mortem Analysis: Human First, Then Stockfish + Maia-3',
    category: 'Analysis',
    summary:
      'Sync your rapid/classical games from Lichess or Chess.com, annotate them without an engine first, then uncover recurring mistake patterns.',
    actionLabel: 'Sync & Analyze Games',
    checklist: [
      'Import at least 10 of your own games or play 2 slow local games.',
      'Generate your Weakness Report to identify your lowest-scoring opening.',
    ],
  },
  's3-alfiles': {
    title: 'Minor Pieces: Good vs. Bad Bishop & Outposts',
    category: 'Strategy',
    summary:
      'Understand when to trade bishop for knight, how to fix enemy pawns on their bishop’s color, and how to plant strong outposts.',
    actionLabel: 'Practice Minor-Piece Endgames',
    checklist: [
      'Complete the good-vs-bad bishop and dominant-knight endgame drills.',
      'Study Capablanca vs. Tartakower in Classics to see king activity in action.',
    ],
  },
  's4-profilaxis': {
    title: 'Prophylactic Thinking & Maia-3 Prep Radar',
    category: 'Strategy',
    summary:
      'Always ask "what would my opponent play if it were their turn?" and use the Maia-3 Human Radar to pick lines where 1800–2000 players err most.',
    actionLabel: 'Open Dual Stockfish + Maia-3 Lab',
    checklist: [
      'Analyze your main lines comparing Stockfish MultiPV against Maia-3 human move probabilities.',
      'Spot 2 practical lines with high human blunder rates.',
    ],
  },
  's4-libro-pdf': {
    title: 'Deep Study of Classic Chess Books in the PDF Reader',
    category: 'Study',
    summary:
      'Use the integrated PDF reader beside the board to study classics (Silman, Dvoretsky, Yusupov, Grau, Nimzowitsch) with chapter bookmarks and FEN scans.',
    actionLabel: 'Open PDF Book Reader',
    checklist: [
      'Load your favorite chess PDF book and add chapter bookmarks.',
      'Play through diagrams on the synced board and verify lines with Stockfish.',
    ],
  },
  's4-torneo-local': {
    title: 'Swiss / Round-Robin Tournament Simulation (Classical)',
    category: 'Competition',
    summary:
      'Build mental stamina and clock discipline by playing a complete local tournament against bots of varied styles and rising Elo.',
    actionLabel: 'Create Local Tournament',
    checklist: [
      'Complete a 4-round tournament at 15+10 or 30+0 time control.',
      'Review every tournament game and log every recurring inaccuracy.',
    ],
  },
};

const DIAGNOSTIC_EN: Readonly<Record<string, DiagnosticEnCopy>> = {
  'diag-1': {
    title: 'Back-Rank Mate in 1',
    prompt: 'White to move. Find the immediate checkmate on the eighth rank.',
    explanation:
      'Rd8# is checkmate because Black’s own pawns on f7, g7, and h7 seal the king’s escape squares.',
    category: 'Checkmate',
  },
  'diag-2': {
    title: 'Capturing an Undefended Piece',
    prompt: 'White to move. Your opponent left a piece hanging with zero defenders. Capture it.',
    explanation:
      'Nxe5 cleanly wins an undefended knight. Before calculating deep lines, always scan for unprotected enemy pieces.',
    category: 'Tactics',
  },
  'diag-3': {
    title: 'Knight Double Attack (Fork)',
    prompt: 'White to move. Attack Black’s King and Queen at the same time.',
    explanation: 'Nxd6+ captures the queen directly with check—always evaluate forcing captures first.',
    category: 'Tactics',
  },
  'diag-4': {
    title: 'Royal Knight Fork',
    prompt: 'White to move. Find the knight fork attacking both King and Rook.',
    explanation: 'Nc7+ checks the king on e8 while attacking the rook on a8 at the same time.',
    category: 'Tactics',
  },
  'diag-5': {
    title: 'Absolute Pin',
    prompt: 'White to move. Pin the Black Queen to its King to win it.',
    explanation:
      'Re1! puts an absolute pin on the queen against the king on e8, winning the queen for the rook.',
    category: 'Tactics',
  },
  'diag-6': {
    title: 'Back-Rank Finish',
    prompt: 'White to move. Deliver the forcing finish against the weak back rank.',
    explanation: 'Qe8# or Rd8# immediately exploits the back-rank weakness.',
    category: 'Checkmate',
  },
  'diag-7': {
    title: 'Pawn Endgame Opposition',
    prompt: 'White to move. Outflank the Black King and secure the key squares to promote.',
    explanation:
      'Kd6 or Kf6 outflanks the Black king (avoid premature e7?, which allows a draw), guaranteeing promotion.',
    category: 'Endgames',
  },
  'diag-8': {
    title: 'Diagonal Skewer (X-Ray)',
    prompt: 'White to move. Check the Black King to win the rook on h8 on the next move.',
    explanation:
      'Bb2+ checks the Black king on e5; once the king steps aside, the bishop wins the rook on h8.',
    category: 'Tactics',
  },
  'diag-9': {
    title: 'Removing the Back-Rank Defender',
    prompt: 'White to move. Eliminate or deflect the rook guarding the eighth rank.',
    explanation: 'Rxd8+ eliminates the eighth-rank defender cleanly, winning a full rook with no defense.',
    category: 'Tactics',
  },
  'diag-10': {
    title: 'Lucena Position: First Winning Move',
    prompt: 'White to move. Drive the enemy king away or prepare the rook bridge.',
    explanation:
      'Rd1+ drives the Black king off the d-file first, after which Rc4 builds the classic fourth-rank bridge to block checks.',
    category: 'Endgames',
  },
  'diag-11': {
    title: 'Philidor Defense',
    prompt: 'Black to move. Find the only exact move to guarantee the theoretical draw.',
    explanation:
      'Ra6! (sixth/third-rank defense) keeps the White king out of d6 and f6. Once the pawn advances to e7, the rook drops to a1 for checks from behind.',
    category: 'Endgames',
  },
  'diag-12': {
    title: 'Development & Central Initiative',
    prompt: 'White to move. Choose the principled strategic move to keep the initiative.',
    explanation:
      'In solid structures without a forced tactic, completing development (O-O) or seizing the center (e4) maintains maximum flexibility.',
    category: 'Strategy',
  },
};

const DIAG_CATEGORY_ES: Readonly<Record<string, string>> = {
  mate: 'Mate',
  tactica: 'Táctica',
  finales: 'Finales',
  estrategia: 'Estrategia',
};

function normalizeEloRange(raw: string): string {
  return raw.replace(/\s*[–-]\s*/g, '–').replace(/\bELO\b/g, 'Elo');
}

function localizeStage(st: CurriculumStage): StageEnCopy {
  if (lang() === 'en') {
    const en = STAGE_EN[st.stage];
    if (en) return en;
  }
  return {
    title: st.title,
    eloRange: normalizeEloRange(st.eloRange),
    focus: st.focus,
  };
}

function localizeLesson(lesson: CurriculumLesson): LessonEnCopy {
  if (lang() === 'en') {
    const en = LESSON_EN[lesson.id];
    if (en) return en;
  }
  return {
    title: lesson.title,
    category: lesson.category,
    summary: lesson.summary,
    actionLabel: lesson.actionLabel,
    checklist: lesson.checklist,
  };
}

function localizeDiagnosticQuestion(q: DiagnosticQuestion): DiagnosticEnCopy {
  if (lang() === 'en') {
    const en = DIAGNOSTIC_EN[q.id];
    if (en) return en;
  }
  return {
    title: q.title,
    prompt: q.prompt,
    explanation: q.explanation,
    category: DIAG_CATEGORY_ES[q.category] ?? q.category,
  };
}

function localizeDiagnosticDetail(d: { id: string; title: string; explanation: string }) {
  if (lang() === 'en') {
    const en = DIAGNOSTIC_EN[d.id];
    if (en) {
      return { title: en.title, explanation: en.explanation };
    }
  }
  return { title: d.title, explanation: d.explanation };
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
      const loc = localizeStage(st);
      const stageLessons = props.allLessons.filter((l) => l.stage === st.stage);
      const doneCount = stageLessons.filter((l) => l.completed).length;
      return {
        id: String(st.stage) as '1' | '2' | '3' | '4',
        label: `${tr('Stage', 'Etapa')} ${st.stage}`,
        desc: `${loc.eloRange} · ${doneCount}/${stageLessons.length}`,
      };
    });
  });

  const activeStageMeta = createMemo(() => {
    const st = props.curriculum?.stages.find((s) => s.stage === props.selectedStage);
    return st ? { stage: st.stage, ...localizeStage(st) } : null;
  });

  const visibleLessons = createMemo(() => props.allLessons.filter((l) => l.stage === props.selectedStage));

  const stageCompletion = createMemo(() => {
    const list = visibleLessons();
    const done = list.filter((l) => l.completed).length;
    return { done, total: list.length };
  });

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
                  <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-1">
                    <div class="flex flex-wrap items-center gap-2 min-w-0">
                      <span class="label-medium on-surface-text">{st().title}</span>
                      <DuBadge
                        tone={
                          stageCompletion().total > 0 && stageCompletion().done === stageCompletion().total
                            ? 'success'
                            : 'neutral'
                        }
                        size="xs"
                        mono
                      >
                        {stageCompletion().done}/{stageCompletion().total}
                      </DuBadge>
                    </div>
                    <span class="body-small outline-text">{st().focus}</span>
                  </div>
                )}
              </Show>

              <div
                class="content-box surface-container-low"
                style={{ padding: 0, gap: 0, overflow: 'hidden' }}
              >
                <For each={visibleLessons()}>
                  {(lesson) => {
                    const loc = () => localizeLesson(lesson);
                    return (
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
                              aria-label={`${tr('Toggle lesson completed', 'Marcar lección completada')}: ${loc().title}`}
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
                              <div class="flex flex-wrap items-center gap-1.5">
                                <h4 class="label-large on-surface-text" style={{ margin: 0 }}>
                                  {loc().title}
                                </h4>
                                <Show when={loc().category}>
                                  <DuTag tone="neutral" size="xs">
                                    {loc().category}
                                  </DuTag>
                                </Show>
                                <Show when={lesson.estimatedMinutes > 0}>
                                  <DuTag tone="neutral" size="xs" mono>
                                    {lesson.estimatedMinutes}m
                                  </DuTag>
                                </Show>
                              </div>
                              <p class="body-small outline-text" style={{ margin: 0 }}>
                                {loc().summary}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => props.onOpenModule(lesson.actionModule)}
                            aria-label={`${tr('Open', 'Abrir')}: ${loc().actionLabel}`}
                            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal shrink-0"
                          >
                            <Compass class="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{tr('Open', 'Abrir')}</span>
                          </button>
                        </div>

                        <Show when={loc().checklist.length > 0}>
                          <DuPrettyDetails
                            summary={tr('Practice checklist', 'Puntos clave')}
                            icon={() => <ListChecks class="h-3.5 w-3.5 opacity-70" aria-hidden="true" />}
                            badge={loc().checklist.length}
                            class="ml-8"
                          >
                            <ul class="m-0 list-disc space-y-1 pl-4 text-[12px] text-[var(--text-secondary)]">
                              <For each={loc().checklist}>{(point) => <li>{point}</li>}</For>
                            </ul>
                          </DuPrettyDetails>
                        </Show>
                      </div>
                    );
                  }}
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
  submitting?: boolean;
  questions: readonly DiagnosticQuestion[];
  index: number;
  feedback?: DiagnosticFeedback | null;
  answers?: readonly DiagnosticAnswerSummary[];
  result: DiagnosticResult | null;
  onStart: () => void;
  onMove: (from: string, to: string, promotion?: string) => void;
  onBack: () => void;
}

export function LevelCheckView(props: LevelCheckViewProps) {
  let boardShellRef: HTMLDivElement | undefined;
  let feedbackBannerRef: HTMLDivElement | undefined;

  createEffect(() => {
    const fb = props.feedback;
    if (!fb) return;
    if (fb.status === 'correct') {
      triggerSpringPop(feedbackBannerRef);
    } else {
      triggerErrorShake(boardShellRef);
      triggerErrorShake(feedbackBannerRef);
    }
  });

  const answeredList = () => props.answers ?? [];
  const correctSoFar = () => answeredList().filter((a) => a.correct).length;
  const notationStyle = () => ((profile()?.notation ?? lang()) === 'es' ? 'es' : 'en');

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
                  const loc = () => localizeDiagnosticQuestion(q());
                  const side = () => (q().fen.split(' ')[1] === 'b' ? 'black' : 'white');
                  const activeFeedback = () => {
                    const fb = props.feedback;
                    return fb && fb.questionId === q().id ? fb : null;
                  };
                  const boardFen = () => activeFeedback()?.fenAfter ?? q().fen;
                  const boardLastMove = () => activeFeedback()?.lastMove ?? null;
                  const total = () => Math.max(1, props.questions.length);
                  const stepProgress = () => {
                    const completed = props.index + (activeFeedback() ? 1 : 0);
                    return Math.min(100, Math.round((Math.max(0.5, completed) / total()) * 100));
                  };
                  const progressBarColor = () => {
                    const fb = activeFeedback();
                    if (fb?.status === 'correct') return 'var(--md-sys-color-success)';
                    if (fb?.status === 'wrong') return 'var(--md-sys-color-error)';
                    return 'var(--md-sys-color-primary)';
                  };

                  return (
                    <div class="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
                      <div class="flex justify-center lg:col-span-6">
                        <div ref={boardShellRef} class="flex w-full justify-center">
                          <ChessboardSolid
                            fen={boardFen()}
                            orientation={side()}
                            lastMove={boardLastMove()}
                            movableColor={activeFeedback() || props.submitting ? undefined : side()}
                            onMove={(f, t, p) => {
                              if (activeFeedback() || props.submitting) return;
                              const check = new Chess(q().fen);
                              if (check.move({ from: f, to: t, promotion: p ?? 'q' })) {
                                props.onMove(f, t, p);
                              }
                            }}
                            maxWidth={480}
                          />
                        </div>
                      </div>
                      <div class="space-y-4 lg:col-span-6">
                        <div class="flex flex-wrap items-center justify-between gap-2 body-small outline-text tabular-nums">
                          <span class="inline-flex items-center gap-1.5">
                            <span>
                              {tr('Position', 'Posición')} <DuRollingNumber value={props.index + 1} /> /{' '}
                              {props.questions.length}
                            </span>
                            <Show when={answeredList().length > 0}>
                              <span class="opacity-35" aria-hidden="true">
                                ·
                              </span>
                              <span class="text-[var(--text-secondary)]">
                                {tr('Solved', 'Aciertos')}:{' '}
                                <strong class="font-semibold text-[var(--text-primary)]">
                                  {correctSoFar()}/{answeredList().length}
                                </strong>
                              </span>
                            </Show>
                          </span>
                          <div class="flex items-center gap-1.5">
                            <DuTag tone="neutral" size="xs">
                              {loc().category}
                            </DuTag>
                            <DuBadge tone="primary" size="xs" mono>
                              ~{q().difficultyElo} Elo
                            </DuBadge>
                          </div>
                        </div>

                        <h3 class="title-large on-surface-text" style={{ margin: 0 }}>
                          <DuSlotText text={loc().title} />
                        </h3>
                        <p class="body-medium on-surface-variant-text" style={{ margin: 0 }}>
                          {loc().prompt}
                        </p>

                        <div class="space-y-1.5">
                          <div
                            class="du-linear-progress"
                            role="progressbar"
                            aria-valuenow={props.index + (activeFeedback() ? 1 : 0)}
                            aria-valuemin={0}
                            aria-valuemax={props.questions.length}
                            aria-label={tr('Level check progress', 'Progreso de evaluación')}
                          >
                            <div
                              class="du-linear-progress__bar"
                              style={{
                                'inline-size': `${stepProgress()}%`,
                                background: progressBarColor(),
                              }}
                            />
                          </div>
                          <div class="flex items-center justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
                            <span>
                              {side() === 'black'
                                ? tr('Black to move', 'Turno de negras')
                                : tr('White to move', 'Turno de blancas')}
                            </span>
                            <span>{stepProgress()}%</span>
                          </div>
                        </div>

                        <div
                          ref={feedbackBannerRef}
                          aria-live="polite"
                          class="min-h-[38px] flex items-center"
                        >
                          <Show
                            when={activeFeedback()}
                            fallback={
                              <p class="body-small outline-text" style={{ margin: 0 }}>
                                {props.submitting
                                  ? tr('Calculating your calibrated rating…', 'Calculando tu nivel estimado…')
                                  : tr(
                                      'Play the best move directly on the board. Untimed.',
                                      'Mueve la pieza directamente sobre el tablero. Sin reloj.'
                                    )}
                              </p>
                            }
                          >
                            {(fb) => (
                              <div
                                class="flex w-full items-center justify-between gap-2.5 rounded-[10px] px-3 py-2 text-[12.5px]"
                                style={{
                                  background:
                                    fb().status === 'correct'
                                      ? 'color-mix(in oklab, var(--md-sys-color-success) 12%, var(--md-sys-color-background))'
                                      : 'color-mix(in oklab, var(--md-sys-color-error) 12%, var(--md-sys-color-background))',
                                  border:
                                    fb().status === 'correct'
                                      ? '1px solid color-mix(in oklab, var(--md-sys-color-success) 28%, transparent)'
                                      : '1px solid color-mix(in oklab, var(--md-sys-color-error) 28%, transparent)',
                                }}
                              >
                                <span class="inline-flex items-center gap-2 min-w-0">
                                  <Show
                                    when={fb().status === 'correct'}
                                    fallback={
                                      <XCircle
                                        class="h-4 w-4 shrink-0"
                                        style={{ color: 'var(--md-sys-color-error)' }}
                                        aria-hidden="true"
                                      />
                                    }
                                  >
                                    <CheckCircle2
                                      class="h-4 w-4 shrink-0"
                                      style={{ color: 'var(--md-sys-color-success)' }}
                                      aria-hidden="true"
                                    />
                                  </Show>
                                  <span class="font-medium text-[var(--text-primary)] truncate">
                                    {fb().status === 'correct'
                                      ? tr('Exact move', 'Jugada exacta')
                                      : tr('Move recorded', 'Jugada registrada')}
                                  </span>
                                  <DuTag
                                    tone={fb().status === 'correct' ? 'success' : 'danger'}
                                    size="xs"
                                    mono
                                  >
                                    {formatSan(fb().moveSan, notationStyle())}
                                  </DuTag>
                                </span>
                                <span class="text-[11.5px] text-[var(--text-muted)] shrink-0">
                                  {props.index + 1 < props.questions.length
                                    ? tr('Next…', 'Siguiente…')
                                    : tr('Scoring…', 'Evaluando…')}
                                </span>
                              </div>
                            )}
                          </Show>
                        </div>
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
              const stageNum = () => res().assignedStage ?? res().stage;
              return (
                <div class="space-y-4">
                  <div class="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div class="flex flex-wrap items-center gap-2">
                        <h3 class="title-large on-surface-text tabular-nums" style={{ margin: 0 }}>
                          {tr('Estimated level:', 'Nivel estimado:')}{' '}
                          <DuRollingNumber value={res().estimatedElo} suffix=" Elo" />
                        </h3>
                        <Show when={stageNum()}>
                          {(st) => (
                            <DuBadge tone="primary" size="xs">
                              {tr(`Stage ${st()}`, `Etapa ${st()}`)}
                            </DuBadge>
                          )}
                        </Show>
                      </div>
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
                      {(d) => {
                        const loc = () => localizeDiagnosticDetail(d);
                        return (
                          <div class="dc-row-card space-y-1">
                            <div class="flex items-center justify-between gap-2">
                              <span class="label-medium on-surface-text">{loc().title}</span>
                              <DuBadge tone={d.correct ? 'success' : 'danger'} size="xs" mono>
                                {d.correct ? tr('Correct', 'Correcto') : tr('Review', 'Reforzar')} ·{' '}
                                {d.difficultyElo}
                              </DuBadge>
                            </div>
                            <p class="body-small outline-text" style={{ margin: 0 }}>
                              {loc().explanation}
                            </p>
                          </div>
                        );
                      }}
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

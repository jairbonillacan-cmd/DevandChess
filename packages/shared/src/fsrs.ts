import { type Card, createEmptyCard, type FSRS, fsrs, type Grade, Rating, type State } from 'ts-fsrs';
import type { FsrsCardRecord, FsrsGrade } from './types.js';

const MS_PER_DAY = 86_400_000;

const RATING_MAP: Record<FsrsGrade, Grade> = {
  1: Rating.Again,
  2: Rating.Hard,
  3: Rating.Good,
  4: Rating.Easy,
};

let cachedScheduler: FSRS | null = null;

function getScheduler(): FSRS {
  if (!cachedScheduler) {
    cachedScheduler = fsrs({
      request_retention: 0.9,
      maximum_interval: 365,
      enable_fuzz: true,
    });
  }
  return cachedScheduler;
}

function normalizeNow(now: Date): Date {
  return now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
}

function parseOptionalDate(value: string | null | undefined): Date | undefined {
  if (typeof value !== 'string' || value.length === 0) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

function normalizeGrade(grade: FsrsGrade): FsrsGrade {
  if (!Number.isFinite(grade)) return 3;
  if (grade <= 1) return 1;
  if (grade >= 4) return 4;
  return Math.round(grade) as FsrsGrade;
}

export function createInitialFsrsState(
  now = new Date()
): Pick<
  FsrsCardRecord,
  | 'due'
  | 'stability'
  | 'difficulty'
  | 'elapsedDays'
  | 'scheduledDays'
  | 'reps'
  | 'lapses'
  | 'state'
  | 'lastReview'
> {
  const safeNow = normalizeNow(now);
  const card = createEmptyCard(safeNow);
  return {
    due: card.due.toISOString(),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsedDays: 0,
    scheduledDays: card.scheduled_days,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    lastReview: card.last_review ? card.last_review.toISOString() : null,
  };
}

export function reviewFsrsCard(
  record: Pick<
    FsrsCardRecord,
    | 'due'
    | 'stability'
    | 'difficulty'
    | 'elapsedDays'
    | 'scheduledDays'
    | 'reps'
    | 'lapses'
    | 'state'
    | 'lastReview'
  >,
  grade: FsrsGrade,
  now = new Date()
) {
  const safeNow = normalizeNow(now);
  const dueDate = parseOptionalDate(record.due) ?? safeNow;
  const rawLastReview = parseOptionalDate(record.lastReview);
  // Guard against clock skew (review timestamp earlier than previous lastReview)
  const effectiveLastReview =
    rawLastReview && rawLastReview.getTime() > safeNow.getTime() ? safeNow : rawLastReview;

  const safeStability = Number.isFinite(record.stability) && record.stability >= 0 ? record.stability : 0;
  const safeDifficulty = Number.isFinite(record.difficulty) && record.difficulty >= 0 ? record.difficulty : 0;
  const safeScheduledDays =
    Number.isFinite(record.scheduledDays) && record.scheduledDays >= 0 ? record.scheduledDays : 0;
  const safeReps = Number.isFinite(record.reps) && record.reps >= 0 ? Math.floor(record.reps) : 0;
  const safeLapses = Number.isFinite(record.lapses) && record.lapses >= 0 ? Math.floor(record.lapses) : 0;

  let safeState: State;
  if (record.state === 0 || record.state === 1 || record.state === 2 || record.state === 3) {
    safeState = record.state as State;
  } else {
    safeState = safeStability > 0 && safeDifficulty > 0 ? (2 as State) : (0 as State);
  }
  // A non-New card with zero/corrupt memory state would divide by zero in FSRS forgetting curve
  if (safeState !== 0 && (safeStability <= 0 || safeDifficulty <= 0)) {
    safeState = 0 as State;
  }

  const card: Card = {
    due: dueDate,
    stability: safeState === 0 ? 0 : safeStability,
    difficulty: safeState === 0 ? 0 : safeDifficulty,
    scheduled_days: safeScheduledDays,
    learning_steps: 0,
    reps: safeReps,
    lapses: safeLapses,
    state: safeState,
    last_review: effectiveLastReview,
  };

  const result = getScheduler().next(card, safeNow, RATING_MAP[normalizeGrade(grade)]);
  const updated = result.card;
  const elapsedDays = rawLastReview
    ? Math.max(0, Math.round((safeNow.getTime() - rawLastReview.getTime()) / MS_PER_DAY))
    : 0;

  return {
    due: updated.due.toISOString(),
    stability: updated.stability,
    difficulty: updated.difficulty,
    elapsedDays,
    scheduledDays: updated.scheduled_days,
    reps: updated.reps,
    lapses: updated.lapses,
    state: updated.state,
    lastReview: updated.last_review ? updated.last_review.toISOString() : safeNow.toISOString(),
  };
}

export function describeIntervalEs(scheduledDays: number): string {
  if (!Number.isFinite(scheduledDays) || scheduledDays <= 0) return 'Hoy (en minutos)';
  const days = Math.round(scheduledDays);
  if (days <= 0) return 'Hoy (en minutos)';
  if (days === 1) return '1 día';
  if (days < 30) return `${days} días`;
  const months = Math.round(days / 30);
  if (months === 1) return '1 mes';
  if (months < 12) return `${months} meses`;
  const years = Math.max(1, Math.round(days / 365));
  return years === 1 ? '1 año' : `${years} años`;
}

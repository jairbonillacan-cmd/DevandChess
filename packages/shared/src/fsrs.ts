import { type Card, createEmptyCard, type FSRS, fsrs, type Grade, Rating, type State } from 'ts-fsrs';
import type { FsrsCardRecord, FsrsGrade } from './types.js';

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
  const card = createEmptyCard(now);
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
  const card: Card = {
    due: new Date(record.due),
    stability: record.stability,
    difficulty: record.difficulty,
    scheduled_days: record.scheduledDays,
    learning_steps: 0,
    reps: record.reps,
    lapses: record.lapses,
    state: record.state as State,
    last_review: record.lastReview ? new Date(record.lastReview) : undefined,
  };

  const ratingMap: Record<FsrsGrade, Grade> = {
    1: Rating.Again,
    2: Rating.Hard,
    3: Rating.Good,
    4: Rating.Easy,
  };

  const result = getScheduler().next(card, now, ratingMap[grade]);
  const updated = result.card;
  const elapsedDays = record.lastReview
    ? Math.max(0, Math.round((now.getTime() - new Date(record.lastReview).getTime()) / 86_400_000))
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
    lastReview: updated.last_review ? updated.last_review.toISOString() : now.toISOString(),
  };
}

export function describeIntervalEs(scheduledDays: number): string {
  if (scheduledDays <= 0) return 'Hoy (en minutos)';
  if (scheduledDays === 1) return '1 día';
  if (scheduledDays < 30) return `${scheduledDays} días`;
  const months = Math.round(scheduledDays / 30);
  if (months === 1) return '1 mes';
  if (months < 12) return `${months} meses`;
  return '1 año';
}

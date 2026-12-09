// Spaced repetition engine — wraps ts-fsrs (FSRS-4.5 in v4.5.2) with a
// storage-friendly serialization and a simple, provider-neutral review API.
//
// We do not reimplement the FSRS algorithm (that would defeat the point of
// using ts-fsrs); we wrap it so the rest of the app can treat a "card" as a
// plain object that is due or not, and can be reviewed with a grade.

import {
  FSRS,
  Rating,
  State,
  createEmptyCard,
  type Card,
  type Grade,
} from "ts-fsrs";

const fsrs = new FSRS({});

export type ReviewGrade = "again" | "hard" | "good" | "easy";

const GRADE_MAP: Record<ReviewGrade, Grade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

export const GRADE_ORDER: ReviewGrade[] = ["again", "hard", "good", "easy"];

export function createCard(now: Date = new Date()): Card {
  return createEmptyCard(now);
}

export function reviewCard(card: Card, grade: ReviewGrade, now: Date = new Date()): Card {
  const { card: next } = fsrs.next(card, now, GRADE_MAP[grade]);
  return next;
}

export function isDue(card: Card, now: Date = new Date()): boolean {
  return card.due.getTime() <= now.getTime();
}

/** Interval in days until the card is next due. */
export function daysUntilDue(card: Card, now: Date = new Date()): number {
  return Math.ceil((card.due.getTime() - now.getTime()) / 86_400_000);
}

export function stateName(card: Card): string {
  switch (card.state) {
    case State.New:
      return "New";
    case State.Learning:
      return "Learning";
    case State.Review:
      return "Review";
    case State.Relearning:
      return "Relearning";
    default:
      return "Unknown";
  }
}

// --- serialization -------------------------------------------------------
// ts-fsrs Card contains Date objects (due, last_review). IndexedDB can store
// them, but we serialize to plain numbers for portability (Anki export, sync).
type SerializedCard = {
  due: number;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  reps: number;
  lapses: number;
  state: number;
  last_review: number | null;
  [k: string]: unknown;
};

export function serializeCard(card: Card): unknown {
  const out: SerializedCard = {
    ...(card as unknown as Record<string, unknown>),
    due: card.due instanceof Date ? card.due.getTime() : Number(card.due),
    last_review:
      card.last_review == null
        ? null
        : card.last_review instanceof Date
          ? card.last_review.getTime()
          : Number(card.last_review),
  } as SerializedCard;
  return out;
}

export function deserializeCard(obj: unknown): Card {
  const o = obj as SerializedCard;
  return {
    ...(o as unknown as Record<string, unknown>),
    due: new Date(o.due),
    last_review: o.last_review == null ? null : new Date(o.last_review),
  } as Card;
}

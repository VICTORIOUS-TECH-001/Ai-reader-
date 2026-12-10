// Thin, typed adapter around MIT-licensed ts-fsrs. The app stores the plain
// scheduler card so reviews keep working offline with no server.
import { Rating, State, createEmptyCard, fsrs, type Card, type RecordLogItem } from "ts-fsrs";
import type { Flashcard, VocabularyEntry } from "@/types";

export type ReviewGrade = "again" | "hard" | "good" | "easy";

const scheduler = fsrs({ enable_fuzz: true });

export function newCard(now = new Date()): Card {
  return createEmptyCard(now);
}

export function schedule(card: Card | undefined, grade: ReviewGrade, now = new Date()): Card {
  const current = card ?? newCard(now);
  const result = scheduler.repeat(current, now) as unknown as Record<number, RecordLogItem>;
  return result[gradeToRating(grade)].card;
}

export function dueCards<T extends { card?: unknown; dueAt?: number; nextReviewAt?: number }>(cards: T[], now = Date.now()): T[] {
  return cards.filter((item) => {
    const card = item.card as Card | undefined;
    const due = card?.due?.getTime?.() ?? item.dueAt ?? item.nextReviewAt ?? 0;
    return due <= now;
  });
}

export function cardState(card?: Card): string {
  if (!card) return "New";
  return State[card.state] ?? "New";
}

export function gradeToRating(grade: ReviewGrade): Rating {
  return { again: Rating.Again, hard: Rating.Hard, good: Rating.Good, easy: Rating.Easy }[grade];
}

export function reviewFlashcard(item: Flashcard, grade: ReviewGrade): Flashcard {
  const card = schedule(item.card as Card | undefined, grade);
  return {
    ...item,
    card,
    dueAt: card.due.getTime(),
    state: card.state,
    reps: card.reps,
    lapses: card.lapses,
    updatedAt: Date.now(),
  };
}

export function reviewVocabulary(item: VocabularyEntry, grade: ReviewGrade): VocabularyEntry {
  const card = schedule(item.card as Card | undefined, grade);
  return {
    ...item,
    card,
    nextReviewAt: card.due.getTime(),
    lastReviewedAt: Date.now(),
    state: card.state,
    reps: card.reps,
    lapses: card.lapses,
  };
}

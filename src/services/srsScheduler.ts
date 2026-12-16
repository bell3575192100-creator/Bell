import { db, normalizeWordKey } from '@/db/database';
import type { MasteryStatus, MistakeRecord, WordProgress } from '@/types';

/**
 * Ebbinghaus / simplified SM-2 stage intervals (in days):
 * Stage 1 -> 1d, 2 -> 2d, 3 -> 4d, 4 -> 7d, 5 -> 15d, 6+ -> 30d * easeFactor^(stage-6)
 */
export const STAGE_INTERVAL_DAYS = [1, 2, 4, 7, 15, 30] as const;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export function deriveMasteryStatus(stage: number): MasteryStatus {
  if (stage <= 0) return 'new';
  if (stage === 1) return 'learning';
  if (stage === 2) return 'familiar';
  return 'mastered';
}

export function isWordPracticed(progress: WordProgress | undefined): boolean {
  if (!progress) return false;
  return progress.lastPracticedAt > 0 || progress.stage >= 1 || progress.correctCount > 0;
}

export function isWordMastered(progress: WordProgress | undefined): boolean {
  if (!progress) return false;
  return progress.status === 'mastered' || progress.stage >= 3;
}

export function getEffectiveMasteryStatus(progress: WordProgress | undefined): MasteryStatus {
  if (!progress || !isWordPracticed(progress)) return 'new';
  if (isWordMastered(progress)) return 'mastered';
  if (progress.stage === 2 || progress.status === 'familiar') return 'familiar';
  return 'learning';
}

function intervalDaysForStage(stage: number, easeFactor: number): number {
  if (stage <= 0) return 1;
  if (stage - 1 < STAGE_INTERVAL_DAYS.length) {
    return STAGE_INTERVAL_DAYS[stage - 1];
  }
  const overflow = stage - STAGE_INTERVAL_DAYS.length;
  return Math.min(180, Math.round(30 * Math.pow(easeFactor / 1.8, overflow)));
}

export function computeNextSchedule(
  prev: WordProgress | undefined,
  params: {
    wordKey: string;
    bookId: string;
    isCorrect: boolean;
    isDictation?: boolean;
    usedPeek?: boolean;
    now?: number;
  },
): WordProgress {
  const now = params.now ?? Date.now();
  const baseEase = prev?.easeFactor ?? 2.5;
  const prevStage = prev?.stage ?? 0;
  const prevCorrect = prev?.correctCount ?? 0;

  if (params.isCorrect) {
    let nextStage = prev ? prevStage + 1 : 1;
    // Cleanly spelling a word from memory in dictation mode (without peeking) proves mastery (>= stage 3)
    if (params.isDictation && !params.usedPeek) {
      nextStage = Math.max(nextStage, 3);
    }
    const nextEase = Math.min(3.0, Number((baseEase + 0.08).toFixed(2)));
    const days = intervalDaysForStage(nextStage, nextEase);
    return {
      wordKey: params.wordKey,
      bookId: params.bookId,
      stage: nextStage,
      easeFactor: nextEase,
      nextReviewDate: now + days * DAY_MS,
      lastPracticedAt: now,
      correctCount: prevCorrect + 1,
      status: deriveMasteryStatus(nextStage),
    };
  }

  // Error: regress stage and schedule quick reinforcement in 4 hours
  const regressedStage = prevStage > 2 ? 1 : 0;
  const nextEase = Math.max(1.3, Number((baseEase - 0.2).toFixed(2)));
  return {
    wordKey: params.wordKey,
    bookId: params.bookId,
    stage: regressedStage,
    easeFactor: nextEase,
    nextReviewDate: now + 4 * HOUR_MS,
    lastPracticedAt: now,
    correctCount: prevCorrect,
    status: 'learning',
  };
}

/**
 * Determine whether a word attempt counts as a mistake:
 * either a typing error occurred OR the user peeked at the spelling during dictation.
 */
export function didWordFailAttempt(hadError: boolean, usedPeek?: boolean): boolean {
  return hadError || Boolean(usedPeek);
}

/**
 * Record the completion outcome of a single word/phrase in IndexedDB:
 * - Updates spaced-repetition progress
 * - Adds/updates mistake book on error (including peeked words), or increments streakCorrect & auto-graduates on clean pass
 */
export async function recordWordOutcome(params: {
  word: string;
  bookId: string;
  hadError: boolean;
  wrongInput?: string;
  graduateStreak: number;
  isDictation?: boolean;
  usedPeek?: boolean;
}): Promise<{ graduatedFromMistakes: boolean; progress: WordProgress }> {
  const wordKey = normalizeWordKey(params.word);
  const now = Date.now();
  const effectiveHadError = didWordFailAttempt(params.hadError, params.usedPeek);

  const prevProgress = await db.progress.get(wordKey);
  let nextProgress = computeNextSchedule(prevProgress, {
    wordKey,
    bookId: params.bookId,
    isCorrect: !effectiveHadError,
    isDictation: params.isDictation,
    usedPeek: params.usedPeek,
    now,
  });

  let graduatedFromMistakes = false;

  await db.transaction('rw', db.progress, db.mistakes, async () => {
    const existingMistake = await db.mistakes.get(wordKey);
    if (effectiveHadError) {
      const wrongInputs = existingMistake?.wrongInputs ? [...existingMistake.wrongInputs] : [];
      if (params.wrongInput && params.wrongInput.trim()) {
        const cleanWrong = params.wrongInput.trim();
        if (wrongInputs[wrongInputs.length - 1] !== cleanWrong) {
          wrongInputs.push(cleanWrong);
        }
      }
      const nextMistake: MistakeRecord = {
        wordKey,
        word: params.word,
        bookId: params.bookId,
        errorCount: (existingMistake?.errorCount ?? 0) + 1,
        streakCorrect: 0,
        lastErrorAt: now,
        wrongInputs: wrongInputs.slice(-8),
      };
      await db.mistakes.put(nextMistake);
    } else if (existingMistake) {
      const nextStreak = existingMistake.streakCorrect + 1;
      if (nextStreak >= params.graduateStreak) {
        await db.mistakes.delete(wordKey);
        graduatedFromMistakes = true;
        // Graduating from the Error Book promotes mastery to at least stage 3 (mastered)
        if (nextProgress.stage < 3) {
          const days = intervalDaysForStage(3, nextProgress.easeFactor);
          nextProgress = {
            ...nextProgress,
            stage: 3,
            status: 'mastered',
            nextReviewDate: now + days * DAY_MS,
          };
        }
      } else {
        await db.mistakes.update(wordKey, { streakCorrect: nextStreak });
      }
    }

    await db.progress.put(nextProgress);
  });

  return { graduatedFromMistakes, progress: nextProgress };
}

/**
 * Manually mark a word as mastered (e.g. clicking "已掌握" in Error Book or Wordbook list):
 * removes any mistake record and updates progress to mastered.
 */
export async function markWordAsMastered(word: string, bookId: string): Promise<WordProgress> {
  const wordKey = normalizeWordKey(word);
  const now = Date.now();
  const prev = await db.progress.get(wordKey);
  const nextStage = Math.max(prev?.stage ?? 0, 5);
  const nextEase = Math.max(prev?.easeFactor ?? 2.5, 2.5);
  const nextProgress: WordProgress = {
    wordKey,
    bookId: prev?.bookId || bookId,
    stage: nextStage,
    easeFactor: nextEase,
    nextReviewDate: now + intervalDaysForStage(nextStage, nextEase) * DAY_MS,
    lastPracticedAt: now,
    correctCount: Math.max((prev?.correctCount ?? 0) + 1, 1),
    status: 'mastered',
  };

  await db.transaction('rw', db.progress, db.mistakes, async () => {
    await db.progress.put(nextProgress);
    await db.mistakes.delete(wordKey);
  });

  return nextProgress;
}

/**
 * Undo an accidental typo deleted from the session summary mistake list:
 * deletes the mistake entry and advances progress as a clean pass.
 */
export async function undoMistakeAndAdvanceProgress(
  word: string,
  bookId: string,
  isDictation: boolean,
): Promise<WordProgress> {
  const wordKey = normalizeWordKey(word);
  const now = Date.now();
  const prev = await db.progress.get(wordKey);
  const nextProgress = computeNextSchedule(prev, {
    wordKey,
    bookId: prev?.bookId || bookId,
    isCorrect: true,
    isDictation,
    usedPeek: false,
    now,
  });

  await db.transaction('rw', db.progress, db.mistakes, async () => {
    await db.progress.put(nextProgress);
    await db.mistakes.delete(wordKey);
  });

  return nextProgress;
}

export function isDueForReview(progress: WordProgress, now = Date.now()): boolean {
  return progress.nextReviewDate <= now;
}

export function formatRelativeReviewTime(nextReviewDate: number, now = Date.now()): string {
  const diff = nextReviewDate - now;
  if (diff <= 0) return '已到期';
  const hours = Math.round(diff / HOUR_MS);
  if (hours < 24) return `${Math.max(1, hours)} 小时后`;
  const days = Math.round(diff / DAY_MS);
  return `${days} 天后`;
}

import { db, formatLocalDate, normalizeWordKey } from '@/db/database';
import {
  computeNextFsrsSchedule,
  DAY_MS,
  getProgressRetrievability,
  inferFsrsRating,
  resolveInitialFsrsState,
} from '@/services/fsrsEngine';
import { useAppStore } from '@/stores/useAppStore';
import type { MasteryStatus, MistakeRecord, SchedulerAlgorithm, WordProgress } from '@/types';

/**
 * Ebbinghaus / simplified SM-2 stage intervals (in days):
 * Stage 1 -> 1d, 2 -> 2d, 3 -> 4d, 4 -> 7d, 5 -> 15d, 6+ -> 30d * easeFactor^(stage-6)
 */
export const STAGE_INTERVAL_DAYS = [1, 2, 4, 7, 15, 30] as const;
export const COPY_REVIEW_REQUIRED_COUNT = 3;

const HOUR_MS = 60 * 60 * 1000;

export interface CopyReviewStepResult {
  shouldAdvanceSchedule: boolean;
  reviewCompleted: boolean;
  alreadyNotDue: boolean;
  nextCopyReviewCount: number;
  partialProgress?: WordProgress;
}

/**
 * Evaluate one copy-typing completion against the Review Plan rule:
 * - Unpracticed word: registers into the learning schedule immediately (1st completion).
 * - Currently due review word: requires COPY_REVIEW_REQUIRED_COUNT (3) copy-typing completions
 *   to finish the review and advance nextReviewDate.
 * - Already completed / not due: pure reinforcement without re-inflating SRS intervals.
 */
export function evaluateCopyTypingReviewStep(
  prev: WordProgress | undefined,
  now = Date.now(),
): CopyReviewStepResult {
  if (!prev || !isWordPracticed(prev)) {
    return {
      shouldAdvanceSchedule: true,
      reviewCompleted: false,
      alreadyNotDue: false,
      nextCopyReviewCount: 0,
    };
  }

  if (!isDueForReview(prev, now)) {
    return {
      shouldAdvanceSchedule: false,
      reviewCompleted: false,
      alreadyNotDue: true,
      nextCopyReviewCount: 0,
    };
  }

  const nextCount = (prev.copyReviewCount ?? 0) + 1;
  if (nextCount < COPY_REVIEW_REQUIRED_COUNT) {
    return {
      shouldAdvanceSchedule: false,
      reviewCompleted: false,
      alreadyNotDue: false,
      nextCopyReviewCount: nextCount,
      partialProgress: {
        ...prev,
        lastPracticedAt: now,
        copyReviewCount: nextCount,
      },
    };
  }

  return {
    shouldAdvanceSchedule: true,
    reviewCompleted: true,
    alreadyNotDue: false,
    nextCopyReviewCount: 0,
  };
}

/**
 * Return true if this word has already completed a review today (and is no longer due right now).
 * Supports both explicit `lastReviewedDate` and legacy records reviewed earlier today before
 * `lastReviewedDate` was introduced.
 */
export function isWordReviewedToday(
  progress: WordProgress | undefined,
  now = Date.now(),
): boolean {
  if (!progress || !isWordPracticed(progress)) return false;
  if (isDueForReview(progress, now)) return false;
  const todayKey = formatLocalDate(new Date(now));
  if (progress.lastReviewedDate) {
    return progress.lastReviewedDate === todayKey;
  }
  if (
    progress.lastPracticedAt > 0 &&
    formatLocalDate(new Date(progress.lastPracticedAt)) === todayKey &&
    progress.nextReviewDate - progress.lastPracticedAt >= 12 * HOUR_MS &&
    (progress.correctCount >= 2 || (progress.reps ?? 0) >= 2 || progress.stage >= 2)
  ) {
    return true;
  }
  return false;
}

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

/**
 * Classic Ebbinghaus / simplified SM-2 scheduler (preserved for backwards compatibility & user toggle).
 */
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
 * Copy-typing mode ("跟打巩固") is pure typing practice and never counts as a mistake.
 */
export function didWordFailAttempt(
  hadError: boolean,
  usedPeek?: boolean,
  isCopyTyping?: boolean,
): boolean {
  if (isCopyTyping) return false;
  return hadError || Boolean(usedPeek);
}

/**
 * Build a map of scheduled review counts by day offset from `now` (used for anti-avalanche fuzzing).
 */
async function collectUpcomingDayLoads(now: number, excludeWordKey: string): Promise<Map<number, number>> {
  const loads = new Map<number, number>();
  const all = await db.progress.toArray();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const todayStart = startOfToday.getTime();

  for (const p of all) {
    if (p.wordKey === excludeWordKey) continue;
    if (p.nextReviewDate <= todayStart) continue;
    const offset = Math.floor((p.nextReviewDate - todayStart) / DAY_MS);
    if (offset >= 1 && offset <= 370) {
      loads.set(offset, (loads.get(offset) ?? 0) + 1);
    }
  }
  return loads;
}

/**
 * Record the completion outcome of a single word/phrase in IndexedDB:
 * - Updates spaced-repetition progress (FSRS-4.5 with anti-avalanche fuzzing, or classic Ebbinghaus)
 * - Adds/updates mistake book on error (including peeked words), or increments streakCorrect & auto-graduates on clean pass
 */
export async function recordWordOutcome(params: {
  word: string;
  bookId: string;
  hadError: boolean;
  wrongInput?: string;
  graduateStreak: number;
  isDictation?: boolean;
  isCloze?: boolean;
  isQuiz?: boolean;
  isCopyTyping?: boolean;
  isReviewSession?: boolean;
  skipMistakeBook?: boolean;
  usedPeek?: boolean;
  latencyMs?: number;
  algorithm?: SchedulerAlgorithm;
  targetRetention?: number;
  enableReviewFuzz?: boolean;
}): Promise<{
  graduatedFromMistakes: boolean;
  progress: WordProgress;
  copyReviewCount: number;
  reviewCompleted: boolean;
}> {
  const wordKey = normalizeWordKey(params.word);
  const now = Date.now();
  const todayKey = formatLocalDate(new Date(now));
  const isCopyTyping = Boolean(params.isCopyTyping);
  const skipMistakeBook = params.skipMistakeBook ?? isCopyTyping;
  const effectiveHadError = didWordFailAttempt(params.hadError, params.usedPeek, isCopyTyping);

  const storeState = useAppStore.getState();
  const algorithm = params.algorithm ?? storeState.schedulerAlgorithm ?? 'fsrs';
  const targetRetention = params.targetRetention ?? storeState.fsrsTargetRetention ?? 0.9;
  const enableReviewFuzz = params.enableReviewFuzz ?? storeState.enableReviewFuzz ?? true;

  const prevProgress = await db.progress.get(wordKey);
  const wasDueForReview = Boolean(prevProgress && isDueForReview(prevProgress, now));
  const wasAlreadyReviewedToday = isWordReviewedToday(prevProgress, now);

  let nextProgress: WordProgress;
  let copyReviewCount = 0;
  let reviewCompleted = false;

  if (isCopyTyping) {
    const step = evaluateCopyTypingReviewStep(prevProgress, now);
    copyReviewCount = step.reviewCompleted
      ? COPY_REVIEW_REQUIRED_COUNT
      : step.nextCopyReviewCount;
    reviewCompleted = step.reviewCompleted;

    if (step.partialProgress) {
      nextProgress = step.partialProgress;
    } else if (step.alreadyNotDue && prevProgress) {
      // Already reviewed / not due: keep existing schedule intact, just touch lastPracticedAt
      nextProgress = {
        ...prevProgress,
        lastPracticedAt: now,
        copyReviewCount: 0,
      };
    } else {
      // Either newly learned word OR due word just completed 3/3 copy-typing review
      if (algorithm === 'fsrs') {
        const rating = inferFsrsRating({
          hadError: false,
          usedPeek: false,
          isDictation: false,
          isCloze: false,
          isQuiz: false,
          latencyMs: params.latencyMs,
          prevAvgLatencyMs: prevProgress?.avgLatencyMs,
        });
        const dayLoads =
          enableReviewFuzz && rating !== 1 ? await collectUpcomingDayLoads(now, wordKey) : undefined;
        nextProgress = computeNextFsrsSchedule(prevProgress, {
          wordKey,
          bookId: params.bookId,
          rating,
          isDictation: false,
          isCloze: false,
          usedPeek: false,
          latencyMs: params.latencyMs,
          targetRetention,
          enableReviewFuzz,
          dayLoads,
          now,
        });
      } else {
        nextProgress = computeNextSchedule(prevProgress, {
          wordKey,
          bookId: params.bookId,
          isCorrect: true,
          isDictation: false,
          usedPeek: false,
          now,
        });
      }
      nextProgress = {
        ...nextProgress,
        copyReviewCount: 0,
        lastReviewedDate: step.reviewCompleted ? todayKey : prevProgress?.lastReviewedDate,
      };
    }
  } else if (!effectiveHadError && wasAlreadyReviewedToday && prevProgress) {
    // Re-practicing an already-completed word today (e.g. re-running dictation in Review Plan):
    // preserve today's scheduled nextReviewDate so repeated same-day practice doesn't over-inflate intervals
    nextProgress = {
      ...prevProgress,
      lastPracticedAt: now,
      correctCount: prevProgress.correctCount + 1,
      copyReviewCount: 0,
      lastReviewedDate: todayKey,
    };
  } else {
    if (algorithm === 'fsrs') {
      const rating = inferFsrsRating({
        hadError: effectiveHadError,
        usedPeek: params.usedPeek,
        isDictation: params.isDictation,
        isCloze: params.isCloze,
        isQuiz: params.isQuiz,
        latencyMs: params.latencyMs,
        prevAvgLatencyMs: prevProgress?.avgLatencyMs,
      });
      const dayLoads =
        enableReviewFuzz && rating !== 1 ? await collectUpcomingDayLoads(now, wordKey) : undefined;
      nextProgress = computeNextFsrsSchedule(prevProgress, {
        wordKey,
        bookId: params.bookId,
        rating,
        isDictation: params.isDictation,
        isCloze: params.isCloze,
        usedPeek: params.usedPeek,
        latencyMs: params.latencyMs,
        targetRetention,
        enableReviewFuzz,
        dayLoads,
        now,
      });
    } else {
      nextProgress = computeNextSchedule(prevProgress, {
        wordKey,
        bookId: params.bookId,
        isCorrect: !effectiveHadError,
        isDictation: params.isDictation || params.isCloze,
        usedPeek: params.usedPeek,
        now,
      });
    }

    const completedDueReview = !effectiveHadError && (wasDueForReview || Boolean(params.isReviewSession));
    reviewCompleted = completedDueReview;
    nextProgress = {
      ...nextProgress,
      copyReviewCount: 0,
      lastReviewedDate: completedDueReview
        ? todayKey
        : effectiveHadError
          ? prevProgress?.lastReviewedDate === todayKey
            ? undefined
            : prevProgress?.lastReviewedDate
          : prevProgress?.lastReviewedDate,
    };
  }

  let graduatedFromMistakes = false;

  await db.transaction('rw', db.progress, db.mistakes, async () => {
    if (!skipMistakeBook) {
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
              stability: Math.max(nextProgress.stability ?? 0, 6.5),
              nextReviewDate: now + days * DAY_MS,
            };
          }
        } else {
          await db.mistakes.update(wordKey, { streakCorrect: nextStreak });
        }
      }
    }

    await db.progress.put(nextProgress);
  });

  return { graduatedFromMistakes, progress: nextProgress, copyReviewCount, reviewCompleted };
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
  const prevFsrs = prev ? resolveInitialFsrsState(prev) : null;
  const nextProgress: WordProgress = {
    wordKey,
    bookId: prev?.bookId || bookId,
    stage: nextStage,
    easeFactor: nextEase,
    nextReviewDate: now + intervalDaysForStage(nextStage, nextEase) * DAY_MS,
    lastPracticedAt: now,
    correctCount: Math.max((prev?.correctCount ?? 0) + 1, 1),
    status: 'mastered',
    stability: Math.max(prevFsrs?.stability ?? 0, 15),
    difficulty: Math.min(prevFsrs?.difficulty ?? 4.5, 4.5),
    reps: Math.max((prevFsrs?.reps ?? 0) + 1, 1),
    lapses: prevFsrs?.lapses ?? 0,
    lastRating: 4,
    avgLatencyMs: prev?.avgLatencyMs,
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
  const storeState = useAppStore.getState();
  const nextProgress =
    storeState.schedulerAlgorithm === 'fsrs'
      ? computeNextFsrsSchedule(prev, {
          wordKey,
          bookId: prev?.bookId || bookId,
          rating: 3,
          isDictation,
          usedPeek: false,
          targetRetention: storeState.fsrsTargetRetention,
          enableReviewFuzz: false,
          now,
        })
      : computeNextSchedule(prev, {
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

/**
 * Sort due items by forgetting risk (lowest retrievability first) under FSRS,
 * or earliest overdue timestamp under classic Ebbinghaus.
 */
export function sortDueItemsByPriority<T extends { progress: WordProgress }>(
  items: T[],
  algorithm: SchedulerAlgorithm = 'fsrs',
  now = Date.now(),
): T[] {
  return [...items].sort((a, b) => {
    if (algorithm === 'fsrs') {
      const ra = getProgressRetrievability(a.progress, now);
      const rb = getProgressRetrievability(b.progress, now);
      if (Math.abs(ra - rb) > 0.002) return ra - rb;
    }
    return a.progress.nextReviewDate - b.progress.nextReviewDate;
  });
}

export function formatRelativeReviewTime(nextReviewDate: number, now = Date.now()): string {
  const diff = nextReviewDate - now;
  if (diff <= 0) return '已到期';
  const hours = Math.round(diff / HOUR_MS);
  if (hours < 24) return `${Math.max(1, hours)} 小时后`;
  const days = Math.round(diff / DAY_MS);
  return `${days} 天后`;
}

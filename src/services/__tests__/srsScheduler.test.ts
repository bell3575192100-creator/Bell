import { describe, expect, it } from 'vitest';
import {
  computeNextSchedule,
  COPY_REVIEW_REQUIRED_COUNT,
  didWordFailAttempt,
  evaluateCopyTypingReviewStep,
  getEffectiveMasteryStatus,
  isDueForReview,
  isWordMastered,
  isWordPracticed,
  isWordReviewedToday,
  STAGE_INTERVAL_DAYS,
} from '@/services/srsScheduler';
import { formatLocalDate } from '@/db/database';

describe('srsScheduler', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const HOUR = 60 * 60 * 1000;
  const now = 1_700_000_000_000;

  it('advances stage and reaches mastered at stage 3+ on normal clean passes', () => {
    let cur = computeNextSchedule(undefined, {
      wordKey: 'resilience',
      bookId: 'b1',
      isCorrect: true,
      now,
    });
    expect(cur.stage).toBe(1);
    expect(cur.nextReviewDate).toBe(now + STAGE_INTERVAL_DAYS[0] * DAY);
    expect(cur.status).toBe('learning');
    expect(isWordPracticed(cur)).toBe(true);
    expect(isWordMastered(cur)).toBe(false);

    cur = computeNextSchedule(cur, { wordKey: 'resilience', bookId: 'b1', isCorrect: true, now });
    expect(cur.stage).toBe(2);
    expect(cur.status).toBe('familiar');

    cur = computeNextSchedule(cur, { wordKey: 'resilience', bookId: 'b1', isCorrect: true, now });
    expect(cur.stage).toBe(3);
    expect(cur.status).toBe('mastered');
    expect(isWordMastered(cur)).toBe(true);
    expect(getEffectiveMasteryStatus(cur)).toBe('mastered');
  });

  it('immediately marks clean unpeeked dictation passes as mastered (stage >= 3)', () => {
    const cleanDictation = computeNextSchedule(undefined, {
      wordKey: 'assignment',
      bookId: 'b1',
      isCorrect: true,
      isDictation: true,
      usedPeek: false,
      now,
    });
    expect(cleanDictation.stage).toBe(3);
    expect(cleanDictation.status).toBe('mastered');
    expect(isWordMastered(cleanDictation)).toBe(true);

    const peekedDictation = computeNextSchedule(undefined, {
      wordKey: 'thesis',
      bookId: 'b1',
      isCorrect: true,
      isDictation: true,
      usedPeek: true,
      now,
    });
    expect(peekedDictation.stage).toBe(1);
    expect(peekedDictation.status).toBe('learning');
  });

  it('regresses stage on error while still counting the word as practiced', () => {
    const existing = computeNextSchedule(undefined, {
      wordKey: 'look forward to',
      bookId: 'b1',
      isCorrect: true,
      now,
    });
    const afterErr = computeNextSchedule(existing, {
      wordKey: 'look forward to',
      bookId: 'b1',
      isCorrect: false,
      now,
    });
    expect(afterErr.stage).toBe(0);
    expect(isWordPracticed(afterErr)).toBe(true);
    expect(isWordMastered(afterErr)).toBe(false);
    expect(afterErr.nextReviewDate).toBe(now + 4 * HOUR);
    expect(afterErr.easeFactor).toBeLessThan(existing.easeFactor);
    expect(isDueForReview(afterErr, now + 5 * HOUR)).toBe(true);
    expect(isDueForReview(afterErr, now + 2 * HOUR)).toBe(false);
  });

  it('counts peeked words as failed attempts even without keystroke errors', () => {
    expect(didWordFailAttempt(false, false)).toBe(false);
    expect(didWordFailAttempt(true, false)).toBe(true);
    expect(didWordFailAttempt(false, true)).toBe(true);
    expect(didWordFailAttempt(true, true)).toBe(true);
  });

  it('never counts copy-typing mode (跟打巩固) as a failed attempt', () => {
    expect(didWordFailAttempt(true, false, true)).toBe(false);
    expect(didWordFailAttempt(false, true, true)).toBe(false);
    expect(didWordFailAttempt(true, true, true)).toBe(false);
  });

  it('requires 3 copy-typing completions to finish a due review while keeping already-completed words stable', () => {
    expect(COPY_REVIEW_REQUIRED_COUNT).toBe(3);

    // Unpracticed word: 1st copy-typing registers it into learning schedule
    const firstLearn = evaluateCopyTypingReviewStep(undefined, now);
    expect(firstLearn.shouldAdvanceSchedule).toBe(true);
    expect(firstLearn.reviewCompleted).toBe(false);

    // Due review word: needs 3 completions (1/3 -> 2/3 -> 3/3 completed)
    const dueWord = computeNextSchedule(undefined, {
      wordKey: 'resilience',
      bookId: 'b1',
      isCorrect: true,
      now: now - 2 * DAY,
    });
    expect(isDueForReview(dueWord, now)).toBe(true);

    const step1 = evaluateCopyTypingReviewStep(dueWord, now);
    expect(step1.shouldAdvanceSchedule).toBe(false);
    expect(step1.reviewCompleted).toBe(false);
    expect(step1.nextCopyReviewCount).toBe(1);
    expect(step1.partialProgress?.nextReviewDate).toBe(dueWord.nextReviewDate);
    expect(step1.partialProgress?.copyReviewCount).toBe(1);

    const step2 = evaluateCopyTypingReviewStep(step1.partialProgress, now);
    expect(step2.shouldAdvanceSchedule).toBe(false);
    expect(step2.reviewCompleted).toBe(false);
    expect(step2.nextCopyReviewCount).toBe(2);
    expect(step2.partialProgress?.copyReviewCount).toBe(2);

    const step3 = evaluateCopyTypingReviewStep(step2.partialProgress, now);
    expect(step3.shouldAdvanceSchedule).toBe(true);
    expect(step3.reviewCompleted).toBe(true);
    expect(step3.nextCopyReviewCount).toBe(0);

    // Completed review word today: not due, recognized as reviewed today, re-typing doesn't re-inflate SRS
    const completedToday = {
      ...computeNextSchedule(dueWord, { wordKey: 'resilience', bookId: 'b1', isCorrect: true, now }),
      copyReviewCount: 0,
      lastReviewedDate: formatLocalDate(new Date(now)),
    };
    expect(isWordReviewedToday(completedToday, now)).toBe(true);

    const extraStep = evaluateCopyTypingReviewStep(completedToday, now);
    expect(extraStep.shouldAdvanceSchedule).toBe(false);
    expect(extraStep.alreadyNotDue).toBe(true);

    // Legacy same-day reviewed record (missing `lastReviewedDate`) is still detected as reviewed today
    const legacyReviewedToday = computeNextSchedule(dueWord, {
      wordKey: 'resilience',
      bookId: 'b1',
      isCorrect: true,
      now,
    });
    expect(legacyReviewedToday.lastReviewedDate).toBeUndefined();
    expect(isWordReviewedToday(legacyReviewedToday, now)).toBe(true);
  });
});

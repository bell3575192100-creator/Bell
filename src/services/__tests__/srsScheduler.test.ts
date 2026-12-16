import { describe, expect, it } from 'vitest';
import {
  computeNextSchedule,
  didWordFailAttempt,
  getEffectiveMasteryStatus,
  isDueForReview,
  isWordMastered,
  isWordPracticed,
  STAGE_INTERVAL_DAYS,
} from '@/services/srsScheduler';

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
});

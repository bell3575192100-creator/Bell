import { describe, expect, it } from 'vitest';
import { computeNextSchedule, isDueForReview, STAGE_INTERVAL_DAYS } from '@/services/srsScheduler';

describe('srsScheduler', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const HOUR = 60 * 60 * 1000;
  const now = 1_700_000_000_000;

  it('advances stage and intervals according to Ebbinghaus/SM-2 curve on correct answers', () => {
    let cur = computeNextSchedule(undefined, {
      wordKey: 'resilience',
      bookId: 'b1',
      isCorrect: true,
      now,
    });
    expect(cur.stage).toBe(1);
    expect(cur.nextReviewDate).toBe(now + STAGE_INTERVAL_DAYS[0] * DAY);
    expect(cur.status).toBe('learning');

    // Advance through stages 2..5
    for (let s = 2; s <= 5; s++) {
      cur = computeNextSchedule(cur, {
        wordKey: 'resilience',
        bookId: 'b1',
        isCorrect: true,
        now,
      });
      expect(cur.stage).toBe(s);
      expect(cur.nextReviewDate).toBe(now + STAGE_INTERVAL_DAYS[s - 1] * DAY);
    }
    expect(cur.status).toBe('mastered');
  });

  it('regresses stage and schedules +4h reinforcement on error', () => {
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
    expect(afterErr.nextReviewDate).toBe(now + 4 * HOUR);
    expect(afterErr.easeFactor).toBeLessThan(existing.easeFactor);
    expect(isDueForReview(afterErr, now + 5 * HOUR)).toBe(true);
    expect(isDueForReview(afterErr, now + 2 * HOUR)).toBe(false);
  });
});

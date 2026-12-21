import { describe, expect, it } from 'vitest';
import {
  computeIdealIntervalDays,
  computeNextFsrsSchedule,
  computeRetrievability,
  DAY_MS,
  getProgressRetrievability,
  inferFsrsRating,
  pickLoadBalancedIntervalDays,
  resolveInitialFsrsState,
} from '@/services/fsrsEngine';
import { sortDueItemsByPriority } from '@/services/srsScheduler';
import type { WordProgress } from '@/types';

describe('fsrsEngine', () => {
  const now = 1_700_000_000_000;

  it('satisfies R(S, S) ≈ 0.9 and inverse interval calculation', () => {
    expect(computeRetrievability(10, 10)).toBeCloseTo(0.9, 5);
    expect(computeRetrievability(0, 10)).toBe(1);
    expect(computeRetrievability(20, 10)).toBeLessThan(0.9);

    expect(computeIdealIntervalDays(10, 0.9)).toBe(10);
    // Higher target retention -> shorter review interval
    expect(computeIdealIntervalDays(10, 0.95)).toBeLessThan(10);
    // Lower target retention -> longer review interval
    expect(computeIdealIntervalDays(10, 0.85)).toBeGreaterThan(10);
  });

  it('infers ratings seamlessly from correctness, peek usage, and reaction latency', () => {
    expect(inferFsrsRating({ hadError: true, latencyMs: 800 })).toBe(1);
    expect(inferFsrsRating({ hadError: false, usedPeek: true, latencyMs: 800 })).toBe(1);
    expect(inferFsrsRating({ hadError: false, isDictation: true, latencyMs: 6200 })).toBe(2);
    expect(inferFsrsRating({ hadError: false, isQuiz: true, latencyMs: 5000 })).toBe(2);
    expect(inferFsrsRating({ hadError: false, isDictation: true, latencyMs: 2500 })).toBe(3);
    expect(inferFsrsRating({ hadError: false, isDictation: true, latencyMs: 1200 })).toBe(4);
    expect(inferFsrsRating({ hadError: false, isCloze: true, latencyMs: 1400 })).toBe(4);
  });

  it('grows stability across multi-day Good reviews and gently decays on Again instead of zeroing out', () => {
    const first = computeNextFsrsSchedule(undefined, {
      wordKey: 'resilience',
      bookId: 'b1',
      rating: 3,
      now,
    });
    expect(first.stability).toBeGreaterThan(2);
    expect(first.reps).toBe(1);
    expect(first.lapses).toBe(0);

    // Review again after 3 days -> stability grows substantially
    const second = computeNextFsrsSchedule(first, {
      wordKey: 'resilience',
      bookId: 'b1',
      rating: 3,
      now: now + 3 * DAY_MS,
    });
    expect(second.stability!).toBeGreaterThan(first.stability! * 1.5);
    expect(second.status).toBe('mastered');

    // Lapse after 10 days -> decays gently (does not collapse to 0) and schedules 4h reinforcement
    const lapsed = computeNextFsrsSchedule(second, {
      wordKey: 'resilience',
      bookId: 'b1',
      rating: 1,
      now: now + 13 * DAY_MS,
    });
    expect(lapsed.stability!).toBeLessThan(second.stability!);
    expect(lapsed.stability!).toBeGreaterThan(0.5);
    expect(lapsed.lapses).toBe(1);
    expect(lapsed.nextReviewDate).toBe(now + 13 * DAY_MS + 4 * 60 * 60 * 1000);
  });

  it('lazily migrates legacy WordProgress records lacking FSRS fields', () => {
    const legacy: WordProgress = {
      wordKey: 'legacy',
      bookId: 'b1',
      stage: 3,
      easeFactor: 2.6,
      nextReviewDate: now,
      lastPracticedAt: now - 4 * DAY_MS,
      correctCount: 3,
      status: 'mastered',
    };
    const state = resolveInitialFsrsState(legacy);
    expect(state.stability).toBeGreaterThanOrEqual(6);
    expect(state.difficulty).toBeGreaterThanOrEqual(3);
    expect(state.difficulty).toBeLessThanOrEqual(8);
    expect(getProgressRetrievability(legacy, now)).toBeGreaterThan(0.8);
  });

  it('load-balances reviews across neighboring days to prevent review avalanches', () => {
    const loads = new Map<number, number>([
      [9, 25],
      [10, 40], // heavy spike on day 10
      [11, 4],  // light day 11
    ]);
    const picked = pickLoadBalancedIntervalDays(10, loads, true);
    expect(picked).toBe(11);

    // Disabled fuzz always returns exact ideal day
    expect(pickLoadBalancedIntervalDays(10, loads, false)).toBe(10);

    // Short intervals (< 3 days) are not fuzzed
    expect(pickLoadBalancedIntervalDays(2, new Map([[2, 50], [1, 0]]), true)).toBe(2);
  });

  it('sorts due items by lowest retrievability (highest forgetting risk) under FSRS', () => {
    const lowR: WordProgress = {
      wordKey: 'urgent',
      bookId: 'b1',
      stage: 1,
      easeFactor: 2.5,
      nextReviewDate: now - 1 * DAY_MS,
      lastPracticedAt: now - 5 * DAY_MS,
      correctCount: 1,
      status: 'learning',
      stability: 1.5,
      difficulty: 6,
    };
    const highR: WordProgress = {
      wordKey: 'safer',
      bookId: 'b1',
      stage: 4,
      easeFactor: 2.6,
      nextReviewDate: now - 2 * DAY_MS,
      lastPracticedAt: now - 10 * DAY_MS,
      correctCount: 5,
      status: 'mastered',
      stability: 15,
      difficulty: 4,
    };
    const sorted = sortDueItemsByPriority([{ progress: highR }, { progress: lowR }], 'fsrs', now);
    expect(sorted[0].progress.wordKey).toBe('urgent');
  });
});

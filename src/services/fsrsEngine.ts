import type { FsrsRating, MasteryStatus, WordProgress } from '@/types';

/**
 * Pure TypeScript FSRS-4.5 (Free Spaced Repetition Scheduler) core engine.
 * Zero external dependencies, backward-compatible with legacy WordProgress records.
 */

export const FSRS_DEFAULT_WEIGHTS = [
  0.40255, 1.18385, 3.173, 15.69105, // w0..w3: initial stability S0 for Again/Hard/Good/Easy
  7.1949, 0.5345,                    // w4..w5: initial difficulty D0
  1.4604, 0.0046,                    // w6..w7: difficulty update & mean reversion
  1.54575, 0.1192, 1.01925,          // w8..w10: recall stability growth
  1.9395, 0.11, 0.29605, 2.2698,     // w11..w14: forget stability decay
  0.2315, 2.9898,                    // w15..w16: hard penalty & easy bonus
  0.51655, 0.6621,                   // w17..w18: same-day stability parameters
] as const;

const DECAY = -0.5;
const FACTOR = 19 / 81; // satisfies (1 + FACTOR * 1)^DECAY === 0.9
const HOUR_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * HOUR_MS;
const MAX_INTERVAL_DAYS = 365;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

/**
 * Power-law forgetting curve: Retrievability R(t, S) in [0, 1].
 * At elapsedDays === stability, R === 0.9.
 */
export function computeRetrievability(elapsedDays: number, stability: number): number {
  if (stability <= 0) return 0;
  const t = Math.max(0, elapsedDays);
  return Math.pow(1 + (FACTOR * t) / stability, DECAY);
}

/**
 * Solve ideal next review interval (in days) for a given stability S and target retention R_target.
 */
export function computeIdealIntervalDays(
  stability: number,
  targetRetention = 0.9,
): number {
  const r = clamp(targetRetention, 0.75, 0.97);
  const raw = (stability / FACTOR) * (Math.pow(r, 1 / DECAY) - 1);
  return clamp(Math.round(raw), 1, MAX_INTERVAL_DAYS);
}

export function initStability(rating: FsrsRating): number {
  return Math.max(0.1, FSRS_DEFAULT_WEIGHTS[rating - 1]);
}

export function initDifficulty(rating: FsrsRating): number {
  const w4 = FSRS_DEFAULT_WEIGHTS[4];
  const w5 = FSRS_DEFAULT_WEIGHTS[5];
  return clamp(w4 - Math.exp(w5 * (rating - 1)) + 1, 1, 10);
}

export function nextDifficulty(d: number, rating: FsrsRating): number {
  const w6 = FSRS_DEFAULT_WEIGHTS[6];
  const w7 = FSRS_DEFAULT_WEIGHTS[7];
  const d0Easy = initDifficulty(4);
  const delta = -w6 * (rating - 3);
  const damped = d + (delta * (10 - d)) / 9;
  return clamp(w7 * d0Easy + (1 - w7) * damped, 1, 10);
}

export function nextRecallStability(
  d: number,
  s: number,
  r: number,
  rating: 2 | 3 | 4,
): number {
  const w8 = FSRS_DEFAULT_WEIGHTS[8];
  const w9 = FSRS_DEFAULT_WEIGHTS[9];
  const w10 = FSRS_DEFAULT_WEIGHTS[10];
  const hardPenalty = rating === 2 ? FSRS_DEFAULT_WEIGHTS[15] : 1;
  const easyBonus = rating === 4 ? FSRS_DEFAULT_WEIGHTS[16] : 1;
  const growth =
    Math.exp(w8) *
    (11 - d) *
    Math.pow(Math.max(0.1, s), -w9) *
    (Math.exp(w10 * (1 - r)) - 1) *
    hardPenalty *
    easyBonus;
  return Math.max(0.1, s * (1 + growth));
}

export function nextForgetStability(d: number, s: number, r: number): number {
  const w11 = FSRS_DEFAULT_WEIGHTS[11];
  const w12 = FSRS_DEFAULT_WEIGHTS[12];
  const w13 = FSRS_DEFAULT_WEIGHTS[13];
  const w14 = FSRS_DEFAULT_WEIGHTS[14];
  const decayed =
    w11 *
    Math.pow(d, -w12) *
    (Math.pow(Math.max(0.1, s) + 1, w13) - 1) *
    Math.exp(w14 * (1 - r));
  return clamp(Math.min(s, decayed), 0.1, MAX_INTERVAL_DAYS);
}

/**
 * Lazily migrate legacy Ebbinghaus/SM-2 WordProgress records (which lack `stability`)
 * into reasonable initial FSRS stability S and difficulty D.
 */
export function resolveInitialFsrsState(prev: WordProgress): {
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
} {
  if (typeof prev.stability === 'number' && prev.stability > 0 && typeof prev.difficulty === 'number') {
    return {
      stability: prev.stability,
      difficulty: clamp(prev.difficulty, 1, 10),
      reps: prev.reps ?? Math.max(0, prev.correctCount),
      lapses: prev.lapses ?? 0,
    };
  }
  const stageToStability = [0.4, 1.2, 3.0, 6.5, 12.0, 24.0, 40.0];
  const idx = clamp(Math.round(prev.stage ?? 0), 0, stageToStability.length - 1);
  const stability = stageToStability[idx];
  // Map legacy easeFactor [1.3, 3.0] inversely to FSRS difficulty [8.0, 3.0]
  const ef = clamp(prev.easeFactor ?? 2.5, 1.3, 3.0);
  const difficulty = clamp(8.0 - ((ef - 1.3) / (3.0 - 1.3)) * 5.0, 3.0, 8.0);
  return {
    stability,
    difficulty: round2(difficulty),
    reps: prev.correctCount ?? 0,
    lapses: prev.stage === 0 && prev.lastPracticedAt > 0 ? 1 : 0,
  };
}

/**
 * Infer a 1..4 FSRS rating seamlessly from correctness, peek usage, mode, and first-key latency.
 */
export function inferFsrsRating(params: {
  hadError: boolean;
  usedPeek?: boolean;
  isDictation?: boolean;
  isCloze?: boolean;
  isQuiz?: boolean;
  latencyMs?: number;
  prevAvgLatencyMs?: number;
}): FsrsRating {
  if (params.hadError || params.usedPeek) {
    return 1; // Again
  }
  const latency = params.latencyMs;
  if (typeof latency === 'number' && Number.isFinite(latency) && latency > 0) {
    const baseSlowThreshold = params.isQuiz ? 4500 : 5000;
    const relativeSlowThreshold =
      params.prevAvgLatencyMs && params.prevAvgLatencyMs > 0
        ? Math.max(2500, params.prevAvgLatencyMs * 2)
        : Infinity;
    if (latency > Math.min(baseSlowThreshold, relativeSlowThreshold)) {
      return 2; // Hard
    }
    if ((params.isDictation || params.isCloze) && !params.usedPeek && latency < 1800) {
      return 4; // Easy
    }
  }
  return 3; // Good
}

/**
 * Sync legacy `stage` and `status` from FSRS stability so Wordbook progress bars,
 * "未练单词" detection, and mastery overview charts remain 100% consistent.
 */
export function syncStageAndStatusFromStability(
  stability: number,
  rating: FsrsRating,
): { stage: number; status: MasteryStatus } {
  if (rating === 1) {
    return {
      stage: stability >= 1.5 ? 1 : 0,
      status: 'learning',
    };
  }
  if (stability < 2) {
    return { stage: 1, status: 'learning' };
  }
  if (stability < 6) {
    return { stage: 2, status: 'familiar' };
  }
  if (stability < 10) {
    return { stage: 3, status: 'mastered' };
  }
  if (stability < 18) {
    return { stage: 4, status: 'mastered' };
  }
  if (stability < 35) {
    return { stage: 5, status: 'mastered' };
  }
  return { stage: 6, status: 'mastered' };
}

/**
 * Load-balanced fuzzing to prevent "review avalanches":
 * When idealDays >= 3, chooses the least-loaded day inside `[idealDays - radius, idealDays + radius]`
 * (breaking ties by closest distance to idealDays).
 */
export function pickLoadBalancedIntervalDays(
  idealDays: number,
  dayLoads: Map<number, number>,
  enableFuzz = true,
): number {
  const clampedIdeal = clamp(Math.round(idealDays), 1, MAX_INTERVAL_DAYS);
  if (!enableFuzz || clampedIdeal < 3) {
    return clampedIdeal;
  }
  const radius = clamp(Math.round(clampedIdeal * 0.1), 1, 7);
  const minDay = Math.max(1, clampedIdeal - radius);
  const maxDay = Math.min(MAX_INTERVAL_DAYS, clampedIdeal + radius);

  let bestDay = clampedIdeal;
  let bestLoad = dayLoads.get(clampedIdeal) ?? 0;
  let bestDist = 0;

  for (let d = minDay; d <= maxDay; d++) {
    const load = dayLoads.get(d) ?? 0;
    const dist = Math.abs(d - clampedIdeal);
    if (load < bestLoad || (load === bestLoad && dist < bestDist)) {
      bestDay = d;
      bestLoad = load;
      bestDist = dist;
    }
  }
  return bestDay;
}

/**
 * Compute next WordProgress under FSRS-4.5 (pure function; optional `dayLoads` enables load-balanced fuzzing).
 */
export function computeNextFsrsSchedule(
  prev: WordProgress | undefined,
  params: {
    wordKey: string;
    bookId: string;
    rating: FsrsRating;
    isDictation?: boolean;
    isCloze?: boolean;
    usedPeek?: boolean;
    latencyMs?: number;
    targetRetention?: number;
    enableReviewFuzz?: boolean;
    dayLoads?: Map<number, number>;
    now?: number;
  },
): WordProgress {
  const now = params.now ?? Date.now();
  const rating = params.rating;
  const targetRetention = clamp(params.targetRetention ?? 0.9, 0.75, 0.97);
  const prevCorrect = prev?.correctCount ?? 0;
  const baseEase = prev?.easeFactor ?? 2.5;

  // Update exponential moving average of first-key latency
  let nextAvgLatency = prev?.avgLatencyMs;
  if (typeof params.latencyMs === 'number' && params.latencyMs > 0 && params.latencyMs < 60_000) {
    nextAvgLatency =
      typeof prev?.avgLatencyMs === 'number' && prev.avgLatencyMs > 0
        ? Math.round(prev.avgLatencyMs * 0.7 + params.latencyMs * 0.3)
        : Math.round(params.latencyMs);
  }

  let nextS: number;
  let nextD: number;
  let nextReps: number;
  let nextLapses: number;

  if (!prev || prev.lastPracticedAt <= 0) {
    nextS = initStability(rating);
    nextD = initDifficulty(rating);
    nextReps = rating === 1 ? 0 : 1;
    nextLapses = rating === 1 ? 1 : 0;
  } else {
    const state = resolveInitialFsrsState(prev);
    const elapsedDays = Math.max(0, (now - prev.lastPracticedAt) / DAY_MS);
    const r = computeRetrievability(elapsedDays, state.stability);
    nextD = nextDifficulty(state.difficulty, rating);

    if (rating === 1) {
      nextS = nextForgetStability(state.difficulty, state.stability, r);
      nextReps = state.reps;
      nextLapses = state.lapses + 1;
    } else {
      // Same-day short review uses mild stability boost; multi-day review uses full FSRS recall formula
      if (elapsedDays < 0.25) {
        const w17 = FSRS_DEFAULT_WEIGHTS[17];
        const w18 = FSRS_DEFAULT_WEIGHTS[18];
        nextS = Math.max(state.stability, state.stability * Math.exp(w17 * (rating - 3 + w18)));
      } else {
        nextS = nextRecallStability(state.difficulty, state.stability, r, rating);
      }
      nextReps = state.reps + 1;
      nextLapses = state.lapses;
    }
  }

  // Clean unpeeked dictation or Cloze proves active recall mastery (ensure S >= 6.2d -> mastered)
  if ((params.isDictation || params.isCloze) && !params.usedPeek && rating >= 3) {
    nextS = Math.max(nextS, 6.2);
  }

  nextS = round2(clamp(nextS, 0.1, MAX_INTERVAL_DAYS));
  nextD = round2(clamp(nextD, 1, 10));

  let nextReviewDate: number;
  if (rating === 1) {
    // Quick 4-hour reinforcement for errors/lapses while keeping decayed long-term stability
    nextReviewDate = now + 4 * HOUR_MS;
  } else {
    const idealDays = computeIdealIntervalDays(nextS, targetRetention);
    const balancedDays = params.dayLoads
      ? pickLoadBalancedIntervalDays(idealDays, params.dayLoads, params.enableReviewFuzz ?? true)
      : idealDays;
    nextReviewDate = now + balancedDays * DAY_MS;
  }

  const { stage, status } = syncStageAndStatusFromStability(nextS, rating);
  const nextEase =
    rating === 1
      ? Math.max(1.3, round2(baseEase - 0.2))
      : rating === 2
        ? Math.max(1.3, round2(baseEase - 0.05))
        : Math.min(3.0, round2(baseEase + (rating === 4 ? 0.15 : 0.08)));

  return {
    wordKey: params.wordKey,
    bookId: params.bookId,
    stage,
    easeFactor: nextEase,
    nextReviewDate,
    lastPracticedAt: now,
    correctCount: rating === 1 ? prevCorrect : prevCorrect + 1,
    status,
    stability: nextS,
    difficulty: nextD,
    reps: nextReps,
    lapses: nextLapses,
    lastRating: rating,
    avgLatencyMs: nextAvgLatency,
  };
}

/**
 * Current retrievability R(t, S) for any WordProgress item (supports both native FSRS and legacy items).
 */
export function getProgressRetrievability(progress: WordProgress, now = Date.now()): number {
  if (!progress.lastPracticedAt || progress.lastPracticedAt <= 0) return 0;
  const state = resolveInitialFsrsState(progress);
  const elapsedDays = Math.max(0, (now - progress.lastPracticedAt) / DAY_MS);
  return computeRetrievability(elapsedDays, state.stability);
}

import type { ChapterChallengeRecord, WordEntry } from '@/types';

export interface ChapterGroup {
  chapterIndex: number;
  words: WordEntry[];
}

export interface ChapterState {
  words: WordEntry[];
  lockedChapters: number[];
  chapterNames: Record<number, string>;
  challengeClearedChapters: Record<number, ChapterChallengeRecord>;
}

export type TimeSortDirection = 'asc' | 'desc';

/**
 * Compare two WordEntry items by their original entry/import order (`orderIndex`),
 * falling back to `id` only for legacy records created before `orderIndex` existed.
 */
export function compareWordEntryOrder(a: WordEntry, b: WordEntry): number {
  const oa = a.orderIndex ?? Number.MAX_SAFE_INTEGER;
  const ob = b.orderIndex ?? Number.MAX_SAFE_INTEGER;
  if (oa !== ob) return oa - ob;
  return a.id.localeCompare(b.id);
}

/**
 * Sort words by chapterIndex first, then strictly by entry order (`orderIndex`).
 */
export function sortWordsByChapterAndOrder(words: WordEntry[]): WordEntry[] {
  return [...words].sort(
    (a, b) => a.chapterIndex - b.chapterIndex || compareWordEntryOrder(a, b),
  );
}

/**
 * Sort words purely by original entry/import order (`orderIndex`).
 */
export function sortWordsByEntryOrder(words: WordEntry[]): WordEntry[] {
  return [...words].sort(compareWordEntryOrder);
}

/**
 * Normalize and deduplicate locked chapter indices against a set of existing chapter indices.
 */
export function normalizeLockedChapters(lockedChapters: number[], validChapters?: Set<number>): number[] {
  const unique = Array.from(new Set(lockedChapters.filter((n) => Number.isInteger(n) && n >= 0)));
  const filtered = validChapters ? unique.filter((n) => validChapters.has(n)) : unique;
  return filtered.sort((a, b) => a - b);
}

/**
 * Normalize and clean custom chapter names (trim, remove empty entries and invalid indices).
 */
export function normalizeChapterNames(
  chapterNames?: Record<number, string>,
  validChapters?: Set<number>,
): Record<number, string> {
  const result: Record<number, string> = {};
  if (!chapterNames) return result;
  for (const [rawKey, rawVal] of Object.entries(chapterNames)) {
    const idx = Number(rawKey);
    if (!Number.isInteger(idx) || idx < 0) continue;
    if (validChapters && !validChapters.has(idx)) continue;
    const trimmed = typeof rawVal === 'string' ? rawVal.trim() : '';
    if (trimmed) {
      result[idx] = trimmed;
    }
  }
  return result;
}

/**
 * Full display title for a chapter (e.g. custom name or "Chapter 1").
 */
export function getChapterDisplayName(
  chapterIndex: number,
  chapterNames?: Record<number, string>,
): string {
  const custom = chapterNames?.[chapterIndex]?.trim();
  return custom || `Chapter ${chapterIndex + 1}`;
}

/**
 * Compact display label for a chapter badge/pill (e.g. custom name or "Ch.1").
 */
export function getChapterShortLabel(
  chapterIndex: number,
  chapterNames?: Record<number, string>,
): string {
  const custom = chapterNames?.[chapterIndex]?.trim();
  return custom || `Ch.${chapterIndex + 1}`;
}

/**
 * Normalize challenge-cleared chapter records (drop invalid indices or indices outside validChapters).
 */
export function normalizeChallengeRecords(
  records?: Record<number, ChapterChallengeRecord>,
  validChapters?: Set<number>,
): Record<number, ChapterChallengeRecord> {
  const result: Record<number, ChapterChallengeRecord> = {};
  if (!records) return result;
  for (const [rawKey, val] of Object.entries(records)) {
    const idx = Number(rawKey);
    if (!Number.isInteger(idx) || idx < 0) continue;
    if (validChapters && !validChapters.has(idx)) continue;
    if (val && typeof val.clearedAt === 'number') {
      result[idx] = val;
    }
  }
  return result;
}

/**
 * Compact chapter indices to 0, 1, 2, ... while remapping locked chapter indices,
 * custom chapter names, and challenge-cleared records cleanly.
 */
export function compactChaptersWithLocks(
  words: WordEntry[],
  lockedChapters: number[] = [],
  chapterNames: Record<number, string> = {},
  challengeClearedChapters: Record<number, ChapterChallengeRecord> = {},
): ChapterState {
  if (words.length === 0) {
    return { words: [], lockedChapters: [], chapterNames: {}, challengeClearedChapters: {} };
  }
  const sorted = sortWordsByChapterAndOrder(words);

  const uniqueChapters = Array.from(new Set(sorted.map((w) => w.chapterIndex)));
  const remap = new Map<number, number>();
  uniqueChapters.forEach((oldIdx, newIdx) => remap.set(oldIdx, newIdx));

  const nextWords = sorted.map((w) => ({
    ...w,
    chapterIndex: remap.get(w.chapterIndex) ?? 0,
  }));

  const nextLocked: number[] = [];
  for (const oldLocked of lockedChapters) {
    const mapped = remap.get(oldLocked);
    if (mapped !== undefined) {
      nextLocked.push(mapped);
    }
  }

  const nextNames: Record<number, string> = {};
  const nextCleared: Record<number, ChapterChallengeRecord> = {};
  for (const [oldIdx, newIdx] of remap.entries()) {
    const custom = chapterNames[oldIdx]?.trim();
    if (custom) {
      nextNames[newIdx] = custom;
    }
    const cleared = challengeClearedChapters[oldIdx];
    if (cleared) {
      nextCleared[newIdx] = cleared;
    }
  }

  return {
    words: nextWords,
    lockedChapters: normalizeLockedChapters(nextLocked),
    chapterNames: nextNames,
    challengeClearedChapters: nextCleared,
  };
}

/**
 * Sort words cleanly by chapterIndex and entry order (`orderIndex`),
 * and compact chapter indices to be contiguous 0, 1, 2, ... without empty gaps.
 */
export function compactChapterIndices(words: WordEntry[]): WordEntry[] {
  return compactChaptersWithLocks(words, []).words;
}

/**
 * Group a list of words into ordered ChapterGroups (0..N-1),
 * preserving entry order within each chapter.
 */
export function groupWordsByChapter(words: WordEntry[]): ChapterGroup[] {
  if (words.length === 0) return [];
  const sorted = sortWordsByChapterAndOrder(words);
  const map = new Map<number, WordEntry[]>();
  for (const w of sorted) {
    const arr = map.get(w.chapterIndex);
    if (arr) arr.push(w);
    else map.set(w.chapterIndex, [w]);
  }
  return Array.from(map.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([chapterIndex, list]) => ({ chapterIndex, words: list }));
}

/**
 * Split a chapter right before `wordId`, moving `wordId` and all subsequent words
 * in that chapter into a newly inserted chapter (shifting all following chapters by +1).
 * Locked chapters are protected and cannot be split; locks on later chapters shift with them.
 */
export function splitChapterBeforeWordWithLocks(
  words: WordEntry[],
  wordId: string,
  lockedChapters: number[] = [],
  chapterNames: Record<number, string> = {},
  challengeClearedChapters: Record<number, ChapterChallengeRecord> = {},
): ChapterState {
  const compacted = compactChaptersWithLocks(
    words,
    lockedChapters,
    chapterNames,
    challengeClearedChapters,
  );
  const lockedSet = new Set(compacted.lockedChapters);
  const groups = groupWordsByChapter(compacted.words);
  const result: WordEntry[] = [];
  const nextLocked: number[] = [];
  const nextNames: Record<number, string> = {};
  const nextCleared: Record<number, ChapterChallengeRecord> = {};
  let nextChapterIdx = 0;

  for (const group of groups) {
    const isLocked = lockedSet.has(group.chapterIndex);
    const existingName = compacted.chapterNames[group.chapterIndex];
    const existingCleared = compacted.challengeClearedChapters[group.chapterIndex];
    const splitPos = isLocked ? -1 : group.words.findIndex((w) => w.id === wordId);
    if (splitPos > 0) {
      const firstHalf = group.words.slice(0, splitPos);
      const secondHalf = group.words.slice(splitPos);
      if (existingName) {
        nextNames[nextChapterIdx] = existingName;
      }
      if (existingCleared) {
        nextCleared[nextChapterIdx] = existingCleared;
      }
      for (const w of firstHalf) {
        result.push({ ...w, chapterIndex: nextChapterIdx });
      }
      nextChapterIdx++;
      for (const w of secondHalf) {
        result.push({ ...w, chapterIndex: nextChapterIdx });
      }
      nextChapterIdx++;
    } else {
      if (isLocked) {
        nextLocked.push(nextChapterIdx);
      }
      if (existingName) {
        nextNames[nextChapterIdx] = existingName;
      }
      if (existingCleared) {
        nextCleared[nextChapterIdx] = existingCleared;
      }
      for (const w of group.words) {
        result.push({ ...w, chapterIndex: nextChapterIdx });
      }
      nextChapterIdx++;
    }
  }

  return {
    words: result,
    lockedChapters: normalizeLockedChapters(nextLocked),
    chapterNames: nextNames,
    challengeClearedChapters: nextCleared,
  };
}

export function splitChapterBeforeWord(words: WordEntry[], wordId: string): WordEntry[] {
  return splitChapterBeforeWordWithLocks(words, wordId, []).words;
}

/**
 * Merge chapter `chapterIndex` (> 0) into `chapterIndex - 1`, shifting subsequent chapters down.
 * Protected if either `chapterIndex` or `chapterIndex - 1` is locked.
 */
export function mergeChapterWithPreviousWithLocks(
  words: WordEntry[],
  chapterIndex: number,
  lockedChapters: number[] = [],
  chapterNames: Record<number, string> = {},
  challengeClearedChapters: Record<number, ChapterChallengeRecord> = {},
): ChapterState {
  const compacted = compactChaptersWithLocks(
    words,
    lockedChapters,
    chapterNames,
    challengeClearedChapters,
  );
  const lockedSet = new Set(compacted.lockedChapters);
  if (chapterIndex <= 0 || lockedSet.has(chapterIndex) || lockedSet.has(chapterIndex - 1)) {
    return compacted;
  }
  const mergedNames: Record<number, string> = { ...compacted.chapterNames };
  if (!mergedNames[chapterIndex - 1] && mergedNames[chapterIndex]) {
    mergedNames[chapterIndex - 1] = mergedNames[chapterIndex];
  }
  delete mergedNames[chapterIndex];

  // If both merged chapters were cleared, keep the previous chapter's record;
  // if an uncleared chapter is merged into a cleared chapter, clear the merged status so user can re-verify.
  const mergedCleared: Record<number, ChapterChallengeRecord> = {
    ...compacted.challengeClearedChapters,
  };
  if (!(mergedCleared[chapterIndex - 1] && mergedCleared[chapterIndex])) {
    delete mergedCleared[chapterIndex - 1];
  }
  delete mergedCleared[chapterIndex];

  const updated = compacted.words.map((w) =>
    w.chapterIndex === chapterIndex ? { ...w, chapterIndex: chapterIndex - 1 } : w,
  );
  return compactChaptersWithLocks(updated, compacted.lockedChapters, mergedNames, mergedCleared);
}

export function mergeChapterWithPrevious(words: WordEntry[], chapterIndex: number): WordEntry[] {
  return mergeChapterWithPreviousWithLocks(words, chapterIndex, []).words;
}

/**
 * Move a single word to a specific target chapter index, then compact chapter indices.
 * Protected if either the word's current chapter or the target chapter is locked.
 */
export function moveWordToChapterWithLocks(
  words: WordEntry[],
  wordId: string,
  targetChapterIndex: number,
  lockedChapters: number[] = [],
  chapterNames: Record<number, string> = {},
  challengeClearedChapters: Record<number, ChapterChallengeRecord> = {},
): ChapterState {
  const compacted = compactChaptersWithLocks(
    words,
    lockedChapters,
    chapterNames,
    challengeClearedChapters,
  );
  const lockedSet = new Set(compacted.lockedChapters);
  const clampedTarget = Math.max(0, Math.round(targetChapterIndex));
  const current = compacted.words.find((w) => w.id === wordId);
  if (!current || lockedSet.has(current.chapterIndex) || lockedSet.has(clampedTarget)) {
    return compacted;
  }
  const updated = compacted.words.map((w) =>
    w.id === wordId ? { ...w, chapterIndex: clampedTarget } : w,
  );
  return compactChaptersWithLocks(
    updated,
    compacted.lockedChapters,
    compacted.chapterNames,
    compacted.challengeClearedChapters,
  );
}

export function moveWordToChapter(
  words: WordEntry[],
  wordId: string,
  targetChapterIndex: number,
): WordEntry[] {
  return moveWordToChapterWithLocks(words, wordId, targetChapterIndex, []).words;
}

/**
 * Apply a bulk chapter-splitting/sorting transform ONLY to unlocked chapters,
 * keeping all locked chapters completely intact (exact words, internal order, and locks).
 * Locked chapters stay anchored at 0..L-1 in their existing relative order,
 * and transformed unlocked chapters follow at L..L+U-1.
 */
export function applyTransformPreservingLocked(
  words: WordEntry[],
  lockedChapters: number[],
  transformUnlocked: (unlockedWords: WordEntry[]) => WordEntry[],
  chapterNames: Record<number, string> = {},
  challengeClearedChapters: Record<number, ChapterChallengeRecord> = {},
): ChapterState {
  const compacted = compactChaptersWithLocks(
    words,
    lockedChapters,
    chapterNames,
    challengeClearedChapters,
  );
  if (compacted.lockedChapters.length === 0) {
    return {
      words: compactChapterIndices(transformUnlocked(compacted.words)),
      lockedChapters: [],
      chapterNames: {},
      challengeClearedChapters: {},
    };
  }

  const lockedSet = new Set(compacted.lockedChapters);
  const groups = groupWordsByChapter(compacted.words);
  const preservedLockedWords: WordEntry[] = [];
  const nextLockedIndices: number[] = [];
  const nextLockedNames: Record<number, string> = {};
  const nextLockedCleared: Record<number, ChapterChallengeRecord> = {};
  const unlockedWords: WordEntry[] = [];

  let lockedChapterCursor = 0;
  for (const g of groups) {
    if (lockedSet.has(g.chapterIndex)) {
      nextLockedIndices.push(lockedChapterCursor);
      const customName = compacted.chapterNames[g.chapterIndex];
      if (customName) {
        nextLockedNames[lockedChapterCursor] = customName;
      }
      const cleared = compacted.challengeClearedChapters[g.chapterIndex];
      if (cleared) {
        nextLockedCleared[lockedChapterCursor] = cleared;
      }
      for (const w of g.words) {
        preservedLockedWords.push({ ...w, chapterIndex: lockedChapterCursor });
      }
      lockedChapterCursor++;
    } else {
      unlockedWords.push(...g.words);
    }
  }

  if (unlockedWords.length === 0) {
    return {
      words: preservedLockedWords,
      lockedChapters: nextLockedIndices,
      chapterNames: nextLockedNames,
      challengeClearedChapters: nextLockedCleared,
    };
  }

  const transformedUnlocked = compactChapterIndices(transformUnlocked(unlockedWords));
  const offset = lockedChapterCursor;
  const shiftedUnlocked = transformedUnlocked.map((w) => ({
    ...w,
    chapterIndex: w.chapterIndex + offset,
  }));

  // Preserve sequential orderIndex across locked + unlocked if transform re-ordered unlocked words
  const combined = [...preservedLockedWords, ...shiftedUnlocked];
  return {
    words: combined,
    lockedChapters: nextLockedIndices,
    chapterNames: nextLockedNames,
    challengeClearedChapters: nextLockedCleared,
  };
}

/**
 * Auto-split words evenly by fixed size per chapter (e.g. 15 words/chapter),
 * strictly preserving original entry order.
 */
export function splitByFixedSize(words: WordEntry[], sizePerChapter: number): WordEntry[] {
  const size = Math.max(1, Math.min(200, Math.round(sizePerChapter)));
  const ordered = sortWordsByEntryOrder(words);
  return ordered.map((w, idx) => ({
    ...w,
    chapterIndex: Math.floor(idx / size),
  }));
}

export function splitByFixedSizeWithLocks(
  words: WordEntry[],
  sizePerChapter: number,
  lockedChapters: number[] = [],
  chapterNames: Record<number, string> = {},
  challengeClearedChapters: Record<number, ChapterChallengeRecord> = {},
): ChapterState {
  return applyTransformPreservingLocked(
    words,
    lockedChapters,
    (unlocked) => splitByFixedSize(unlocked, sizePerChapter),
    chapterNames,
    challengeClearedChapters,
  );
}

/**
 * Auto-split words evenly into `numChapters` balanced chapters,
 * strictly preserving original entry order.
 */
export function splitIntoChapterCount(words: WordEntry[], numChapters: number): WordEntry[] {
  if (words.length === 0) return [];
  const ordered = sortWordsByEntryOrder(words);
  const count = Math.max(1, Math.min(ordered.length, Math.round(numChapters)));
  const baseSize = Math.floor(ordered.length / count);
  const remainder = ordered.length % count;

  const result: WordEntry[] = [];
  let cursor = 0;
  for (let ch = 0; ch < count; ch++) {
    const chSize = baseSize + (ch < remainder ? 1 : 0);
    for (let i = 0; i < chSize; i++) {
      result.push({ ...ordered[cursor], chapterIndex: ch });
      cursor++;
    }
  }
  return result;
}

export function splitIntoChapterCountWithLocks(
  words: WordEntry[],
  numChapters: number,
  lockedChapters: number[] = [],
  chapterNames: Record<number, string> = {},
  challengeClearedChapters: Record<number, ChapterChallengeRecord> = {},
): ChapterState {
  return applyTransformPreservingLocked(
    words,
    lockedChapters,
    (unlocked) => splitIntoChapterCount(unlocked, numChapters),
    chapterNames,
    challengeClearedChapters,
  );
}

/**
 * Count actual chapters from a word list (minimum 1 if book has words or 1 default).
 */
export function countChaptersFromWords(words: Pick<WordEntry, 'chapterIndex'>[]): number {
  if (words.length === 0) return 1;
  let maxIdx = 0;
  for (const w of words) {
    if (w.chapterIndex > maxIdx) maxIdx = w.chapterIndex;
  }
  return maxIdx + 1;
}

function formatDayKey(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Sort words by their added timestamp (`createdAt`, falling back to `fallbackTimestamp`).
 * Within the same timestamp batch, strictly preserves original entry order (`orderIndex`).
 * Reassigns sequential `orderIndex` so subsequent chapter grouping maintains the chosen time order.
 */
export function sortWordsByAddedTime(
  words: WordEntry[],
  direction: TimeSortDirection = 'asc',
  fallbackTimestamp = 0,
): WordEntry[] {
  const sorted = [...words].sort((a, b) => {
    const ta = a.createdAt ?? fallbackTimestamp;
    const tb = b.createdAt ?? fallbackTimestamp;
    if (ta !== tb) {
      return direction === 'asc' ? ta - tb : tb - ta;
    }
    return compareWordEntryOrder(a, b);
  });
  return sorted.map((w, idx) => ({ ...w, orderIndex: idx }));
}

/**
 * Sort words by added time and automatically split chapters by local calendar day (YYYY-MM-DD).
 */
export function splitChaptersByAddedDate(
  words: WordEntry[],
  direction: TimeSortDirection = 'asc',
  fallbackTimestamp = 0,
): WordEntry[] {
  if (words.length === 0) return [];
  const sorted = sortWordsByAddedTime(words, direction, fallbackTimestamp);
  let chapterIdx = -1;
  let prevDayKey = '';

  return sorted.map((w) => {
    const dayKey = formatDayKey(w.createdAt ?? fallbackTimestamp);
    if (dayKey !== prevDayKey) {
      chapterIdx++;
      prevDayKey = dayKey;
    }
    return { ...w, chapterIndex: chapterIdx };
  });
}

export function splitChaptersByAddedDateWithLocks(
  words: WordEntry[],
  direction: TimeSortDirection = 'asc',
  fallbackTimestamp = 0,
  lockedChapters: number[] = [],
  chapterNames: Record<number, string> = {},
  challengeClearedChapters: Record<number, ChapterChallengeRecord> = {},
): ChapterState {
  return applyTransformPreservingLocked(
    words,
    lockedChapters,
    (unlocked) => splitChaptersByAddedDate(unlocked, direction, fallbackTimestamp),
    chapterNames,
    challengeClearedChapters,
  );
}

/**
 * Sort words by added time and automatically split chapters by import/append batch
 * (any gap >= `gapMinutes` minutes between consecutive words starts a new chapter).
 */
export function splitChaptersByAddedBatch(
  words: WordEntry[],
  direction: TimeSortDirection = 'asc',
  fallbackTimestamp = 0,
  gapMinutes = 5,
): WordEntry[] {
  if (words.length === 0) return [];
  const sorted = sortWordsByAddedTime(words, direction, fallbackTimestamp);
  const gapMs = Math.max(1, gapMinutes) * 60 * 1000;
  let chapterIdx = 0;
  let prevTs = sorted[0].createdAt ?? fallbackTimestamp;

  return sorted.map((w, idx) => {
    const ts = w.createdAt ?? fallbackTimestamp;
    if (idx > 0 && Math.abs(ts - prevTs) >= gapMs) {
      chapterIdx++;
    }
    prevTs = ts;
    return { ...w, chapterIndex: chapterIdx };
  });
}

export function splitChaptersByAddedBatchWithLocks(
  words: WordEntry[],
  direction: TimeSortDirection = 'asc',
  fallbackTimestamp = 0,
  gapMinutes = 5,
  lockedChapters: number[] = [],
  chapterNames: Record<number, string> = {},
  challengeClearedChapters: Record<number, ChapterChallengeRecord> = {},
): ChapterState {
  return applyTransformPreservingLocked(
    words,
    lockedChapters,
    (unlocked) => splitChaptersByAddedBatch(unlocked, direction, fallbackTimestamp, gapMinutes),
    chapterNames,
    challengeClearedChapters,
  );
}

export function sortByAddedTimeAndSplitSizeWithLocks(
  words: WordEntry[],
  sizePerChapter: number,
  direction: TimeSortDirection = 'asc',
  fallbackTimestamp = 0,
  lockedChapters: number[] = [],
  chapterNames: Record<number, string> = {},
  challengeClearedChapters: Record<number, ChapterChallengeRecord> = {},
): ChapterState {
  return applyTransformPreservingLocked(
    words,
    lockedChapters,
    (unlocked) => {
      const sorted = sortWordsByAddedTime(unlocked, direction, fallbackTimestamp);
      return splitByFixedSize(sorted, sizePerChapter);
    },
    chapterNames,
    challengeClearedChapters,
  );
}

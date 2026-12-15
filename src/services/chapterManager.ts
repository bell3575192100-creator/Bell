import type { WordEntry } from '@/types';

export interface ChapterGroup {
  chapterIndex: number;
  words: WordEntry[];
}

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
 * Sort words cleanly by chapterIndex and entry order (`orderIndex`),
 * and compact chapter indices to be contiguous 0, 1, 2, ... without empty gaps.
 */
export function compactChapterIndices(words: WordEntry[]): WordEntry[] {
  if (words.length === 0) return [];
  const sorted = sortWordsByChapterAndOrder(words);

  const uniqueChapters = Array.from(new Set(sorted.map((w) => w.chapterIndex)));
  const remap = new Map<number, number>();
  uniqueChapters.forEach((oldIdx, newIdx) => remap.set(oldIdx, newIdx));

  return sorted.map((w) => ({
    ...w,
    chapterIndex: remap.get(w.chapterIndex) ?? 0,
  }));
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
 */
export function splitChapterBeforeWord(words: WordEntry[], wordId: string): WordEntry[] {
  const groups = groupWordsByChapter(compactChapterIndices(words));
  const result: WordEntry[] = [];
  let nextChapterIdx = 0;

  for (const group of groups) {
    const splitPos = group.words.findIndex((w) => w.id === wordId);
    if (splitPos > 0) {
      const firstHalf = group.words.slice(0, splitPos);
      const secondHalf = group.words.slice(splitPos);
      for (const w of firstHalf) {
        result.push({ ...w, chapterIndex: nextChapterIdx });
      }
      nextChapterIdx++;
      for (const w of secondHalf) {
        result.push({ ...w, chapterIndex: nextChapterIdx });
      }
      nextChapterIdx++;
    } else {
      for (const w of group.words) {
        result.push({ ...w, chapterIndex: nextChapterIdx });
      }
      nextChapterIdx++;
    }
  }

  return result;
}

/**
 * Merge chapter `chapterIndex` (> 0) into `chapterIndex - 1`, shifting subsequent chapters down.
 */
export function mergeChapterWithPrevious(words: WordEntry[], chapterIndex: number): WordEntry[] {
  if (chapterIndex <= 0) return compactChapterIndices(words);
  const updated = words.map((w) => {
    if (w.chapterIndex === chapterIndex) {
      return { ...w, chapterIndex: chapterIndex - 1 };
    }
    return w;
  });
  return compactChapterIndices(updated);
}

/**
 * Move a single word to a specific target chapter index, then compact chapter indices.
 */
export function moveWordToChapter(
  words: WordEntry[],
  wordId: string,
  targetChapterIndex: number,
): WordEntry[] {
  const clampedTarget = Math.max(0, Math.round(targetChapterIndex));
  const updated = words.map((w) =>
    w.id === wordId ? { ...w, chapterIndex: clampedTarget } : w,
  );
  return compactChapterIndices(updated);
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

export type TimeSortDirection = 'asc' | 'desc';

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

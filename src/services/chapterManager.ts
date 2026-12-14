import type { WordEntry } from '@/types';

export interface ChapterGroup {
  chapterIndex: number;
  words: WordEntry[];
}

/**
 * Sort words cleanly by chapterIndex (preserving relative order within each chapter)
 * and compact chapter indices to be contiguous 0, 1, 2, ... without empty gaps.
 */
export function compactChapterIndices(words: WordEntry[]): WordEntry[] {
  if (words.length === 0) return [];
  const indexed = words.map((w, origIdx) => ({ w, origIdx }));
  indexed.sort((a, b) => a.w.chapterIndex - b.w.chapterIndex || a.origIdx - b.origIdx);

  const uniqueChapters = Array.from(new Set(indexed.map((x) => x.w.chapterIndex)));
  const remap = new Map<number, number>();
  uniqueChapters.forEach((oldIdx, newIdx) => remap.set(oldIdx, newIdx));

  return indexed.map(({ w }) => ({
    ...w,
    chapterIndex: remap.get(w.chapterIndex) ?? 0,
  }));
}

/**
 * Group a list of words into ordered ChapterGroups (0..N-1).
 */
export function groupWordsByChapter(words: WordEntry[]): ChapterGroup[] {
  if (words.length === 0) return [];
  const map = new Map<number, WordEntry[]>();
  for (const w of words) {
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
 * Auto-split words evenly by fixed size per chapter (e.g. 15 words/chapter).
 */
export function splitByFixedSize(words: WordEntry[], sizePerChapter: number): WordEntry[] {
  const size = Math.max(1, Math.min(200, Math.round(sizePerChapter)));
  return words.map((w, idx) => ({
    ...w,
    chapterIndex: Math.floor(idx / size),
  }));
}

/**
 * Auto-split words evenly into `numChapters` balanced chapters.
 */
export function splitIntoChapterCount(words: WordEntry[], numChapters: number): WordEntry[] {
  if (words.length === 0) return [];
  const count = Math.max(1, Math.min(words.length, Math.round(numChapters)));
  const baseSize = Math.floor(words.length / count);
  const remainder = words.length % count;

  const result: WordEntry[] = [];
  let cursor = 0;
  for (let ch = 0; ch < count; ch++) {
    const chSize = baseSize + (ch < remainder ? 1 : 0);
    for (let i = 0; i < chSize; i++) {
      result.push({ ...words[cursor], chapterIndex: ch });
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

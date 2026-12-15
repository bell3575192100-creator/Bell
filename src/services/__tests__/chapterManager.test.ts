import { describe, expect, it } from 'vitest';
import {
  compactChapterIndices,
  countChaptersFromWords,
  mergeChapterWithPrevious,
  moveWordToChapter,
  sortWordsByChapterAndOrder,
  splitByFixedSize,
  splitChapterBeforeWord,
  splitChaptersByAddedBatch,
  splitChaptersByAddedDate,
  splitIntoChapterCount,
} from '@/services/chapterManager';
import type { WordEntry } from '@/types';

function makeWord(
  id: string,
  chapterIndex = 0,
  orderIndex?: number,
  createdAt?: number,
): WordEntry {
  return {
    id,
    bookId: 'b1',
    chapterIndex,
    orderIndex,
    createdAt,
    word: id,
    entryType: 'word',
    ukphone: '',
    usphone: '',
    trans: [],
    sentences: [],
    isOxford: false,
    matchStatus: 'exact',
  };
}

describe('chapterManager', () => {
  it('splits a chapter right before a target word and shifts subsequent chapters', () => {
    const words = [
      makeWord('w1', 0),
      makeWord('w2', 0),
      makeWord('w3', 0),
      makeWord('w4', 0),
      makeWord('w5', 1),
    ];
    const next = splitChapterBeforeWord(words, 'w3');
    expect(next.map((w) => [w.id, w.chapterIndex])).toEqual([
      ['w1', 0],
      ['w2', 0],
      ['w3', 1],
      ['w4', 1],
      ['w5', 2],
    ]);
    expect(countChaptersFromWords(next)).toBe(3);
  });

  it('merges a chapter back into the previous chapter cleanly', () => {
    const words = [
      makeWord('w1', 0),
      makeWord('w2', 1),
      makeWord('w3', 1),
      makeWord('w4', 2),
    ];
    const merged = mergeChapterWithPrevious(words, 1);
    expect(merged.map((w) => [w.id, w.chapterIndex])).toEqual([
      ['w1', 0],
      ['w2', 0],
      ['w3', 0],
      ['w4', 1],
    ]);
  });

  it('moves individual words to existing or new chapters and compacts gaps', () => {
    const words = [makeWord('w1', 0), makeWord('w2', 0), makeWord('w3', 1)];
    const moved = moveWordToChapter(words, 'w2', 2);
    expect(moved.map((w) => [w.id, w.chapterIndex])).toEqual([
      ['w1', 0],
      ['w3', 1],
      ['w2', 2],
    ]);

    const compacted = compactChapterIndices([makeWord('a', 0), makeWord('b', 5)]);
    expect(compacted.map((w) => w.chapterIndex)).toEqual([0, 1]);
  });

  it('splits evenly by fixed size or target chapter count', () => {
    const words = Array.from({ length: 11 }, (_, i) => makeWord(`w${i + 1}`, 0));
    const bySize = splitByFixedSize(words, 4);
    expect(bySize.map((w) => w.chapterIndex)).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2]);

    const byCount = splitIntoChapterCount(words, 3);
    expect(byCount.map((w) => w.chapterIndex)).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2]);
  });

  it('strictly preserves original entry order (orderIndex) regardless of random UUID ids', () => {
    // Simulate IndexedDB returning rows sorted by random UUID id instead of insertion order
    const fromIndexedDb = [
      makeWord('w_001a', 0, 2),
      makeWord('w_44bb', 0, 0),
      makeWord('w_99ff', 0, 3),
      makeWord('w_aaaa', 0, 1),
    ];

    const sorted = sortWordsByChapterAndOrder(fromIndexedDb);
    expect(sorted.map((w) => w.orderIndex)).toEqual([0, 1, 2, 3]);

    const split = splitByFixedSize(fromIndexedDb, 2);
    expect(split.map((w) => [w.orderIndex, w.chapterIndex])).toEqual([
      [0, 0],
      [1, 0],
      [2, 1],
      [3, 1],
    ]);
  });

  it('sorts and splits chapters by added date and added batch (asc & desc)', () => {
    const day1Morning = new Date(2026, 11, 14, 9, 0, 0).getTime();
    const day1Evening = new Date(2026, 11, 14, 20, 0, 0).getTime();
    const day2Morning = new Date(2026, 11, 15, 9, 0, 0).getTime();

    const words = [
      makeWord('d2_a', 0, 4, day2Morning),
      makeWord('d1_m1', 0, 0, day1Morning),
      makeWord('d1_e1', 0, 2, day1Evening),
      makeWord('d1_m2', 0, 1, day1Morning),
      makeWord('d1_e2', 0, 3, day1Evening),
    ];

    // By date ascending: Day 1 (4 words) -> Ch.0, Day 2 (1 word) -> Ch.1
    const byDateAsc = splitChaptersByAddedDate(words, 'asc');
    expect(byDateAsc.map((w) => [w.id, w.chapterIndex])).toEqual([
      ['d1_m1', 0],
      ['d1_m2', 0],
      ['d1_e1', 0],
      ['d1_e2', 0],
      ['d2_a', 1],
    ]);

    // By date descending: Day 2 -> Ch.0, Day 1 -> Ch.1 (preserving intra-batch order)
    const byDateDesc = splitChaptersByAddedDate(words, 'desc');
    expect(byDateDesc.map((w) => [w.id, w.chapterIndex])).toEqual([
      ['d2_a', 0],
      ['d1_e1', 1],
      ['d1_e2', 1],
      ['d1_m1', 1],
      ['d1_m2', 1],
    ]);

    // By batch ascending (gap >= 5 min): 3 distinct batches -> 3 chapters
    const byBatchAsc = splitChaptersByAddedBatch(words, 'asc', 0, 5);
    expect(byBatchAsc.map((w) => [w.id, w.chapterIndex])).toEqual([
      ['d1_m1', 0],
      ['d1_m2', 0],
      ['d1_e1', 1],
      ['d1_e2', 1],
      ['d2_a', 2],
    ]);
  });
});

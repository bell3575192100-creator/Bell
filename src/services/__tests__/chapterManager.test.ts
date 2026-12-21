import { describe, expect, it } from 'vitest';
import {
  compactChapterIndices,
  countChaptersFromWords,
  getChapterDisplayName,
  getChapterShortLabel,
  mergeChapterWithPrevious,
  mergeChapterWithPreviousWithLocks,
  moveWordToChapter,
  moveWordToChapterWithLocks,
  normalizeChapterNames,
  sortWordsByChapterAndOrder,
  splitByFixedSize,
  splitByFixedSizeWithLocks,
  splitChapterBeforeWord,
  splitChapterBeforeWordWithLocks,
  splitChaptersByAddedBatch,
  splitChaptersByAddedBatchWithLocks,
  splitChaptersByAddedDate,
  splitChaptersByAddedDateWithLocks,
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

  it('protects locked chapters during fixed-size split, time split, manual split, merge, and move', () => {
    const day1 = new Date(2026, 11, 14, 10, 0, 0).getTime();
    const day2 = new Date(2026, 11, 15, 10, 0, 0).getTime();
    const day3 = new Date(2026, 11, 16, 10, 0, 0).getTime();

    // Ch.0 (locked): w1, w2, w3 | Ch.1 (unlocked newly appended): w4, w5, w6, w7
    const words = [
      makeWord('w1', 0, 0, day1),
      makeWord('w2', 0, 1, day1),
      makeWord('w3', 0, 2, day1),
      makeWord('w4', 1, 3, day2),
      makeWord('w5', 1, 4, day2),
      makeWord('w6', 1, 5, day3),
      makeWord('w7', 1, 6, day3),
    ];

    // 1. Fixed-size split (2/ch) only splits unlocked words; Ch.0 stays intact with 3 words!
    const fixedRes = splitByFixedSizeWithLocks(words, 2, [0]);
    expect(fixedRes.lockedChapters).toEqual([0]);
    expect(fixedRes.words.map((w) => [w.id, w.chapterIndex])).toEqual([
      ['w1', 0],
      ['w2', 0],
      ['w3', 0],
      ['w4', 1],
      ['w5', 1],
      ['w6', 2],
      ['w7', 2],
    ]);

    // 2. Split by added date (desc) keeps locked Ch.0 intact and splits unlocked into day3 -> Ch.1, day2 -> Ch.2
    const dateRes = splitChaptersByAddedDateWithLocks(words, 'desc', 0, [0]);
    expect(dateRes.lockedChapters).toEqual([0]);
    expect(dateRes.words.map((w) => [w.id, w.chapterIndex])).toEqual([
      ['w1', 0],
      ['w2', 0],
      ['w3', 0],
      ['w6', 1],
      ['w7', 1],
      ['w4', 2],
      ['w5', 2],
    ]);

    // 3. Split by added batch keeps locked Ch.0 intact
    const batchRes = splitChaptersByAddedBatchWithLocks(words, 'asc', 0, 5, [0]);
    expect(batchRes.lockedChapters).toEqual([0]);
    expect(batchRes.words.map((w) => [w.id, w.chapterIndex])).toEqual([
      ['w1', 0],
      ['w2', 0],
      ['w3', 0],
      ['w4', 1],
      ['w5', 1],
      ['w6', 2],
      ['w7', 2],
    ]);

    // 4. Cannot manually split inside locked Ch.0, merge Ch.1 into locked Ch.0, or move into/out of locked Ch.0
    const blockedSplit = splitChapterBeforeWordWithLocks(words, 'w2', [0]);
    expect(blockedSplit.words.map((w) => w.chapterIndex)).toEqual([0, 0, 0, 1, 1, 1, 1]);

    const blockedMerge = mergeChapterWithPreviousWithLocks(words, 1, [0]);
    expect(blockedMerge.words.map((w) => w.chapterIndex)).toEqual([0, 0, 0, 1, 1, 1, 1]);

    const blockedMoveOut = moveWordToChapterWithLocks(words, 'w1', 1, [0]);
    expect(blockedMoveOut.words.find((w) => w.id === 'w1')?.chapterIndex).toBe(0);

    const blockedMoveIn = moveWordToChapterWithLocks(words, 'w4', 0, [0]);
    expect(blockedMoveIn.words.find((w) => w.id === 'w4')?.chapterIndex).toBe(1);
  });

  it('preserves and remaps custom chapter names across split, merge, and locked bulk re-split', () => {
    expect(getChapterDisplayName(0, { 0: ' 核心高频 ' })).toBe('核心高频');
    expect(getChapterDisplayName(1, { 0: '核心高频' })).toBe('Chapter 2');
    expect(getChapterShortLabel(1, { 0: '核心高频' })).toBe('Ch.2');
    expect(normalizeChapterNames({ 0: '  Unit 1  ', 1: '   ', [-1]: 'bad' })).toEqual({
      0: 'Unit 1',
    });

    const words = [
      makeWord('a', 0, 0),
      makeWord('b', 0, 1),
      makeWord('c', 1, 2),
      makeWord('d', 1, 3),
      makeWord('e', 2, 4),
    ];
    const names = { 0: '基础词', 1: '进阶词', 2: '冲刺词' };

    // Splitting chapter 0 before 'b' keeps '基础词' on Ch.0, creates unnamed Ch.1, shifts Ch.1->2 and Ch.2->3
    const afterSplit = splitChapterBeforeWordWithLocks(words, 'b', [], names);
    expect(afterSplit.chapterNames).toEqual({ 0: '基础词', 2: '进阶词', 3: '冲刺词' });

    // Merging Ch.1 back into Ch.0 restores the original names cleanly
    const afterMerge = mergeChapterWithPreviousWithLocks(
      afterSplit.words,
      1,
      afterSplit.lockedChapters,
      afterSplit.chapterNames,
    );
    expect(afterMerge.chapterNames).toEqual({ 0: '基础词', 1: '进阶词', 2: '冲刺词' });

    // Bulk re-split preserving locked Ch.0 keeps Ch.0's custom name while resetting unlocked chapters
    const afterLockedSplit = splitByFixedSizeWithLocks(words, 1, [0], names);
    expect(afterLockedSplit.lockedChapters).toEqual([0]);
    expect(afterLockedSplit.chapterNames).toEqual({ 0: '基础词' });

    // Challenge cleared records also follow locked chapters and shift cleanly on split/merge
    const cleared = {
      0: { clearedAt: 1000, stage1Accuracy: 95, stage2Accuracy: 100, attempts: 1 },
      2: { clearedAt: 2000, stage1Accuracy: 90, stage2Accuracy: 95, attempts: 2 },
    };
    const splitWithCleared = splitChapterBeforeWordWithLocks(words, 'b', [], names, cleared);
    expect(splitWithCleared.challengeClearedChapters[0]?.clearedAt).toBe(1000);
    expect(splitWithCleared.challengeClearedChapters[3]?.clearedAt).toBe(2000);

    const lockedWithCleared = splitByFixedSizeWithLocks(words, 1, [0], names, cleared);
    expect(lockedWithCleared.challengeClearedChapters[0]?.clearedAt).toBe(1000);
    expect(lockedWithCleared.challengeClearedChapters[1]).toBeUndefined();
  });
});

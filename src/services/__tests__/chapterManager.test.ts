import { describe, expect, it } from 'vitest';
import {
  compactChapterIndices,
  countChaptersFromWords,
  mergeChapterWithPrevious,
  moveWordToChapter,
  splitByFixedSize,
  splitChapterBeforeWord,
  splitIntoChapterCount,
} from '@/services/chapterManager';
import type { WordEntry } from '@/types';

function makeWord(id: string, chapterIndex = 0): WordEntry {
  return {
    id,
    bookId: 'b1',
    chapterIndex,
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
});

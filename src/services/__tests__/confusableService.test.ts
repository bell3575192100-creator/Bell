import { beforeEach, describe, expect, it } from 'vitest';
import { __setMockDictData } from '@/services/dictMatcher';
import {
  __clearConfusableCache,
  areSameWordFamily,
  computeDiffMask,
  damerauLevenshteinDistance,
  findConfusableWords,
} from '@/services/confusableService';
import { buildEnglishToChineseQuestion } from '@/services/quizEngine';
import type { WordEntry } from '@/types';

function makeWord(id: string, word: string, trans: string[]): WordEntry {
  return {
    id,
    bookId: 'b1',
    chapterIndex: 0,
    orderIndex: 0,
    word,
    entryType: 'word',
    ukphone: '',
    usphone: '',
    trans,
    sentences: [],
    isOxford: false,
    matchStatus: 'exact',
  };
}

describe('confusableService', () => {
  beforeEach(() => {
    __clearConfusableCache();
    __setMockDictData({
      wordShards: {
        a: {
          adapt: { tr: ['v. 适应；改编'], ox: 1 },
          adapts: { tr: ['v. 适应（第三人称单数）'] },
          adapted: { tr: ['v. 适应（过去式）'] },
          adopt: { tr: ['v. 采纳；收养'], ox: 1 },
          adept: { tr: ['adj. 熟练的；精通的'] },
          apart: { tr: ['adv. 相隔；分开'], ox: 1 },
          affect: { tr: ['v. 影响'], ox: 1 },
        },
        e: {
          effect: { tr: ['n. 效果；影响'], ox: 1 },
          effort: { tr: ['n. 努力'], ox: 1 },
        },
        q: {
          quiet: { tr: ['adj. 安静的'], ox: 1 },
          quite: { tr: ['adv. 相当；完全'], ox: 1 },
        },
      },
      lemmaMap: {
        adapts: 'adapt',
        adapted: 'adapt',
        adapting: 'adapt',
      },
    });
  });

  it('computes Damerau-Levenshtein distance with adjacent transposition as distance 1', () => {
    expect(damerauLevenshteinDistance('adapt', 'adopt', 2)).toBe(1);
    expect(damerauLevenshteinDistance('quiet', 'quite', 2)).toBe(1);
    expect(damerauLevenshteinDistance('affect', 'effect', 2)).toBe(1);
    expect(damerauLevenshteinDistance('cat', 'elephant', 2)).toBeGreaterThan(2);
  });

  it('highlights differing letters accurately in diffMask', () => {
    // adapt vs adopt -> index 2 ('o') differs
    expect(computeDiffMask('adapt', 'adopt')).toEqual([false, false, true, false, false]);
    // quiet vs quite -> last 2 transposed letters ('t','e') highlighted
    expect(computeDiffMask('quiet', 'quite')).toEqual([false, false, false, true, true]);
  });

  it('excludes same-word-family inflections while keeping true confusable words', async () => {
    expect(areSameWordFamily('adapt', 'adapted', { adapted: 'adapt' })).toBe(true);
    expect(areSameWordFamily('adapt', 'adopt', { adapted: 'adapt' })).toBe(false);

    const target = makeWord('1', 'adapt', ['v. 适应；改编']);
    const results = await findConfusableWords(target, [target]);
    const words = results.map((r) => r.word);
    expect(words).toContain('adopt');
    expect(words).toContain('adept');
    expect(words).not.toContain('adapts');
    expect(words).not.toContain('adapted');
  });

  it('finds cross-first-letter confusables (affect <-> effect) and mixes them into quiz distractors', async () => {
    const affect = makeWord('1', 'affect', ['v. 影响']);
    const book = [
      affect,
      makeWord('2', 'resilience', ['n. 韧性']),
      makeWord('3', 'pragmatic', ['adj. 务实的']),
      makeWord('4', 'eloquent', ['adj. 雄辩的']),
    ];

    const confusables = await findConfusableWords(affect, book);
    expect(confusables.some((c) => c.word === 'effect')).toBe(true);

    const q = buildEnglishToChineseQuestion(affect, book, [], 4, confusables);
    expect(q.choices).toHaveLength(4);
    const cfChoice = q.choices.find((c) => c.isConfusable);
    expect(cfChoice).toBeDefined();
    expect(cfChoice?.sourceWord).toBe('effect');
  });
});

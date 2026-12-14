import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  __clearDictCache,
  __setMockDictData,
  lookupSingleTerm,
  matchImportedItems,
} from '@/services/dictMatcher';

describe('dictMatcher', () => {
  beforeEach(() => {
    __setMockDictData({
      wordShards: {
        s: {
          study: {
            uk: 'ˈstʌdi',
            us: 'ˈstʌdi',
            tr: ['n. 学习；研究', 'v. 学习'],
            ex: [['She studies hard.', '她学习很努力。']],
            ox: 1,
          },
        },
        c: {
          cancel: {
            uk: 'ˈkænsl',
            us: 'ˈkænsl',
            tr: ['v. 取消'],
            ox: 1,
          },
        },
      },
      phraseShards: {
        l: {
          'look forward to': {
            tr: ['期待；盼望'],
            ex: [['I look forward to seeing you.', '我期待见到你。']],
          },
        },
        b: {
          'break the ice': {
            tr: ['打破僵局'],
          },
        },
      },
      lemmaMap: {
        studies: 'study',
        cancelled: 'cancel',
        looked: 'look',
        breaking: 'break',
      },
    });
  });

  afterEach(() => {
    __clearDictCache();
  });

  it('matches exact words and Oxford flag', async () => {
    const res = await lookupSingleTerm('  Study  ');
    expect(res.matchStatus).toBe('exact');
    expect(res.entry?.ox).toBe(1);
    expect(res.entry?.tr).toContain('n. 学习；研究');
  });

  it('matches inflected words via lemma-map', async () => {
    const res1 = await lookupSingleTerm('studies');
    expect(res1.matchStatus).toBe('lemma');
    expect(res1.matchedLemma).toBe('study');
    expect(res1.entry?.us).toBe('ˈstʌdi');

    const res2 = await lookupSingleTerm('cancelled');
    expect(res2.matchStatus).toBe('lemma');
    expect(res2.matchedLemma).toBe('cancel');
  });

  it('matches exact multi-word phrases', async () => {
    const res = await lookupSingleTerm('  look   forward   to ');
    expect(res.matchStatus).toBe('exact');
    expect(res.entry?.tr?.[0]).toBe('期待；盼望');
  });

  it('matches inflected verb phrases by lemmatizing the first verb', async () => {
    const res1 = await lookupSingleTerm('looked forward to');
    expect(res1.matchStatus).toBe('lemma');
    expect(res1.matchedLemma).toBe('look forward to');
    expect(res1.entry?.tr?.[0]).toBe('期待；盼望');

    const res2 = await lookupSingleTerm('breaking the ice');
    expect(res2.matchStatus).toBe('lemma');
    expect(res2.matchedLemma).toBe('break the ice');
  });

  it('marks unknown words as unmatched and respects conflict strategy', async () => {
    const matched = await matchImportedItems(
      [
        { word: 'study', importedTrans: ['自定义释义'], importedSentences: [] },
        { word: 'xyzunknownword', importedTrans: [], importedSentences: [] },
      ],
      { conflictStrategy: 'prefer-imported' },
    );

    expect(matched[0].trans).toEqual(['自定义释义']);
    expect(matched[0].matchStatus).toBe('exact');
    expect(matched[1].matchStatus).toBe('unmatched');
    expect(matched[1].trans).toEqual([]);
  });
});

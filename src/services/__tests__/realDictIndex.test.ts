import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { __clearDictCache, __setMockDictData, lookupSingleTerm } from '@/services/dictMatcher';
import type { DictShardEntry } from '@/types';

const DICT_DIR = path.resolve(process.cwd(), 'public', 'dict-index');

function readJson<T>(...parts: string[]): T {
  return JSON.parse(fs.readFileSync(path.join(DICT_DIR, ...parts), 'utf-8')) as T;
}

describe('Real offline dict-index integration', () => {
  beforeEach(() => {
    __setMockDictData({
      wordShards: {
        r: readJson<Record<string, DictShardEntry>>('r.json'),
        s: readJson<Record<string, DictShardEntry>>('s.json'),
        c: readJson<Record<string, DictShardEntry>>('c.json'),
      },
      phraseShards: {
        l: readJson<Record<string, DictShardEntry>>('phrases', 'l.json'),
        b: readJson<Record<string, DictShardEntry>>('phrases', 'b.json'),
        m: readJson<Record<string, DictShardEntry>>('phrases', 'm.json'),
        t: readJson<Record<string, DictShardEntry>>('phrases', 't.json'),
      },
      lemmaMap: readJson<Record<string, string>>('lemma-map.json'),
    });
  });

  afterEach(() => {
    __clearDictCache();
  });

  it('matches real words, lemmatized words, phrases, and lemmatized phrases from built shards', async () => {
    const resilience = await lookupSingleTerm('resilience');
    expect(resilience.matchStatus).toBe('exact');
    expect(resilience.entry?.tr?.length).toBeGreaterThan(0);

    const studies = await lookupSingleTerm('studies');
    expect(['exact', 'lemma']).toContain(studies.matchStatus);
    expect(studies.entry?.tr?.length).toBeGreaterThan(0);

    const cancelled = await lookupSingleTerm('cancelled');
    expect(['exact', 'lemma']).toContain(cancelled.matchStatus);
    expect(cancelled.entry?.tr?.length).toBeGreaterThan(0);

    const study = await lookupSingleTerm('study');
    expect(study.matchStatus).toBe('exact');
    expect(study.entry?.ox).toBe(1);

    const lookForward = await lookupSingleTerm('look forward to');
    expect(lookForward.matchStatus).toBe('exact');
    expect(lookForward.entry?.tr?.length).toBeGreaterThan(0);
    expect(lookForward.entry?.ex?.length).toBeGreaterThan(0);

    const lookedForward = await lookupSingleTerm('looked forward to');
    expect(lookedForward.matchStatus).toBe('lemma');
    expect(lookedForward.matchedLemma).toBe('look forward to');

    const breakIce = await lookupSingleTerm('break the ice');
    expect(breakIce.matchStatus).toBe('exact');
    expect(breakIce.entry?.tr?.length).toBeGreaterThan(0);

    const makeDiff = await lookupSingleTerm('make a difference');
    expect(makeDiff.matchStatus).toBe('exact');

    const takeGranted = await lookupSingleTerm('take for granted');
    expect(takeGranted.matchStatus).toBe('exact');
  });
});

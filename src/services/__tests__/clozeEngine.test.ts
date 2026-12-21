import { describe, expect, it } from 'vitest';
import { buildClozeTaskSync } from '@/services/clozeEngine';
import type { WordEntry } from '@/types';

function makeWord(
  word: string,
  sentences: { en: string; zh: string }[],
  entryType: 'word' | 'phrase' = 'word',
): WordEntry {
  return {
    id: `id-${word}`,
    bookId: 'b1',
    chapterIndex: 0,
    orderIndex: 0,
    word,
    entryType,
    ukphone: '',
    usphone: '',
    trans: ['测试释义'],
    sentences,
    isOxford: false,
    matchStatus: 'exact',
  };
}

describe('clozeEngine', () => {
  it('matches exact word boundary in Level 1', () => {
    const entry = makeWord('adapt', [
      { en: 'Species must adapt to a changing climate.', zh: '物种必须适应不断变化的气候。' },
    ]);
    const task = buildClozeTaskSync(entry, {});
    expect(task.mode).toBe('sentence');
    expect(task.prefix).toBe('Species must ');
    expect(task.blankTarget).toBe('adapt');
    expect(task.suffix).toBe(' to a changing climate.');
    expect(task.isInflected).toBe(false);
    expect(task.sentenceZh).toBe('物种必须适应不断变化的气候。');
  });

  it('matches inflected word forms in Level 2 using lemmaMap and heuristic rules', () => {
    const entry1 = makeWord('cancel', [
      { en: 'Our flight was cancelled due to heavy snow.', zh: '由于大雪，我们的航班被取消了。' },
    ]);
    const task1 = buildClozeTaskSync(entry1, { cancelled: 'cancel' });
    expect(task1.mode).toBe('sentence');
    expect(task1.blankTarget).toBe('cancelled');
    expect(task1.isInflected).toBe(true);
    expect(task1.prefix).toBe('Our flight was ');

    // Also works via heuristic stemmer even when lemmaMap does not contain the entry
    const entry2 = makeWord('study', [
      { en: 'She studied linguistics in London.', zh: '她在伦敦学习语言学。' },
    ]);
    const task2 = buildClozeTaskSync(entry2, {});
    expect(task2.mode).toBe('sentence');
    expect(task2.blankTarget).toBe('studied');
    expect(task2.isInflected).toBe(true);
  });

  it('matches multi-word phrases case-insensitively', () => {
    const phrase = makeWord(
      'make a difference',
      [{ en: 'Small daily habits can Make a Difference over time.', zh: '每天的小习惯日积月累也能带来改变。' }],
      'phrase',
    );
    const task = buildClozeTaskSync(phrase, {});
    expect(task.mode).toBe('sentence');
    expect(task.blankTarget).toBe('Make a Difference');
    expect(task.isInflected).toBe(false);
  });

  it('gracefully falls back when no sentence contains the target word', () => {
    const entry = makeWord('ephemeral', [
      { en: 'Beauty fades quickly in spring.', zh: '春光易逝。' },
    ]);
    const task = buildClozeTaskSync(entry, {});
    expect(task.mode).toBe('fallback');
    expect(task.blankTarget).toBe('ephemeral');
  });
});

import { describe, expect, it } from 'vitest';
import { buildEnglishToChineseQuestion, formatQuizOptionText } from '@/services/quizEngine';
import type { WordEntry } from '@/types';

function makeWord(
  id: string,
  word: string,
  trans: string[],
  entryType: 'word' | 'phrase' = 'word',
): WordEntry {
  return {
    id,
    bookId: 'b1',
    chapterIndex: 0,
    orderIndex: 0,
    word,
    entryType,
    ukphone: '',
    usphone: '',
    trans,
    sentences: [],
    isOxford: false,
    matchStatus: 'exact',
  };
}

describe('quizEngine', () => {
  it('formats primary Chinese meanings cleanly and falls back when empty', () => {
    expect(formatQuizOptionText({ trans: ['n. 论文', 'v. 论述', 'adj. 学术的'] })).toBe(
      'n. 论文；v. 论述',
    );
    expect(formatQuizOptionText({ trans: [] })).toBe('暂无释义');
  });

  it('builds 4 unique choices with exactly 1 correct answer from the wordbook pool', () => {
    const pool = [
      makeWord('1', 'resilience', ['n. 韧性；恢复力']),
      makeWord('2', 'ambitious', ['adj. 有雄心的；有抱负的']),
      makeWord('3', 'pragmatic', ['adj. 务实的；实用主义的']),
      makeWord('4', 'eloquent', ['adj. 雄辩的；有口才的']),
      makeWord('5', 'duplicate-meaning', ['n. 韧性；恢复力']),
    ];

    const q = buildEnglishToChineseQuestion(pool[0], pool);
    expect(q.choices).toHaveLength(4);
    expect(q.choices.filter((c) => c.isCorrect)).toHaveLength(1);
    expect(q.choices.find((c) => c.id === q.correctChoiceId)?.text).toBe('n. 韧性；恢复力');

    // No duplicate texts across the 4 options
    const texts = new Set(q.choices.map((c) => c.text));
    expect(texts.size).toBe(4);
  });

  it('guarantees 4 distinct options via fallback pool even for a single-word book', () => {
    const single = makeWord('only', 'ephemeral', ['adj. 短暂的；转瞬即逝的']);
    const q = buildEnglishToChineseQuestion(single, [single]);
    expect(q.choices).toHaveLength(4);
    expect(q.choices.filter((c) => c.isCorrect)).toHaveLength(1);
    expect(new Set(q.choices.map((c) => c.text)).size).toBe(4);
  });
});

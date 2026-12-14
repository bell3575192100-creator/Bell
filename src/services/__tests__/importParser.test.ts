import { describe, expect, it } from 'vitest';
import { parseJsonContent, parsePlainText } from '@/services/importParser';

describe('importParser', () => {
  it('parses words and multi-word phrases without breaking phrase spaces', () => {
    const input = `
      1. resilience
      2. look forward to
      break the ice | 打破僵局
      take for granted\t认为理所当然
      state-of-the-art, 最先进的
      make a difference 带来改变
      resilience
    `;
    const items = parsePlainText(input);
    expect(items.map((x) => x.word)).toEqual([
      'resilience',
      'look forward to',
      'break the ice',
      'take for granted',
      'state-of-the-art',
      'make a difference',
    ]);
    expect(items[2].importedTrans).toEqual(['打破僵局']);
    expect(items[3].importedTrans).toEqual(['认为理所当然']);
    expect(items[4].importedTrans).toEqual(['最先进的']);
    expect(items[5].importedTrans).toEqual(['带来改变']);
  });

  it('parses Qwerty Learner and englishPhrase.json formats', () => {
    const qwertyJson = JSON.stringify([
      { name: 'ambitious', trans: ['adj. 有抱负的'], usphone: 'æmˈbɪʃəs' },
    ]);
    const r1 = parseJsonContent(qwertyJson);
    expect(r1).toHaveLength(1);
    expect(r1[0].word).toBe('ambitious');
    expect(r1[0].importedUsPhone).toBe('æmˈbɪʃəs');

    const phraseJson = JSON.stringify([
      {
        phrase: 'I dare say',
        translations: [
          {
            sCN: '我敢说',
            sentence: 'I dare say it will rain.',
            tran: '我敢说要下雨了。',
          },
        ],
      },
    ]);
    const r2 = parseJsonContent(phraseJson);
    expect(r2).toHaveLength(1);
    expect(r2[0].word).toBe('I dare say');
    expect(r2[0].importedTrans).toEqual(['我敢说']);
    expect(r2[0].importedSentences[0]).toEqual({
      en: 'I dare say it will rain.',
      zh: '我敢说要下雨了。',
    });
  });
});

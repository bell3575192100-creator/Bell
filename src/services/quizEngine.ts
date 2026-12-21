import type { WordEntry } from '@/types';
import type { ConfusableWordItem } from '@/services/confusableService';
import { shuffleArray } from '@/services/typingEngine';

export interface QuizChoice {
  id: string;
  text: string;
  isCorrect: boolean;
  sourceWord?: string;
  isConfusable?: boolean;
}

export interface QuizQuestion {
  entry: WordEntry;
  choices: QuizChoice[];
  correctChoiceId: string;
}

const FALLBACK_DISTRACTORS: string[] = [
  'n. 策略；战略计划',
  'v. 评估；评价；估算',
  'adj. 显著的；有重大意义的',
  'v. 缓解；减轻；缓和',
  'n. 假设；假说',
  'adj. 不可或缺的；必要的',
  'v. 维持；支撑；保持',
  'n. 观点；视角；透视',
  'adj. 全面的；综合性的',
  'v. 促进；推动；使便利',
  'n. 现象；奇迹',
  'adj. 模糊的；模棱两可的',
  'v. 归因于；把……归于',
  'n. 门槛；开端；界限',
  'adj. 一致的；始终如一的',
  'v. 整合；使成为一体',
  'n. 优先事项；优先权',
  'adj. 脆弱的；易受伤害的',
  'v. 阐述；详尽说明',
  'n. 妥协；折中方案',
  '导致；引起；造成',
  '利用；充分利用',
  '与……一致；符合',
  '考虑；把……计算在内',
];

/**
 * Format a concise, clean Chinese meaning string for a multiple-choice option.
 */
export function formatQuizOptionText(entry: Pick<WordEntry, 'trans'>): string {
  const cleaned = (entry.trans ?? [])
    .map((t) => t.trim())
    .filter(Boolean);
  if (cleaned.length === 0) return '暂无释义';
  const joined = cleaned.slice(0, 2).join('；');
  return joined.length > 56 ? `${joined.slice(0, 55)}…` : joined;
}

function normalizeMeaningKey(text: string): string {
  return text.toLowerCase().replace(/[\s；;，,。、.]/g, '');
}

/**
 * Build a 4-option English-to-Chinese multiple-choice question for `target`.
 * Distractors are selected in priority order:
 * 0. Up to 2 high-value visually confusable words from `confusablePool` (marked `isConfusable: true`)
 * 1. Same-type entries from `primaryPool` (e.g., current wordbook)
 * 2. Remaining entries from `primaryPool`
 * 3. Entries from `secondaryPool` (e.g., other wordbooks in local DB)
 * 4. Curated built-in fallback meanings so 4 distinct choices are always guaranteed.
 */
export function buildEnglishToChineseQuestion(
  target: WordEntry,
  primaryPool: WordEntry[],
  secondaryPool: WordEntry[] = [],
  optionCount = 4,
  confusablePool: ConfusableWordItem[] = [],
): QuizQuestion {
  const desiredCount = Math.max(2, Math.min(6, optionCount));
  const correctText = formatQuizOptionText(target);
  const usedMeanings = new Set<string>([normalizeMeaningKey(correctText)]);
  const targetWordKey = target.word.trim().toLowerCase();

  const distractors: QuizChoice[] = [];

  // Priority 0: mix up to 2 high-value confusable word distractors
  if (confusablePool.length > 0) {
    const maxConfusable = Math.min(2, desiredCount - 1);
    const shuffledConfusables = shuffleArray(confusablePool);
    for (const item of shuffledConfusables) {
      if (distractors.length >= maxConfusable) break;
      if (item.word.trim().toLowerCase() === targetWordKey) continue;
      const text = formatQuizOptionText({ trans: item.trans });
      if (text === '暂无释义') continue;
      const key = normalizeMeaningKey(text);
      if (usedMeanings.has(key)) continue;
      usedMeanings.add(key);
      distractors.push({
        id: `cf-${item.word}`,
        text,
        isCorrect: false,
        sourceWord: item.word,
        isConfusable: true,
      });
    }
  }

  const tryAddFromPool = (pool: WordEntry[], matchEntryType: boolean) => {
    if (distractors.length >= desiredCount - 1) return;
    const candidates = shuffleArray(pool);
    for (const item of candidates) {
      if (distractors.length >= desiredCount - 1) break;
      if (item.id === target.id) continue;
      if (item.word.trim().toLowerCase() === targetWordKey) continue;
      if (matchEntryType && item.entryType !== target.entryType) continue;
      const text = formatQuizOptionText(item);
      if (text === '暂无释义') continue;
      const key = normalizeMeaningKey(text);
      if (usedMeanings.has(key)) continue;
      usedMeanings.add(key);
      distractors.push({
        id: `d-${item.id}`,
        text,
        isCorrect: false,
        sourceWord: item.word,
      });
    }
  };

  // Priority 1: same entry type in current book
  tryAddFromPool(primaryPool, true);
  // Priority 2: any entry type in current book
  tryAddFromPool(primaryPool, false);
  // Priority 3: same entry type in other books
  tryAddFromPool(secondaryPool, true);
  // Priority 4: any entry type in other books
  tryAddFromPool(secondaryPool, false);

  // Priority 5: curated fallback distractors
  if (distractors.length < desiredCount - 1) {
    const fallbacks = shuffleArray(FALLBACK_DISTRACTORS);
    for (let i = 0; i < fallbacks.length && distractors.length < desiredCount - 1; i++) {
      const text = fallbacks[i];
      const key = normalizeMeaningKey(text);
      if (usedMeanings.has(key)) continue;
      usedMeanings.add(key);
      distractors.push({
        id: `fb-${i}`,
        text,
        isCorrect: false,
      });
    }
  }

  const correctChoiceId = `c-${target.id}`;
  const correctChoice: QuizChoice = {
    id: correctChoiceId,
    text: correctText,
    isCorrect: true,
    sourceWord: target.word,
  };

  const choices = shuffleArray([correctChoice, ...distractors]);

  return {
    entry: target,
    choices,
    correctChoiceId,
  };
}

import { loadLemmaMap } from '@/services/dictMatcher';
import type { WordEntry } from '@/types';

export interface ClozeSentenceTask {
  entry: WordEntry;
  mode: 'sentence' | 'fallback';
  prefix: string;
  blankTarget: string;
  suffix: string;
  isInflected: boolean;
  sentenceZh: string;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Generate plausible base-form candidates for an English surface token
 * (handles regular plurals, past tenses, doubled consonants like cancelled -> cancel,
 * dropped silent-e like making -> make, and -ies/-ied -> -y).
 */
function heuristicLemmaCandidates(tokenLower: string): string[] {
  const out: string[] = [];
  if (tokenLower.length < 3) return out;

  if (tokenLower.endsWith('ies') && tokenLower.length > 4) {
    out.push(`${tokenLower.slice(0, -3)}y`);
  }
  if (tokenLower.endsWith('ied') && tokenLower.length > 4) {
    out.push(`${tokenLower.slice(0, -3)}y`);
  }
  if (tokenLower.endsWith('es') && tokenLower.length > 3) {
    out.push(tokenLower.slice(0, -2));
  }
  if (tokenLower.endsWith('s') && !tokenLower.endsWith('ss') && tokenLower.length > 3) {
    out.push(tokenLower.slice(0, -1));
  }
  if (tokenLower.endsWith('ed') && tokenLower.length > 3) {
    const stem = tokenLower.slice(0, -2);
    out.push(stem);
    out.push(`${stem}e`);
    // Doubled final consonant: cancelled -> cancel, stopped -> stop
    if (stem.length >= 2 && stem[stem.length - 1] === stem[stem.length - 2]) {
      out.push(stem.slice(0, -1));
    }
  }
  if (tokenLower.endsWith('ing') && tokenLower.length > 4) {
    const stem = tokenLower.slice(0, -3);
    out.push(stem);
    out.push(`${stem}e`);
    if (stem.length >= 2 && stem[stem.length - 1] === stem[stem.length - 2]) {
      out.push(stem.slice(0, -1));
    }
  }
  if (tokenLower.endsWith('er') && tokenLower.length > 4) {
    const stem = tokenLower.slice(0, -2);
    out.push(stem, `${stem}e`);
  }
  if (tokenLower.endsWith('est') && tokenLower.length > 5) {
    const stem = tokenLower.slice(0, -3);
    out.push(stem, `${stem}e`);
  }
  return out;
}

function tokenMatchesBaseWord(
  token: string,
  targetWordLower: string,
  lemmaMap: Record<string, string>,
): boolean {
  const lower = token.toLowerCase();
  if (lower === targetWordLower) return true;
  const mapped = lemmaMap[lower]?.toLowerCase();
  if (mapped && mapped === targetWordLower) return true;
  return heuristicLemmaCandidates(lower).includes(targetWordLower);
}

/**
 * Synchronously build a Cloze task from `entry.sentences` using two-level matching:
 * - Level 1: exact word-boundary / phrase match
 * - Level 2: inflected word match via lemmaMap + rule-based stemmer (e.g. cancel -> cancelled)
 * - Fallback: graceful downgrade when no matching sentence is available.
 */
export function buildClozeTaskSync(
  entry: WordEntry,
  lemmaMap: Record<string, string> = {},
): ClozeSentenceTask {
  const cleanWord = entry.word.trim();
  const targetLower = cleanWord.toLowerCase();
  const sentences = (entry.sentences ?? []).filter((s) => s.en && s.en.trim().length > 0);

  if (cleanWord && sentences.length > 0) {
    // Level 1: exact match (word boundary for single words, case-insensitive substring for phrases)
    const exactRegex =
      entry.entryType === 'phrase' || cleanWord.includes(' ')
        ? new RegExp(escapeRegExp(cleanWord), 'i')
        : new RegExp(`\\b${escapeRegExp(cleanWord)}\\b`, 'i');

    for (const s of sentences) {
      const m = exactRegex.exec(s.en);
      if (m && m.index !== undefined) {
        const matched = m[0];
        return {
          entry,
          mode: 'sentence',
          prefix: s.en.slice(0, m.index),
          blankTarget: matched,
          suffix: s.en.slice(m.index + matched.length),
          isInflected: false,
          sentenceZh: s.zh ?? '',
        };
      }
    }

    // Level 2: inflected form match for single words
    if (entry.entryType === 'word' && !cleanWord.includes(' ')) {
      const tokenRegex = /[A-Za-z]+(?:-[A-Za-z]+)*/g;
      for (const s of sentences) {
        let match: RegExpExecArray | null;
        tokenRegex.lastIndex = 0;
        while ((match = tokenRegex.exec(s.en)) !== null) {
          const surface = match[0];
          if (tokenMatchesBaseWord(surface, targetLower, lemmaMap)) {
            return {
              entry,
              mode: 'sentence',
              prefix: s.en.slice(0, match.index),
              blankTarget: surface,
              suffix: s.en.slice(match.index + surface.length),
              isInflected: surface.toLowerCase() !== targetLower,
              sentenceZh: s.zh ?? '',
            };
          }
        }
      }
    }
  }

  return {
    entry,
    mode: 'fallback',
    prefix: '',
    blankTarget: cleanWord,
    suffix: '',
    isInflected: false,
    sentenceZh: '',
  };
}

/**
 * Async Cloze task builder that loads `/dict-index/lemma-map.json` (cached in memory).
 */
export async function buildClozeTask(entry: WordEntry): Promise<ClozeSentenceTask> {
  const lemmaMap = await loadLemmaMap();
  return buildClozeTaskSync(entry, lemmaMap);
}

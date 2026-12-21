import { loadLemmaMap, loadWordShard } from '@/services/dictMatcher';
import type { WordEntry } from '@/types';

export interface ConfusableWordItem {
  word: string;
  trans: string[];
  ukphone?: string;
  usphone?: string;
  distance: 1 | 2;
  isOxford: boolean;
  inCurrentBook: boolean;
  diffMask: boolean[];
}

const MAX_CACHE_SIZE = 400;
const confusableCache = new Map<string, ConfusableWordItem[]>();

/** Companion first-letter shards commonly confused visually or phonetically */
const FIRST_LETTER_NEIGHBORS: Record<string, string[]> = {
  a: ['e'],
  e: ['a', 'i'],
  i: ['e'],
  o: ['u'],
  u: ['o'],
  c: ['s', 'k'],
  s: ['c'],
  k: ['c'],
  f: ['p'],
  p: ['f'],
  g: ['j'],
  j: ['g'],
};

/**
 * Optimal String Alignment (Damerau-Levenshtein) distance with fast early pruning.
 * Supports adjacent transposition (e.g. quiet <-> quite, angel <-> angle) as distance 1.
 * Returns a number > maxDist if distance exceeds maxDist.
 */
export function damerauLevenshteinDistance(a: string, b: string, maxDist = 2): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > maxDist) return maxDist + 1;
  if (a === b) return 0;

  const prev2 = new Int32Array(n + 1);
  const prev1 = new Int32Array(n + 1);
  const curr = new Int32Array(n + 1);

  for (let j = 0; j <= n; j++) prev1[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const ca = a.charCodeAt(i - 1);

    for (let j = 1; j <= n; j++) {
      const cb = b.charCodeAt(j - 1);
      const cost = ca === cb ? 0 : 1;
      let val = Math.min(
        prev1[j] + 1,        // deletion
        curr[j - 1] + 1,     // insertion
        prev1[j - 1] + cost, // substitution
      );
      if (
        i > 1 &&
        j > 1 &&
        ca === b.charCodeAt(j - 2) &&
        a.charCodeAt(i - 2) === cb
      ) {
        val = Math.min(val, prev2[j - 2] + 1); // adjacent transposition
      }
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }

    if (rowMin > maxDist) return maxDist + 1;

    for (let j = 0; j <= n; j++) {
      prev2[j] = prev1[j];
      prev1[j] = curr[j];
    }
  }

  return prev1[n];
}

/**
 * Compute a boolean mask over `candidate` marking characters that differ from `target`
 * (substitutions, insertions, or adjacent transpositions) for visual diff highlighting.
 */
export function computeDiffMask(target: string, candidate: string): boolean[] {
  const a = target.toLowerCase();
  const b = candidate.toLowerCase();
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
    }
  }

  const mask = new Array<boolean>(n).fill(false);
  let i = m;
  let j = n;
  while (i > 0 || j > 0) {
    if (
      i > 1 &&
      j > 1 &&
      a[i - 1] === b[j - 2] &&
      a[i - 2] === b[j - 1] &&
      a[i - 1] !== b[j - 1] &&
      dp[i][j] === dp[i - 2][j - 2] + 1
    ) {
      mask[j - 1] = true;
      mask[j - 2] = true;
      i -= 2;
      j -= 2;
    } else if (i > 0 && j > 0 && a[i - 1] === b[j - 1] && dp[i][j] === dp[i - 1][j - 1]) {
      i -= 1;
      j -= 1;
    } else if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
      mask[j - 1] = true;
      i -= 1;
      j -= 1;
    } else if (j > 0 && dp[i][j] === dp[i][j - 1] + 1) {
      mask[j - 1] = true;
      j -= 1;
    } else {
      i -= 1;
    }
  }
  return mask;
}

function getRootStem(word: string, lemmaMap: Record<string, string>): string {
  const lower = word.toLowerCase();
  const mapped = lemmaMap[lower];
  if (mapped) return mapped.toLowerCase();
  // Heuristic suffix stripping for inflectional forms not in lemma-map
  if (lower.length > 4 && lower.endsWith('ies')) return `${lower.slice(0, -3)}y`;
  if (lower.length > 4 && lower.endsWith('ied')) return `${lower.slice(0, -3)}y`;
  if (lower.length > 4 && lower.endsWith('ing')) return lower.slice(0, -3);
  if (lower.length > 3 && lower.endsWith('ed')) return lower.slice(0, -2);
  if (lower.length > 3 && lower.endsWith('es')) return lower.slice(0, -2);
  if (lower.length > 3 && lower.endsWith('s') && !lower.endsWith('ss') && !lower.endsWith('us') && !lower.endsWith('is')) {
    return lower.slice(0, -1);
  }
  return lower;
}

export function areSameWordFamily(
  wordA: string,
  wordB: string,
  lemmaMap: Record<string, string>,
): boolean {
  const a = wordA.toLowerCase();
  const b = wordB.toLowerCase();
  if (a === b) return true;
  const lemmaA = (lemmaMap[a] ?? a).toLowerCase();
  const lemmaB = (lemmaMap[b] ?? b).toLowerCase();
  if (lemmaA === lemmaB || lemmaA === b || lemmaB === a) return true;
  const stemA = getRootStem(a, lemmaMap);
  const stemB = getRootStem(b, lemmaMap);
  if (stemA === stemB && stemA.length >= 3) return true;
  // Direct regular plural / past / comparative suffix (e.g. adapt vs adapts, adapted, adapter)
  const shorter = a.length < b.length ? a : b;
  const longer = a.length < b.length ? b : a;
  if (longer.startsWith(shorter)) {
    const tail = longer.slice(shorter.length);
    if (['s', 'es', 'd', 'ed', 'er', 'r', 'ly', 'y'].includes(tail)) return true;
  }
  return false;
}

function isPureSimpleTransposition(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const diffs: number[] = [];
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) diffs.push(i);
    if (diffs.length > 2) return false;
  }
  return (
    diffs.length === 2 &&
    diffs[1] === diffs[0] + 1 &&
    a[diffs[0]] === b[diffs[1]] &&
    a[diffs[1]] === b[diffs[0]]
  );
}

export function __clearConfusableCache(): void {
  confusableCache.clear();
}

/**
 * Find up to `limit` visually confusable words (Damerau-Levenshtein <= 1 or 2)
 * using current wordbook entries + local offline dictionary shards.
 * Pure frontend, cached via LRU map, excludes same-word-family inflections.
 */
export async function findConfusableWords(
  entry: Pick<WordEntry, 'word' | 'entryType' | 'bookId'>,
  currentBookWords: WordEntry[] = [],
  options: { limit?: number } = {},
): Promise<ConfusableWordItem[]> {
  const limit = options.limit ?? 4;
  if (entry.entryType !== 'word') return [];

  const target = entry.word.trim().toLowerCase();
  if (target.length < 3 || !/^[a-z-]+$/.test(target)) return [];

  const cacheKey = `${entry.bookId || 'none'}:${target}:${currentBookWords.length}:${limit}`;
  const cached = confusableCache.get(cacheKey);
  if (cached) {
    // Refresh LRU position
    confusableCache.delete(cacheKey);
    confusableCache.set(cacheKey, cached);
    return cached;
  }

  const maxDist: 1 | 2 = target.length <= 4 ? 1 : 2;
  const lemmaMap = await loadLemmaMap();

  const candidateMap = new Map<
    string,
    {
      item: ConfusableWordItem;
      score: number;
    }
  >();

  const considerCandidate = (cand: {
    word: string;
    trans: string[];
    ukphone?: string;
    usphone?: string;
    isOxford: boolean;
    inCurrentBook: boolean;
  }) => {
    const clean = cand.word.trim().toLowerCase();
    if (!clean || clean === target) return;
    if (clean.length < 3 || !/^[a-z-]+$/.test(clean)) return;
    if (Math.abs(clean.length - target.length) > maxDist) return;
    const validTrans = (cand.trans ?? []).map((t) => t.trim()).filter(Boolean);
    if (validTrans.length === 0) return;

    const dist = damerauLevenshteinDistance(target, clean, maxDist);
    if (dist < 1 || dist > maxDist) return;
    if (areSameWordFamily(target, clean, lemmaMap)) return;

    const existing = candidateMap.get(clean);
    if (existing) {
      if (cand.inCurrentBook && !existing.item.inCurrentBook) {
        existing.item.inCurrentBook = true;
        existing.score += 40;
      }
      return;
    }

    let score = 0;
    if (cand.inCurrentBook) score += 40;
    score += dist === 1 ? 30 : 10;
    if (cand.isOxford) score += 20;
    const sameEndpoints =
      clean[0] === target[0] && clean[clean.length - 1] === target[target.length - 1];
    if (sameEndpoints || isPureSimpleTransposition(target, clean)) {
      score += 15;
    }

    candidateMap.set(clean, {
      score,
      item: {
        word: cand.word.trim(),
        trans: validTrans,
        ukphone: cand.ukphone,
        usphone: cand.usphone,
        distance: dist as 1 | 2,
        isOxford: cand.isOxford,
        inCurrentBook: cand.inCurrentBook,
        diffMask: computeDiffMask(target, cand.word.trim()),
      },
    });
  };

  // Layer 1: Full current wordbook (0ms, catches all cross-first-letter pairs like affect/effect)
  for (const w of currentBookWords) {
    if (w.entryType !== 'word') continue;
    considerCandidate({
      word: w.word,
      trans: w.trans,
      ukphone: w.ukphone,
      usphone: w.usphone,
      isOxford: w.isOxford,
      inCurrentBook: true,
    });
  }

  // Layer 2: Same first-letter shard + common confusable initial-letter neighbor shards
  const firstLetter = target[0];
  const shardsToLoad = [firstLetter, ...(FIRST_LETTER_NEIGHBORS[firstLetter] ?? [])];
  const shards = await Promise.all(shardsToLoad.map((letter) => loadWordShard(letter)));

  for (const shard of shards) {
    for (const [key, val] of Object.entries(shard)) {
      if (Math.abs(key.length - target.length) > maxDist) continue;
      considerCandidate({
        word: key,
        trans: val.tr ?? [],
        ukphone: val.uk,
        usphone: val.us,
        isOxford: Boolean(val.ox),
        inCurrentBook: false,
      });
    }
  }

  const ranked = Array.from(candidateMap.values())
    .sort((a, b) => b.score - a.score || a.item.distance - b.item.distance || a.item.word.localeCompare(b.item.word))
    .slice(0, limit)
    .map((x) => x.item);

  if (confusableCache.size >= MAX_CACHE_SIZE) {
    const oldestKey = confusableCache.keys().next().value;
    if (oldestKey !== undefined) confusableCache.delete(oldestKey);
  }
  confusableCache.set(cacheKey, ranked);

  return ranked;
}

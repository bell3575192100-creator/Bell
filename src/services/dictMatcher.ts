import { generateId } from '@/db/database';
import type {
  DictManifest,
  DictShardEntry,
  EntryType,
  MatchedImportItem,
  MatchStatus,
  ParsedImportItem,
  SentenceItem,
} from '@/types';

type ShardMap = Record<string, DictShardEntry>;
type LemmaMap = Record<string, string>;

const wordShardCache = new Map<string, ShardMap>();
const phraseShardCache = new Map<string, ShardMap>();
const inflightFetches = new Map<string, Promise<unknown>>();
let lemmaCache: LemmaMap | null = null;
let manifestCache: DictManifest | null = null;

function shardNameFor(term: string): string {
  const first = term.charAt(0).toLowerCase();
  return first >= 'a' && first <= 'z' ? first : 'other';
}

export function normalizeTerm(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function detectEntryType(raw: string): EntryType {
  return raw.trim().includes(' ') ? 'phrase' : 'word';
}

async function fetchJsonOnce<T>(url: string, fallback: T): Promise<T> {
  if (inflightFetches.has(url)) {
    return inflightFetches.get(url) as Promise<T>;
  }
  const promise = (async () => {
    try {
      const resp = await fetch(url);
      if (!resp.ok) return fallback;
      return (await resp.json()) as T;
    } catch {
      return fallback;
    } finally {
      inflightFetches.delete(url);
    }
  })();
  inflightFetches.set(url, promise);
  return promise;
}

export async function loadWordShard(letter: string): Promise<ShardMap> {
  const cached = wordShardCache.get(letter);
  if (cached) return cached;
  const data = await fetchJsonOnce<ShardMap>(`/dict-index/${letter}.json`, {});
  wordShardCache.set(letter, data);
  return data;
}

export async function loadPhraseShard(letter: string): Promise<ShardMap> {
  const cached = phraseShardCache.get(letter);
  if (cached) return cached;
  const data = await fetchJsonOnce<ShardMap>(`/dict-index/phrases/${letter}.json`, {});
  phraseShardCache.set(letter, data);
  return data;
}

export async function loadLemmaMap(): Promise<LemmaMap> {
  if (lemmaCache) return lemmaCache;
  lemmaCache = await fetchJsonOnce<LemmaMap>('/dict-index/lemma-map.json', {});
  return lemmaCache;
}

export async function loadDictManifest(): Promise<DictManifest | null> {
  if (manifestCache) return manifestCache;
  manifestCache = await fetchJsonOnce<DictManifest | null>('/dict-index/manifest.json', null);
  return manifestCache;
}

/** Inject custom shards/lemmas for unit tests */
export function __setMockDictData(data: {
  wordShards?: Record<string, ShardMap>;
  phraseShards?: Record<string, ShardMap>;
  lemmaMap?: LemmaMap;
}): void {
  wordShardCache.clear();
  phraseShardCache.clear();
  if (data.wordShards) {
    for (const [k, v] of Object.entries(data.wordShards)) {
      wordShardCache.set(k, v);
    }
  }
  if (data.phraseShards) {
    for (const [k, v] of Object.entries(data.phraseShards)) {
      phraseShardCache.set(k, v);
    }
  }
  lemmaCache = data.lemmaMap ?? null;
}

export function __clearDictCache(): void {
  wordShardCache.clear();
  phraseShardCache.clear();
  lemmaCache = null;
  manifestCache = null;
}

/** Rule-based fallback lemmatizer if a word isn't in lemma-map.json */
function heuristicBaseCandidates(word: string): string[] {
  const out: string[] = [];
  if (word.length <= 3) return out;
  if (word.endsWith('ies') && word.length > 4) {
    out.push(word.slice(0, -3) + 'y');
  }
  if (word.endsWith('ied') && word.length > 4) {
    out.push(word.slice(0, -3) + 'y');
  }
  if (word.endsWith('es') && word.length > 4) {
    out.push(word.slice(0, -2));
    out.push(word.slice(0, -1));
  }
  if (word.endsWith('s') && !word.endsWith('ss')) {
    out.push(word.slice(0, -1));
  }
  if (word.endsWith('ed') && word.length > 4) {
    out.push(word.slice(0, -2));
    out.push(word.slice(0, -1));
    // doubled consonant e.g. stopped -> stop, cancelled -> cancel
    if (word.length > 5 && word[word.length - 3] === word[word.length - 4]) {
      out.push(word.slice(0, -3));
    }
  }
  if (word.endsWith('ing') && word.length > 5) {
    out.push(word.slice(0, -3));
    out.push(word.slice(0, -3) + 'e');
    if (word.length > 6 && word[word.length - 4] === word[word.length - 5]) {
      out.push(word.slice(0, -4));
    }
  }
  return Array.from(new Set(out));
}

function toSentenceItems(ex?: [string, string][]): SentenceItem[] {
  if (!ex || ex.length === 0) return [];
  return ex
    .filter((pair) => Array.isArray(pair) && pair[0])
    .map(([en, zh]) => ({ en, zh: zh || '' }));
}

export interface SingleMatchResult {
  entry: DictShardEntry | null;
  matchStatus: MatchStatus;
  matchedLemma?: string;
}

export async function lookupSingleTerm(rawTerm: string): Promise<SingleMatchResult> {
  const norm = normalizeTerm(rawTerm);
  if (!norm) {
    return { entry: null, matchStatus: 'unmatched' };
  }

  const entryType = detectEntryType(norm);

  if (entryType === 'phrase') {
    // 1. Exact lookup in phrase shard
    const shard = await loadPhraseShard(shardNameFor(norm));
    if (shard[norm]) {
      return { entry: shard[norm], matchStatus: 'exact' };
    }

    // 2. Try first-word lemmatization for verb phrases (e.g. "looked forward to" -> "look forward to")
    const parts = norm.split(' ');
    const firstWord = parts[0];
    const rest = parts.slice(1).join(' ');
    const lemmaMap = await loadLemmaMap();
    const candidates: string[] = [];
    if (lemmaMap[firstWord]) {
      candidates.push(lemmaMap[firstWord]);
    }
    candidates.push(...heuristicBaseCandidates(firstWord));

    for (const baseFirst of Array.from(new Set(candidates))) {
      const candidatePhrase = `${baseFirst} ${rest}`;
      const candShard = await loadPhraseShard(shardNameFor(candidatePhrase));
      if (candShard[candidatePhrase]) {
        return {
          entry: candShard[candidatePhrase],
          matchStatus: 'lemma',
          matchedLemma: candidatePhrase,
        };
      }
    }

    // 3. Fallback: some hyphenated or compact phrases might live in word shards
    const wordShard = await loadWordShard(shardNameFor(norm));
    if (wordShard[norm]) {
      return { entry: wordShard[norm], matchStatus: 'exact' };
    }

    return { entry: null, matchStatus: 'unmatched' };
  }

  // Single word pipeline
  // 1. Exact lookup
  const shard = await loadWordShard(shardNameFor(norm));
  if (shard[norm]) {
    return { entry: shard[norm], matchStatus: 'exact' };
  }

  // 2. Lemma-map lookup
  const lemmaMap = await loadLemmaMap();
  const mappedLemma = lemmaMap[norm];
  if (mappedLemma) {
    const lemmaShard = await loadWordShard(shardNameFor(mappedLemma));
    if (lemmaShard[mappedLemma]) {
      return {
        entry: lemmaShard[mappedLemma],
        matchStatus: 'lemma',
        matchedLemma: mappedLemma,
      };
    }
  }

  // 3. Heuristic suffix lemmatization fallback
  for (const cand of heuristicBaseCandidates(norm)) {
    const candShard = await loadWordShard(shardNameFor(cand));
    if (candShard[cand]) {
      return {
        entry: candShard[cand],
        matchStatus: 'lemma',
        matchedLemma: cand,
      };
    }
  }

  return { entry: null, matchStatus: 'unmatched' };
}

export type TranslationConflictStrategy = 'prefer-imported' | 'prefer-dict';

export async function matchImportedItems(
  items: ParsedImportItem[],
  options: {
    conflictStrategy?: TranslationConflictStrategy;
    onProgress?: (done: number, total: number) => void;
  } = {},
): Promise<MatchedImportItem[]> {
  const strategy = options.conflictStrategy ?? 'prefer-imported';
  const total = items.length;

  // Pre-warm only the shards actually needed by this batch
  const neededWordShards = new Set<string>();
  const neededPhraseShards = new Set<string>();
  let needsLemma = false;

  for (const item of items) {
    const norm = normalizeTerm(item.word);
    if (!norm) continue;
    const letter = shardNameFor(norm);
    if (norm.includes(' ')) {
      neededPhraseShards.add(letter);
      needsLemma = true;
    } else {
      neededWordShards.add(letter);
      needsLemma = true;
    }
  }

  await Promise.all([
    ...Array.from(neededWordShards).map((l) => loadWordShard(l)),
    ...Array.from(neededPhraseShards).map((l) => loadPhraseShard(l)),
    needsLemma ? loadLemmaMap() : Promise.resolve({}),
  ]);

  const results: MatchedImportItem[] = [];
  for (let i = 0; i < total; i++) {
    const item = items[i];
    const cleanWord = item.word.trim().replace(/\s+/g, ' ');
    const entryType = detectEntryType(cleanWord);
    const { entry, matchStatus, matchedLemma } = await lookupSingleTerm(cleanWord);

    const dictTrans = entry?.tr ?? [];
    const importedTrans = item.importedTrans ?? [];
    let finalTrans: string[] = [];

    if (importedTrans.length > 0 && dictTrans.length > 0) {
      if (strategy === 'prefer-imported') {
        finalTrans = importedTrans;
      } else {
        finalTrans = Array.from(new Set([...dictTrans, ...importedTrans])).slice(0, 4);
      }
    } else if (importedTrans.length > 0) {
      finalTrans = importedTrans;
    } else {
      finalTrans = dictTrans;
    }

    const dictSentences = toSentenceItems(entry?.ex);
    const finalSentences =
      item.importedSentences.length > 0 ? item.importedSentences : dictSentences;

    const finalStatus: MatchStatus =
      matchStatus !== 'unmatched'
        ? matchStatus
        : importedTrans.length > 0
          ? 'manual'
          : 'unmatched';

    results.push({
      tempId: generateId('imp'),
      word: cleanWord,
      entryType,
      ukphone: item.importedUkPhone || entry?.uk || '',
      usphone: item.importedUsPhone || entry?.us || '',
      trans: finalTrans,
      sentences: finalSentences,
      isOxford: Boolean(entry?.ox),
      matchStatus: finalStatus,
      matchedLemma,
      importedTrans,
    });

    if (options.onProgress && (i % 25 === 0 || i === total - 1)) {
      options.onProgress(i + 1, total);
    }
  }

  return results;
}

/**
 * Optional online public dictionary API lookup for unmatched entries in the import preview table.
 */
export async function lookupOnlineFallback(term: string): Promise<{
  ukphone?: string;
  usphone?: string;
  trans: string[];
  sentences: SentenceItem[];
} | null> {
  const clean = term.trim();
  if (!clean) return null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean)}`,
      { signal: controller.signal },
    );
    clearTimeout(timer);
    if (!resp.ok) return null;

    const data = (await resp.json()) as Array<{
      phonetic?: string;
      phonetics?: Array<{ text?: string; audio?: string }>;
      meanings?: Array<{
        partOfSpeech?: string;
        definitions?: Array<{ definition?: string; example?: string }>;
      }>;
    }>;

    const first = data?.[0];
    if (!first) return null;

    let ukphone = '';
    let usphone = '';
    for (const p of first.phonetics ?? []) {
      const txt = (p.text ?? '').replace(/^\/|\/$/g, '').trim();
      if (!txt) continue;
      if (p.audio?.includes('-uk')) ukphone = ukphone || txt;
      else if (p.audio?.includes('-us')) usphone = usphone || txt;
      else if (!usphone) usphone = txt;
    }
    if (!usphone && first.phonetic) {
      usphone = first.phonetic.replace(/^\/|\/$/g, '').trim();
    }

    const trans: string[] = [];
    const sentences: SentenceItem[] = [];
    for (const m of first.meanings ?? []) {
      const pos = m.partOfSpeech ? `${m.partOfSpeech.slice(0, 4)}. ` : '';
      for (const def of m.definitions ?? []) {
        if (def.definition && trans.length < 3) {
          trans.push(`${pos}${def.definition}`);
        }
        if (def.example && sentences.length < 2) {
          sentences.push({ en: def.example, zh: '' });
        }
      }
    }

    if (trans.length === 0 && !usphone && !ukphone) return null;
    return { ukphone, usphone, trans, sentences };
  } catch {
    return null;
  }
}

import Dexie, { type Table } from 'dexie';
import {
  compactChaptersWithLocks,
  countChaptersFromWords,
  normalizeChallengeRecords,
  normalizeChapterNames,
  splitByFixedSizeWithLocks,
} from '@/services/chapterManager';
import type {
  ChapterChallengeRecord,
  DailyLog,
  MistakeRecord,
  WordBook,
  WordEntry,
  WordProgress,
} from '@/types';

export class TypeQwertyDB extends Dexie {
  books!: Table<WordBook, string>;
  words!: Table<WordEntry, string>;
  progress!: Table<WordProgress, string>;
  mistakes!: Table<MistakeRecord, string>;
  dailyLogs!: Table<DailyLog, string>;

  constructor() {
    super('TypeQwertyDB');
    this.version(1).stores({
      books: 'id, name, createdAt, updatedAt',
      words: 'id, &[bookId+word], bookId, chapterIndex, entryType',
      progress: 'wordKey, nextReviewDate, bookId, status',
      mistakes: 'wordKey, errorCount, lastErrorAt, bookId',
      dailyLogs: 'date',
    });
  }
}

export const db = new TypeQwertyDB();

export function normalizeWordKey(word: string): string {
  return word.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

const STARTER_BOOK_ID = 'book_starter_guide';

const STARTER_WORDS: Omit<WordEntry, 'id' | 'bookId' | 'chapterIndex'>[] = [
  {
    word: 'serendipity',
    entryType: 'word',
    ukphone: 'ˌserənˈdɪpəti',
    usphone: 'ˌserənˈdɪpəti',
    trans: ['n. 机缘凑巧；意外发现珍奇（或有趣）事物的本领'],
    sentences: [
      {
        en: 'Finding that rare book in a tiny village shop was pure serendipity.',
        zh: '在偏僻村子的小店里找到那本珍稀古书纯粹是意外之喜。',
      },
    ],
    isOxford: false,
    matchStatus: 'exact',
  },
  {
    word: 'resilience',
    entryType: 'word',
    ukphone: 'rɪˈzɪliəns',
    usphone: 'rɪˈzɪliəns',
    trans: ['n. 韧性；复原力；弹性'],
    sentences: [
      {
        en: 'True resilience is built through facing setbacks with patience.',
        zh: '真正的韧性是在耐心面对挫折的过程中锤炼出来的。',
      },
    ],
    isOxford: true,
    matchStatus: 'exact',
  },
  {
    word: 'look forward to',
    entryType: 'phrase',
    ukphone: '',
    usphone: '',
    trans: ['盼望；期待（后接名词或动名词）'],
    sentences: [
      {
        en: 'I look forward to hearing from you soon.',
        zh: '我期待尽快收到你的回复。',
      },
    ],
    isOxford: false,
    matchStatus: 'exact',
  },
  {
    word: 'break the ice',
    entryType: 'phrase',
    ukphone: '',
    usphone: '',
    trans: ['打破僵局；破冰；消除陌生感'],
    sentences: [
      {
        en: 'A light joke helped break the ice at the start of the meeting.',
        zh: '一个轻松的笑话帮助打破了会议伊始的僵局。',
      },
    ],
    isOxford: false,
    matchStatus: 'exact',
  },
  {
    word: 'perseverance',
    entryType: 'word',
    ukphone: 'ˌpɜːsɪˈvɪərəns',
    usphone: 'ˌpɜːrsəˈvɪrəns',
    trans: ['n. 毅力；坚持不懈；持之以恒'],
    sentences: [
      {
        en: 'Mastering a language requires daily practice and perseverance.',
        zh: '掌握一门语言需要每日练习和持之以恒的毅力。',
      },
    ],
    isOxford: false,
    matchStatus: 'exact',
  },
  {
    word: 'take for granted',
    entryType: 'phrase',
    ukphone: '',
    usphone: '',
    trans: ['认为……理所当然；对……不予重视'],
    sentences: [
      {
        en: 'We often take our health for granted until we lose it.',
        zh: '我们常常把健康视为理所当然，直到失去它。',
      },
    ],
    isOxford: false,
    matchStatus: 'exact',
  },
  {
    word: 'state-of-the-art',
    entryType: 'word',
    ukphone: 'ˌsteɪt əv ði ˈɑːt',
    usphone: 'ˌsteɪt əv ði ˈɑːrt',
    trans: ['adj. 最先进的；达到最高科技水平的'],
    sentences: [
      {
        en: 'The lab is equipped with state-of-the-art instruments.',
        zh: '该实验室配备了最先进的仪器设备。',
      },
    ],
    isOxford: false,
    matchStatus: 'exact',
  },
  {
    word: 'make a difference',
    entryType: 'phrase',
    ukphone: '',
    usphone: '',
    trans: ['有影响；起重要作用；带来改变'],
    sentences: [
      {
        en: 'Even ten minutes of focused typing a day can make a difference.',
        zh: '即使每天专注打字练习十分钟，也能带来显著改变。',
      },
    ],
    isOxford: false,
    matchStatus: 'exact',
  },
];

let seedPromise: Promise<string | null> | null = null;

/**
 * Seed a minimal 1-chapter starter guide book on first visit so the user can
 * immediately feel word + phrase typing without shipping bloated built-in exams.
 */
export async function ensureStarterBook(): Promise<string | null> {
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    const count = await db.books.count();
    if (count > 0) {
      const first = await db.books.orderBy('createdAt').first();
      return first?.id ?? null;
    }
    const alreadyDismissed =
      typeof localStorage !== 'undefined' &&
      localStorage.getItem('typeqwerty_seeded_v1') === '1';
    if (alreadyDismissed) {
      return null;
    }

    const now = Date.now();
    const book: WordBook = {
      id: STARTER_BOOK_ID,
      name: '快速上手示例词书',
      description: '包含精选单词、连字符词与英文短语，助你 1 分钟体验打字、短语空格输入与默写手感。随时可删除并导入你的个人词书。',
      chapterSize: 20,
      wordCount: STARTER_WORDS.length,
      createdAt: now,
      updatedAt: now,
    };

    const entries: WordEntry[] = STARTER_WORDS.map((item, idx) => ({
      ...item,
      id: generateId('w'),
      bookId: STARTER_BOOK_ID,
      chapterIndex: Math.floor(idx / book.chapterSize),
      orderIndex: idx,
      createdAt: now,
    }));

    await db.transaction('rw', db.books, db.words, async () => {
      await db.books.put(book);
      await db.words.bulkPut(entries);
    });

    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('typeqwerty_seeded_v1', '1');
    }
    return STARTER_BOOK_ID;
  })();

  try {
    return await seedPromise;
  } finally {
    seedPromise = null;
  }
}

export async function createWordBookWithEntries(
  meta: { name: string; description: string; chapterSize: number },
  items: Omit<WordEntry, 'id' | 'bookId' | 'chapterIndex'>[],
): Promise<WordBook> {
  const now = Date.now();
  const bookId = generateId('book');
  const chapterSize = Math.max(5, Math.min(200, Math.round(meta.chapterSize || 20)));

  // Deduplicate by normalized lowercase word
  const seen = new Set<string>();
  const deduped: Omit<WordEntry, 'id' | 'bookId' | 'chapterIndex'>[] = [];
  for (const item of items) {
    const cleanWord = item.word.trim().replace(/\s+/g, ' ');
    const key = cleanWord.toLowerCase();
    if (!cleanWord || seen.has(key)) continue;
    seen.add(key);
    deduped.push({ ...item, word: cleanWord });
  }

  const entries: WordEntry[] = deduped.map((item, idx) => ({
    ...item,
    id: generateId('w'),
    bookId,
    chapterIndex: Math.floor(idx / chapterSize),
    orderIndex: idx,
    createdAt: now,
  }));

  const book: WordBook = {
    id: bookId,
    name: meta.name.trim() || '未命名词书',
    description: meta.description.trim(),
    chapterSize,
    chapterCount: countChaptersFromWords(entries),
    customChapters: false,
    wordCount: entries.length,
    createdAt: now,
    updatedAt: now,
  };

  await db.transaction('rw', db.books, db.words, async () => {
    await db.books.add(book);
    if (entries.length > 0) {
      await db.words.bulkAdd(entries);
    }
  });

  return book;
}

export async function appendEntriesToBook(
  bookId: string,
  items: Omit<WordEntry, 'id' | 'bookId' | 'chapterIndex'>[],
): Promise<{ added: number; skipped: number }> {
  const book = await db.books.get(bookId);
  if (!book) throw new Error('词书不存在');

  const existing = await db.words.where('bookId').equals(bookId).toArray();
  const existingKeys = new Set(existing.map((w) => normalizeWordKey(w.word)));

  const now = Date.now();
  const toAdd: WordEntry[] = [];
  let skipped = 0;
  let nextIdx = existing.length;
  let nextOrderIndex =
    existing.reduce(
      (max, w, i) => Math.max(max, w.orderIndex !== undefined ? w.orderIndex : i),
      -1,
    ) + 1;
  const maxExistingChapter =
    existing.length > 0 ? Math.max(...existing.map((w) => w.chapterIndex)) : 0;
  const lockedSet = new Set(book.lockedChapters ?? []);
  const lastChapterLocked = existing.length > 0 && lockedSet.has(maxExistingChapter);
  let customTargetChapter = lastChapterLocked ? maxExistingChapter + 1 : maxExistingChapter;
  let customChapterCount = lastChapterLocked
    ? 0
    : existing.filter((w) => w.chapterIndex === maxExistingChapter).length;
  const preserveManualLayout = Boolean(book.customChapters || lockedSet.size > 0);

  for (const item of items) {
    const cleanWord = item.word.trim().replace(/\s+/g, ' ');
    const key = cleanWord.toLowerCase();
    if (!cleanWord || existingKeys.has(key)) {
      skipped++;
      continue;
    }
    existingKeys.add(key);

    let targetChapter: number;
    if (preserveManualLayout) {
      if (existing.length > 0 && customChapterCount >= book.chapterSize) {
        customTargetChapter++;
        customChapterCount = 0;
      }
      targetChapter = customTargetChapter;
      customChapterCount++;
    } else {
      targetChapter = Math.floor(nextIdx / book.chapterSize);
    }

    toAdd.push({
      ...item,
      id: generateId('w'),
      bookId,
      word: cleanWord,
      chapterIndex: targetChapter,
      orderIndex: nextOrderIndex,
      createdAt: now,
    });
    nextOrderIndex++;
    nextIdx++;
  }

  const nextChapterCount = countChaptersFromWords([...existing, ...toAdd]);

  await db.transaction('rw', db.books, db.words, async () => {
    if (toAdd.length > 0) {
      await db.words.bulkAdd(toAdd);
    }
    await db.books.update(bookId, {
      wordCount: existing.length + toAdd.length,
      chapterCount: nextChapterCount,
      updatedAt: Date.now(),
    });
  });

  return { added: toAdd.length, skipped };
}

export async function deleteWordBook(bookId: string): Promise<void> {
  await db.transaction('rw', [db.books, db.words, db.progress, db.mistakes], async () => {
    await db.books.delete(bookId);
    await db.words.where('bookId').equals(bookId).delete();
    await db.progress.where('bookId').equals(bookId).delete();
    await db.mistakes.where('bookId').equals(bookId).delete();
  });
}

export async function reindexBookChapters(bookId: string, newChapterSize?: number): Promise<void> {
  const book = await db.books.get(bookId);
  if (!book) return;
  const chapterSize = newChapterSize
    ? Math.max(5, Math.min(200, Math.round(newChapterSize)))
    : book.chapterSize;

  const rawWords = await db.words.where('bookId').equals(bookId).toArray();
  const lockedChapters = book.lockedChapters ?? [];
  const res = splitByFixedSizeWithLocks(
    rawWords,
    chapterSize,
    lockedChapters,
    book.chapterNames ?? {},
    book.challengeClearedChapters ?? {},
  );
  const updated = res.words.map((w, idx) => ({
    ...w,
    orderIndex: w.orderIndex ?? idx,
  }));

  await db.transaction('rw', db.books, db.words, async () => {
    await db.words.bulkPut(updated);
    await db.books.update(bookId, {
      chapterSize,
      chapterCount: countChaptersFromWords(updated),
      customChapters: res.lockedChapters.length > 0,
      lockedChapters: res.lockedChapters,
      chapterNames: res.chapterNames,
      challengeClearedChapters: res.challengeClearedChapters,
      wordCount: updated.length,
      updatedAt: Date.now(),
    });
  });
}

export async function markChapterChallengeCleared(
  bookId: string,
  chapterIndex: number,
  stats: { stage1Accuracy: number; stage2Accuracy: number },
): Promise<ChapterChallengeRecord> {
  const now = Date.now();
  const book = await db.books.get(bookId);
  const prev = book?.challengeClearedChapters?.[chapterIndex];
  const record: ChapterChallengeRecord = {
    clearedAt: now,
    stage1Accuracy: Math.max(0, Math.min(100, Math.round(stats.stage1Accuracy))),
    stage2Accuracy: Math.max(0, Math.min(100, Math.round(stats.stage2Accuracy))),
    attempts: (prev?.attempts ?? 0) + 1,
  };
  if (book) {
    const nextRecords = normalizeChallengeRecords({
      ...(book.challengeClearedChapters ?? {}),
      [chapterIndex]: record,
    });
    await db.books.update(bookId, {
      challengeClearedChapters: nextRecords,
      updatedAt: now,
    });
  }
  return record;
}

export async function updateChapterName(
  bookId: string,
  chapterIndex: number,
  name: string,
): Promise<Record<number, string>> {
  const book = await db.books.get(bookId);
  if (!book) return {};
  const nextNames: Record<number, string> = { ...(book.chapterNames ?? {}) };
  const trimmed = name.trim();
  if (trimmed) {
    nextNames[chapterIndex] = trimmed;
  } else {
    delete nextNames[chapterIndex];
  }
  const normalized = normalizeChapterNames(nextNames);
  await db.books.update(bookId, {
    chapterNames: normalized,
    updatedAt: Date.now(),
  });
  return normalized;
}

export async function saveManualChapters(
  bookId: string,
  words: WordEntry[],
  options: {
    customChapters?: boolean;
    chapterSize?: number;
    persistOrder?: boolean;
    lockedChapters?: number[];
    chapterNames?: Record<number, string>;
    challengeClearedChapters?: Record<number, ChapterChallengeRecord>;
  } = {},
): Promise<{
  chapterCount: number;
  lockedChapters: number[];
  chapterNames: Record<number, string>;
  challengeClearedChapters: Record<number, ChapterChallengeRecord>;
}> {
  const prepared = options.persistOrder
    ? words.map((w, idx) => ({ ...w, orderIndex: idx }))
    : words;
  const needExistingBook =
    options.chapterNames === undefined || options.challengeClearedChapters === undefined;
  const existingBook = needExistingBook ? await db.books.get(bookId) : undefined;
  const sourceNames = options.chapterNames ?? existingBook?.chapterNames ?? {};
  const sourceCleared =
    options.challengeClearedChapters ?? existingBook?.challengeClearedChapters ?? {};
  const compacted = compactChaptersWithLocks(
    prepared,
    options.lockedChapters ?? [],
    sourceNames,
    sourceCleared,
  );
  const chapterCount = countChaptersFromWords(compacted.words);
  const patch: Partial<WordBook> = {
    chapterCount,
    customChapters: options.customChapters ?? true,
    lockedChapters: compacted.lockedChapters,
    chapterNames: compacted.chapterNames,
    challengeClearedChapters: compacted.challengeClearedChapters,
    wordCount: compacted.words.length,
    updatedAt: Date.now(),
  };
  if (options.chapterSize !== undefined) {
    patch.chapterSize = Math.max(1, Math.min(200, Math.round(options.chapterSize)));
  }

  await db.transaction('rw', db.books, db.words, async () => {
    if (compacted.words.length > 0) {
      await db.words.bulkPut(compacted.words);
    }
    await db.books.update(bookId, patch);
  });

  return {
    chapterCount,
    lockedChapters: compacted.lockedChapters,
    chapterNames: compacted.chapterNames,
    challengeClearedChapters: compacted.challengeClearedChapters,
  };
}

export async function deleteSingleWord(wordId: string): Promise<void> {
  const entry = await db.words.get(wordId);
  if (!entry) return;
  await db.words.delete(wordId);
  const book = await db.books.get(entry.bookId);
  const hasLocks = Boolean(book?.lockedChapters && book.lockedChapters.length > 0);
  const hasNames = Boolean(book?.chapterNames && Object.keys(book.chapterNames).length > 0);
  const hasCleared = Boolean(
    book?.challengeClearedChapters && Object.keys(book.challengeClearedChapters).length > 0,
  );
  if (book?.customChapters || hasLocks || hasNames || hasCleared) {
    const remaining = await db.words.where('bookId').equals(entry.bookId).toArray();
    await saveManualChapters(entry.bookId, remaining, {
      customChapters: Boolean(book?.customChapters || hasLocks),
      lockedChapters: book?.lockedChapters ?? [],
      chapterNames: book?.chapterNames ?? {},
      challengeClearedChapters: book?.challengeClearedChapters ?? {},
    });
  } else {
    await reindexBookChapters(entry.bookId);
  }
}

export async function recordDailyPractice(delta: {
  practicedDelta: number;
  correctDelta: number;
  mistakeDelta: number;
  durationMsDelta: number;
  sessionWpm?: number;
}): Promise<void> {
  const today = formatLocalDate(new Date());
  const existing = await db.dailyLogs.get(today);
  if (!existing) {
    await db.dailyLogs.put({
      date: today,
      practicedCount: delta.practicedDelta,
      correctCount: delta.correctDelta,
      mistakeCount: delta.mistakeDelta,
      durationMs: delta.durationMsDelta,
      avgWpm: Math.round(delta.sessionWpm ?? 0),
    });
    return;
  }

  const nextPracticed = existing.practicedCount + delta.practicedDelta;
  let nextWpm = existing.avgWpm;
  if (delta.sessionWpm && delta.sessionWpm > 0) {
    nextWpm =
      existing.avgWpm > 0
        ? Math.round((existing.avgWpm * 0.7 + delta.sessionWpm * 0.3))
        : Math.round(delta.sessionWpm);
  }

  await db.dailyLogs.put({
    date: today,
    practicedCount: nextPracticed,
    correctCount: existing.correctCount + delta.correctDelta,
    mistakeCount: existing.mistakeCount + delta.mistakeDelta,
    durationMs: existing.durationMs + delta.durationMsDelta,
    avgWpm: nextWpm,
  });
}

export function formatLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

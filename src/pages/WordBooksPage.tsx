import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Database,
  Edit3,
  FileSpreadsheet,
  Globe,
  Layers,
  Loader2,
  Lock,
  Play,
  Plus,
  Scissors,
  Search,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  appendEntriesToBook,
  createWordBookWithEntries,
  db,
  deleteSingleWord,
  deleteWordBook,
  normalizeWordKey,
  reindexBookChapters,
} from '@/db/database';
import { useAppStore } from '@/stores/useAppStore';
import {
  loadDictManifest,
  lookupOnlineFallback,
  matchImportedItems,
  type TranslationConflictStrategy,
} from '@/services/dictMatcher';
import { parseImportFile, parsePlainText } from '@/services/importParser';
import { speechManager } from '@/services/speechManager';
import {
  getEffectiveMasteryStatus,
  isWordMastered,
  isWordPracticed,
  markWordAsMastered,
} from '@/services/srsScheduler';
import { ManageChaptersModal } from '@/components/ManageChaptersModal';
import { getChapterShortLabel, sortWordsByChapterAndOrder } from '@/services/chapterManager';
import type {
  DictManifest,
  EntryType,
  MatchedImportItem,
  WordBook,
  WordEntry,
} from '@/types';

const SAMPLE_IMPORT_TEXT = `ambitious
serendipity
studies
cancelled
resilience
look forward to
break the ice
take for granted
make a difference
looked forward to
state-of-the-art
in the long run
perseverance | 毅力；坚持不懈
keep up with`;

type WizardMode =
  | { type: 'closed' }
  | { type: 'create' }
  | { type: 'append'; book: WordBook };

export const WordBooksPage: React.FC = () => {
  const { setActiveBook, setActiveTab, accent } = useAppStore();
  const books = useLiveQuery(() => db.books.orderBy('createdAt').reverse().toArray(), [], []);
  const allProgress = useLiveQuery(() => db.progress.toArray(), [], []);
  const allWords = useLiveQuery(() => db.words.toArray(), [], []);

  const [manifest, setManifest] = useState<DictManifest | null>(null);
  const [wizardMode, setWizardMode] = useState<WizardMode>({ type: 'closed' });
  const [inspectBook, setInspectBook] = useState<WordBook | null>(null);
  const [chapterBook, setChapterBook] = useState<WordBook | null>(null);
  const [renamingBook, setRenamingBook] = useState<WordBook | null>(null);

  useEffect(() => {
    void loadDictManifest().then(setManifest);
  }, []);

  // Compute per-book phrase count, actual chapters & mastered count
  const bookStatsMap = useMemo(() => {
    const progressByKey = new Map(allProgress.map((p) => [p.wordKey, p]));
    const stats: Record<
      string,
      { phrases: number; learned: number; mastered: number; maxChapterIdx: number }
    > = {};
    for (const w of allWords) {
      if (!stats[w.bookId]) {
        stats[w.bookId] = { phrases: 0, learned: 0, mastered: 0, maxChapterIdx: 0 };
      }
      if (w.chapterIndex > stats[w.bookId].maxChapterIdx) {
        stats[w.bookId].maxChapterIdx = w.chapterIndex;
      }
      if (w.entryType === 'phrase') stats[w.bookId].phrases++;
      const p = progressByKey.get(normalizeWordKey(w.word));
      if (p) {
        if (isWordPracticed(p)) stats[w.bookId].learned++;
        if (isWordMastered(p)) stats[w.bookId].mastered++;
      }
    }
    return stats;
  }, [allProgress, allWords]);

  if (wizardMode.type !== 'closed') {
    return (
      <ImportBookWizard
        mode={wizardMode}
        onCancel={() => setWizardMode({ type: 'closed' })}
        onComplete={(bookId) => {
          setWizardMode({ type: 'closed' });
          setActiveBook(bookId, 0);
          setActiveTab('typing');
        }}
      />
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-7 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">个人自定义词书</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            只导入你真正想背的单词与英文短语，离线词典引擎自动补全音标、释义与双语例句。
          </p>
        </div>

        <button
          type="button"
          onClick={() => setWizardMode({ type: 'create' })}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 shadow-sm shadow-indigo-500/25 transition-colors"
        >
          <Plus className="h-4 w-4" />
          添加自定义词书
        </button>
      </div>

      {/* Offline Dictionary Readiness Banner */}
      {manifest && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200/70 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/30 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-300">
          <div className="flex items-center gap-2.5">
            <Database className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              <strong>离线词典与短语索引已就绪：</strong>
              内置 <strong>{manifest.wordCount.toLocaleString()}</strong> 个精选单词 ·{' '}
              <strong>{manifest.phraseCount.toLocaleString()}</strong> 条英文短语/习语 ·{' '}
              <strong>{manifest.lemmaCount.toLocaleString()}</strong> 条词形还原规则，导入时按首字母分片秒级匹配。
            </span>
          </div>
          <span className="text-[11px] opacity-75">纯本地 IndexedDB 存储 · 无需登录</span>
        </div>
      )}

      {/* Book Cards */}
      {books.length === 0 ? (
        <div className="rounded-3xl border-2 border-dashed border-slate-200 dark:border-slate-800 p-12 text-center">
          <BookOpen className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-700" />
          <h3 className="mt-3 text-base font-semibold text-slate-700 dark:text-slate-200">
            还没有词书
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            点击右上角“添加自定义词书”，支持直接粘贴单词/短语或导入 TXT / CSV / XLSX / JSON 文件。
          </p>
          <button
            type="button"
            onClick={() => setWizardMode({ type: 'create' })}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            立即创建第一本词书
          </button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {books.map((book) => {
            const st = bookStatsMap[book.id] ?? {
              phrases: 0,
              learned: 0,
              mastered: 0,
              maxChapterIdx: 0,
            };
            const chapters =
              book.wordCount > 0
                ? Math.max(1, st.maxChapterIdx + 1)
                : Math.max(1, book.chapterCount ?? 1);
            const learnedPct =
              book.wordCount > 0 ? Math.min(100, Math.round((st.learned / book.wordCount) * 100)) : 0;

            return (
              <div
                key={book.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm hover:border-indigo-300 dark:hover:border-indigo-800 transition-colors"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white line-clamp-1">
                      {book.name}
                    </h3>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setRenamingBook(book)}
                        title="重命名或调整章节大小"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            window.confirm(
                              `确定删除词书「${book.name}」吗？该词书下的词条与对应学习进度将一并移除。`,
                            )
                          ) {
                            void deleteWordBook(book.id);
                          }
                        }}
                        title="删除词书"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {book.description && (
                    <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-2 min-h-[2rem]">
                      {book.description}
                    </p>
                  )}

                  <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] font-medium">
                    <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-slate-700 dark:text-slate-300">
                      共 {book.wordCount} 词条
                    </span>
                    <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-slate-600 dark:text-slate-400">
                      {chapters} 章 ({book.customChapters ? '手动分章' : `${book.chapterSize}/章`})
                    </span>
                    {book.lockedChapters && book.lockedChapters.length > 0 && (
                      <span
                        className="inline-flex items-center gap-1 rounded-md bg-amber-50 dark:bg-amber-950/50 px-2 py-0.5 text-amber-700 dark:text-amber-300"
                        title={`已锁定 ${book.lockedChapters.length} 个章节，追加新词或切分时不受影响`}
                      >
                        <Lock className="h-3 w-3" />
                        已锁 {book.lockedChapters.length} 章
                      </span>
                    )}
                    {book.challengeClearedChapters &&
                      Object.keys(book.challengeClearedChapters).length > 0 && (
                        <span
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 text-emerald-700 dark:text-emerald-300"
                          title={`已完成 ${Object.keys(book.challengeClearedChapters).length} / ${chapters} 章闯关`}
                        >
                          <Trophy className="h-3 w-3 text-amber-500" />
                          已闯关 {Object.keys(book.challengeClearedChapters).length}/{chapters} 章
                        </span>
                      )}
                    {st.phrases > 0 && (
                      <span className="rounded-md bg-amber-50 dark:bg-amber-950/50 px-2 py-0.5 text-amber-700 dark:text-amber-300">
                        含 {st.phrases} 短语
                      </span>
                    )}
                  </div>

                  {/* Mastery progress bar */}
                  <div className="mt-4">
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      <span>已练进度 {learnedPct}%</span>
                      <span>
                        已练 {st.learned} · 掌握 {st.mastered}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-indigo-500 transition-all"
                        style={{ width: `${learnedPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Card Actions */}
                <div className="mt-5 flex flex-wrap items-center gap-1.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveBook(book.id, 0);
                      setActiveTab('typing');
                    }}
                    className="flex-1 min-w-[96px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500 transition-colors"
                  >
                    <Play className="h-3.5 w-3.5" />
                    开始练习
                  </button>
                  <button
                    type="button"
                    onClick={() => setChapterBook(book)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                    title="手动切分、锁定章节与自定义章节名称"
                  >
                    <Scissors className="h-3.5 w-3.5" />
                    分章
                  </button>
                  <button
                    type="button"
                    onClick={() => setWizardMode({ type: 'append', book })}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                    title="向该词书追加新词条"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    追加
                  </button>
                  <button
                    type="button"
                    onClick={() => setInspectBook(book)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    词表
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Wordbook Detail & Inline Editor Modal */}
      {inspectBook && (
        <BookWordsModal
          book={inspectBook}
          accent={accent}
          onClose={() => setInspectBook(null)}
        />
      )}

      {/* Manual Chapter Split Modal */}
      {chapterBook && (
        <ManageChaptersModal
          book={chapterBook}
          onClose={() => setChapterBook(null)}
        />
      )}

      {/* Rename / Re-chapter Modal */}
      {renamingBook && (
        <EditBookMetaModal
          book={renamingBook}
          onClose={() => setRenamingBook(null)}
        />
      )}
    </div>
  );
};

/* ============================================================================
   4-Step Custom Wordbook Import Wizard (TypeWords-inspired + Offline Matcher)
   ============================================================================ */
interface WizardProps {
  mode: { type: 'create' } | { type: 'append'; book: WordBook };
  onCancel: () => void;
  onComplete: (bookId: string) => void;
}

const ImportBookWizard: React.FC<WizardProps> = ({ mode, onCancel, onComplete }) => {
  const isAppend = mode.type === 'append';
  const [step, setStep] = useState<1 | 2 | 3 | 4>(isAppend ? 2 : 1);

  // Step 1: Meta
  const [bookName, setBookName] = useState(isAppend ? mode.book.name : '');
  const [description, setDescription] = useState(isAppend ? mode.book.description : '');
  const [chapterSize, setChapterSize] = useState(isAppend ? mode.book.chapterSize : 20);

  // Step 2: Source input
  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [conflictStrategy, setConflictStrategy] =
    useState<TranslationConflictStrategy>('prefer-imported');
  const [parseError, setParseError] = useState<string | null>(null);
  const [matching, setMatching] = useState(false);
  const [matchProgress, setMatchProgress] = useState({ done: 0, total: 0 });

  // Step 3: Matched Preview & Inline Edit
  const [matchedItems, setMatchedItems] = useState<MatchedImportItem[]>([]);
  const [filterTab, setFilterTab] = useState<'all' | 'matched' | 'unmatched' | 'phrase'>('all');
  const [onlineLoadingId, setOnlineLoadingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleFileUpload = async (file: File) => {
    setParseError(null);
    try {
      const parsed = await parseImportFile(file);
      if (parsed.length === 0) {
        setParseError('未在文件中解析到有效英文单词或短语，请检查文件格式。');
        return;
      }
      setFileName(file.name);
      if (!isAppend && !bookName.trim()) {
        setBookName(file.name.replace(/\.[^.]+$/, ''));
      }
      await runMatcher(parsed);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : '文件解析失败');
    }
  };

  const runMatcher = async (parsedItems: Awaited<ReturnType<typeof parseImportFile>>) => {
    setMatching(true);
    setMatchProgress({ done: 0, total: parsedItems.length });
    try {
      const matched = await matchImportedItems(parsedItems, {
        conflictStrategy,
        onProgress: (done, total) => setMatchProgress({ done, total }),
      });
      setMatchedItems(matched);
      setStep(3);
    } finally {
      setMatching(false);
    }
  };

  const handleAnalyzeText = async () => {
    setParseError(null);
    const parsed = parsePlainText(rawText);
    if (parsed.length === 0) {
      setParseError('请输入至少一个英文单词或英文短语（每行一个）。');
      return;
    }
    await runMatcher(parsed);
  };

  const updateItem = (tempId: string, patch: Partial<MatchedImportItem>) => {
    setMatchedItems((prev) =>
      prev.map((item) => (item.tempId === tempId ? { ...item, ...patch } : item)),
    );
  };

  const removeItem = (tempId: string) => {
    setMatchedItems((prev) => prev.filter((item) => item.tempId !== tempId));
  };

  const handleOnlineLookup = async (item: MatchedImportItem) => {
    setOnlineLoadingId(item.tempId);
    try {
      const res = await lookupOnlineFallback(item.word);
      if (res) {
        updateItem(item.tempId, {
          ukphone: res.ukphone || item.ukphone,
          usphone: res.usphone || item.usphone,
          trans: res.trans.length > 0 ? res.trans : item.trans,
          sentences: res.sentences.length > 0 ? res.sentences : item.sentences,
          matchStatus: 'online',
        });
      } else {
        window.alert(`在线词典未找到「${item.word}」，请手动填写释义。`);
      }
    } finally {
      setOnlineLoadingId(null);
    }
  };

  const stats = useMemo(() => {
    let words = 0;
    let phrases = 0;
    let exact = 0;
    let lemma = 0;
    let unmatched = 0;
    for (const item of matchedItems) {
      if (item.entryType === 'phrase') phrases++;
      else words++;
      if (item.matchStatus === 'exact') exact++;
      else if (item.matchStatus === 'lemma') lemma++;
      else if (item.matchStatus === 'unmatched') unmatched++;
    }
    return { total: matchedItems.length, words, phrases, exact, lemma, unmatched };
  }, [matchedItems]);

  const filteredItems = useMemo(() => {
    return matchedItems.filter((item) => {
      if (filterTab === 'matched') return item.matchStatus !== 'unmatched';
      if (filterTab === 'unmatched') return item.matchStatus === 'unmatched';
      if (filterTab === 'phrase') return item.entryType === 'phrase';
      return true;
    });
  }, [matchedItems, filterTab]);

  const chapterPreview = useMemo(() => {
    const size = Math.max(5, chapterSize);
    const total = matchedItems.length;
    const count = Math.ceil(total / size);
    return Array.from({ length: count }, (_, i) => ({
      chapter: i + 1,
      count: Math.min(size, total - i * size),
      sample: matchedItems
        .slice(i * size, i * size + 3)
        .map((x) => x.word)
        .join(', '),
    }));
  }, [matchedItems, chapterSize]);

  const handleSave = async () => {
    if (matchedItems.length === 0) return;
    setSaving(true);
    try {
      const payload = matchedItems.map((item) => ({
        word: item.word,
        entryType: item.entryType,
        ukphone: item.ukphone,
        usphone: item.usphone,
        trans: item.trans,
        sentences: item.sentences,
        isOxford: item.isOxford,
        matchStatus: item.matchStatus,
      }));

      if (isAppend) {
        await appendEntriesToBook(mode.book.id, payload);
        onComplete(mode.book.id);
      } else {
        const created = await createWordBookWithEntries(
          {
            name: bookName.trim() || '我的自定义词书',
            description: description.trim(),
            chapterSize,
          },
          payload,
        );
        onComplete(created.id);
      }
    } finally {
      setSaving(false);
    }
  };

  const steps = [
    { num: 1, label: '基本信息' },
    { num: 2, label: '输入或上传' },
    { num: 3, label: '自动匹配与校对' },
    { num: 4, label: '分章保存' },
  ];

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 py-7 space-y-6">
      {/* Header & Stepper */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-slate-200 dark:border-slate-800 p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              {isAppend ? `向「${mode.book.name}」追加词条` : '添加自定义词书向导'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              支持英文单词、连字符词与多词英文短语自动识别与词典补全
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {steps.map((s) => (
            <div key={s.num} className="flex items-center gap-1.5">
              <div
                className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                  step === s.num
                    ? 'bg-indigo-600 text-white'
                    : step > s.num
                      ? 'bg-emerald-500 text-white'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                }`}
              >
                {step > s.num ? <Check className="h-3.5 w-3.5" /> : s.num}
              </div>
              <span
                className={`hidden sm:inline text-xs font-medium ${
                  step === s.num
                    ? 'text-slate-900 dark:text-white'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {s.label}
              </span>
              {s.num < 4 && <span className="text-slate-300 dark:text-slate-700 mx-0.5">/</span>}
            </div>
          ))}
        </div>
      </div>

      {/* Step 1: Basic Info */}
      {step === 1 && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 max-w-2xl">
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              词书名称 <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={bookName}
              onChange={(e) => setBookName(e.target.value)}
              placeholder="例如：经济学人高频表达 / 雅思写作核心短语 / 个人生词本"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              备注描述（可选）
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="记录这份词书的来源或复习目标..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                每章词条数量
              </label>
              <span className="font-mono text-sm font-bold text-indigo-600 dark:text-indigo-400">
                {chapterSize} 词 / 章
              </span>
            </div>
            <input
              type="range"
              min={5}
              max={60}
              step={5}
              value={chapterSize}
              onChange={(e) => setChapterSize(Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
            <p className="mt-1 text-xs text-slate-400">
              默认每章 20 词，适中的单章长度更有利于打字跟练后立即进入整章默写。
            </p>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => {
                if (!bookName.trim()) {
                  setBookName('我的自定义词书');
                }
                setStep(2);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
            >
              下一步：导入词条
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Step 2: Multi-source Input */}
      {step === 2 && (
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="lg:col-span-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  方式一：批量粘贴单词或英文短语
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  每行一个词条（短语内部空格自动保留），也支持 <code className="font-mono">词条[Tab]释义</code> 或 <code className="font-mono">词条 | 释义</code>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRawText(SAMPLE_IMPORT_TEXT)}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 shrink-0"
              >
                <Sparkles className="h-3.5 w-3.5" />
                填入测试示例
              </button>
            </div>

            <textarea
              rows={11}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={`每行输入一个单词或短语，例如：\nresilience\nlook forward to\nbreak the ice\ncancelled\nmake a difference | 带来改变`}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3.5 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>自带释义冲突策略：</span>
                <select
                  value={conflictStrategy}
                  onChange={(e) =>
                    setConflictStrategy(e.target.value as TranslationConflictStrategy)
                  }
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs text-slate-700 dark:text-slate-200"
                >
                  <option value="prefer-imported">优先保留导入释义</option>
                  <option value="prefer-dict">使用离线词典补充合并</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                {!isAppend && (
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300"
                  >
                    上一步
                  </button>
                )}
                <button
                  type="button"
                  disabled={matching || !rawText.trim()}
                  onClick={() => void handleAnalyzeText()}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-40"
                >
                  {matching ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      匹配词典中 ({matchProgress.done}/{matchProgress.total})
                    </>
                  ) : (
                    <>
                      自动匹配离线词典
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </div>
            </div>

            {parseError && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                {parseError}
              </div>
            )}
          </div>

          {/* File Dropzone */}
          <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                方式二：从本地文件导入
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                支持 <code className="font-mono">.txt</code>、<code className="font-mono">.csv</code>、
                <code className="font-mono">.xlsx</code> 及{' '}
                <code className="font-mono">.json</code>（兼容 Qwerty Learner / TypeWords / englishPhrase 格式）
              </p>

              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0];
                  if (f) void handleFileUpload(f);
                }}
                className="mt-4 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 px-6 py-10 text-center cursor-pointer hover:border-indigo-400 dark:hover:border-indigo-600 transition-colors"
              >
                <Upload className="h-8 w-8 text-indigo-500" />
                <span className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
                  点击选择或拖拽文件到此处
                </span>
                <span className="mt-1 text-xs text-slate-400">
                  Excel 表格默认第 1 列为词条，第 2 列为释义（可选）
                </span>
                {fileName && (
                  <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950 px-3 py-1 text-xs text-indigo-600 dark:text-indigo-300">
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    {fileName}
                  </span>
                )}
                <input
                  type="file"
                  accept=".txt,.csv,.xlsx,.xls,.json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFileUpload(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            <div className="mt-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
              <div className="font-semibold text-slate-700 dark:text-slate-300">
                智能识别特性：
              </div>
              <p>• 自动区分单个单词与含空格英文短语，不误拆短语</p>
              <p>• 支持词形还原（如 studies → study，looked forward to → look forward to）</p>
              <p>• 自动去重并清理首尾序号、标点与多余空白</p>
            </div>
          </div>
        </div>
      )}

      {/* Step 3: Match Preview & Inline Edit */}
      {step === 3 && (
        <div className="space-y-4">
          {/* Stats & Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 font-semibold text-slate-800 dark:text-slate-100">
                共 {stats.total} 条
              </span>
              <span className="rounded-lg bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 font-medium text-emerald-700 dark:text-emerald-300">
                精确匹配 {stats.exact}
              </span>
              {stats.lemma > 0 && (
                <span className="rounded-lg bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-1 font-medium text-indigo-700 dark:text-indigo-300">
                  词形还原 {stats.lemma}
                </span>
              )}
              {stats.phrases > 0 && (
                <span className="rounded-lg bg-amber-50 dark:bg-amber-950/60 px-2.5 py-1 font-medium text-amber-700 dark:text-amber-300">
                  短语 {stats.phrases}
                </span>
              )}
              {stats.unmatched > 0 && (
                <span className="rounded-lg bg-rose-50 dark:bg-rose-950/60 px-2.5 py-1 font-medium text-rose-700 dark:text-rose-300">
                  未匹配 {stats.unmatched}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs">
              {(
                [
                  { id: 'all', label: '全部' },
                  { id: 'matched', label: '已匹配' },
                  { id: 'unmatched', label: `未匹配 (${stats.unmatched})` },
                  { id: 'phrase', label: `短语 (${stats.phrases})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                    filterTab === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Editable Table */}
          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-3 py-3 font-semibold w-44">单词 / 短语</th>
                  <th className="px-3 py-3 font-semibold w-24">状态</th>
                  <th className="px-3 py-3 font-semibold w-36">音标 (US / UK)</th>
                  <th className="px-3 py-3 font-semibold">中文释义（行内可改）</th>
                  <th className="px-3 py-3 font-semibold w-56">例句</th>
                  <th className="px-3 py-3 font-semibold w-20 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredItems.map((item) => (
                  <tr
                    key={item.tempId}
                    className={
                      item.matchStatus === 'unmatched'
                        ? 'bg-rose-50/40 dark:bg-rose-950/15'
                        : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                    }
                  >
                    <td className="px-3 py-2.5 align-top">
                      <input
                        type="text"
                        value={item.word}
                        onChange={(e) => {
                          const v = e.target.value;
                          const nextType: EntryType = v.trim().includes(' ') ? 'phrase' : 'word';
                          updateItem(item.tempId, { word: v, entryType: nextType });
                        }}
                        className="w-full rounded-lg border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-indigo-500 bg-transparent px-1.5 py-1 font-mono font-semibold text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-950 focus:outline-none"
                      />
                      <div className="mt-1 flex items-center gap-1 px-1.5">
                        {item.entryType === 'phrase' && (
                          <span className="rounded bg-amber-100 dark:bg-amber-950 px-1.5 py-0.2 text-[10px] text-amber-700 dark:text-amber-300">
                            短语
                          </span>
                        )}
                        {item.isOxford && (
                          <span className="rounded bg-emerald-100 dark:bg-emerald-950 px-1.5 py-0.2 text-[10px] text-emerald-700 dark:text-emerald-300">
                            Oxford
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-3 py-2.5 align-top">
                      {item.matchStatus === 'exact' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 text-[11px] text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" /> 精确
                        </span>
                      )}
                      {item.matchStatus === 'lemma' && (
                        <span
                          className="inline-flex flex-col rounded-lg bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 text-[10px] text-indigo-700 dark:text-indigo-300"
                          title={`由词形还原匹配至 ${item.matchedLemma}`}
                        >
                          <span>词形还原</span>
                          {item.matchedLemma && (
                            <span className="font-mono opacity-80">→ {item.matchedLemma}</span>
                          )}
                        </span>
                      )}
                      {item.matchStatus === 'manual' && (
                        <span className="rounded-full bg-sky-50 dark:bg-sky-950/60 px-2 py-0.5 text-[11px] text-sky-700 dark:text-sky-300">
                          自定义
                        </span>
                      )}
                      {item.matchStatus === 'online' && (
                        <span className="rounded-full bg-violet-50 dark:bg-violet-950/60 px-2 py-0.5 text-[11px] text-violet-700 dark:text-violet-300">
                          在线补全
                        </span>
                      )}
                      {item.matchStatus === 'unmatched' && (
                        <div className="space-y-1">
                          <span className="inline-block rounded-full bg-rose-100 dark:bg-rose-950 px-2 py-0.5 text-[11px] text-rose-700 dark:text-rose-300">
                            未匹配
                          </span>
                          <button
                            type="button"
                            disabled={onlineLoadingId === item.tempId}
                            onClick={() => void handleOnlineLookup(item)}
                            className="flex items-center gap-1 text-[10px] text-indigo-600 dark:text-indigo-400 hover:underline disabled:opacity-50"
                          >
                            {onlineLoadingId === item.tempId ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Globe className="h-3 w-3" />
                            )}
                            在线补充
                          </button>
                        </div>
                      )}
                    </td>

                    <td className="px-3 py-2.5 align-top">
                      <input
                        type="text"
                        value={item.usphone}
                        placeholder="US 音标"
                        onChange={(e) => updateItem(item.tempId, { usphone: e.target.value })}
                        className="w-full rounded border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-indigo-500 bg-transparent px-1.5 py-0.5 font-mono text-[11px] text-slate-600 dark:text-slate-300 focus:bg-white dark:focus:bg-slate-950 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={item.ukphone}
                        placeholder="UK 音标"
                        onChange={(e) => updateItem(item.tempId, { ukphone: e.target.value })}
                        className="mt-1 w-full rounded border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-indigo-500 bg-transparent px-1.5 py-0.5 font-mono text-[11px] text-slate-400 focus:bg-white dark:focus:bg-slate-950 focus:outline-none"
                      />
                    </td>

                    <td className="px-3 py-2.5 align-top">
                      <textarea
                        rows={2}
                        value={item.trans.join('\n')}
                        placeholder="输入中文释义（每行一条）"
                        onChange={(e) => {
                          const lines = e.target.value
                            .split('\n')
                            .map((x) => x.trim())
                            .filter(Boolean);
                          updateItem(item.tempId, {
                            trans: lines,
                            matchStatus:
                              item.matchStatus === 'unmatched' && lines.length > 0
                                ? 'manual'
                                : item.matchStatus,
                          });
                        }}
                        className="w-full rounded-lg border border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 px-2 py-1 text-xs text-slate-700 dark:text-slate-200 focus:border-indigo-500 focus:outline-none"
                      />
                    </td>

                    <td className="px-3 py-2.5 align-top">
                      {item.sentences[0] ? (
                        <div className="space-y-0.5 text-[11px]">
                          <p className="text-slate-700 dark:text-slate-300 line-clamp-2">
                            {item.sentences[0].en}
                          </p>
                          <p className="text-slate-400 line-clamp-1">{item.sentences[0].zh}</p>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400 italic">无例句</span>
                      )}
                    </td>

                    <td className="px-3 py-2.5 align-top text-right">
                      <button
                        type="button"
                        onClick={() => removeItem(item.tempId)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                        title="移除此词条"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              返回重新输入
            </button>

            <button
              type="button"
              disabled={matchedItems.length === 0}
              onClick={() => setStep(4)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-40"
            >
              下一步：确认分章 ({matchedItems.length} 词)
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Step 4: Chapter Preview & Save */}
      {step === 4 && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 max-w-3xl">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {isAppend ? `即将追加到「${mode.book.name}」` : `即将创建词书「${bookName}」`}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                共 {matchedItems.length} 条（单词 {stats.words} · 短语 {stats.phrases}），按每章{' '}
                {chapterSize} 词自动切分
              </p>
            </div>
            <Layers className="h-7 w-7 text-indigo-500 opacity-80" />
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 max-h-64 overflow-y-auto pr-1">
            {chapterPreview.map((ch) => (
              <div
                key={ch.chapter}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-3.5 py-2.5"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <span>Chapter {ch.chapter}</span>
                  <span className="text-indigo-600 dark:text-indigo-400">{ch.count} 词</span>
                </div>
                <p className="mt-1 text-[11px] font-mono text-slate-400 truncate">{ch.sample}...</p>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setStep(3)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              返回校对
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 shadow-sm shadow-emerald-600/25 disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              保存并立即开始练习
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   Wordbook Words Inspector & Inline Editor Modal
   ============================================================================ */
const BookWordsModal: React.FC<{
  book: WordBook;
  accent: 'us' | 'uk';
  onClose: () => void;
}> = ({ book, accent, onClose }) => {
  const words = useLiveQuery(
    () => db.words.where('bookId').equals(book.id).toArray(),
    [book.id],
    [],
  );
  const allProgress = useLiveQuery(() => db.progress.toArray(), [], []);
  const progressByKey = useMemo(
    () => new Map(allProgress.map((p) => [p.wordKey, p])),
    [allProgress],
  );
  const [query, setQuery] = useState('');
  const [editingWord, setEditingWord] = useState<WordEntry | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortWordsByChapterAndOrder(
      words.filter(
        (w) =>
          !q ||
          w.word.toLowerCase().includes(q) ||
          w.trans.some((t) => t.toLowerCase().includes(q)),
      ),
    );
  }, [words, query]);

  const handleSaveWord = async () => {
    if (!editingWord) return;
    await db.words.put(editingWord);
    setEditingWord(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-sm p-4">
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-5 py-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{book.name}</h3>
            <p className="text-xs text-slate-500">共 {words.length} 个词条</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索英文词条或中文释义..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 px-5">
          {filtered.map((w) => {
            const p = progressByKey.get(normalizeWordKey(w.word));
            const status = getEffectiveMasteryStatus(p);
            const statusBadge =
              status === 'mastered'
                ? { label: '已掌握', cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' }
                : status === 'familiar'
                  ? { label: '熟悉', cls: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300' }
                  : status === 'learning'
                    ? { label: '学习中', cls: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300' }
                    : { label: '未练', cls: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400' };

            return (
              <div key={w.id} className="py-3 flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                      {w.word}
                    </span>
                    <span className="text-[10px] rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-slate-500 max-w-[120px] truncate">
                      {getChapterShortLabel(w.chapterIndex, book.chapterNames)}
                    </span>
                    <span className={`text-[10px] rounded-full px-2 py-0.5 font-medium ${statusBadge.cls}`}>
                      {statusBadge.label}
                    </span>
                    {w.usphone && (
                      <span className="font-mono text-[11px] text-slate-400">/{w.usphone}/</span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    {w.trans.join('；') || '暂无释义'}
                  </p>
                  {w.sentences[0] && (
                    <p className="mt-1 text-[11px] text-slate-400 truncate">
                      例：{w.sentences[0].en}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {status !== 'mastered' && (
                    <button
                      type="button"
                      onClick={() => void markWordAsMastered(w.word, w.bookId)}
                      className="rounded-lg px-2 py-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50"
                      title="标记为已掌握"
                    >
                      标为掌握
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void speechManager.speak(w.word, { accent })}
                    className="rounded-lg p-1.5 text-slate-400 hover:text-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-950/50"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingWord({ ...w })}
                    className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteSingleWord(w.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Inline Single Word Edit Dialog */}
        {editingWord && (
          <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/80 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-white">
              <span>编辑词条：{editingWord.word}</span>
              <button
                type="button"
                onClick={() => setEditingWord(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                取消
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={editingWord.usphone}
                onChange={(e) => setEditingWord({ ...editingWord, usphone: e.target.value })}
                placeholder="US 音标"
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={editingWord.ukphone}
                onChange={(e) => setEditingWord({ ...editingWord, ukphone: e.target.value })}
                placeholder="UK 音标"
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
              />
            </div>
            <textarea
              rows={2}
              value={editingWord.trans.join('\n')}
              onChange={(e) =>
                setEditingWord({
                  ...editingWord,
                  trans: e.target.value
                    .split('\n')
                    .map((x) => x.trim())
                    .filter(Boolean),
                })
              }
              placeholder="中文释义（每行一条）"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => void handleSaveWord()}
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                保存修改
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
   Edit Book Name / Description / Chapter Size Modal
   ============================================================================ */
const EditBookMetaModal: React.FC<{ book: WordBook; onClose: () => void }> = ({
  book,
  onClose,
}) => {
  const [name, setName] = useState(book.name);
  const [description, setDescription] = useState(book.description);
  const [chapterSize, setChapterSize] = useState(book.chapterSize);

  const handleSave = async () => {
    await db.books.update(book.id, {
      name: name.trim() || book.name,
      description: description.trim(),
      updatedAt: Date.now(),
    });
    if (chapterSize !== book.chapterSize) {
      await reindexBookChapters(book.id, chapterSize);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-2xl">
        <h3 className="text-base font-bold text-slate-900 dark:text-white">编辑词书信息</h3>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">词书名称</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">备注</label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">
            每章词数（当前 {chapterSize} 词/章）
          </label>
          <input
            type="range"
            min={5}
            max={60}
            step={5}
            value={chapterSize}
            onChange={(e) => setChapterSize(Number(e.target.value))}
            className="w-full accent-indigo-600"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            保存
          </button>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Calendar,
  Check,
  Clock,
  GitMerge,
  Layers,
  Lock,
  Pencil,
  RotateCcw,
  Scissors,
  Trophy,
  Unlock,
  X,
} from 'lucide-react';
import { db, saveManualChapters } from '@/db/database';
import {
  compactChaptersWithLocks,
  getChapterDisplayName,
  getChapterShortLabel,
  groupWordsByChapter,
  mergeChapterWithPreviousWithLocks,
  moveWordToChapterWithLocks,
  normalizeChapterNames,
  normalizeLockedChapters,
  sortByAddedTimeAndSplitSizeWithLocks,
  splitByFixedSizeWithLocks,
  splitChapterBeforeWordWithLocks,
  splitChaptersByAddedBatchWithLocks,
  splitChaptersByAddedDateWithLocks,
  splitIntoChapterCountWithLocks,
  type TimeSortDirection,
} from '@/services/chapterManager';
import type { ChapterChallengeRecord, WordBook, WordEntry } from '@/types';

interface Props {
  book: WordBook;
  onClose: () => void;
  onSaved?: (chapterCount: number) => void;
}

function formatShortAddedTime(ts: number): string {
  const d = new Date(ts);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${m}/${day} ${hh}:${mm}`;
}

export const ManageChaptersModal: React.FC<Props> = ({ book, onClose, onSaved }) => {
  const [draftWords, setDraftWords] = useState<WordEntry[]>([]);
  const [initialWords, setInitialWords] = useState<WordEntry[]>([]);
  const [lockedChapters, setLockedChapters] = useState<number[]>(book.lockedChapters ?? []);
  const [initialLocked, setInitialLocked] = useState<number[]>(book.lockedChapters ?? []);
  const [chapterNames, setChapterNames] = useState<Record<number, string>>(book.chapterNames ?? {});
  const [initialChapterNames, setInitialChapterNames] = useState<Record<number, string>>(
    book.chapterNames ?? {},
  );
  const [challengeCleared, setChallengeCleared] = useState<Record<number, ChapterChallengeRecord>>(
    book.challengeClearedChapters ?? {},
  );
  const [initialChallengeCleared, setInitialChallengeCleared] = useState<
    Record<number, ChapterChallengeRecord>
  >(book.challengeClearedChapters ?? {});
  const [editingChapterIdx, setEditingChapterIdx] = useState<number | null>(null);
  const [editingNameDraft, setEditingNameDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Quick split helpers
  const [sizeInput, setSizeInput] = useState<number>(book.chapterSize || 20);
  const [countInput, setCountInput] = useState<number>(
    Math.max(2, book.chapterCount ?? Math.ceil(book.wordCount / Math.max(1, book.chapterSize))),
  );
  const [timeDir, setTimeDir] = useState<TimeSortDirection>('asc');
  const [orderChanged, setOrderChanged] = useState(false);
  const [usedFixedSize, setUsedFixedSize] = useState<number | null>(null);
  const [actionHint, setActionHint] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void db.words
      .where('bookId')
      .equals(book.id)
      .toArray()
      .then((list) => {
        if (!active) return;
        const compacted = compactChaptersWithLocks(
          list,
          book.lockedChapters ?? [],
          book.chapterNames ?? {},
          book.challengeClearedChapters ?? {},
        );
        setDraftWords(compacted.words);
        setInitialWords(compacted.words);
        setLockedChapters(compacted.lockedChapters);
        setInitialLocked(compacted.lockedChapters);
        setChapterNames(compacted.chapterNames);
        setInitialChapterNames(compacted.chapterNames);
        setChallengeCleared(compacted.challengeClearedChapters);
        setInitialChallengeCleared(compacted.challengeClearedChapters);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [book.id, book.lockedChapters, book.chapterNames, book.challengeClearedChapters]);

  const groups = useMemo(() => groupWordsByChapter(draftWords), [draftWords]);
  const totalChapters = groups.length;
  const lockedSet = useMemo(() => new Set(lockedChapters), [lockedChapters]);

  const unlockedWordCount = useMemo(
    () => draftWords.filter((w) => !lockedSet.has(w.chapterIndex)).length,
    [draftWords, lockedSet],
  );

  const lockedLabelsText = useMemo(
    () => lockedChapters.map((idx) => getChapterShortLabel(idx, chapterNames)).join('、'),
    [lockedChapters, chapterNames],
  );

  const isDirty = useMemo(() => {
    if (orderChanged) return true;
    if (lockedChapters.length !== initialLocked.length) return true;
    if (lockedChapters.some((v, i) => v !== initialLocked[i])) return true;
    const normCurNames = normalizeChapterNames(chapterNames);
    const normInitNames = normalizeChapterNames(initialChapterNames);
    const curKeys = Object.keys(normCurNames);
    const initKeys = Object.keys(normInitNames);
    if (curKeys.length !== initKeys.length) return true;
    if (curKeys.some((k) => normCurNames[Number(k)] !== normInitNames[Number(k)])) return true;
    if (draftWords.length !== initialWords.length) return true;
    const initMap = new Map(initialWords.map((w) => [w.id, w.chapterIndex]));
    return draftWords.some((w) => initMap.get(w.id) !== w.chapterIndex);
  }, [
    draftWords,
    initialWords,
    lockedChapters,
    initialLocked,
    chapterNames,
    initialChapterNames,
    orderChanged,
  ]);

  const startEditingChapterName = (chapterIndex: number) => {
    setEditingChapterIdx(chapterIndex);
    setEditingNameDraft(chapterNames[chapterIndex] ?? '');
  };

  const commitEditingChapterName = () => {
    if (editingChapterIdx === null) return;
    const targetIdx = editingChapterIdx;
    const trimmed = editingNameDraft.trim();
    setChapterNames((prev) => {
      const next = { ...prev };
      if (trimmed) {
        next[targetIdx] = trimmed;
      } else {
        delete next[targetIdx];
      }
      return next;
    });
    setEditingChapterIdx(null);
    setEditingNameDraft('');
  };

  const cancelEditingChapterName = () => {
    setEditingChapterIdx(null);
    setEditingNameDraft('');
  };

  const toggleLockChapter = (chapterIndex: number) => {
    setActionHint(null);
    setLockedChapters((prev) => {
      const next = prev.includes(chapterIndex)
        ? prev.filter((c) => c !== chapterIndex)
        : [...prev, chapterIndex];
      return normalizeLockedChapters(next);
    });
  };

  const lockAllPreviousChapters = () => {
    if (totalChapters <= 1) return;
    const prevAll = Array.from({ length: totalChapters - 1 }, (_, i) => i);
    setLockedChapters(prevAll);
    setActionHint(`已锁定前 ${totalChapters - 1} 章（Ch.1 ~ Ch.${totalChapters - 1}），仅 Ch.${totalChapters} 可切分调整`);
  };

  const lockAllChapters = () => {
    const all = groups.map((g) => g.chapterIndex);
    setLockedChapters(all);
    setActionHint(`已锁定全部 ${all.length} 章，后续追加的新词条将自动放入新章节`);
  };

  const unlockAllChapters = () => {
    setLockedChapters([]);
    setActionHint('已解锁全部章节');
  };

  const ensureHasUnlocked = (): boolean => {
    if (unlockedWordCount === 0) {
      setActionHint('当前所有章节均已锁定，请先解锁需要切分的章节');
      return false;
    }
    return true;
  };

  const handleSplitBefore = (wordId: string) => {
    setUsedFixedSize(null);
    setActionHint(null);
    setEditingChapterIdx(null);
    const res = splitChapterBeforeWordWithLocks(
      draftWords,
      wordId,
      lockedChapters,
      chapterNames,
      challengeCleared,
    );
    setDraftWords(res.words);
    setLockedChapters(res.lockedChapters);
    setChapterNames(res.chapterNames);
    setChallengeCleared(res.challengeClearedChapters);
  };

  const handleMergePrev = (chapterIndex: number) => {
    setUsedFixedSize(null);
    setActionHint(null);
    setEditingChapterIdx(null);
    const res = mergeChapterWithPreviousWithLocks(
      draftWords,
      chapterIndex,
      lockedChapters,
      chapterNames,
      challengeCleared,
    );
    setDraftWords(res.words);
    setLockedChapters(res.lockedChapters);
    setChapterNames(res.chapterNames);
    setChallengeCleared(res.challengeClearedChapters);
  };

  const handleMoveWord = (wordId: string, targetChapter: number) => {
    setUsedFixedSize(null);
    setActionHint(null);
    setEditingChapterIdx(null);
    const res = moveWordToChapterWithLocks(
      draftWords,
      wordId,
      targetChapter,
      lockedChapters,
      chapterNames,
      challengeCleared,
    );
    setDraftWords(res.words);
    setLockedChapters(res.lockedChapters);
    setChapterNames(res.chapterNames);
    setChallengeCleared(res.challengeClearedChapters);
  };

  const handleApplyFixedSize = () => {
    if (!ensureHasUnlocked()) return;
    const size = Math.max(1, Math.min(200, Math.round(sizeInput || 1)));
    setSizeInput(size);
    setUsedFixedSize(lockedChapters.length === 0 ? size : null);
    setEditingChapterIdx(null);
    const res = splitByFixedSizeWithLocks(
      draftWords,
      size,
      lockedChapters,
      chapterNames,
      challengeCleared,
    );
    setDraftWords(res.words);
    setLockedChapters(res.lockedChapters);
    setChapterNames(res.chapterNames);
    setChallengeCleared(res.challengeClearedChapters);
    setActionHint(
      lockedChapters.length > 0
        ? `已保持锁定章节不变，将未锁定的 ${unlockedWordCount} 词按每章 ${size} 词均分`
        : `已按每章 ${size} 词均分`,
    );
  };

  const handleApplyChapterCount = () => {
    if (!ensureHasUnlocked()) return;
    const count = Math.max(1, Math.min(unlockedWordCount || 1, Math.round(countInput || 1)));
    setCountInput(count);
    setUsedFixedSize(null);
    setEditingChapterIdx(null);
    const res = splitIntoChapterCountWithLocks(
      draftWords,
      count,
      lockedChapters,
      chapterNames,
      challengeCleared,
    );
    setDraftWords(res.words);
    setLockedChapters(res.lockedChapters);
    setChapterNames(res.chapterNames);
    setChallengeCleared(res.challengeClearedChapters);
    setActionHint(
      lockedChapters.length > 0
        ? `已保持锁定章节不变，将未锁定的 ${unlockedWordCount} 词拆分为 ${count} 章`
        : `已均匀拆分为 ${count} 章`,
    );
  };

  const handleMergeUnlockedToOne = () => {
    if (!ensureHasUnlocked()) return;
    setUsedFixedSize(null);
    setEditingChapterIdx(null);
    const res = splitIntoChapterCountWithLocks(
      draftWords,
      1,
      lockedChapters,
      chapterNames,
      challengeCleared,
    );
    setDraftWords(res.words);
    setLockedChapters(res.lockedChapters);
    setChapterNames(res.chapterNames);
    setChallengeCleared(res.challengeClearedChapters);
    setActionHint(
      lockedChapters.length > 0
        ? `已保持锁定章节不变，将未锁定的 ${unlockedWordCount} 词合并为 1 章`
        : '已合并为 1 章',
    );
  };

  const handleSplitByAddedDate = () => {
    if (!ensureHasUnlocked()) return;
    setUsedFixedSize(null);
    setOrderChanged(true);
    setEditingChapterIdx(null);
    const res = splitChaptersByAddedDateWithLocks(
      draftWords,
      timeDir,
      book.createdAt,
      lockedChapters,
      chapterNames,
      challengeCleared,
    );
    setDraftWords(res.words);
    setLockedChapters(res.lockedChapters);
    setChapterNames(res.chapterNames);
    setChallengeCleared(res.challengeClearedChapters);
    const totalNow = groupWordsByChapter(res.words).length;
    const unlockedChCount = totalNow - res.lockedChapters.length;
    setActionHint(
      unlockedChCount <= 1
        ? `已保持锁定章节不变，未锁定词条按添加时间（${timeDir === 'asc' ? '早→晚' : '晚→早'}）排序；因均在同一天添加，归为 1 章`
        : `已保持锁定章节不变，未锁定词条按添加日期（${timeDir === 'asc' ? '早→晚' : '晚→早'}）切分为 ${unlockedChCount} 章`,
    );
  };

  const handleSplitByAddedBatch = () => {
    if (!ensureHasUnlocked()) return;
    setUsedFixedSize(null);
    setOrderChanged(true);
    setEditingChapterIdx(null);
    const res = splitChaptersByAddedBatchWithLocks(
      draftWords,
      timeDir,
      book.createdAt,
      5,
      lockedChapters,
      chapterNames,
      challengeCleared,
    );
    setDraftWords(res.words);
    setLockedChapters(res.lockedChapters);
    setChapterNames(res.chapterNames);
    setChallengeCleared(res.challengeClearedChapters);
    const totalNow = groupWordsByChapter(res.words).length;
    const unlockedChCount = totalNow - res.lockedChapters.length;
    setActionHint(
      unlockedChCount <= 1
        ? `已保持锁定章节不变，未锁定词条按添加时间（${timeDir === 'asc' ? '早→晚' : '晚→早'}）排序；因属同一导入批次，归为 1 章`
        : `已保持锁定章节不变，未锁定词条按导入批次（${timeDir === 'asc' ? '早→晚' : '晚→早'}）切分为 ${unlockedChCount} 章`,
    );
  };

  const handleSortByTimeAndSplitSize = () => {
    if (!ensureHasUnlocked()) return;
    const size = Math.max(1, Math.min(200, Math.round(sizeInput || 20)));
    setSizeInput(size);
    setUsedFixedSize(lockedChapters.length === 0 ? size : null);
    setOrderChanged(true);
    setEditingChapterIdx(null);
    const res = sortByAddedTimeAndSplitSizeWithLocks(
      draftWords,
      size,
      timeDir,
      book.createdAt,
      lockedChapters,
      chapterNames,
      challengeCleared,
    );
    setDraftWords(res.words);
    setLockedChapters(res.lockedChapters);
    setChapterNames(res.chapterNames);
    setChallengeCleared(res.challengeClearedChapters);
    setActionHint(
      lockedChapters.length > 0
        ? `已保持锁定章节不变，将未锁定的 ${unlockedWordCount} 词按添加时间（${timeDir === 'asc' ? '早→晚' : '晚→早'}）排序并按每章 ${size} 词切分`
        : `已按添加时间（${timeDir === 'asc' ? '早→晚' : '晚→早'}）排序并按每章 ${size} 词切分`,
    );
  };

  const handleReset = () => {
    setDraftWords(initialWords);
    setLockedChapters(initialLocked);
    setChapterNames(initialChapterNames);
    setChallengeCleared(initialChallengeCleared);
    setEditingChapterIdx(null);
    setEditingNameDraft('');
    setUsedFixedSize(null);
    setOrderChanged(false);
    setActionHint(null);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      let finalNames = chapterNames;
      if (editingChapterIdx !== null) {
        const next = { ...chapterNames };
        const trimmed = editingNameDraft.trim();
        if (trimmed) next[editingChapterIdx] = trimmed;
        else delete next[editingChapterIdx];
        finalNames = next;
      }
      const res = await saveManualChapters(book.id, draftWords, {
        customChapters: usedFixedSize === null || lockedChapters.length > 0,
        persistOrder: orderChanged,
        lockedChapters,
        chapterNames: finalNames,
        challengeClearedChapters: challengeCleared,
        ...(usedFixedSize !== null ? { chapterSize: usedFixedSize } : {}),
      });
      onSaved?.(res.chapterCount);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-sm p-4">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden animate-pop">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400">
              <Scissors className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                手动分章与命名 · {book.name}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                共 {draftWords.length} 词条 · 当前分为{' '}
                <strong className="text-indigo-600 dark:text-indigo-400">{totalChapters}</strong> 章
                {lockedChapters.length > 0 && (
                  <span className="ml-1.5 text-amber-600 dark:text-amber-400 font-medium">
                    · 已锁定 {lockedChapters.length} 章
                  </span>
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="关闭"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Quick Split Toolbars */}
        <div className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/40 px-5 py-3 space-y-2.5 text-xs">
          {/* Lock Protection Banner */}
          {lockedChapters.length > 0 && (
            <div className="flex items-center gap-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300">
              <Lock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                已锁定 <strong>{lockedLabelsText}</strong>：下方均分、拆章与按时间切分会自动跳过锁定章节，仅作用于未锁定的{' '}
                <strong>{unlockedWordCount}</strong> 个词条；追加新词时也会自动避开已锁定章节。
              </span>
            </div>
          )}

          {/* Row A: Split by Size / Count */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500 dark:text-slate-400">按每章词数：</span>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={sizeInput}
                  onChange={(e) => setSizeInput(Number(e.target.value))}
                  className="w-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-center font-mono text-xs text-slate-800 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleApplyFixedSize}
                  className="rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1 font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors"
                >
                  均分
                </button>
              </div>

              <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" />

              <div className="flex items-center gap-1.5">
                <span className="text-slate-500 dark:text-slate-400">
                  {lockedChapters.length > 0 ? '未锁词拆为：' : '按总章数：'}
                </span>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, unlockedWordCount || draftWords.length)}
                  value={countInput}
                  onChange={(e) => setCountInput(Number(e.target.value))}
                  className="w-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-center font-mono text-xs text-slate-800 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleApplyChapterCount}
                  className="rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1 font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors"
                >
                  拆为{' '}
                  {Math.max(
                    1,
                    Math.min(unlockedWordCount || draftWords.length || 1, Math.round(countInput || 1)),
                  )}{' '}
                  章
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {totalChapters - lockedChapters.length > 1 && (
                <button
                  type="button"
                  onClick={handleMergeUnlockedToOne}
                  className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  {lockedChapters.length > 0 ? '未锁合为 1 章' : '合为 1 章'}
                </button>
              )}
              {isDirty && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="h-3 w-3" />
                  撤销修改
                </button>
              )}
            </div>
          </div>

          {/* Row B: Sort & Split by Added Time */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/60 dark:border-slate-800/80">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300">
                <Clock className="h-3.5 w-3.5 text-indigo-500" />
                按添加时间切分：
              </span>

              <div className="inline-flex rounded-lg bg-slate-200/70 dark:bg-slate-800 p-0.5">
                <button
                  type="button"
                  onClick={() => setTimeDir('asc')}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    timeDir === 'asc'
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-300 shadow-sm'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  从早到晚
                </button>
                <button
                  type="button"
                  onClick={() => setTimeDir('desc')}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    timeDir === 'desc'
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-300 shadow-sm'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  从晚到早
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleSplitByAddedDate}
                className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1 font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors"
                title="按添加时间排序，并将同一天添加的未锁定词条归为一章"
              >
                <Calendar className="h-3.5 w-3.5 text-indigo-500" />
                按天切分
              </button>

              <button
                type="button"
                onClick={handleSplitByAddedBatch}
                className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1 font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors"
                title="按添加时间排序，并将每次导入/追加批次（间隔 ≥ 5 分钟）自动拆为一章"
              >
                <Clock className="h-3.5 w-3.5 text-violet-500" />
                按批次切分
              </button>

              <button
                type="button"
                onClick={handleSortByTimeAndSplitSize}
                className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1 font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors"
                title={`按添加时间排序后，再按每章 ${sizeInput} 词均匀切分未锁定词条`}
              >
                <ArrowUpDown className="h-3.5 w-3.5 text-emerald-500" />
                时间排序+均分
              </button>
            </div>
          </div>

          {actionHint && (
            <div className="rounded-lg bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200/60 dark:border-indigo-800/50 px-3 py-1.5 text-[11px] text-indigo-700 dark:text-indigo-300">
              {actionHint}
            </div>
          )}
        </div>

        {/* Live Chapter Overview Pills + Quick Lock Helpers */}
        {groups.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 px-5 py-2.5 text-[11px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-slate-400 mr-0.5 shrink-0" />
              {groups.map((g) => {
                const locked = lockedSet.has(g.chapterIndex);
                const cleared = Boolean(challengeCleared[g.chapterIndex]);
                return (
                  <button
                    key={g.chapterIndex}
                    type="button"
                    onClick={() => toggleLockChapter(g.chapterIndex)}
                    title={
                      (cleared ? '本章已闯关成功｜' : '') +
                      (locked ? '点击解锁本章' : '点击锁定本章，防止切分时受影响')
                    }
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium transition-colors ${
                      locked
                        ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-300/80 dark:border-amber-700 text-amber-700 dark:text-amber-300'
                        : cleared
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300/80 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:border-amber-300'
                          : 'bg-indigo-50/80 dark:bg-indigo-950/60 border-indigo-200/60 dark:border-indigo-800/60 text-indigo-700 dark:text-indigo-300 hover:border-amber-300'
                    }`}
                  >
                    {locked && <Lock className="h-2.5 w-2.5" />}
                    {cleared && <Trophy className="h-2.5 w-2.5 text-amber-500" />}
                    <span className="max-w-[120px] truncate">
                      {getChapterShortLabel(g.chapterIndex, chapterNames)}
                    </span>
                    <span className="opacity-75">({g.words.length}词)</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {totalChapters > 1 && (
                <button
                  type="button"
                  onClick={lockAllPreviousChapters}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/30 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-100/80 dark:hover:bg-amber-900/50 transition-colors"
                  title="锁定前面所有已完成章节，仅保留最后一章用于切分新词"
                >
                  <Lock className="h-3 w-3" />
                  锁定前面章节
                </button>
              )}
              {lockedChapters.length < totalChapters ? (
                <button
                  type="button"
                  onClick={lockAllChapters}
                  className="rounded-lg px-2 py-0.5 text-[11px] text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  全锁
                </button>
              ) : null}
              {lockedChapters.length > 0 && (
                <button
                  type="button"
                  onClick={unlockAllChapters}
                  className="rounded-lg px-2 py-0.5 text-[11px] text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  全部解锁
                </button>
              )}
            </div>
          </div>
        )}

        {/* Chapter Groups List */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-400">正在加载词条...</div>
          ) : groups.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">当前词书暂无词条</div>
          ) : (
            groups.map((group) => {
              const isLocked = lockedSet.has(group.chapterIndex);
              const prevLocked = group.chapterIndex > 0 && lockedSet.has(group.chapterIndex - 1);

              return (
                <div
                  key={group.chapterIndex}
                  className={`rounded-2xl border overflow-hidden transition-colors ${
                    isLocked
                      ? 'border-amber-300/80 dark:border-amber-800/70 bg-amber-50/20 dark:bg-amber-950/15'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40'
                  }`}
                >
                  {/* Chapter Header */}
                  <div
                    className={`flex items-center justify-between border-b px-4 py-2.5 ${
                      isLocked
                        ? 'border-amber-200/70 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/40'
                        : 'border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      {editingChapterIdx === group.chapterIndex ? (
                        <div className="flex items-center gap-1.5 min-w-0 flex-1 max-w-xs">
                          <span className="text-[11px] font-mono text-slate-400 shrink-0">
                            Ch.{group.chapterIndex + 1}
                          </span>
                          <input
                            type="text"
                            autoFocus
                            maxLength={40}
                            value={editingNameDraft}
                            onChange={(e) => setEditingNameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitEditingChapterName();
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                cancelEditingChapterName();
                              }
                            }}
                            onBlur={commitEditingChapterName}
                            placeholder={`Chapter ${group.chapterIndex + 1}（留空恢复默认）`}
                            className="min-w-0 flex-1 rounded-lg border border-indigo-400 dark:border-indigo-500 bg-white dark:bg-slate-800 px-2 py-0.5 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                          />
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              commitEditingChapterName();
                            }}
                            className="rounded-md bg-indigo-600 p-1 text-white hover:bg-indigo-500 shrink-0"
                            title="确认章节名称"
                          >
                            <Check className="h-3 w-3" />
                          </button>
                        </div>
                      ) : (
                        <>
                          {chapterNames[group.chapterIndex] && (
                            <span className="text-[10px] font-mono rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-slate-500 dark:text-slate-400 shrink-0">
                              Ch.{group.chapterIndex + 1}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => startEditingChapterName(group.chapterIndex)}
                            className="group/title inline-flex items-center gap-1.5 text-left min-w-0"
                            title="点击自定义本章名称"
                          >
                            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {getChapterDisplayName(group.chapterIndex, chapterNames)}
                            </span>
                            <Pencil className="h-3 w-3 text-slate-400 opacity-70 group-hover/title:text-indigo-500 group-hover/title:opacity-100 transition-colors shrink-0" />
                          </button>
                        </>
                      )}
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold shrink-0 ${
                          isLocked
                            ? 'bg-amber-100/80 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300'
                            : 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-300'
                        }`}
                      >
                        {group.words.length} 词
                      </span>
                      {isLocked && (
                        <span className="hidden sm:inline text-[11px] text-amber-700/80 dark:text-amber-300/80 shrink-0">
                          切分与追加时受保护
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {group.chapterIndex > 0 && !isLocked && !prevLocked && (
                        <button
                          type="button"
                          onClick={() => handleMergePrev(group.chapterIndex)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-amber-50 hover:text-amber-700 dark:text-slate-400 dark:hover:bg-amber-950/50 dark:hover:text-amber-300 transition-colors"
                          title="将本章全部词条合并回上一章"
                        >
                          <GitMerge className="h-3.5 w-3.5" />
                          合并至上一章
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => toggleLockChapter(group.chapterIndex)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          isLocked
                            ? 'border-amber-400/80 bg-amber-100/90 text-amber-800 hover:bg-amber-200/80 dark:border-amber-700 dark:bg-amber-900/70 dark:text-amber-200'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-amber-300 hover:text-amber-700 dark:hover:text-amber-300'
                        }`}
                        title={
                          isLocked
                            ? '点击解锁本章，允许重新切分或调整词条'
                            : '锁定本章词条，后续追加新词与切分章节时不会影响本章'
                        }
                      >
                        {isLocked ? (
                          <>
                            <Lock className="h-3 w-3" />
                            已锁定
                          </>
                        ) : (
                          <>
                            <Unlock className="h-3 w-3" />
                            锁定本章
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Words inside chapter */}
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {group.words.map((word, idxInChapter) => (
                      <div
                        key={word.id}
                        className="group flex items-center justify-between gap-3 px-4 py-2 text-xs hover:bg-white/80 dark:hover:bg-slate-900/70 transition-colors"
                      >
                        <div className="min-w-0 flex-1 flex items-baseline gap-2.5">
                          <span className="w-5 text-right font-mono text-[11px] text-slate-400 shrink-0">
                            {idxInChapter + 1}.
                          </span>
                          <span className="font-mono font-semibold text-slate-800 dark:text-slate-100 shrink-0">
                            {word.word}
                          </span>
                          <span className="text-slate-400 dark:text-slate-500 truncate">
                            {word.trans[0] || ''}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className="hidden sm:inline font-mono text-[10px] text-slate-400/80"
                            title="词条添加时间"
                          >
                            {formatShortAddedTime(word.createdAt ?? book.createdAt)}
                          </span>

                          {isLocked ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 px-2 py-1 text-[10px] font-medium text-amber-600/90 dark:text-amber-400/90">
                              <Lock className="h-2.5 w-2.5" />
                              已锁定
                            </span>
                          ) : (
                            <>
                              {idxInChapter > 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleSplitBefore(word.id)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-transparent bg-indigo-50/70 dark:bg-indigo-950/50 px-2 py-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-300 hover:border-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors"
                                  title={`从「${word.word}」起切分为新章节`}
                                >
                                  <Scissors className="h-3 w-3" />
                                  从此切分
                                </button>
                              )}

                              <select
                                aria-label={`移动 ${word.word} 到章节`}
                                value={group.chapterIndex}
                                onChange={(e) => handleMoveWord(word.id, Number(e.target.value))}
                                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-1 text-[11px] text-slate-600 dark:text-slate-300 focus:border-indigo-500 focus:outline-none"
                              >
                                {groups.map((g) => {
                                  const targetLocked = lockedSet.has(g.chapterIndex);
                                  return (
                                    <option
                                      key={g.chapterIndex}
                                      value={g.chapterIndex}
                                      disabled={targetLocked}
                                    >
                                      Ch.{g.chapterIndex + 1}
                                      {chapterNames[g.chapterIndex]
                                        ? ` · ${chapterNames[g.chapterIndex]}`
                                        : ''}
                                      {targetLocked ? ' (已锁定)' : ''}
                                    </option>
                                  );
                                })}
                                <option value={totalChapters}>
                                  + 移至新章 (Ch.{totalChapters + 1})
                                </option>
                              </select>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3.5">
          <span className="text-xs text-slate-400">
            {isDirty
              ? '分章、命名或锁定状态已调整，点击右侧保存生效'
              : '提示：点击章节标题旁的铅笔可自定义名称；锁定章节可防切分与追加干扰'}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              取消
            </button>
            <button
              type="button"
              disabled={saving || loading}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 shadow-sm shadow-indigo-500/20 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              {saving ? '保存中...' : '保存分章方案'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

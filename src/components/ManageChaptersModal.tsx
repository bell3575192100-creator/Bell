import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Calendar,
  Check,
  Clock,
  GitMerge,
  Layers,
  RotateCcw,
  Scissors,
  X,
} from 'lucide-react';
import { db, saveManualChapters } from '@/db/database';
import {
  compactChapterIndices,
  groupWordsByChapter,
  mergeChapterWithPrevious,
  moveWordToChapter,
  sortWordsByAddedTime,
  splitByFixedSize,
  splitChapterBeforeWord,
  splitChaptersByAddedBatch,
  splitChaptersByAddedDate,
  splitIntoChapterCount,
  type TimeSortDirection,
} from '@/services/chapterManager';
import type { WordBook, WordEntry } from '@/types';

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
        const compacted = compactChapterIndices(list);
        setDraftWords(compacted);
        setInitialWords(compacted);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [book.id]);

  const groups = useMemo(() => groupWordsByChapter(draftWords), [draftWords]);
  const totalChapters = groups.length;

  const isDirty = useMemo(() => {
    if (orderChanged) return true;
    if (draftWords.length !== initialWords.length) return true;
    const initMap = new Map(initialWords.map((w) => [w.id, w.chapterIndex]));
    return draftWords.some((w) => initMap.get(w.id) !== w.chapterIndex);
  }, [draftWords, initialWords, orderChanged]);

  const handleSplitBefore = (wordId: string) => {
    setUsedFixedSize(null);
    setActionHint(null);
    setDraftWords((prev) => splitChapterBeforeWord(prev, wordId));
  };

  const handleMergePrev = (chapterIndex: number) => {
    setUsedFixedSize(null);
    setActionHint(null);
    setDraftWords((prev) => mergeChapterWithPrevious(prev, chapterIndex));
  };

  const handleMoveWord = (wordId: string, targetChapter: number) => {
    setUsedFixedSize(null);
    setActionHint(null);
    setDraftWords((prev) => moveWordToChapter(prev, wordId, targetChapter));
  };

  const handleApplyFixedSize = () => {
    const size = Math.max(1, Math.min(200, Math.round(sizeInput || 1)));
    setSizeInput(size);
    setUsedFixedSize(size);
    setActionHint(`已按每章 ${size} 词均分`);
    setDraftWords((prev) => splitByFixedSize(prev, size));
  };

  const handleApplyChapterCount = () => {
    const count = Math.max(1, Math.min(draftWords.length || 1, Math.round(countInput || 1)));
    setCountInput(count);
    setUsedFixedSize(null);
    setActionHint(`已均匀拆分为 ${count} 章`);
    setDraftWords((prev) => splitIntoChapterCount(prev, count));
  };

  const handleSplitByAddedDate = () => {
    setUsedFixedSize(null);
    setOrderChanged(true);
    const next = splitChaptersByAddedDate(draftWords, timeDir, book.createdAt);
    setDraftWords(next);
    const chCount = groupWordsByChapter(next).length;
    setActionHint(
      chCount <= 1
        ? `已按添加时间（${timeDir === 'asc' ? '早→晚' : '晚→早'}）排序；当前词条都在同一天添加，故归为 1 章（后续不同天追加新词时将自动按天分章）`
        : `已按添加日期（${timeDir === 'asc' ? '早→晚' : '晚→早'}）自动切分为 ${chCount} 章`,
    );
  };

  const handleSplitByAddedBatch = () => {
    setUsedFixedSize(null);
    setOrderChanged(true);
    const next = splitChaptersByAddedBatch(draftWords, timeDir, book.createdAt, 5);
    setDraftWords(next);
    const chCount = groupWordsByChapter(next).length;
    setActionHint(
      chCount <= 1
        ? `已按添加时间（${timeDir === 'asc' ? '早→晚' : '晚→早'}）排序；当前词条均在同一批次导入，故归为 1 章（后续使用「追加」导入新词后将按批次自动切分）`
        : `已按导入批次（${timeDir === 'asc' ? '早→晚' : '晚→早'}）自动切分为 ${chCount} 章`,
    );
  };

  const handleSortByTimeAndSplitSize = () => {
    const size = Math.max(1, Math.min(200, Math.round(sizeInput || 20)));
    setSizeInput(size);
    setUsedFixedSize(size);
    setOrderChanged(true);
    const sorted = sortWordsByAddedTime(draftWords, timeDir, book.createdAt);
    setDraftWords(splitByFixedSize(sorted, size));
    setActionHint(
      `已按添加时间（${timeDir === 'asc' ? '早→晚' : '晚→早'}）排序并按每章 ${size} 词切分`,
    );
  };

  const handleReset = () => {
    setDraftWords(initialWords);
    setUsedFixedSize(null);
    setOrderChanged(false);
    setActionHint(null);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await saveManualChapters(book.id, draftWords, {
        customChapters: usedFixedSize === null,
        persistOrder: orderChanged,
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
                手动切分章节 · {book.name}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                共 {draftWords.length} 词条 · 当前分为{' '}
                <strong className="text-indigo-600 dark:text-indigo-400">{totalChapters}</strong> 章
                （支持按添加时间切分，或点击任意词条旁的「从此切分」开启新章）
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
                <span className="text-slate-500 dark:text-slate-400">按总章数：</span>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, draftWords.length)}
                  value={countInput}
                  onChange={(e) => setCountInput(Number(e.target.value))}
                  className="w-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-center font-mono text-xs text-slate-800 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleApplyChapterCount}
                  className="rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1 font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors"
                >
                  拆为 {Math.max(1, Math.min(draftWords.length || 1, Math.round(countInput || 1)))} 章
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {totalChapters > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setUsedFixedSize(null);
                    setActionHint('已合并为 1 章');
                    setDraftWords((prev) => splitIntoChapterCount(prev, 1));
                  }}
                  className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  合为 1 章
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
                title="按添加时间排序，并将同一天添加的词条归为一章"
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
                title={`按添加时间排序后，再按每章 ${sizeInput} 词均匀切分`}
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

        {/* Live Chapter Overview Pills */}
        {groups.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 dark:border-slate-800 px-5 py-2.5 text-[11px]">
            <Layers className="h-3.5 w-3.5 text-slate-400 mr-0.5 shrink-0" />
            {groups.map((g) => (
              <span
                key={g.chapterIndex}
                className="rounded-full bg-indigo-50/80 dark:bg-indigo-950/60 border border-indigo-200/60 dark:border-indigo-800/60 px-2.5 py-0.5 font-medium text-indigo-700 dark:text-indigo-300"
              >
                Ch.{g.chapterIndex + 1} ({g.words.length}词)
              </span>
            ))}
          </div>
        )}

        {/* Chapter Groups List */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-400">正在加载词条...</div>
          ) : groups.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">当前词书暂无词条</div>
          ) : (
            groups.map((group) => (
              <div
                key={group.chapterIndex}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 overflow-hidden"
              >
                {/* Chapter Header */}
                <div className="flex items-center justify-between border-b border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      Chapter {group.chapterIndex + 1}
                    </span>
                    <span className="rounded-md bg-indigo-50 dark:bg-indigo-950/70 px-2 py-0.5 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300">
                      {group.words.length} 词
                    </span>
                  </div>

                  {group.chapterIndex > 0 && (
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
                </div>

                {/* Words inside chapter */}
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {group.words.map((word, idxInChapter) => (
                    <div
                      key={word.id}
                      className="group flex items-center justify-between gap-3 px-4 py-2 text-xs hover:bg-white dark:hover:bg-slate-900/70 transition-colors"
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
                          {groups.map((g) => (
                            <option key={g.chapterIndex} value={g.chapterIndex}>
                              Ch.{g.chapterIndex + 1}
                            </option>
                          ))}
                          <option value={totalChapters}>+ 移至新章 (Ch.{totalChapters + 1})</option>
                        </select>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3.5">
          <span className="text-xs text-slate-400">
            {isDirty ? '分章已调整，点击右侧保存生效' : '提示：可按添加时间切分，或自由合并、微调词条所属章节'}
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

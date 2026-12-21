import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  EyeOff,
  Play,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, normalizeWordKey } from '@/db/database';
import { useAppStore } from '@/stores/useAppStore';
import { speechManager } from '@/services/speechManager';
import { markWordAsMastered } from '@/services/srsScheduler';
import type { WordEntry } from '@/types';

export const ErrorBookPage: React.FC = () => {
  const {
    accent,
    mistakeGraduateStreak,
    setMistakeGraduateStreak,
    startCustomQueue,
  } = useAppStore();

  const mistakes = useLiveQuery(() => db.mistakes.toArray(), [], []);
  const books = useLiveQuery(() => db.books.toArray(), [], []);
  const allWords = useLiveQuery(() => db.words.toArray(), [], []);

  const [selectedBookId, setSelectedBookId] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'count' | 'recent'>('count');

  const bookMap = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);
  const wordByKey = useMemo(() => {
    const map = new Map<string, WordEntry>();
    for (const w of allWords) {
      map.set(normalizeWordKey(w.word), w);
    }
    return map;
  }, [allWords]);

  const filtered = useMemo(() => {
    return mistakes
      .filter((m) => selectedBookId === 'all' || m.bookId === selectedBookId)
      .sort((a, b) =>
        sortBy === 'count'
          ? b.errorCount - a.errorCount || b.lastErrorAt - a.lastErrorAt
          : b.lastErrorAt - a.lastErrorAt,
      );
  }, [mistakes, selectedBookId, sortBy]);

  const buildPracticeEntries = (): WordEntry[] => {
    return filtered.map((m) => {
      const found = wordByKey.get(m.wordKey);
      if (found) return found;
      return {
        id: `err_${m.wordKey}`,
        bookId: m.bookId,
        chapterIndex: 0,
        word: m.word,
        entryType: m.word.includes(' ') ? 'phrase' : 'word',
        ukphone: '',
        usphone: '',
        trans: [],
        sentences: [],
        isOxford: false,
        matchStatus: 'manual',
      };
    });
  };

  const launchPractice = (dictation: boolean) => {
    const entries = buildPracticeEntries();
    if (entries.length === 0) return;
    const scopeLabel =
      selectedBookId === 'all'
        ? '全部错题'
        : bookMap.get(selectedBookId)?.name ?? '筛选词书';
    startCustomQueue({
      mode: 'mistakes',
      title: `${scopeLabel} · 错题${dictation ? '默写' : '消灭'} (${entries.length} 词)`,
      words: entries,
      forceDictation: dictation,
    });
  };

  const handleGraduate = async (word: string, bookId: string) => {
    await markWordAsMastered(word, bookId);
  };

  const handleClearFiltered = async () => {
    if (filtered.length === 0) return;
    if (!window.confirm(`确定清空当前筛选出的 ${filtered.length} 条错题记录吗？`)) return;
    await db.mistakes.bulkDelete(filtered.map((m) => m.wordKey));
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-7 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            错题本
            <span className="rounded-full bg-rose-100 dark:bg-rose-950/80 px-2.5 py-0.5 text-sm font-bold text-rose-600 dark:text-rose-400">
              {mistakes.length}
            </span>
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            默写、例句挖空、看英选汉与闯关中出错的词条会自动收录（跟打巩固仅作纯打字，不记录错题），连续答对{' '}
            <strong className="text-slate-800 dark:text-slate-200">{mistakeGraduateStreak}</strong>{' '}
            次后自动移出错题本。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => launchPractice(false)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-rose-500 shadow-sm shadow-rose-500/25 disabled:opacity-40 transition-colors"
          >
            <Play className="h-3.5 w-3.5" />
            专项消灭练习 ({filtered.length})
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => launchPractice(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-violet-500 shadow-sm shadow-violet-500/25 disabled:opacity-40 transition-colors"
          >
            <EyeOff className="h-3.5 w-3.5" />
            错题专项默写
          </button>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 dark:text-slate-400">筛选词书：</span>
            <select
              value={selectedBookId}
              onChange={(e) => setSelectedBookId(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
            >
              <option value="all">全部词书 ({mistakes.length})</option>
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 dark:text-slate-400">排序：</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'count' | 'recent')}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
            >
              <option value="count">出错次数最多</option>
              <option value="recent">最近出错优先</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
            <span>移出条件：连续答对</span>
            <select
              value={mistakeGraduateStreak}
              onChange={(e) => setMistakeGraduateStreak(Number(e.target.value))}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400"
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} 次
                </option>
              ))}
            </select>
          </label>

          {filtered.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClearFiltered()}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              清空当前列表
            </button>
          )}
        </div>
      </div>

      {/* Mistakes List */}
      {filtered.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-14 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500 opacity-85" />
          <h3 className="mt-4 text-base font-bold text-slate-900 dark:text-white">
            错题本干干净净！
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            在打字跟练或默写中出现拼写失误的词条会自动汇集在这里，便于你集中攻克。
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {filtered.map((m) => {
            const detail = wordByKey.get(m.wordKey);
            const bookName = bookMap.get(m.bookId)?.name;

            return (
              <div
                key={m.wordKey}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-lg font-bold text-slate-900 dark:text-white">
                        {m.word}
                      </span>
                      <button
                        type="button"
                        onClick={() => void speechManager.speak(m.word, { accent })}
                        className="rounded-lg p-1 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-950/60"
                        title="发音"
                      >
                        <Volume2 className="h-4 w-4" />
                      </button>
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 dark:bg-rose-950/60 px-2 py-0.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        <AlertCircle className="h-3 w-3" />
                        错 {m.errorCount} 次
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleGraduate(m.word, m.bookId)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/40 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 shrink-0"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      已掌握
                    </button>
                  </div>

                  {detail && (
                    <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
                      {detail.usphone ? (
                        <span className="mr-2 font-mono text-slate-400">/{detail.usphone}/</span>
                      ) : null}
                      {detail.trans.join('；')}
                    </p>
                  )}

                  {m.wrongInputs.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-slate-400">历史误拼：</span>
                      {m.wrongInputs.slice(-4).map((w, idx) => (
                        <span
                          key={idx}
                          className="rounded bg-rose-50 dark:bg-rose-950/50 px-1.5 py-0.5 font-mono text-[11px] text-rose-600 dark:text-rose-400 line-through"
                        >
                          {w}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
                  <div className="flex items-center gap-2">
                    <span>消灭进度：</span>
                    <div className="flex items-center gap-1">
                      {Array.from({ length: mistakeGraduateStreak }, (_, i) => (
                        <span
                          key={i}
                          className={`h-2 w-2 rounded-full ${
                            i < m.streakCorrect
                              ? 'bg-emerald-500'
                              : 'bg-slate-200 dark:bg-slate-700'
                          }`}
                        />
                      ))}
                    </div>
                    <span>
                      ({m.streakCorrect}/{mistakeGraduateStreak})
                    </span>
                  </div>
                  <span>{bookName ? `来自：${bookName}` : ''}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

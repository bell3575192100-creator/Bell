import React, { useMemo } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  EyeOff,
  Play,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, normalizeWordKey } from '@/db/database';
import { useAppStore } from '@/stores/useAppStore';
import {
  formatRelativeReviewTime,
  getEffectiveMasteryStatus,
  isDueForReview,
  STAGE_INTERVAL_DAYS,
} from '@/services/srsScheduler';
import { speechManager } from '@/services/speechManager';
import type { WordEntry, WordProgress } from '@/types';

const DAY_MS = 24 * 60 * 60 * 1000;

export const ReviewPage: React.FC = () => {
  const { accent, startCustomQueue, setActiveTab } = useAppStore();

  const allProgress = useLiveQuery(() => db.progress.toArray(), [], []);
  const allWords = useLiveQuery(() => db.words.toArray(), [], []);

  const now = Date.now();

  const wordByKey = useMemo(() => {
    const map = new Map<string, WordEntry>();
    for (const w of allWords) {
      map.set(normalizeWordKey(w.word), w);
    }
    return map;
  }, [allWords]);

  const { dueItems, upcomingItems, statusCounts, forecast } = useMemo(() => {
    const due: { progress: WordProgress; entry: WordEntry }[] = [];
    const upcoming: { progress: WordProgress; entry: WordEntry }[] = [];
    const counts = { learning: 0, familiar: 0, mastered: 0, totalTracked: 0 };

    // 7-day forecast buckets (day 0 = today overdue/due, day 1..6 = next 6 days)
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayStartMs = startOfToday.getTime();
    const buckets = Array.from({ length: 7 }, (_, idx) => {
      const d = new Date(todayStartMs + idx * DAY_MS);
      const label =
        idx === 0 ? '今天' : idx === 1 ? '明天' : `${d.getMonth() + 1}/${d.getDate()}`;
      return { label, count: 0 };
    });

    for (const p of allProgress) {
      const entry = wordByKey.get(p.wordKey);
      if (!entry) continue;
      counts.totalTracked++;
      const effectiveStatus = getEffectiveMasteryStatus(p);
      if (effectiveStatus === 'mastered') counts.mastered++;
      else if (effectiveStatus === 'familiar') counts.familiar++;
      else counts.learning++;

      if (isDueForReview(p, now)) {
        due.push({ progress: p, entry });
        buckets[0].count++;
      } else {
        upcoming.push({ progress: p, entry });
        const dayOffset = Math.floor((p.nextReviewDate - todayStartMs) / DAY_MS);
        if (dayOffset >= 0 && dayOffset < 7) {
          buckets[dayOffset].count++;
        }
      }
    }

    due.sort((a, b) => a.progress.nextReviewDate - b.progress.nextReviewDate);
    upcoming.sort((a, b) => a.progress.nextReviewDate - b.progress.nextReviewDate);

    return { dueItems: due, upcomingItems: upcoming, statusCounts: counts, forecast: buckets };
  }, [allProgress, wordByKey, now]);

  const unpracticedCount = Math.max(0, allWords.length - statusCounts.totalTracked);
  const maxForecast = Math.max(1, ...forecast.map((b) => b.count));

  const launchReview = (dictation: boolean) => {
    if (dueItems.length === 0) return;
    startCustomQueue({
      mode: 'review',
      title: `今日复习计划 · ${dictation ? '默写抽查' : '跟打巩固'} (${dueItems.length} 词)`,
      words: dueItems.map((d) => d.entry),
      forceDictation: dictation,
    });
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-7 space-y-6">
      {/* Hero Banner */}
      <div className="rounded-3xl border border-indigo-200/70 dark:border-indigo-900/60 bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-600 p-6 sm:p-8 text-white shadow-lg shadow-indigo-500/20">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium backdrop-blur-sm">
              <CalendarClock className="h-3.5 w-3.5" />
              艾宾浩斯 / SM-2 间隔重复调度
            </div>
            <h1 className="mt-3 text-3xl sm:text-4xl font-bold tracking-tight">
              今日待复习：{dueItems.length} <span className="text-lg font-normal opacity-80">词</span>
            </h1>
            <p className="mt-2 text-xs sm:text-sm text-indigo-100 max-w-xl">
              复习间隔随掌握阶段自动递增（{STAGE_INTERVAL_DAYS.join('天 → ')}天）。拼写出错将自动回退阶段并安排 4 小时后快速巩固。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {dueItems.length > 0 ? (
              <>
                <button
                  type="button"
                  onClick={() => launchReview(false)}
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-indigo-700 hover:bg-indigo-50 shadow-sm transition-colors"
                >
                  <Play className="h-4 w-4" />
                  开始今日复习（跟打）
                </button>
                <button
                  type="button"
                  onClick={() => launchReview(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-white/15 border border-white/30 px-4 py-3 text-sm font-semibold text-white hover:bg-white/25 transition-colors"
                >
                  <EyeOff className="h-4 w-4" />
                  直接默写抽查
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('typing')}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-indigo-700 hover:bg-indigo-50 shadow-sm transition-colors"
              >
                <Sparkles className="h-4 w-4" />
                今日复习已清空 · 去学新词
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Mastery Overview + 7-Day Forecast */}
      <div className="grid gap-5 lg:grid-cols-5">
        {/* Mastery Distribution */}
        <div className="lg:col-span-2 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">词汇掌握度分布</h2>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5">
              <div className="text-xs text-slate-500 dark:text-slate-400">未练习新词</div>
              <div className="mt-1 font-mono text-2xl font-bold text-slate-700 dark:text-slate-200">
                {unpracticedCount}
              </div>
            </div>
            <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 p-3.5">
              <div className="text-xs text-amber-700 dark:text-amber-300">学习中 (Stage 0-1)</div>
              <div className="mt-1 font-mono text-2xl font-bold text-amber-700 dark:text-amber-300">
                {statusCounts.learning}
              </div>
            </div>
            <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 p-3.5">
              <div className="text-xs text-indigo-700 dark:text-indigo-300">熟悉 (Stage 2)</div>
              <div className="mt-1 font-mono text-2xl font-bold text-indigo-700 dark:text-indigo-300">
                {statusCounts.familiar}
              </div>
            </div>
            <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5">
              <div className="text-xs text-emerald-700 dark:text-emerald-300">已掌握 (Stage 3+)</div>
              <div className="mt-1 font-mono text-2xl font-bold text-emerald-700 dark:text-emerald-300">
                {statusCounts.mastered}
              </div>
            </div>
          </div>
        </div>

        {/* 7-Day Review Forecast Chart */}
        <div className="lg:col-span-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">未来 7 天复习量预测</h2>
            <span className="text-xs text-slate-400">按艾宾浩斯遗忘曲线自动排期</span>
          </div>

          <div className="mt-6 flex items-end justify-between gap-2 h-36 px-2">
            {forecast.map((day, idx) => {
              const heightPct = day.count > 0 ? Math.max(12, Math.round((day.count / maxForecast) * 100)) : 4;
              return (
                <div key={day.label} className="flex flex-1 flex-col items-center gap-2 h-full justify-end">
                  <span className="font-mono text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    {day.count > 0 ? day.count : ''}
                  </span>
                  <div className="w-full max-w-[38px] flex-1 flex items-end">
                    <div
                      className={`w-full rounded-t-lg transition-all ${
                        idx === 0
                          ? 'bg-indigo-600 dark:bg-indigo-500'
                          : day.count > 0
                            ? 'bg-indigo-200 dark:bg-indigo-900/80'
                            : 'bg-slate-100 dark:bg-slate-800'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">{day.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Due & Upcoming Queue Preview */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-5 py-3.5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            复习调度队列（{dueItems.length} 待复习 · {upcomingItems.length} 计划中）
          </h2>
        </div>

        {dueItems.length === 0 && upcomingItems.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-400">
            <CheckCircle2 className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-700 mb-3" />
            开始打字练习后，每个练过的词条都会自动纳入艾宾浩斯复习计划。
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto">
            {[...dueItems, ...upcomingItems].slice(0, 60).map(({ progress, entry }) => {
              const due = isDueForReview(progress, now);
              return (
                <div
                  key={progress.wordKey}
                  className="flex items-center justify-between gap-3 px-5 py-3 text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                        {entry.word}
                      </span>
                      <button
                        type="button"
                        onClick={() => void speechManager.speak(entry.word, { accent })}
                        className="text-slate-400 hover:text-indigo-500"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                      <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-500">
                        Stage {progress.stage}
                      </span>
                    </div>
                    <p className="mt-0.5 text-slate-500 dark:text-slate-400 truncate">
                      {entry.trans.join('；')}
                    </p>
                  </div>

                  <span
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold shrink-0 ${
                      due
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {formatRelativeReviewTime(progress.nextReviewDate, now)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

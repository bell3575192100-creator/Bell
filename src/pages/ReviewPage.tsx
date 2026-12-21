import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  EyeOff,
  Play,
  Repeat,
  RotateCcw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, normalizeWordKey } from '@/db/database';
import { useAppStore } from '@/stores/useAppStore';
import {
  COPY_REVIEW_REQUIRED_COUNT,
  formatRelativeReviewTime,
  getEffectiveMasteryStatus,
  isDueForReview,
  isWordReviewedToday,
  sortDueItemsByPriority,
  STAGE_INTERVAL_DAYS,
} from '@/services/srsScheduler';
import { getProgressRetrievability, resolveInitialFsrsState } from '@/services/fsrsEngine';
import { speechManager } from '@/services/speechManager';
import type { WordEntry, WordProgress } from '@/types';

const DAY_MS = 24 * 60 * 60 * 1000;

type QueueFilterTab = 'due' | 'today-completed' | 'upcoming';
type ReviewLaunchScope = 'due' | 'due-all' | 'today-completed' | 'upcoming';

export const ReviewPage: React.FC = () => {
  const {
    accent,
    startCustomQueue,
    setActiveTab,
    schedulerAlgorithm,
    fsrsTargetRetention,
    dailyReviewLimit,
    enableReviewFuzz,
  } = useAppStore();
  const isFsrs = schedulerAlgorithm === 'fsrs';

  const allProgress = useLiveQuery(() => db.progress.toArray(), [], []);
  const allWords = useLiveQuery(() => db.words.toArray(), [], []);

  const [queueTab, setQueueTab] = useState<QueueFilterTab | null>(null);

  const now = Date.now();

  const wordByKey = useMemo(() => {
    const map = new Map<string, WordEntry>();
    for (const w of allWords) {
      map.set(normalizeWordKey(w.word), w);
    }
    return map;
  }, [allWords]);

  const { dueItems, todayCompletedItems, upcomingItems, statusCounts, forecast } = useMemo(() => {
    const due: { progress: WordProgress; entry: WordEntry }[] = [];
    const todayCompleted: { progress: WordProgress; entry: WordEntry }[] = [];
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
        if (isWordReviewedToday(p, now)) {
          todayCompleted.push({ progress: p, entry });
        }
        upcoming.push({ progress: p, entry });
        const dayOffset = Math.floor((p.nextReviewDate - todayStartMs) / DAY_MS);
        if (dayOffset >= 0 && dayOffset < 7) {
          buckets[dayOffset].count++;
        }
      }
    }

    const sortedDue = sortDueItemsByPriority(due, schedulerAlgorithm, now);
    todayCompleted.sort((a, b) => b.progress.lastPracticedAt - a.progress.lastPracticedAt);
    upcoming.sort((a, b) => a.progress.nextReviewDate - b.progress.nextReviewDate);

    return {
      dueItems: sortedDue,
      todayCompletedItems: todayCompleted,
      upcomingItems: upcoming,
      statusCounts: counts,
      forecast: buckets,
    };
  }, [allProgress, wordByKey, now, schedulerAlgorithm]);

  const unpracticedCount = Math.max(0, allWords.length - statusCounts.totalTracked);
  const maxForecast = Math.max(1, ...forecast.map((b) => b.count));
  const hasDailyCapOverflow = dailyReviewLimit > 0 && dueItems.length > dailyReviewLimit;
  const recommendedDueItems = hasDailyCapOverflow
    ? dueItems.slice(0, dailyReviewLimit)
    : dueItems;

  const upcomingPreviewLimit = dailyReviewLimit > 0 ? Math.min(dailyReviewLimit, 40) : 30;
  const upcomingBatch = upcomingItems.slice(0, upcomingPreviewLimit);

  const launchReview = (dictation: boolean, scope: ReviewLaunchScope) => {
    let batch: { progress: WordProgress; entry: WordEntry }[];
    let prefix: string;

    if (scope === 'due') {
      batch = recommendedDueItems;
      prefix = '今日复习计划';
    } else if (scope === 'due-all') {
      batch = dueItems;
      prefix = '今日全部待复习';
    } else if (scope === 'today-completed') {
      batch = todayCompletedItems;
      prefix = '今日重新复习';
    } else {
      batch = upcomingBatch;
      prefix = '提前巩固复习';
    }

    if (batch.length === 0) return;

    startCustomQueue({
      mode: 'review',
      title: `${prefix} · ${dictation ? '默写抽查' : '跟打巩固'} (${batch.length} 词)`,
      words: batch.map((d) => d.entry),
      learningMode: dictation ? 'typing' : 'copy-typing',
      forceDictation: dictation ? true : undefined,
    });
  };

  const activeQueueTab: QueueFilterTab =
    queueTab ??
    (dueItems.length > 0
      ? 'due'
      : todayCompletedItems.length > 0
        ? 'today-completed'
        : 'upcoming');

  const visibleQueueItems =
    activeQueueTab === 'due'
      ? dueItems
      : activeQueueTab === 'today-completed'
        ? todayCompletedItems
        : upcomingItems;

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-7 space-y-6">
      {/* Hero Banner */}
      <div className="rounded-3xl border border-indigo-200/70 dark:border-indigo-900/60 bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-600 p-6 sm:p-8 text-white shadow-lg shadow-indigo-500/20">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium backdrop-blur-sm">
                <CalendarClock className="h-3.5 w-3.5" />
                {isFsrs
                  ? `FSRS-4.5 自适应调度 · 目标留存 ${Math.round(fsrsTargetRetention * 100)}%`
                  : '经典艾宾浩斯间隔重复调度'}
              </div>
              {isFsrs && enableReviewFuzz && (
                <span className="inline-flex items-center rounded-full bg-emerald-400/20 border border-emerald-200/30 px-2.5 py-1 text-[11px] font-medium text-emerald-100">
                  防雪崩均衡打散已开启
                </span>
              )}
            </div>

            <h1 className="mt-3 text-3xl sm:text-4xl font-bold tracking-tight">
              {dueItems.length > 0 ? (
                <>
                  今日待复习：{dueItems.length}{' '}
                  <span className="text-lg font-normal opacity-80">词</span>
                  {hasDailyCapOverflow && (
                    <span className="ml-2.5 align-middle rounded-full bg-white/20 px-3 py-1 text-xs font-semibold">
                      今日推荐先练高遗忘风险 {recommendedDueItems.length} 词
                    </span>
                  )}
                </>
              ) : todayCompletedItems.length > 0 ? (
                <>
                  今日复习已完成：{todayCompletedItems.length}{' '}
                  <span className="text-lg font-normal opacity-80">词</span>
                  <span className="ml-2.5 align-middle rounded-full bg-emerald-400/25 border border-emerald-200/40 px-3 py-1 text-xs font-semibold text-emerald-50">
                    可随时重新复习
                  </span>
                </>
              ) : (
                <>
                  今日待复习：0 <span className="text-lg font-normal opacity-80">词</span>
                </>
              )}
            </h1>

            <p className="mt-2 text-xs sm:text-sm text-indigo-100 max-w-2xl">
              完成规则：每词「完成 <strong>{COPY_REVIEW_REQUIRED_COUNT} 次跟打巩固</strong>」或「完成{' '}
              <strong>1 次默写通过</strong>」即算完成今日复习；完成后仍可随时重新开启跟打或默写。
            </p>
            <p className="mt-1 text-[11px] text-indigo-200/90 max-w-xl">
              {isFsrs
                ? '按实时遗忘风险（留存率 R 从低到高）智能排序，并自动打散未来高峰防止复习雪崩。'
                : `复习间隔随掌握阶段自动递增（${STAGE_INTERVAL_DAYS.join('天 → ')}天）。默写出错将自动回退阶段并安排 4 小时后快速巩固。`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {dueItems.length > 0 ? (
              <>
                <button
                  type="button"
                  onClick={() => launchReview(true, 'due')}
                  title="每词完成 1 次默写通过即算完成今日复习"
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-indigo-700 hover:bg-indigo-50 shadow-sm transition-colors"
                >
                  <EyeOff className="h-4 w-4" />
                  {hasDailyCapOverflow
                    ? `默写抽查 (${recommendedDueItems.length} 词)`
                    : '直接默写抽查'}
                </button>
                <button
                  type="button"
                  onClick={() => launchReview(false, 'due')}
                  title={`显示单词纯打字巩固，每词满 ${COPY_REVIEW_REQUIRED_COUNT} 遍即完成今日复习，按空格切词，不记录错题与错误率`}
                  className="inline-flex items-center gap-2 rounded-xl bg-white/15 border border-white/30 px-4 py-3 text-sm font-semibold text-white hover:bg-white/25 transition-colors"
                >
                  <Repeat className="h-4 w-4" />
                  跟打巩固 (需{COPY_REVIEW_REQUIRED_COUNT}次)
                </button>
                {hasDailyCapOverflow && (
                  <button
                    type="button"
                    onClick={() => launchReview(true, 'due-all')}
                    className="inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-medium text-indigo-100 hover:bg-white/10 transition-colors"
                  >
                    复习全部 {dueItems.length} 词
                  </button>
                )}
              </>
            ) : todayCompletedItems.length > 0 ? (
              <>
                <button
                  type="button"
                  onClick={() => launchReview(true, 'today-completed')}
                  title="随时重新开启今日已完成词条的默写复习"
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-indigo-700 hover:bg-indigo-50 shadow-sm transition-colors"
                >
                  <RotateCcw className="h-4 w-4" />
                  重新默写 ({todayCompletedItems.length} 词)
                </button>
                <button
                  type="button"
                  onClick={() => launchReview(false, 'today-completed')}
                  title="随时重新开启今日已完成词条的跟打巩固（纯打字、可重复连打）"
                  className="inline-flex items-center gap-2 rounded-xl bg-white/15 border border-white/30 px-4 py-3 text-sm font-semibold text-white hover:bg-white/25 transition-colors"
                >
                  <Repeat className="h-4 w-4" />
                  重新跟打 ({todayCompletedItems.length} 词)
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('typing')}
                  className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-medium text-indigo-100 hover:bg-white/10 transition-colors"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  去学新词
                </button>
              </>
            ) : (
              <>
                {upcomingBatch.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => launchReview(true, 'upcoming')}
                      className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-indigo-700 hover:bg-indigo-50 shadow-sm transition-colors"
                    >
                      <EyeOff className="h-4 w-4" />
                      提前默写巩固 ({upcomingBatch.length} 词)
                    </button>
                    <button
                      type="button"
                      onClick={() => launchReview(false, 'upcoming')}
                      className="inline-flex items-center gap-2 rounded-xl bg-white/15 border border-white/30 px-4 py-3 text-sm font-semibold text-white hover:bg-white/25 transition-colors"
                    >
                      <Play className="h-4 w-4" />
                      提前跟打巩固
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setActiveTab('typing')}
                  className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold transition-colors ${
                    upcomingBatch.length > 0
                      ? 'bg-white/10 text-indigo-50 hover:bg-white/20'
                      : 'bg-white text-indigo-700 hover:bg-indigo-50 shadow-sm'
                  }`}
                >
                  <Sparkles className="h-4 w-4" />
                  去学新词
                </button>
              </>
            )}
          </div>
        </div>

        {/* When user still has due words AND already completed some words today, let them re-practice completed words anytime */}
        {dueItems.length > 0 && todayCompletedItems.length > 0 && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white/10 border border-white/15 px-4 py-2.5 text-xs backdrop-blur-sm">
            <div className="flex items-center gap-2 text-indigo-50">
              <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
              <span>
                今日已完成复习 <strong>{todayCompletedItems.length}</strong> 词，仍可随时重新开启跟打或默写：
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => launchReview(true, 'today-completed')}
                className="inline-flex items-center gap-1 rounded-lg bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs font-medium text-white transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                重练已完成 · 默写
              </button>
              <button
                type="button"
                onClick={() => launchReview(false, 'today-completed')}
                className="inline-flex items-center gap-1 rounded-lg bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs font-medium text-white transition-colors"
              >
                <Repeat className="h-3.5 w-3.5" />
                重练已完成 · 跟打
              </button>
            </div>
          </div>
        )}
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
            <span className="text-xs text-slate-400">
              {isFsrs
                ? enableReviewFuzz
                  ? 'FSRS 自适应排期 · 负载均衡防雪崩'
                  : 'FSRS 自适应排期'
                : '按艾宾浩斯遗忘曲线自动排期'}
            </span>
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

      {/* Due, Today-Completed & Upcoming Queue Preview */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 px-5 py-3.5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">复习调度队列</h2>
          <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setQueueTab('due')}
              className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                activeQueueTab === 'due'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-300 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
              }`}
            >
              待复习 ({dueItems.length})
            </button>
            <button
              type="button"
              onClick={() => setQueueTab('today-completed')}
              className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                activeQueueTab === 'today-completed'
                  ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-300 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
              }`}
            >
              今日已完成 ({todayCompletedItems.length})
            </button>
            <button
              type="button"
              onClick={() => setQueueTab('upcoming')}
              className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                activeQueueTab === 'upcoming'
                  ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
              }`}
            >
              未来计划 ({upcomingItems.length})
            </button>
          </div>
        </div>

        {visibleQueueItems.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-400">
            <CheckCircle2 className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-700 mb-3" />
            {activeQueueTab === 'due'
              ? '当前没有待复习词条，可以切换到「今日已完成」随时重新复习，或前往学习新词。'
              : activeQueueTab === 'today-completed'
                ? '今天还没有完成复习的词条，完成 3 次跟打巩固或 1 次默写通过后将展示在这里。'
                : '开始打字练习后，每个练过的词条都会自动纳入间隔重复复习计划。'}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto">
            {visibleQueueItems.slice(0, 60).map(({ progress, entry }) => {
              const due = isDueForReview(progress, now);
              const doneToday = isWordReviewedToday(progress, now);
              const copyCount = due ? (progress.copyReviewCount ?? 0) : 0;
              const fsrsState = resolveInitialFsrsState(progress);
              const retentionPct = Math.round(getProgressRetrievability(progress, now) * 100);
              const retentionBadgeClass =
                retentionPct < 70
                  ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
                  : retentionPct < 88
                    ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300';
              return (
                <div
                  key={progress.wordKey}
                  className="flex items-center justify-between gap-3 px-5 py-3 text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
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
                      {due && copyCount > 0 && (
                        <span className="rounded bg-amber-100 dark:bg-amber-950/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                          跟打 {copyCount}/{COPY_REVIEW_REQUIRED_COUNT}
                        </span>
                      )}
                      {doneToday && (
                        <span className="rounded bg-emerald-50 dark:bg-emerald-950/60 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                          今日已完成
                        </span>
                      )}
                      {isFsrs ? (
                        <>
                          <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:text-slate-300">
                            S: {fsrsState.stability.toFixed(1)}天
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium ${retentionBadgeClass}`}
                            title="当前估算记忆留存率 R(t, S)，越低越优先复习"
                          >
                            留存率 {retentionPct}%
                          </span>
                        </>
                      ) : (
                        <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-500">
                          Stage {progress.stage}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-slate-500 dark:text-slate-400 truncate">
                      {entry.trans.join('；')}
                    </p>
                  </div>

                  <span
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold shrink-0 ${
                      due
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
                        : doneToday
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {due
                      ? '待复习'
                      : `下次 ${formatRelativeReviewTime(progress.nextReviewDate, now)}`}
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

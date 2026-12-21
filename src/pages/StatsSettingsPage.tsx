import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Brain,
  CheckCircle2,
  Database,
  Download,
  HardDrive,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, formatLocalDate } from '@/db/database';
import { useAppStore } from '@/stores/useAppStore';
import {
  buildBackupPayload,
  downloadBackupFile,
  parseBackupJson,
  restoreBackupPayload,
} from '@/services/backupService';
import { loadDictManifest } from '@/services/dictMatcher';
import type { BackupPayload, DictManifest } from '@/types';

export const StatsSettingsPage: React.FC = () => {
  const getSettingsSnapshot = useAppStore((s) => s.getSettingsSnapshot);
  const applySettings = useAppStore((s) => s.applySettings);
  const schedulerAlgorithm = useAppStore((s) => s.schedulerAlgorithm);
  const setSchedulerAlgorithm = useAppStore((s) => s.setSchedulerAlgorithm);
  const fsrsTargetRetention = useAppStore((s) => s.fsrsTargetRetention);
  const setFsrsTargetRetention = useAppStore((s) => s.setFsrsTargetRetention);
  const dailyReviewLimit = useAppStore((s) => s.dailyReviewLimit);
  const setDailyReviewLimit = useAppStore((s) => s.setDailyReviewLimit);
  const enableReviewFuzz = useAppStore((s) => s.enableReviewFuzz);
  const setEnableReviewFuzz = useAppStore((s) => s.setEnableReviewFuzz);

  const dailyLogs = useLiveQuery(() => db.dailyLogs.toArray(), [], []);
  const bookCount = useLiveQuery(() => db.books.count(), [], 0);
  const wordCount = useLiveQuery(() => db.words.count(), [], 0);
  const progressCount = useLiveQuery(() => db.progress.count(), [], 0);
  const mistakeCount = useLiveQuery(() => db.mistakes.count(), [], 0);

  const [manifest, setManifest] = useState<DictManifest | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [pendingBackup, setPendingBackup] = useState<BackupPayload | null>(null);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'overwrite'>('merge');
  const [statusMessage, setStatusMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );

  useEffect(() => {
    void loadDictManifest().then(setManifest);

    // Check browser storage persistence / incognito quota risk
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      void navigator.storage
        .estimate()
        .then((est) => {
          // Very small quota (< 150 MB) often indicates private/incognito browsing
          if (est.quota && est.quota < 150 * 1024 * 1024) {
            setStorageWarning(
              '检测到当前可能处于浏览器无痕/隐私模式，关闭窗口后本地词书与学习记录可能会被清除，请务必及时导出备份。',
            );
          }
        })
        .catch(() => {
          // ignore
        });
    }
  }, []);

  // Build 14-day series
  const last14Days = useMemo(() => {
    const byDate = new Map(dailyLogs.map((l) => [l.date, l]));
    const days: {
      date: string;
      label: string;
      practiced: number;
      wpm: number;
      durationMin: number;
    }[] = [];

    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = formatLocalDate(d);
      const log = byDate.get(key);
      days.push({
        date: key,
        label: `${d.getMonth() + 1}/${d.getDate()}`,
        practiced: log?.practicedCount ?? 0,
        wpm: log?.avgWpm ?? 0,
        durationMin: Math.round((log?.durationMs ?? 0) / 60000),
      });
    }
    return days;
  }, [dailyLogs]);

  const totals = useMemo(() => {
    let practiced = 0;
    let correct = 0;
    let mistakes = 0;
    let durationMs = 0;
    let wpmSum = 0;
    let wpmDays = 0;
    for (const l of dailyLogs) {
      practiced += l.practicedCount;
      correct += l.correctCount;
      mistakes += l.mistakeCount;
      durationMs += l.durationMs;
      if (l.avgWpm > 0) {
        wpmSum += l.avgWpm;
        wpmDays++;
      }
    }
    return {
      practiced,
      correct,
      mistakes,
      durationMin: Math.round(durationMs / 60000),
      avgWpm: wpmDays > 0 ? Math.round(wpmSum / wpmDays) : 0,
      activeDays: dailyLogs.filter((l) => l.practicedCount > 0).length,
    };
  }, [dailyLogs]);

  const maxDayPracticed = Math.max(1, ...last14Days.map((d) => d.practiced));

  const handleExport = async () => {
    try {
      const payload = await buildBackupPayload(getSettingsSnapshot());
      downloadBackupFile(payload);
      setStatusMessage({
        type: 'ok',
        text: `已导出完整备份（${payload.data.books.length} 本词书，${payload.data.words.length} 个词条）。`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : '导出备份失败',
      });
    }
  };

  const handleSelectBackupFile = async (file: File) => {
    setStatusMessage(null);
    try {
      const text = await file.text();
      const parsed = parseBackupJson(text);
      setPendingBackup(parsed);
    } catch (err) {
      setPendingBackup(null);
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : '备份文件解析失败',
      });
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingBackup) return;
    try {
      const res = await restoreBackupPayload(pendingBackup, restoreMode);
      if (pendingBackup.settings) {
        applySettings(pendingBackup.settings);
      }
      setPendingBackup(null);
      setStatusMessage({
        type: 'ok',
        text: `恢复成功！已导入 ${res.books} 本词书、${res.words} 个词条与 ${res.mistakes} 条错题记录。`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : '恢复备份失败',
      });
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-7 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">学习统计与数据备份</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          所有词书、练习记录与错题本 100% 存储在你的浏览器本地 IndexedDB 中，零上传、零隐私泄露。
        </p>
      </div>

      {/* Local Storage / Incognito Reminder */}
      {storageWarning ? (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{storageWarning}</span>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0" />
            <span>
              <strong>本地存储提醒：</strong>
              清理浏览器站点数据或更换设备会丢失本地进度，建议每周点击下方“导出全部数据”留存一份 JSON 备份。
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleExport()}
            className="shrink-0 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 px-3 py-1.5 font-semibold text-indigo-600 dark:text-indigo-300 hover:bg-indigo-100"
          >
            快速备份
          </button>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">累计练习词次</div>
          <div className="mt-1 font-mono text-2xl font-bold text-indigo-600 dark:text-indigo-400">
            {totals.practiced}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">活跃 {totals.activeDays} 天</div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">平均打字速度</div>
          <div className="mt-1 font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {totals.avgWpm} <span className="text-xs font-normal">WPM</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">累计专注 {totals.durationMin} 分钟</div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">本地个人词库</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">
            {wordCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">{bookCount} 本词书</div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">复习跟踪 / 错题</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">
            {progressCount}{' '}
            <span className="text-base text-rose-500 dark:text-rose-400">/ {mistakeCount}</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">已调度复习词条 / 待消灭错题</div>
        </div>
      </div>

      {/* 14-Day Activity Chart */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-indigo-500" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">近 14 天每日练习量</h2>
          </div>
          <span className="text-xs text-slate-400">按每日完成词次统计</span>
        </div>

        <div className="mt-6 flex items-end justify-between gap-1.5 sm:gap-2.5 h-40">
          {last14Days.map((day) => {
            const pct =
              day.practiced > 0
                ? Math.max(10, Math.round((day.practiced / maxDayPracticed) * 100))
                : 4;
            return (
              <div
                key={day.date}
                title={`${day.date}: ${day.practiced} 词 · 平均 ${day.wpm} WPM`}
                className="flex flex-1 flex-col items-center gap-1.5 h-full justify-end"
              >
                <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  {day.practiced > 0 ? day.practiced : ''}
                </span>
                <div className="w-full max-w-[28px] flex-1 flex items-end">
                  <div
                    className={`w-full rounded-t-md transition-all ${
                      day.practiced > 0
                        ? 'bg-gradient-to-t from-indigo-600 to-violet-500'
                        : 'bg-slate-100 dark:bg-slate-800'
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                </div>
                <span className="text-[10px] text-slate-400 whitespace-nowrap">{day.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* FSRS Adaptive Scheduling & Anti-Avalanche Settings */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Brain className="h-4 w-4 text-violet-500" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              智能复习调度与防“复习雪崩”设置
            </h2>
          </div>
          <span className="text-[11px] text-slate-400">
            实时生效，并随 JSON 备份同步保存
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          {/* Algorithm Switch */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-2">
            <div className="font-semibold text-slate-700 dark:text-slate-200">调度算法</div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setSchedulerAlgorithm('fsrs')}
                className={`rounded-lg py-1.5 font-medium transition-colors ${
                  schedulerAlgorithm === 'fsrs'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                }`}
              >
                FSRS-4.5
              </button>
              <button
                type="button"
                onClick={() => setSchedulerAlgorithm('ebbinghaus')}
                className={`rounded-lg py-1.5 font-medium transition-colors ${
                  schedulerAlgorithm === 'ebbinghaus'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                }`}
              >
                经典艾宾浩斯
              </button>
            </div>
            <p className="text-[11px] text-slate-400 leading-snug">
              FSRS 根据反应速度与正误自适应调节记忆稳定性
            </p>
          </div>

          {/* Target Retention */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-2">
            <div className="font-semibold text-slate-700 dark:text-slate-200">目标记忆保持率</div>
            <div className="grid grid-cols-3 gap-1.5">
              {[0.85, 0.9, 0.95].map((r) => (
                <button
                  key={r}
                  type="button"
                  disabled={schedulerAlgorithm !== 'fsrs'}
                  onClick={() => setFsrsTargetRetention(r)}
                  className={`rounded-lg py-1.5 font-mono font-medium transition-colors disabled:opacity-40 ${
                    Math.abs(fsrsTargetRetention - r) < 0.005
                      ? 'bg-violet-600 text-white shadow-sm'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {Math.round(r * 100)}%
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-400 leading-snug">
              越高越牢（复习更频繁），默认 90% 兼顾效率与记忆
            </p>
          </div>

          {/* Daily Review Limit */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-2">
            <div className="font-semibold text-slate-700 dark:text-slate-200">每日推荐复习上限</div>
            <div className="grid grid-cols-4 gap-1">
              {[30, 60, 100, 0].map((lim) => (
                <button
                  key={lim}
                  type="button"
                  onClick={() => setDailyReviewLimit(lim)}
                  className={`rounded-lg py-1.5 font-medium transition-colors ${
                    dailyReviewLimit === lim
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {lim === 0 ? '不限' : lim}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-400 leading-snug">
              超量时优先抽取最接近遗忘边缘的词条
            </p>
          </div>

          {/* Load-Balanced Fuzz */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-700 dark:text-slate-200">防雪崩均衡打散</span>
              <button
                type="button"
                role="switch"
                aria-checked={enableReviewFuzz}
                onClick={() => setEnableReviewFuzz(!enableReviewFuzz)}
                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                  enableReviewFuzz ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                    enableReviewFuzz ? 'translate-x-4.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              开启后，3 天以上的长期排期会自动避开未来高峰日，将复习量平滑分散到相邻日期。
            </p>
          </div>
        </div>
      </div>

      {/* Backup & Restore + Offline Dictionary Info */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Full JSON Backup & Restore */}
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-indigo-500" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">全量数据备份与恢复</h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            导出包含所有自定义词书、词条、间隔重复复习进度、错题本、每日统计及个人偏好设置的单一{' '}
            <code className="font-mono">.json</code> 文件，可随时迁移至新设备或浏览器。
          </p>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleExport()}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 shadow-sm shadow-indigo-500/20"
            >
              <Download className="h-4 w-4" />
              导出全部数据 (.json)
            </button>

            <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
              <Upload className="h-4 w-4" />
              从备份文件恢复
              <input
                type="file"
                accept=".json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleSelectBackupFile(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          {pendingBackup && (
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/30 p-4 space-y-3 text-xs">
              <div className="font-semibold text-indigo-900 dark:text-indigo-200">
                检测到备份文件（导出于 {new Date(pendingBackup.exportedAt).toLocaleString()}）
              </div>
              <div className="text-slate-600 dark:text-slate-300">
                包含 {pendingBackup.data.books.length} 本词书 · {pendingBackup.data.words.length}{' '}
                词条 · {pendingBackup.data.progress?.length ?? 0} 条学习进度 ·{' '}
                {pendingBackup.data.mistakes?.length ?? 0} 条错题
              </div>
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="restoreMode"
                    checked={restoreMode === 'merge'}
                    onChange={() => setRestoreMode('merge')}
                    className="accent-indigo-600"
                  />
                  <span>合并恢复（保留现有数据）</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="restoreMode"
                    checked={restoreMode === 'overwrite'}
                    onChange={() => setRestoreMode('overwrite')}
                    className="accent-rose-600"
                  />
                  <span className="text-rose-600 dark:text-rose-400">完全覆盖恢复</span>
                </label>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleConfirmRestore()}
                  className="rounded-lg bg-indigo-600 px-3.5 py-1.5 font-semibold text-white hover:bg-indigo-500"
                >
                  确认恢复
                </button>
                <button
                  type="button"
                  onClick={() => setPendingBackup(null)}
                  className="rounded-lg px-3 py-1.5 text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800"
                >
                  取消
                </button>
              </div>
            </div>
          )}

          {statusMessage && (
            <div
              className={`flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs ${
                statusMessage.type === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60'
                  : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60'
              }`}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{statusMessage.text}</span>
            </div>
          )}
        </div>

        {/* Built-in Offline Dictionary Status */}
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-emerald-500" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              内置离线词典索引引擎 (v1.5.0)
            </h2>
          </div>

          {manifest ? (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 text-center">
                  <div className="font-mono text-lg font-bold text-slate-900 dark:text-white">
                    {manifest.wordCount.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500">单词分片</div>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 text-center">
                  <div className="font-mono text-lg font-bold text-amber-600 dark:text-amber-400">
                    {manifest.phraseCount.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500">短语与习语</div>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 text-center">
                  <div className="font-mono text-lg font-bold text-indigo-600 dark:text-indigo-400">
                    {manifest.lemmaCount.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500">词形还原表</div>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3 space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                <div className="font-semibold text-slate-700 dark:text-slate-300">融合开源数据源：</div>
                {manifest.sources.map((src) => (
                  <div key={src}>• {src}</div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-400">正在检测本地词典分片索引...</p>
          )}
        </div>
      </div>
    </div>
  );
};

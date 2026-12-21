import React from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  EyeOff,
  RotateCcw,
  Sparkles,
  Trash2,
  Trophy,
  Volume2,
} from 'lucide-react';
import type { AccentType, WordEntry } from '@/types';
import { speechManager } from '@/services/speechManager';

export interface SessionResultSummary {
  title: string;
  isDictation: boolean;
  isPureTyping?: boolean;
  totalRepetitions?: number;
  sessionMode?: 'typing' | 'copy-typing' | 'dictation' | 'en-to-zh' | 'cloze' | 'challenge';
  totalWords: number;
  correctWords?: number;
  wpm: number;
  accuracy: number;
  stage1Accuracy?: number;
  stage2Accuracy?: number;
  durationMs: number;
  mistakeWords: WordEntry[];
  peekedWordIds?: string[];
  graduatedCount: number;
  canEnterDictation: boolean;
  hasNextChapter: boolean;
}

interface Props {
  summary: SessionResultSummary;
  accent: AccentType;
  onRepeat: () => void;
  onEnterDictation: () => void;
  onPracticeMistakes: () => void;
  onRemoveMistake: (word: WordEntry) => void;
  onNextChapter: () => void;
  onClose: () => void;
}

function formatDuration(ms: number): string {
  const sec = Math.max(1, Math.round(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}分${s}秒` : `${s}秒`;
}

export const SessionSummaryModal: React.FC<Props> = ({
  summary,
  accent,
  onRepeat,
  onEnterDictation,
  onPracticeMistakes,
  onRemoveMistake,
  onNextChapter,
  onClose,
}) => {
  const isPureTyping = Boolean(summary.isPureTyping);
  const isPerfect = !isPureTyping && summary.mistakeWords.length === 0;
  const isQuizMode = summary.sessionMode === 'en-to-zh';
  const isClozeMode = summary.sessionMode === 'cloze';
  const isChallengeMode = summary.sessionMode === 'challenge';
  const headingTitle = isChallengeMode
    ? '🏆 闯关成功！'
    : isClozeMode
      ? '例句挖空完成！'
      : isQuizMode
        ? '看英选汉完成！'
        : summary.isDictation
          ? '默写完成！'
          : isPureTyping
            ? '跟打巩固完成！'
            : '本轮练习完成！';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl animate-pop">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
                isChallengeMode
                  ? 'bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-md shadow-amber-500/25'
                  : isPerfect
                    ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950/80 dark:text-emerald-400'
                    : 'bg-indigo-100 text-indigo-600 dark:bg-indigo-950/80 dark:text-indigo-400'
              }`}
            >
              {isChallengeMode ? (
                <Trophy className="h-6 w-6" />
              ) : isPerfect ? (
                <Award className="h-6 w-6" />
              ) : (
                <CheckCircle2 className="h-6 w-6" />
              )}
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {headingTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{summary.title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 px-2 py-1 rounded-lg"
          >
            关闭
          </button>
        </div>

        {/* Metrics Grid */}
        {isChallengeMode ? (
          <div className="mt-5 grid grid-cols-4 gap-2.5">
            <div className="rounded-2xl bg-amber-50/80 dark:bg-amber-950/40 p-3 text-center">
              <div className="text-xl font-bold font-mono text-amber-600 dark:text-amber-400">
                {summary.stage1Accuracy ?? 100}%
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">第 1 关再认</div>
            </div>
            <div className="rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/40 p-3 text-center">
              <div className="text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
                {summary.stage2Accuracy ?? summary.accuracy}%
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">第 2 关默写</div>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-3 text-center">
              <div className="text-xl font-bold font-mono text-indigo-600 dark:text-indigo-400">
                {summary.wpm}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">默写 WPM</div>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-3 text-center">
              <div className="text-base font-bold font-mono text-slate-800 dark:text-slate-100 leading-7">
                {formatDuration(summary.durationMs)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">总耗时</div>
            </div>
          </div>
        ) : isPureTyping ? (
          <div
            className={`mt-5 grid gap-2.5 ${
              summary.totalRepetitions !== undefined ? 'grid-cols-4' : 'grid-cols-3'
            }`}
          >
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-3 text-center">
              <div className="text-xl font-bold font-mono text-indigo-600 dark:text-indigo-400">
                {summary.wpm}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">WPM</div>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-3 text-center">
              <div className="text-xl font-bold font-mono text-slate-800 dark:text-slate-100">
                {summary.totalWords}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">完成词数</div>
            </div>
            {summary.totalRepetitions !== undefined && (
              <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/40 p-3 text-center">
                <div className="text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
                  {summary.totalRepetitions}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">累计跟打</div>
              </div>
            )}
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-3 text-center">
              <div className="text-base font-bold font-mono text-slate-800 dark:text-slate-100 leading-7">
                {formatDuration(summary.durationMs)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">总耗时</div>
            </div>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-4 gap-2.5">
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-3 text-center">
              <div className="text-xl font-bold font-mono text-indigo-600 dark:text-indigo-400">
                {isQuizMode
                  ? `${summary.correctWords ?? Math.max(0, summary.totalWords - summary.mistakeWords.length)}`
                  : summary.wpm}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {isQuizMode ? '答对词数' : 'WPM'}
              </div>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-3 text-center">
              <div
                className={`text-xl font-bold font-mono ${
                  summary.accuracy >= 95
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : summary.accuracy >= 85
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {summary.accuracy}%
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">正确率</div>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-3 text-center">
              <div className="text-xl font-bold font-mono text-slate-800 dark:text-slate-100">
                {summary.totalWords}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">完成词数</div>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-3 text-center">
              <div className="text-base font-bold font-mono text-slate-800 dark:text-slate-100 leading-7">
                {formatDuration(summary.durationMs)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">总耗时</div>
            </div>
          </div>
        )}

        {/* Graduated Mistakes Banner */}
        {summary.graduatedCount > 0 && (
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-800/60 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>
              太棒了！本轮共有 <strong>{summary.graduatedCount}</strong> 个错词连续答对达标，已自动移出错题本！
            </span>
          </div>
        )}

        {/* Mistake Words List */}
        {isPureTyping ? (
          <div className="mt-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 px-4 py-3 text-center text-xs text-slate-600 dark:text-slate-300">
            跟打巩固为纯粹打字练习，不记录错题、错误率与失误次数。熟悉拼写后可以直接进入默写检验！
          </div>
        ) : summary.mistakeWords.length > 0 ? (
          <div className="mt-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                本轮出错词条（{summary.mistakeWords.length} 个，已自动记入错题本）
              </span>
            </div>
            <div className="max-h-40 overflow-y-auto space-y-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 p-2.5 bg-slate-50/70 dark:bg-slate-950/50">
              {summary.mistakeWords.map((w) => {
                const wasPeeked = summary.peekedWordIds?.includes(w.id) ?? false;
                return (
                  <div
                    key={w.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-slate-900 px-3 py-2 text-xs border border-slate-100 dark:border-slate-800"
                  >
                    <div className="min-w-0 flex-1 flex items-center gap-2">
                      <span className="font-mono font-semibold text-rose-600 dark:text-rose-400 shrink-0">
                        {w.word}
                      </span>
                      {wasPeeked && (
                        <span className="shrink-0 rounded-full bg-violet-100 dark:bg-violet-950/70 px-1.5 py-0.5 text-[10px] font-medium text-violet-700 dark:text-violet-300">
                          偷看
                        </span>
                      )}
                      <span className="text-slate-500 dark:text-slate-400 truncate">
                        {w.trans[0] || ''}
                      </span>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void speechManager.speak(w.word, { accent })}
                        className="rounded-lg p-1 text-slate-400 hover:text-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-950/50"
                        title="发音"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveMistake(w)}
                        className="rounded-lg p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                        title="删除词条（同步移出错题本）"
                        aria-label={`删除错词 ${w.word}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="mt-4 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/50 dark:border-emerald-900/50 px-4 py-3 text-center text-xs text-emerald-700 dark:text-emerald-300">
            {isChallengeMode
              ? '两关全通零失误！本章已点亮「闯关成功」徽章，记忆非常扎实！'
              : isClozeMode
                ? '例句语境全对零失误！你已经能在真实语境中自如运用这些词条。'
                : isQuizMode
                  ? '全对零失误！词义识别非常扎实，可以试试进入默写模式巩固拼写。'
                  : '全对零失误！你的拼写肌肉记忆非常扎实。'}
          </div>
        )}

        {/* Action Buttons */}
        <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onRepeat}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            重练本轮
          </button>

          {!isPureTyping && summary.mistakeWords.length > 0 && (
            <button
              type="button"
              onClick={onPracticeMistakes}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors"
            >
              专攻错词 ({summary.mistakeWords.length})
            </button>
          )}

          {summary.canEnterDictation && !summary.isDictation && (
            <button
              type="button"
              onClick={onEnterDictation}
              className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 shadow-sm shadow-violet-500/25 transition-colors"
            >
              <EyeOff className="h-3.5 w-3.5" />
              进入本章默写模式
            </button>
          )}

          {summary.hasNextChapter && (
            <button
              type="button"
              onClick={onNextChapter}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 shadow-sm shadow-indigo-500/25 transition-colors"
            >
              下一章
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

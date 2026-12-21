import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  EyeOff,
  Flame,
  ListChecks,
  RotateCcw,
  Trophy,
  Volume2,
} from 'lucide-react';
import type { AccentType, WordEntry } from '@/types';
import { speechManager } from '@/services/speechManager';

export type ChallengePhase = 'stage1-quiz' | 'intermission' | 'stage2-dictation' | 'cleared';

interface BannerProps {
  phase: ChallengePhase;
  currentIdx: number;
  totalInStage: number;
  weakCount: number;
  stage1Accuracy: number;
}

export const ChallengeStageBanner: React.FC<BannerProps> = ({
  phase,
  currentIdx,
  totalInStage,
  weakCount,
  stage1Accuracy,
}) => {
  const isStage1 = phase === 'stage1-quiz';
  const isStage2 = phase === 'stage2-dictation';
  const isCleared = phase === 'cleared';
  const stage1Done = !isStage1;

  return (
    <div className="mb-4 w-full max-w-2xl rounded-2xl border border-amber-200/80 dark:border-amber-800/60 bg-gradient-to-r from-amber-50/90 via-white to-indigo-50/80 dark:from-amber-950/35 dark:via-slate-900/80 dark:to-indigo-950/35 px-4 py-2.5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-amber-500 text-white shadow-sm shadow-amber-500/25">
            <Trophy className="h-3.5 w-3.5" />
          </span>
          <span className="font-bold text-slate-800 dark:text-slate-100">
            {isStage1
              ? '第 1 关 / 共 2 关 · 词义再认筛选'
              : phase === 'intermission'
                ? '第 1 关已通过 · 准备进入拼写检验'
                : isStage2
                  ? '第 2 关 / 共 2 关 · 拼写默写检验'
                  : '闯关成功！'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Step indicators */}
          <div className="inline-flex items-center gap-1.5 text-[11px]">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${
                stage1Done
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-900/70 dark:text-amber-200'
              }`}
            >
              {stage1Done ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : (
                <ListChecks className="h-3 w-3" />
              )}
              1.再认{stage1Done ? ` ${stage1Accuracy}%` : ` ${Math.min(currentIdx + 1, totalInStage)}/${totalInStage}`}
            </span>

            <span className="text-slate-300 dark:text-slate-600">→</span>

            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${
                isCleared
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                  : isStage2
                    ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/80 dark:text-indigo-300'
                    : 'bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500'
              }`}
            >
              <EyeOff className="h-3 w-3" />
              2.默写{isStage2 ? ` ${Math.min(currentIdx + 1, totalInStage)}/${totalInStage}` : ''}
            </span>
          </div>

          {isStage1 && weakCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 dark:bg-rose-950/60 px-2 py-0.5 text-[11px] font-medium text-rose-600 dark:text-rose-400">
              <Flame className="h-3 w-3" />
              生词 {weakCount}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

interface IntermissionProps {
  totalChapterWords: number;
  stage1Accuracy: number;
  stage1DurationMs: number;
  weakWords: WordEntry[];
  accent: AccentType;
  onStartFullStage2: () => void;
  onStartWeakStage2: () => void;
  onRestartChallenge: () => void;
}

function formatSec(ms: number): string {
  const sec = Math.max(1, Math.round(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}分${s}秒` : `${s}秒`;
}

export const ChallengeIntermissionCard: React.FC<IntermissionProps> = ({
  totalChapterWords,
  stage1Accuracy,
  stage1DurationMs,
  weakWords,
  accent,
  onStartFullStage2,
  onStartWeakStage2,
  onRestartChallenge,
}) => {
  const hasSubsetWeak = weakWords.length > 0 && weakWords.length < totalChapterWords;

  return (
    <div className="w-full max-w-xl rounded-3xl border border-amber-200/80 dark:border-amber-800/60 bg-white dark:bg-slate-900 p-6 sm:p-7 shadow-xl animate-pop">
      <div className="flex items-center gap-3.5">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-md shadow-amber-500/25">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
            第 1 关通过
          </span>
          <h3 className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white">
            词义再认筛选完成！准备进入第 2 关默写检验
          </h3>
        </div>
      </div>

      {/* Stage 1 metrics */}
      <div className="mt-5 grid grid-cols-3 gap-2.5">
        <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-3 text-center">
          <div className="font-mono text-xl font-bold text-emerald-600 dark:text-emerald-400">
            {stage1Accuracy}%
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">再认准确率</div>
        </div>
        <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-3 text-center">
          <div
            className={`font-mono text-xl font-bold ${
              weakWords.length > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-indigo-600 dark:text-indigo-400'
            }`}
          >
            {weakWords.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">筛出薄弱词</div>
        </div>
        <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-3 text-center">
          <div className="font-mono text-base font-bold text-slate-800 dark:text-slate-100 leading-7">
            {formatSec(stage1DurationMs)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">本关耗时</div>
        </div>
      </div>

      {/* Weak words preview */}
      {weakWords.length > 0 ? (
        <div className="mt-4">
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
            第 1 关筛出的薄弱词（第 2 关将优先前置抽查）：
          </p>
          <div className="max-h-36 overflow-y-auto space-y-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-2.5">
            {weakWords.map((w) => (
              <div
                key={w.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-slate-900 px-3 py-1.5 text-xs border border-slate-100 dark:border-slate-800"
              >
                <div className="min-w-0 flex-1 flex items-baseline gap-2">
                  <span className="font-mono font-semibold text-rose-600 dark:text-rose-400 shrink-0">
                    {w.word}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 truncate">
                    {w.trans[0] || ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void speechManager.speak(w.word, { accent })}
                  className="rounded-lg p-1 text-slate-400 hover:text-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 shrink-0"
                  title="发音"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="mt-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-200/60 dark:border-emerald-800/60 px-4 py-2.5 text-center text-xs text-emerald-700 dark:text-emerald-300">
          第 1 关全对零失误！现在进入第 2 关默写检验，即可斩获本章「闯关成功」徽章！
        </div>
      )}

      {/* Actions */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onRestartChallenge}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          重玩第 1 关
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {hasSubsetWeak && (
            <button
              type="button"
              onClick={onStartWeakStage2}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors"
            >
              仅默写薄弱词 ({weakWords.length} 词)
            </button>
          )}

          <button
            type="button"
            onClick={onStartFullStage2}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 shadow-sm shadow-indigo-500/25 transition-colors"
          >
            进入第 2 关：全章默写 ({totalChapterWords} 词)
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <p className="mt-3 text-center text-[11px] text-slate-400 dark:text-slate-500">
        提示：按 <kbd className="kbd-pill">Enter</kbd> 或 <kbd className="kbd-pill">Space</kbd> 立即进入第 2 关全章默写
      </p>
    </div>
  );
};

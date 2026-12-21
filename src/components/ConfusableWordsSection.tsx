import React from 'react';
import { GitCompareArrows, Volume2 } from 'lucide-react';
import type { AccentType } from '@/types';
import type { ConfusableWordItem } from '@/services/confusableService';
import { speechManager } from '@/services/speechManager';

interface Props {
  items: ConfusableWordItem[];
  accent: AccentType;
  speechRate?: number;
  compact?: boolean;
}

export const ConfusableWordsSection: React.FC<Props> = ({
  items,
  accent,
  speechRate = 1.0,
  compact = false,
}) => {
  if (!items || items.length === 0) return null;

  return (
    <div
      className={`w-full rounded-2xl border border-amber-200/70 dark:border-amber-900/50 bg-amber-50/45 dark:bg-amber-950/20 text-left ${
        compact ? 'px-3.5 py-2.5' : 'px-4 py-3'
      }`}
    >
      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300 mb-2">
        <GitCompareArrows className="h-3.5 w-3.5 shrink-0" />
        <span>形近易混词辨析</span>
        <span className="font-normal text-amber-700/70 dark:text-amber-400/70">
          （高亮处为拼写差异）
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {items.map((item) => (
          <div
            key={item.word}
            className="flex items-center justify-between gap-2 rounded-xl border border-amber-200/60 dark:border-amber-800/50 bg-white/85 dark:bg-slate-900/80 px-3 py-1.5"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-xs sm:text-sm font-bold tracking-wide text-slate-800 dark:text-slate-100">
                  {item.word.split('').map((ch, idx) =>
                    item.diffMask[idx] ? (
                      <span
                        key={idx}
                        className="text-rose-600 dark:text-rose-400 underline decoration-rose-400/80 decoration-2 underline-offset-2"
                      >
                        {ch}
                      </span>
                    ) : (
                      <React.Fragment key={idx}>{ch}</React.Fragment>
                    ),
                  )}
                </span>
                {item.inCurrentBook && (
                  <span className="rounded bg-indigo-50 dark:bg-indigo-950/70 px-1.5 py-0.2 text-[9px] font-medium text-indigo-600 dark:text-indigo-300 shrink-0">
                    词书内
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {item.trans[0]}
              </p>
            </div>

            <button
              type="button"
              onClick={() => void speechManager.speak(item.word, { accent, rate: speechRate })}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-amber-100/70 hover:text-amber-700 dark:hover:bg-amber-900/50 dark:hover:text-amber-300 transition-colors shrink-0"
              title={`听 ${item.word} 发音`}
              aria-label={`播放 ${item.word} 发音`}
            >
              <Volume2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

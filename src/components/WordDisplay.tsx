import React from 'react';
import type { DictationHintLevel } from '@/types';
import { isCharVisibleInDictation } from '@/services/typingEngine';

interface Props {
  target: string;
  typed: string;
  hasError: boolean;
  shakeKey: number;
  dictationEnabled: boolean;
  dictationHintLevel: DictationHintLevel;
  firstLetterHint?: boolean;
  isCompleted?: boolean;
  peeking: boolean;
}

export const WordDisplay: React.FC<Props> = ({
  target,
  typed,
  hasError,
  shakeKey,
  dictationEnabled,
  dictationHintLevel,
  firstLetterHint = false,
  isCompleted = false,
  peeking,
}) => {
  const len = target.length;
  const sizeClass =
    len <= 12
      ? 'text-5xl sm:text-6xl'
      : len <= 20
        ? 'text-4xl sm:text-5xl'
        : len <= 30
          ? 'text-3xl sm:text-4xl'
          : 'text-2xl sm:text-3xl';

  // Split into words preserving exact character indices so multi-word phrases wrap cleanly between words
  const tokens: { chars: { ch: string; idx: number }[]; isSpace: boolean }[] = [];
  let cur: { ch: string; idx: number }[] = [];
  for (let i = 0; i < target.length; i++) {
    const ch = target[i];
    if (ch === ' ') {
      if (cur.length > 0) {
        tokens.push({ chars: cur, isSpace: false });
        cur = [];
      }
      tokens.push({ chars: [{ ch: ' ', idx: i }], isSpace: true });
    } else {
      cur.push({ ch, idx: i });
    }
  }
  if (cur.length > 0) {
    tokens.push({ chars: cur, isSpace: false });
  }

  return (
    <div
      key={shakeKey}
      className={`flex flex-wrap items-center justify-center gap-y-3 font-mono font-semibold tracking-wide select-none ${sizeClass} ${
        hasError ? 'animate-shake' : ''
      }`}
      aria-label="typing-word-stage"
    >
      {tokens.map((token, tIdx) => {
        if (token.isSpace) {
          const idx = token.chars[0].idx;
          const isTyped = idx < typed.length;
          const isCursor = idx === typed.length;
          return (
            <span
              key={`sp-${idx}`}
              className={`mx-1.5 inline-flex flex-col items-center justify-end align-middle transition-colors ${
                isCursor
                  ? hasError
                    ? 'text-rose-500'
                    : 'text-indigo-500 dark:text-indigo-400'
                  : isTyped
                    ? 'text-emerald-500 dark:text-emerald-400'
                    : 'text-slate-300 dark:text-slate-700'
              }`}
              title="按空格键 (Space)"
            >
              <span className="text-[0.45em] leading-none font-normal opacity-80">␣</span>
              <span
                className={`mt-1 h-[3px] w-4 sm:w-5 rounded-full transition-colors ${
                  isCursor
                    ? hasError
                      ? 'bg-rose-500'
                      : 'bg-indigo-500 animate-pulse'
                    : isTyped
                      ? 'bg-emerald-500/70'
                      : 'bg-slate-200 dark:bg-slate-700'
                }`}
              />
            </span>
          );
        }

        return (
          <span key={`tok-${tIdx}`} className="inline-flex items-baseline">
            {token.chars.map(({ ch, idx }) => {
              const isTyped = idx < typed.length;
              const isCursor = idx === typed.length;
              const visible =
                !dictationEnabled ||
                peeking ||
                isCompleted ||
                isCharVisibleInDictation(
                  target,
                  idx,
                  typed.length,
                  dictationHintLevel,
                  firstLetterHint,
                );

              let colorClass = 'text-slate-300 dark:text-slate-700';
              if (isCompleted) {
                colorClass = 'text-emerald-600 dark:text-emerald-400';
              } else if (isTyped) {
                colorClass = 'text-indigo-600 dark:text-indigo-400';
              } else if (isCursor && hasError) {
                colorClass = 'text-rose-500 dark:text-rose-400';
              } else if (!dictationEnabled) {
                colorClass = 'text-slate-400 dark:text-slate-600';
              }

              return (
                <span
                  key={idx}
                  className={`relative inline-flex min-w-[0.62em] justify-center px-[0.02em] transition-colors duration-75 ${colorClass}`}
                >
                  {visible ? (
                    <span>{ch}</span>
                  ) : (
                    <span className="inline-block w-[0.58em] border-b-[3px] border-slate-300 dark:border-slate-700 translate-y-[-0.08em] text-transparent">
                      _
                    </span>
                  )}
                  {isCursor && (
                    <span
                      className={`pointer-events-none absolute -bottom-1 left-0.5 right-0.5 h-[3px] rounded-full ${
                        hasError
                          ? 'bg-rose-500'
                          : 'bg-indigo-500 dark:bg-indigo-400 animate-pulse'
                      }`}
                    />
                  )}
                </span>
              );
            })}
          </span>
        );
      })}
    </div>
  );
};

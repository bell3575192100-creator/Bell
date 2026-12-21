import React from 'react';
import {
  BookOpenText,
  Ear,
  Eye,
  Info,
  RotateCcw,
  SkipForward,
  Volume2,
} from 'lucide-react';
import type { AccentType } from '@/types';
import type { ClozeSentenceTask } from '@/services/clozeEngine';
import type { ConfusableWordItem } from '@/services/confusableService';
import type { PlatformShortcuts } from '@/utils/platform';
import { isCharVisibleInDictation } from '@/services/typingEngine';
import { speechManager } from '@/services/speechManager';
import { WordDisplay } from '@/components/WordDisplay';
import { ConfusableWordsSection } from '@/components/ConfusableWordsSection';

interface Props {
  task: ClozeSentenceTask;
  typed: string;
  hasError: boolean;
  shakeKey: number;
  isCompleted: boolean;
  peeking: boolean;
  currentWordPeeked: boolean;
  firstLetterHint: boolean;
  showTranslation: boolean;
  showPhonetic: boolean;
  currentIdx: number;
  totalWords: number;
  prevWord?: string;
  accent: AccentType;
  speechRate: number;
  pronunciationEnabled: boolean;
  eavesdropping: boolean;
  shortcuts: PlatformShortcuts;
  confusableWords?: ConfusableWordItem[];
  onStartEavesdrop: (word: string, immediate: boolean) => void;
  onStopEavesdrop: (stopAudio: boolean) => void;
  onPeekStart: () => void;
  onPeekEnd: () => void;
  onResetWord: () => void;
  onSkipWord: () => void;
}

export const ClozePracticeStage: React.FC<Props> = ({
  task,
  typed,
  hasError,
  shakeKey,
  isCompleted,
  peeking,
  currentWordPeeked,
  firstLetterHint,
  showTranslation,
  showPhonetic,
  currentIdx,
  totalWords,
  prevWord,
  accent,
  speechRate,
  pronunciationEnabled,
  eavesdropping,
  shortcuts,
  confusableWords = [],
  onStartEavesdrop,
  onStopEavesdrop,
  onPeekStart,
  onPeekEnd,
  onResetWord,
  onSkipWord,
}) => {
  const { entry, mode, prefix, blankTarget, suffix, isInflected, sentenceZh } = task;
  const cursorIdx = typed.length;
  const revealAll = isCompleted || peeking;

  return (
    <div className="w-full max-w-3xl flex flex-col items-center">
      {/* Top context row */}
      <div className="mb-4 flex flex-wrap items-center justify-center gap-2.5 text-xs text-slate-400 dark:text-slate-500">
        {prevWord && <span className="font-mono opacity-60">← {prevWord}</span>}
        <span className="rounded-full bg-slate-100 dark:bg-slate-800/90 px-2.5 py-0.5 font-mono font-medium text-slate-600 dark:text-slate-300">
          {currentIdx + 1} / {totalWords}
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 dark:bg-teal-950/70 px-2.5 py-0.5 text-[11px] font-medium text-teal-700 dark:text-teal-300">
          <BookOpenText className="h-3 w-3" />
          例句挖空
        </span>
        {isInflected && (
          <span
            className="rounded-full bg-amber-50 dark:bg-amber-950/60 border border-amber-200/70 dark:border-amber-800/60 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300"
            title="当前例句中的目标词为词形变形，请按语境填入正确变形"
          >
            语境词形变形{revealAll ? ` · 原词: ${entry.word}` : ''}
          </span>
        )}
        {mode === 'fallback' && (
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            <Info className="h-3 w-3" />
            该词暂无含目标词的例句 · 已切为释义默写
          </span>
        )}
      </div>

      {/* Main Cloze Sentence Card OR Fallback WordDisplay */}
      {mode === 'sentence' ? (
        <div className="w-full rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/75 px-6 sm:px-9 py-7 sm:py-9 shadow-sm text-center">
          <p className="text-xl sm:text-2xl md:text-[26px] leading-[2.15] font-medium text-slate-800 dark:text-slate-100 tracking-normal">
            <span>{prefix}</span>
            <span
              key={shakeKey}
              className={`inline-flex flex-wrap items-baseline justify-center mx-1.5 px-2.5 py-0.5 rounded-xl border align-baseline font-mono font-bold transition-colors ${
                isCompleted
                  ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/90 dark:bg-emerald-950/50'
                  : hasError
                    ? 'border-rose-400 dark:border-rose-600 bg-rose-50/80 dark:bg-rose-950/40 animate-shake'
                    : 'border-indigo-300/80 dark:border-indigo-700/80 bg-indigo-50/50 dark:bg-indigo-950/35'
              }`}
              aria-label={`例句填空：${blankTarget}`}
            >
              {blankTarget.split('').map((ch, idx) => {
                const isSpace = ch === ' ';
                const isTyped = idx < cursorIdx;
                const isCursor = idx === cursorIdx && !isCompleted;
                const isErrorCursor = isCursor && hasError;

                const visible =
                  isCompleted ||
                  peeking ||
                  isCharVisibleInDictation(
                    blankTarget,
                    idx,
                    cursorIdx,
                    'hidden',
                    firstLetterHint,
                  );

                if (isSpace) {
                  return (
                    <span
                      key={idx}
                      className={`inline-flex items-center justify-center mx-0.5 w-3.5 sm:w-4 text-sm select-none ${
                        isErrorCursor
                          ? 'text-rose-500 border-b-2 border-rose-500'
                          : isCursor
                            ? 'text-indigo-500 border-b-2 border-indigo-500'
                            : isTyped || isCompleted
                              ? 'text-emerald-500/70'
                              : 'text-slate-300 dark:text-slate-600'
                      }`}
                    >
                      {isCursor || isErrorCursor ? '␣' : '\u00A0'}
                    </span>
                  );
                }

                let colorClass = 'text-slate-300 dark:text-slate-600';
                if (isCompleted) {
                  colorClass = 'text-emerald-600 dark:text-emerald-400';
                } else if (isTyped) {
                  colorClass = 'text-emerald-600 dark:text-emerald-400';
                } else if (isErrorCursor) {
                  colorClass = 'text-rose-500 dark:text-rose-400';
                } else if (peeking) {
                  colorClass = 'text-violet-600 dark:text-violet-400';
                } else if (visible) {
                  colorClass = 'text-slate-400 dark:text-slate-500';
                }

                return (
                  <span
                    key={idx}
                    className={`relative inline-flex items-center justify-center min-w-[0.68em] transition-colors ${colorClass}`}
                  >
                    {visible ? (
                      ch
                    ) : (
                      <span
                        className={`inline-block h-[2.5px] w-[0.58em] translate-y-[0.22em] rounded-full ${
                          isErrorCursor
                            ? 'bg-rose-500'
                            : isCursor
                              ? 'bg-indigo-500'
                              : 'bg-slate-300 dark:bg-slate-600'
                        }`}
                      />
                    )}
                    {isCursor && (
                      <span
                        className={`pointer-events-none absolute -bottom-0.5 left-0.5 right-0.5 h-[2.5px] rounded-full ${
                          isErrorCursor ? 'bg-rose-500' : 'bg-indigo-500 animate-pulse'
                        }`}
                      />
                    )}
                  </span>
                );
              })}
            </span>
            <span>{suffix}</span>
          </p>

          {/* Sentence Chinese translation (hidden by default to enforce English context inference) */}
          {(showTranslation || revealAll) && sentenceZh && (
            <p className="mt-4 text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
              {sentenceZh}
            </p>
          )}
        </div>
      ) : (
        <div className="w-full flex flex-col items-center">
          <WordDisplay
            target={blankTarget}
            typed={typed}
            hasError={hasError}
            shakeKey={shakeKey}
            dictationEnabled
            dictationHintLevel="hidden"
            firstLetterHint={firstLetterHint}
            isCompleted={isCompleted}
            peeking={peeking}
          />
          <div className="mt-4 max-w-xl text-center space-y-1">
            {entry.trans.length > 0 ? (
              entry.trans.map((line, i) => (
                <p
                  key={i}
                  className="text-base sm:text-lg font-medium text-slate-700 dark:text-slate-200 leading-relaxed"
                >
                  {line}
                </p>
              ))
            ) : (
              <p className="text-sm italic text-slate-400">暂无释义</p>
            )}
          </div>
        </div>
      )}

      {/* Inline Action Pills */}
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        {pronunciationEnabled ? (
          <button
            type="button"
            onClick={() => void speechManager.speak(blankTarget, { accent, rate: speechRate })}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-indigo-300 transition-colors"
            title={`朗读目标词 (${shortcuts.pronounceKey})`}
          >
            <Volume2 className="h-3.5 w-3.5" />
            朗读
          </button>
        ) : (
          <button
            type="button"
            onMouseDown={() => onStartEavesdrop(blankTarget, true)}
            onMouseUp={() => onStopEavesdrop(true)}
            onMouseLeave={() => onStopEavesdrop(true)}
            onTouchStart={() => onStartEavesdrop(blankTarget, true)}
            onTouchEnd={() => onStopEavesdrop(true)}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
              eavesdropping
                ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/80 dark:text-indigo-300 ring-1 ring-indigo-400/50'
                : 'text-indigo-600 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50'
            }`}
            title={shortcuts.eavesdropTip}
          >
            <Ear className="h-3.5 w-3.5" />
            {eavesdropping ? '偷听中...' : '按住偷听'}
          </button>
        )}

        <button
          type="button"
          onMouseDown={onPeekStart}
          onMouseUp={onPeekEnd}
          onMouseLeave={onPeekEnd}
          onTouchStart={onPeekStart}
          onTouchEnd={onPeekEnd}
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs transition-colors ${
            peeking
              ? 'bg-violet-100 text-violet-700 dark:bg-violet-950/80 dark:text-violet-300 ring-1 ring-violet-400/50 font-medium'
              : currentWordPeeked
                ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 font-medium'
                : 'text-violet-600 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/50'
          }`}
          title={`${shortcuts.peekTip}（使用偷看将在结算时计入失误）`}
        >
          <Eye className="h-3.5 w-3.5" />
          {peeking ? '偷看中...' : currentWordPeeked ? '已偷看（计失误）' : '按住偷看'}
        </button>

        <button
          type="button"
          onClick={onResetWord}
          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
          title={`重打当前词 (${shortcuts.resetKey})`}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          重打
        </button>

        <button
          type="button"
          onClick={onSkipWord}
          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
          title={`跳过当前词 (${shortcuts.skipComboTip})`}
        >
          <SkipForward className="h-3.5 w-3.5" />
          跳过
        </button>
      </div>

      {/* Post-completion / Optional Hint Details */}
      {mode === 'sentence' && (showTranslation || revealAll) && (
        <div className="mt-4 w-full max-w-xl text-center space-y-2">
          {showPhonetic && (entry.usphone || entry.ukphone) && (
            <div className="flex items-center justify-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
              {entry.usphone && <span>US /{entry.usphone}/</span>}
              {entry.ukphone && entry.ukphone !== entry.usphone && <span>UK /{entry.ukphone}/</span>}
            </div>
          )}
          {entry.trans.length > 0 && (
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              {revealAll && (
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 mr-2">
                  {entry.word}
                </span>
              )}
              {entry.trans.join('；')}
            </p>
          )}
        </div>
      )}

      {/* Confusable Words Discrimination (strictly hidden until completed or peeking) */}
      {revealAll && confusableWords.length > 0 && (
        <div className="mt-4 w-full max-w-xl">
          <ConfusableWordsSection
            items={confusableWords}
            accent={accent}
            speechRate={speechRate}
            compact
          />
        </div>
      )}
    </div>
  );
};

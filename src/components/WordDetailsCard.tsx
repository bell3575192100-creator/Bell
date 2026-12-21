import React from 'react';
import { Award, Layers, Volume2 } from 'lucide-react';
import type { AccentType, DictationHintLevel, WordEntry } from '@/types';
import type { ConfusableWordItem } from '@/services/confusableService';
import { ConfusableWordsSection } from '@/components/ConfusableWordsSection';
import { speechManager } from '@/services/speechManager';

interface Props {
  entry: WordEntry;
  accent: AccentType;
  speechRate: number;
  pronunciationEnabled: boolean;
  showPhonetic: boolean;
  showTranslation: boolean;
  showSentences: boolean;
  dictationEnabled: boolean;
  dictationHintLevel: DictationHintLevel;
  peeking: boolean;
  confusableWords?: ConfusableWordItem[];
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function renderHighlightedSentence(sentence: string, word: string, maskTarget: boolean): React.ReactNode {
  if (!word) return sentence;
  const regex = new RegExp(`(${escapeRegExp(word)})`, 'gi');
  const parts = sentence.split(regex);
  if (parts.length <= 1) return sentence;

  return parts.map((part, i) => {
    if (part.toLowerCase() === word.toLowerCase()) {
      if (maskTarget) {
        return (
          <span
            key={i}
            className="mx-0.5 inline-block rounded bg-slate-200 dark:bg-slate-700 px-2 text-transparent select-none"
          >
            {part}
          </span>
        );
      }
      return (
        <span
          key={i}
          className="font-semibold text-indigo-600 dark:text-indigo-400 underline decoration-indigo-300 dark:decoration-indigo-700 underline-offset-4"
        >
          {part}
        </span>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

export const WordDetailsCard: React.FC<Props> = ({
  entry,
  accent,
  speechRate,
  pronunciationEnabled,
  showPhonetic,
  showTranslation,
  showSentences,
  dictationEnabled,
  dictationHintLevel,
  peeking,
  confusableWords = [],
}) => {
  const isAudioOnly = dictationEnabled && dictationHintLevel === 'audio-only' && !peeking;
  // Strict anti-spoiler: hide confusable words while dictating before completion/peek
  const canShowConfusables = !dictationEnabled || peeking;

  const playAccent = (targetAccent: AccentType) => {
    if (!pronunciationEnabled) return;
    void speechManager.speak(entry.word, { accent: targetAccent, rate: speechRate });
  };

  return (
    <div className="mt-7 flex flex-col items-center text-center w-full max-w-2xl mx-auto">
      {/* Phonetics & Badges Row */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {showPhonetic && !isAudioOnly && (
          <>
            {entry.usphone ? (
              <button
                type="button"
                onClick={() => playAccent('us')}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-mono transition-colors ${
                  accent === 'us'
                    ? 'border-indigo-200 bg-indigo-50/70 text-indigo-700 dark:border-indigo-800/80 dark:bg-indigo-950/50 dark:text-indigo-300'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
                }`}
                title="点击播放美式发音"
              >
                <span className="font-sans text-[10px] font-semibold uppercase opacity-70">US</span>
                <span>/{entry.usphone}/</span>
                <Volume2 className="h-3.5 w-3.5 opacity-75" />
              </button>
            ) : null}

            {entry.ukphone && entry.ukphone !== entry.usphone ? (
              <button
                type="button"
                onClick={() => playAccent('uk')}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-mono transition-colors ${
                  accent === 'uk'
                    ? 'border-indigo-200 bg-indigo-50/70 text-indigo-700 dark:border-indigo-800/80 dark:bg-indigo-950/50 dark:text-indigo-300'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
                }`}
                title="点击播放英式发音"
              >
                <span className="font-sans text-[10px] font-semibold uppercase opacity-70">UK</span>
                <span>/{entry.ukphone}/</span>
                <Volume2 className="h-3.5 w-3.5 opacity-75" />
              </button>
            ) : null}

            {!entry.usphone && !entry.ukphone && (
              <button
                type="button"
                onClick={() => playAccent(accent)}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1 text-xs text-slate-600 dark:text-slate-300 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors"
                title="点击朗读"
              >
                <Volume2 className="h-3.5 w-3.5 text-indigo-500" />
                <span>朗读 ({accent.toUpperCase()})</span>
              </button>
            )}
          </>
        )}

        {isAudioOnly && (
          <button
            type="button"
            onClick={() => playAccent(accent)}
            className="inline-flex items-center gap-2 rounded-full border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/60 px-4 py-1.5 text-sm font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors"
          >
            <Volume2 className="h-4 w-4" />
            <span>纯听写模式 · 点击或按 Tab 重听发音</span>
          </button>
        )}

        {entry.entryType === 'phrase' && (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-800/60 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
            <Layers className="h-3 w-3" />
            短语词组
          </span>
        )}

        {entry.isOxford && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-800/60 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
            <Award className="h-3 w-3" />
            Oxford 3000
          </span>
        )}
      </div>

      {/* Chinese Translation */}
      {showTranslation && !isAudioOnly && (
        <div className="mt-4 space-y-1.5 max-w-xl">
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
            <p className="text-sm italic text-slate-400 dark:text-slate-500">
              暂无释义（可在词书管理中编辑补充）
            </p>
          )}
        </div>
      )}

      {/* Bilingual Example Sentences */}
      {showSentences && !isAudioOnly && entry.sentences.length > 0 && (
        <div className="mt-5 w-full max-w-xl space-y-2.5 text-left">
          {entry.sentences.slice(0, 2).map((s, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-slate-200/70 dark:border-slate-800/80 bg-white/70 dark:bg-slate-900/60 px-4 py-3 text-sm"
            >
              <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                {renderHighlightedSentence(s.en, entry.word, dictationEnabled && !peeking)}
              </p>
              {s.zh && (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {s.zh}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
      {/* Confusable Words Discrimination (hidden during unfinished dictation to prevent spoilers) */}
      {canShowConfusables && confusableWords.length > 0 && (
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

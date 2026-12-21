import React from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Award,
  CheckCircle2,
  Ear,
  HelpCircle,
  Volume2,
  XCircle,
} from 'lucide-react';
import type { AccentType } from '@/types';
import type { ConfusableWordItem } from '@/services/confusableService';
import type { QuizChoice, QuizQuestion } from '@/services/quizEngine';
import type { PlatformShortcuts } from '@/utils/platform';
import { ConfusableWordsSection } from '@/components/ConfusableWordsSection';
import { speechManager } from '@/services/speechManager';

interface Props {
  question: QuizQuestion;
  currentIdx: number;
  totalWords: number;
  prevWord?: string;
  selectedChoiceId: string | null;
  revealedUnknown: boolean;
  shakeKey: number;
  accent: AccentType;
  speechRate: number;
  pronunciationEnabled: boolean;
  eavesdropping: boolean;
  shortcuts: PlatformShortcuts;
  showPhonetic: boolean;
  showSentences: boolean;
  confusableWords?: ConfusableWordItem[];
  modeBadge?: string;
  onSelectChoice: (choice: QuizChoice) => void;
  onDontKnow: () => void;
  onNextNow: () => void;
  onStartEavesdrop: (word: string, immediate: boolean) => void;
  onStopEavesdrop: (stopAudio: boolean) => void;
}

const DIRECTION_META = [
  { keyLabel: '↑', ariaLabel: '上方向键', Icon: ArrowUp },
  { keyLabel: '←', ariaLabel: '左方向键', Icon: ArrowLeft },
  { keyLabel: '→', ariaLabel: '右方向键', Icon: ArrowRight },
  { keyLabel: '↓', ariaLabel: '下方向键', Icon: ArrowDown },
] as const;

export const EnglishToChineseQuiz: React.FC<Props> = ({
  question,
  currentIdx,
  totalWords,
  prevWord,
  selectedChoiceId,
  revealedUnknown,
  shakeKey,
  accent,
  speechRate,
  pronunciationEnabled,
  eavesdropping,
  shortcuts,
  showPhonetic,
  showSentences,
  confusableWords = [],
  modeBadge = '看英选汉',
  onSelectChoice,
  onDontKnow,
  onNextNow,
  onStartEavesdrop,
  onStopEavesdrop,
}) => {
  const { entry, choices } = question;
  const answered = selectedChoiceId !== null || revealedUnknown;
  const answeredCorrect =
    selectedChoiceId !== null && selectedChoiceId === question.correctChoiceId;

  const playWord = (targetAccent: AccentType) => {
    void speechManager.speak(entry.word, { accent: targetAccent, rate: speechRate });
  };

  const isLongPhrase = entry.word.length > 22;

  const renderChoiceCard = (choice: QuizChoice | undefined, idx: number, extraClass = '') => {
    if (!choice) return null;
    const dir = DIRECTION_META[idx] ?? DIRECTION_META[0];
    const DirIcon = dir.Icon;
    const isSelected = selectedChoiceId === choice.id;
    const showAsCorrect = answered && choice.isCorrect;
    const showAsWrong = answered && isSelected && !choice.isCorrect;
    const isDimmed = answered && !showAsCorrect && !showAsWrong;

    return (
      <button
        key={`${choice.id}-${showAsWrong ? shakeKey : 0}`}
        type="button"
        disabled={answered}
        aria-label={`${dir.ariaLabel}：${choice.text}`}
        onClick={() => onSelectChoice(choice)}
        className={`group relative flex w-full items-start gap-3 rounded-2xl border p-3.5 sm:p-4 text-left transition-all ${
          showAsCorrect
            ? 'border-emerald-500 bg-emerald-50/90 dark:border-emerald-500/80 dark:bg-emerald-950/45 shadow-sm shadow-emerald-500/10'
            : showAsWrong
              ? 'border-rose-500 bg-rose-50/90 dark:border-rose-500/80 dark:bg-rose-950/45 animate-shake'
              : isDimmed
                ? 'border-slate-200/60 dark:border-slate-800/60 bg-white/50 dark:bg-slate-900/40 opacity-45'
                : 'border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900/80 hover:border-indigo-400 hover:bg-indigo-50/40 dark:hover:border-indigo-500/70 dark:hover:bg-indigo-950/30 hover:shadow-sm cursor-pointer active:scale-[0.99]'
        } ${extraClass}`}
      >
        <span
          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold transition-colors ${
            showAsCorrect
              ? 'bg-emerald-500 text-white'
              : showAsWrong
                ? 'bg-rose-500 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 group-hover:bg-indigo-100 group-hover:text-indigo-700 dark:group-hover:bg-indigo-900/80 dark:group-hover:text-indigo-200'
          }`}
          title={`按 ${dir.keyLabel} 选择`}
        >
          <DirIcon className="h-3.5 w-3.5" />
        </span>

        <span className="min-w-0 flex-1">
          <span
            className={`block text-sm leading-relaxed ${
              showAsCorrect
                ? 'font-semibold text-emerald-900 dark:text-emerald-200'
                : showAsWrong
                  ? 'font-medium text-rose-900 dark:text-rose-200'
                  : 'text-slate-700 dark:text-slate-200'
            }`}
          >
            {choice.text}
          </span>
          {answered && choice.isConfusable && choice.sourceWord && (
            <span
              className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                showAsWrong
                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/70 dark:text-rose-200'
                  : 'bg-amber-100/90 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300'
              }`}
            >
              形近干扰 · <span className="font-mono font-semibold">{choice.sourceWord}</span>
            </span>
          )}
        </span>

        {showAsCorrect && (
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
        )}
        {showAsWrong && (
          <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
        )}
      </button>
    );
  };

  return (
    <div className="w-full max-w-2xl flex flex-col items-center">
      {/* Progress context */}
      <div className="mb-3 flex items-center gap-3 text-xs text-slate-400 dark:text-slate-500">
        {prevWord && <span className="font-mono opacity-60">← {prevWord}</span>}
        <span className="rounded-full bg-slate-100 dark:bg-slate-800/90 px-2.5 py-0.5 font-mono font-medium text-slate-600 dark:text-slate-300">
          {currentIdx + 1} / {totalWords}
        </span>
        <span className="rounded-full bg-indigo-50 dark:bg-indigo-950/70 px-2 py-0.5 text-[11px] font-medium text-indigo-600 dark:text-indigo-300">
          {modeBadge}
        </span>
        {entry.entryType === 'phrase' && (
          <span className="rounded-full bg-amber-100/80 dark:bg-amber-950/70 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
            短语
          </span>
        )}
      </div>

      {/* English Prompt Word */}
      <div className="text-center px-2">
        <div
          className={`font-mono font-bold tracking-tight text-slate-900 dark:text-white select-text ${
            isLongPhrase ? 'text-2xl sm:text-4xl' : 'text-3xl sm:text-5xl'
          }`}
        >
          {entry.word}
        </div>
      </div>

      {/* Phonetic & Audio Pills */}
      <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
        {showPhonetic && entry.usphone && (
          <button
            type="button"
            onClick={() => playWord('us')}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-mono transition-colors ${
              accent === 'us'
                ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
            }`}
            title="点击播放美音"
          >
            <span className="text-[10px] font-sans font-semibold uppercase opacity-70">US</span>
            <span>/{entry.usphone}/</span>
            <Volume2 className="h-3.5 w-3.5 opacity-75" />
          </button>
        )}

        {showPhonetic && entry.ukphone && (
          <button
            type="button"
            onClick={() => playWord('uk')}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-mono transition-colors ${
              accent === 'uk'
                ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
            }`}
            title="点击播放英音"
          >
            <span className="text-[10px] font-sans font-semibold uppercase opacity-70">UK</span>
            <span>/{entry.ukphone}/</span>
            <Volume2 className="h-3.5 w-3.5 opacity-75" />
          </button>
        )}

        {pronunciationEnabled ? (
          (!showPhonetic || (!entry.usphone && !entry.ukphone)) && (
            <button
              type="button"
              onClick={() => playWord(accent)}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1 text-xs text-slate-600 hover:border-indigo-300 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-indigo-300 transition-colors"
              title={`重读发音 (${shortcuts.pronounceKey})`}
            >
              <Volume2 className="h-3.5 w-3.5" />
              朗读
            </button>
          )
        ) : (
          <button
            type="button"
            onMouseDown={() => onStartEavesdrop(entry.word, true)}
            onMouseUp={() => onStopEavesdrop(true)}
            onMouseLeave={() => onStopEavesdrop(true)}
            onTouchStart={() => onStartEavesdrop(entry.word, true)}
            onTouchEnd={() => onStopEavesdrop(true)}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              eavesdropping
                ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/80 dark:text-indigo-300 ring-1 ring-indigo-400/50'
                : 'border border-indigo-200/80 dark:border-indigo-800/70 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50'
            }`}
            title={shortcuts.eavesdropTip}
          >
            <Ear className="h-3.5 w-3.5" />
            {eavesdropping ? '偷听中...' : '按住偷听'}
          </button>
        )}

        {entry.isOxford && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60">
            <Award className="h-3 w-3" />
            Oxford 3000
          </span>
        )}
      </div>

      {/* English-only contextual sentence before answering (no Chinese spoiler) */}
      {!answered && showSentences && entry.sentences[0]?.en && (
        <div className="mt-3.5 w-full max-w-xl rounded-xl border border-slate-200/70 dark:border-slate-800/80 bg-white/60 dark:bg-slate-900/40 px-4 py-2 text-center text-xs text-slate-600 dark:text-slate-300">
          {entry.sentences[0].en}
        </div>
      )}

      {/* 4 Chinese Meaning Option Cards in intuitive Compass / Cross layout: ↑ Top, ← Left, → Right, ↓ Bottom */}
      <div className="mt-5 w-full space-y-2.5">
        {/* Top: ↑ */}
        <div className="mx-auto w-full sm:w-3/5">
          {renderChoiceCard(choices[0], 0)}
        </div>

        {/* Middle: ← Left & → Right */}
        <div className="grid w-full grid-cols-1 sm:grid-cols-2 gap-2.5">
          {renderChoiceCard(choices[1], 1)}
          {renderChoiceCard(choices[2], 2)}
        </div>

        {/* Bottom: ↓ */}
        <div className="mx-auto w-full sm:w-3/5">
          {renderChoiceCard(choices[3], 3)}
        </div>
      </div>

      {/* Action / Feedback Row below choices */}
      <div className="mt-4 flex flex-col items-center gap-3 w-full">
        {!answered ? (
          <button
            type="button"
            onClick={onDontKnow}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-white/80 dark:bg-slate-900/70 px-4 py-1.5 text-xs font-medium text-slate-500 hover:border-amber-300 hover:text-amber-700 dark:text-slate-400 dark:hover:border-amber-700 dark:hover:text-amber-300 transition-colors"
            title="查看正确答案并计入失误 (0)"
          >
            <HelpCircle className="h-3.5 w-3.5" />
            不认识，看答案
            <kbd className="ml-1 rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
              0
            </kbd>
          </button>
        ) : (
          <div className="w-full space-y-3">
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-xs ${
                answeredCorrect
                  ? 'border-emerald-200/80 bg-emerald-50/70 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : 'border-rose-200/80 bg-rose-50/70 text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300'
              }`}
            >
              <div className="flex items-center gap-2 font-medium">
                {answeredCorrect ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>回答正确！即将进入下一词…</span>
                  </>
                ) : (
                  <>
                    <XCircle className="h-4 w-4 shrink-0" />
                    <span>
                      {revealedUnknown
                        ? '已标出正确答案并计入失误，请按空格键继续'
                        : '答错了，已标出正确答案并计入失误，请按空格键继续'}
                    </span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={onNextNow}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-all ${
                  answeredCorrect
                    ? 'bg-white/90 dark:bg-slate-900/80 border border-current/20 hover:opacity-85'
                    : 'bg-rose-600 text-white hover:bg-rose-500 shadow-sm shadow-rose-500/20'
                }`}
              >
                {answeredCorrect ? (
                  <>
                    下一词
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                ) : (
                  <>
                    按 Space 下一词
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>

            {/* Full meanings & bilingual example sentence revealed after answering */}
            {(entry.trans.length > 2 || (showSentences && entry.sentences.length > 0)) && (
              <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/60 px-4 py-3 text-left space-y-2">
                {entry.trans.length > 2 && (
                  <div className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                    <span className="text-[11px] font-semibold text-slate-400 mr-1.5">完整释义</span>
                    {entry.trans.join('；')}
                  </div>
                )}
                {showSentences &&
                  entry.sentences.slice(0, 1).map((s, i) => (
                    <div key={i} className="text-xs">
                      <p className="text-slate-700 dark:text-slate-200 leading-relaxed">{s.en}</p>
                      {s.zh && (
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {s.zh}
                        </p>
                      )}
                    </div>
                  ))}
              </div>
            )}
            {/* Confusable Words Discrimination revealed after answering */}
            {confusableWords.length > 0 && (
              <ConfusableWordsSection
                items={confusableWords}
                accent={accent}
                speechRate={speechRate}
                compact
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Ear,
  Eye,
  EyeOff,
  FileText,
  Keyboard,
  Layers,
  ListChecks,
  Pencil,
  PlusCircle,
  RotateCcw,
  Shuffle,
  SkipForward,
  Type,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, normalizeWordKey, recordDailyPractice, updateChapterName } from '@/db/database';
import { UNPRACTICED_CHAPTER_INDEX, useAppStore } from '@/stores/useAppStore';
import {
  calculateAccuracy,
  calculateWpm,
  createInitialTypingState,
  evaluateKeystroke,
  shuffleArray,
  type TypingState,
} from '@/services/typingEngine';
import { soundManager } from '@/services/soundManager';
import { speechManager } from '@/services/speechManager';
import {
  didWordFailAttempt,
  isWordPracticed,
  recordWordOutcome,
  undoMistakeAndAdvanceProgress,
} from '@/services/srsScheduler';
import {
  countChaptersFromWords,
  getChapterDisplayName,
  sortWordsByChapterAndOrder,
} from '@/services/chapterManager';
import { getPlatformShortcuts } from '@/utils/platform';
import type { DictationHintLevel, WordEntry } from '@/types';
import {
  buildEnglishToChineseQuestion,
  type QuizChoice,
} from '@/services/quizEngine';
import { WordDisplay } from '@/components/WordDisplay';
import { WordDetailsCard } from '@/components/WordDetailsCard';
import { EnglishToChineseQuiz } from '@/components/EnglishToChineseQuiz';
import {
  SessionSummaryModal,
  type SessionResultSummary,
} from '@/components/SessionSummaryModal';

function formatClock(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const TypingPage: React.FC = () => {
  const {
    activeBookId,
    activeChapterIndex,
    setActiveBook,
    setActiveChapter,
    setActiveTab,
    practiceQueue,
    startCustomQueue,
    clearCustomQueue,
    soundPack,
    soundVolume,
    feedbackSoundEnabled,
    pronunciationEnabled,
    setPronunciationEnabled,
    accent,
    autoPronounceOnNew,
    autoPronounceOnComplete,
    speechRate,
    errorBehavior,
    learningMode,
    setLearningMode,
    dictationEnabled,
    setDictationEnabled,
    dictationHintLevel,
    setDictationHintLevel,
    firstLetterHint,
    setFirstLetterHint,
    dictationShuffle,
    setDictationShuffle,
    showTranslation,
    setShowTranslation,
    showSentences,
    setShowSentences,
    showPhonetic,
    setShowPhonetic,
    mistakeGraduateStreak,
  } = useAppStore();

  const books = useLiveQuery(() => db.books.orderBy('createdAt').toArray(), [], []);
  const shortcuts = useMemo(() => getPlatformShortcuts(), []);

  // Ensure activeBookId points to a valid book if available
  const activeBook = useMemo(() => {
    if (!books || books.length === 0) return null;
    return books.find((b) => b.id === activeBookId) ?? books[0];
  }, [books, activeBookId]);

  useEffect(() => {
    if (activeBook && activeBook.id !== activeBookId) {
      setActiveBook(activeBook.id, 0);
    }
  }, [activeBook, activeBookId, setActiveBook]);

  const bookWordsRaw = useLiveQuery(
    async () => {
      if (!activeBook) return [];
      const list = await db.words.where('bookId').equals(activeBook.id).toArray();
      return sortWordsByChapterAndOrder(list);
    },
    [activeBook?.id],
  );
  const bookWords = bookWordsRaw ?? [];
  const bookWordsLoaded = bookWordsRaw !== undefined;
  const isQuizMode = learningMode === 'en-to-zh';

  const allDbWordsRaw = useLiveQuery(() => db.words.limit(300).toArray(), [], []);
  const bookWordsRef = useRef<WordEntry[]>([]);
  bookWordsRef.current = bookWords;
  const allDbWordsRef = useRef<WordEntry[]>([]);
  allDbWordsRef.current = allDbWordsRaw ?? [];

  const allProgressRaw = useLiveQuery(() => db.progress.toArray(), []);
  const progressLoaded = allProgressRaw !== undefined;

  const progressByKey = useMemo(
    () => new Map((allProgressRaw ?? []).map((p) => [p.wordKey, p])),
    [allProgressRaw],
  );

  const unpracticedWords = useMemo(
    () =>
      bookWords.filter((w) => !isWordPracticed(progressByKey.get(normalizeWordKey(w.word)))),
    [bookWords, progressByKey],
  );

  const unpracticedWordsRef = useRef<WordEntry[]>([]);
  unpracticedWordsRef.current = unpracticedWords;

  const chapterWordCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const w of bookWords) {
      counts.set(w.chapterIndex, (counts.get(w.chapterIndex) ?? 0) + 1);
    }
    return counts;
  }, [bookWords]);

  const totalChapters = useMemo(() => {
    if (!activeBook) return 0;
    if (bookWords.length > 0) {
      return countChaptersFromWords(bookWords);
    }
    return Math.max(
      1,
      activeBook.chapterCount ?? Math.ceil(activeBook.wordCount / activeBook.chapterSize),
    );
  }, [activeBook, bookWords]);

  const isUnpracticedMode = !practiceQueue && activeChapterIndex === UNPRACTICED_CHAPTER_INDEX;
  const safeChapterIdx = isUnpracticedMode
    ? UNPRACTICED_CHAPTER_INDEX
    : Math.min(Math.max(0, activeChapterIndex), Math.max(0, totalChapters - 1));

  const chapterWords = useMemo(() => {
    if (isUnpracticedMode) return [];
    return bookWords.filter((w) => w.chapterIndex === safeChapterIdx);
  }, [bookWords, safeChapterIdx, isUnpracticedMode]);

  // Active word sequence for current session
  const [sessionWords, setSessionWords] = useState<WordEntry[]>([]);
  const [sessionNonce, setSessionNonce] = useState(0);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [typingState, setTypingState] = useState<TypingState>(() => createInitialTypingState(''));
  const [shakeKey, setShakeKey] = useState(0);
  const [peeking, setPeeking] = useState(false);
  const [currentWordPeeked, setCurrentWordPeeked] = useState(false);
  const [eavesdropping, setEavesdropping] = useState(false);
  const [wordCompleted, setWordCompleted] = useState(false);

  // English-to-Chinese quiz state
  const [quizSelectedId, setQuizSelectedId] = useState<string | null>(null);
  const [quizRevealedUnknown, setQuizRevealedUnknown] = useState(false);
  const [quizAnsweredCount, setQuizAnsweredCount] = useState(0);
  const [quizCorrectCount, setQuizCorrectCount] = useState(0);

  // Live session stats
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [correctChars, setCorrectChars] = useState(0);
  const [totalKeystrokes, setTotalKeystrokes] = useState(0);
  const [errorKeystrokes, setErrorKeystrokes] = useState(0);
  const [mistakeMap, setMistakeMap] = useState<Record<string, WordEntry>>({});
  const [peekedWordIds, setPeekedWordIds] = useState<string[]>([]);
  const [graduatedCount, setGraduatedCount] = useState(0);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [summary, setSummary] = useState<SessionResultSummary | null>(null);
  const [renamingChapter, setRenamingChapter] = useState(false);
  const [chapterNameDraft, setChapterNameDraft] = useState('');

  const errorResetTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const advanceTimerRef = useRef<number | null>(null);
  const advanceGenRef = useRef(0);
  const pendingAdvanceRef = useRef<(() => void) | null>(null);
  const eavesdropTimerRef = useRef<number | null>(null);
  const eavesdroppingRef = useRef(false);
  const wordUsedPeekRef = useRef(false);
  const peekBeforeCurrentAltRef = useRef(false);
  const quizWaitingManualSpaceRef = useRef(false);
  const transitioningRef = useRef(false);

  const effectiveFirstLetterHint = firstLetterHint || dictationHintLevel === 'first-letter';

  const clearPendingAdvance = useCallback(() => {
    advanceGenRef.current += 1;
    if (advanceTimerRef.current) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    pendingAdvanceRef.current = null;
    quizWaitingManualSpaceRef.current = false;
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2200);
  }, []);

  const stopEavesdrop = useCallback((shouldStopAudio = true) => {
    if (eavesdropTimerRef.current) {
      window.clearTimeout(eavesdropTimerRef.current);
      eavesdropTimerRef.current = null;
    }
    if (eavesdroppingRef.current) {
      eavesdroppingRef.current = false;
      setEavesdropping(false);
      if (shouldStopAudio) {
        speechManager.stop();
      }
    }
  }, []);

  const startEavesdrop = useCallback(
    (wordText: string, immediate = false) => {
      if (eavesdroppingRef.current || eavesdropTimerRef.current) return;
      const trigger = () => {
        eavesdropTimerRef.current = null;
        eavesdroppingRef.current = true;
        setEavesdropping(true);
        void speechManager.speak(wordText, { accent, rate: speechRate });
      };
      if (immediate) {
        trigger();
      } else {
        // Brief hold guard (120ms) so fast Cmd+C / Cmd+R / Cmd+Tab shortcuts don't trigger eavesdrop audio
        eavesdropTimerRef.current = window.setTimeout(trigger, 120);
      }
    },
    [accent, speechRate],
  );

  // Clear eavesdrop state if pronunciation is turned back on or component unmounts
  useEffect(() => {
    if (pronunciationEnabled) {
      stopEavesdrop(false);
    }
  }, [pronunciationEnabled, stopEavesdrop]);

  useEffect(() => {
    return () => {
      stopEavesdrop(true);
      clearPendingAdvance();
    };
  }, [stopEavesdrop, clearPendingAdvance]);

  // Rebuild session words whenever chapter, book, custom queue, shuffle, dictation toggle, or explicit restart changes.
  // For "未练单词", snapshot unpracticedWords on session start so practicing words updates the badge count live
  // without resetting or interrupting the active session mid-way.
  useEffect(() => {
    if (!practiceQueue && (!bookWordsLoaded || (isUnpracticedMode && !progressLoaded))) {
      return;
    }

    const baseWords = practiceQueue
      ? practiceQueue.words
      : isUnpracticedMode
        ? unpracticedWordsRef.current
        : chapterWords;

    clearPendingAdvance();
    setWordCompleted(false);
    if (!baseWords || baseWords.length === 0) {
      setSessionWords([]);
      setCurrentIdx(0);
      setTypingState(createInitialTypingState(''));
      return;
    }
    const list =
      (dictationEnabled || isQuizMode) && dictationShuffle ? shuffleArray(baseWords) : [...baseWords];
    setSessionWords(list);
    setCurrentIdx(0);
    setTypingState(createInitialTypingState(list[0].word));
    setStartedAt(null);
    setElapsedMs(0);
    setCorrectChars(0);
    setTotalKeystrokes(0);
    setErrorKeystrokes(0);
    setQuizSelectedId(null);
    setQuizRevealedUnknown(false);
    setQuizAnsweredCount(0);
    setQuizCorrectCount(0);
    setMistakeMap({});
    setPeekedWordIds([]);
    setGraduatedCount(0);
    setSummary(null);
    setPeeking(false);
    setCurrentWordPeeked(false);
    wordUsedPeekRef.current = false;
    peekBeforeCurrentAltRef.current = false;
    transitioningRef.current = false;
  }, [
    practiceQueue,
    activeBook?.id,
    safeChapterIdx,
    isUnpracticedMode,
    bookWordsLoaded,
    bookWords.length,
    progressLoaded,
    chapterWords,
    learningMode,
    isQuizMode,
    dictationEnabled,
    dictationShuffle,
    sessionNonce,
    clearPendingAdvance,
  ]);

  const currentWord = sessionWords[currentIdx] ?? null;

  const currentQuizQuestion = useMemo(() => {
    if (!isQuizMode || !currentWord) return null;
    const primaryPool = bookWordsRef.current.length >= 4 ? bookWordsRef.current : sessionWords;
    return buildEnglishToChineseQuestion(currentWord, primaryPool, allDbWordsRef.current, 4);
  }, [isQuizMode, currentWord?.id, currentIdx, sessionNonce, sessionWords]);

  // Live elapsed clock while session is active
  useEffect(() => {
    if (!startedAt || summary) return;
    const id = window.setInterval(() => {
      setElapsedMs(Date.now() - startedAt);
    }, 500);
    return () => window.clearInterval(id);
  }, [startedAt, summary]);

  // Auto-pronounce when switching to a new word
  useEffect(() => {
    if (!currentWord || summary || !pronunciationEnabled) return;
    if (autoPronounceOnNew || (dictationEnabled && dictationHintLevel === 'audio-only')) {
      const timer = window.setTimeout(() => {
        void speechManager.speak(currentWord.word, { accent, rate: speechRate });
      }, 90);
      return () => window.clearTimeout(timer);
    }
  }, [
    currentWord?.id,
    currentIdx,
    sessionNonce,
    pronunciationEnabled,
    autoPronounceOnNew,
    dictationEnabled,
    dictationHintLevel,
    accent,
    speechRate,
    summary,
  ]);

  useEffect(() => {
    setRenamingChapter(false);
  }, [activeBook?.id, safeChapterIdx]);

  const handleCommitChapterRename = useCallback(async () => {
    if (!activeBook || isUnpracticedMode) {
      setRenamingChapter(false);
      return;
    }
    const trimmed = chapterNameDraft.trim();
    await updateChapterName(activeBook.id, safeChapterIdx, trimmed);
    setRenamingChapter(false);
    showToast(
      trimmed
        ? `章节已命名为「${trimmed}」`
        : `已恢复为默认名称 Chapter ${safeChapterIdx + 1}`,
    );
  }, [activeBook, isUnpracticedMode, chapterNameDraft, safeChapterIdx, showToast]);

  const finishSession = useCallback(
    async (
      finalMistakes: Record<string, WordEntry>,
      finalPeekedIds: string[],
      finalGraduated: number,
      finalCorrectUnits: number,
      finalTotalUnits: number,
    ) => {
      const finalDuration = startedAt ? Math.max(1000, Date.now() - startedAt) : 1000;
      const finalWpm = isQuizMode ? 0 : calculateWpm(finalCorrectUnits, finalDuration);
      const finalAccuracy = calculateAccuracy(finalCorrectUnits, finalTotalUnits);

      soundManager.playComplete(feedbackSoundEnabled, soundVolume);

      const mistakeList = Object.values(finalMistakes);
      await recordDailyPractice({
        practicedDelta: sessionWords.length,
        correctDelta: Math.max(0, sessionWords.length - mistakeList.length),
        mistakeDelta: mistakeList.length,
        durationMsDelta: finalDuration,
        sessionWpm: finalWpm > 0 ? finalWpm : undefined,
      });

      const title = practiceQueue
        ? practiceQueue.title
        : activeBook
          ? isUnpracticedMode
            ? `${activeBook.name} · 未练单词`
            : `${activeBook.name} · ${getChapterDisplayName(safeChapterIdx, activeBook.chapterNames)}`
          : '练习完成';

      setSummary({
        title,
        isDictation: !isQuizMode && dictationEnabled,
        sessionMode: isQuizMode ? 'en-to-zh' : dictationEnabled ? 'dictation' : 'typing',
        totalWords: sessionWords.length,
        correctWords: isQuizMode ? finalCorrectUnits : Math.max(0, sessionWords.length - mistakeList.length),
        wpm: finalWpm,
        accuracy: finalAccuracy,
        durationMs: finalDuration,
        mistakeWords: mistakeList,
        peekedWordIds: finalPeekedIds,
        graduatedCount: finalGraduated,
        canEnterDictation: (isQuizMode || !dictationEnabled) && sessionWords.length > 0,
        hasNextChapter: !practiceQueue && !isUnpracticedMode && safeChapterIdx + 1 < totalChapters,
      });
    },
    [
      startedAt,
      isQuizMode,
      feedbackSoundEnabled,
      soundVolume,
      sessionWords.length,
      practiceQueue,
      activeBook,
      isUnpracticedMode,
      safeChapterIdx,
      dictationEnabled,
      totalChapters,
    ],
  );

  const advanceToNextWord = useCallback(
    async (
      completedEntry: WordEntry,
      hadError: boolean,
      wrongInput: string | undefined,
      nextCorrectChars: number,
      nextTotalKeys: number,
    ) => {
      transitioningRef.current = true;
      setWordCompleted(true);
      clearPendingAdvance();
      const gen = advanceGenRef.current;

      // Start the 2s minimum pause AND replay pronunciation simultaneously right on word completion;
      // if audio lasts longer than 2s, wait until the audio actually finishes.
      const minPausePromise = new Promise<void>((resolve) => {
        advanceTimerRef.current = window.setTimeout(() => {
          advanceTimerRef.current = null;
          resolve();
        }, 2000);
      });

      // Always pronounce the completed word (even when pre-typing pronunciation is muted)
      // and wait for max(2s, actual audio duration) before advancing.
      const audioPromise = speechManager.speakAndWait(completedEntry.word, {
        accent,
        rate: speechRate,
      });

      const usedPeek = wordUsedPeekRef.current;
      const effectiveHadError = didWordFailAttempt(hadError, usedPeek);
      if (usedPeek && !hadError) {
        setErrorKeystrokes((c) => c + 1);
      }

      let nextGraduated = graduatedCount;
      try {
        const res = await recordWordOutcome({
          word: completedEntry.word,
          bookId: completedEntry.bookId,
          hadError: effectiveHadError,
          wrongInput,
          graduateStreak: mistakeGraduateStreak,
          isDictation: dictationEnabled,
          usedPeek,
        });
        if (res.graduatedFromMistakes) {
          nextGraduated += 1;
          setGraduatedCount(nextGraduated);
          showToast(`「${completedEntry.word}」连续答对达标，已移出错题本！`);
        }
      } catch {
        // Non-blocking storage error
      }

      const nextMistakes = effectiveHadError
        ? { ...mistakeMap, [completedEntry.id]: completedEntry }
        : mistakeMap;
      if (effectiveHadError) {
        setMistakeMap(nextMistakes);
      }

      const nextPeekedIds =
        usedPeek && !peekedWordIds.includes(completedEntry.id)
          ? [...peekedWordIds, completedEntry.id]
          : peekedWordIds;
      if (usedPeek && nextPeekedIds !== peekedWordIds) {
        setPeekedWordIds(nextPeekedIds);
      }

      const nextIndex = currentIdx + 1;

      const performAdvance = () => {
        clearPendingAdvance();
        speechManager.stop();
        setWordCompleted(false);
        if (nextIndex >= sessionWords.length) {
          void finishSession(
            nextMistakes,
            nextPeekedIds,
            nextGraduated,
            nextCorrectChars,
            nextTotalKeys,
          );
        } else {
          setCurrentIdx(nextIndex);
          setTypingState(createInitialTypingState(sessionWords[nextIndex].word));
          setPeeking(false);
          setCurrentWordPeeked(false);
          wordUsedPeekRef.current = false;
          peekBeforeCurrentAltRef.current = false;
        }
        transitioningRef.current = false;
      };

      pendingAdvanceRef.current = performAdvance;

      await Promise.all([minPausePromise, audioPromise]);
      if (gen === advanceGenRef.current) {
        performAdvance();
      }
    },
    [
      graduatedCount,
      mistakeGraduateStreak,
      mistakeMap,
      peekedWordIds,
      dictationEnabled,
      pronunciationEnabled,
      accent,
      speechRate,
      currentIdx,
      sessionWords,
      finishSession,
      showToast,
      clearPendingAdvance,
    ],
  );

  const handleQuizAnswer = useCallback(
    async (choice: QuizChoice | null) => {
      if (!isQuizMode || !currentWord || !currentQuizQuestion || transitioningRef.current || summary) {
        return;
      }
      soundManager.unlock();
      if (!startedAt) {
        setStartedAt(Date.now());
      }

      transitioningRef.current = true;
      clearPendingAdvance();
      const gen = advanceGenRef.current;

      const isCorrect = Boolean(choice?.isCorrect);
      if (choice) {
        setQuizSelectedId(choice.id);
      } else {
        setQuizRevealedUnknown(true);
      }

      const nextAnswered = quizAnsweredCount + 1;
      const nextCorrect = quizCorrectCount + (isCorrect ? 1 : 0);
      setQuizAnsweredCount(nextAnswered);
      setQuizCorrectCount(nextCorrect);

      if (isCorrect) {
        soundManager.playCorrect(feedbackSoundEnabled, soundVolume);
      } else {
        setErrorKeystrokes((c) => c + 1);
        setShakeKey((k) => k + 1);
        soundManager.playError(feedbackSoundEnabled, soundVolume);
        // Replay word pronunciation on error/unknown to reinforce audio-meaning link
        void speechManager.speak(currentWord.word, { accent, rate: speechRate });
      }

      let nextGraduated = graduatedCount;
      try {
        const res = await recordWordOutcome({
          word: currentWord.word,
          bookId: currentWord.bookId,
          hadError: !isCorrect,
          wrongInput: choice && !isCorrect ? choice.text : undefined,
          graduateStreak: mistakeGraduateStreak,
          isDictation: false,
          usedPeek: false,
        });
        if (res.graduatedFromMistakes) {
          nextGraduated += 1;
          setGraduatedCount(nextGraduated);
          showToast(`「${currentWord.word}」连续答对达标，已移出错题本！`);
        }
      } catch {
        // Non-blocking storage error
      }

      const nextMistakes = !isCorrect
        ? { ...mistakeMap, [currentWord.id]: currentWord }
        : mistakeMap;
      if (!isCorrect) {
        setMistakeMap(nextMistakes);
      }

      const nextIndex = currentIdx + 1;
      const performAdvance = () => {
        clearPendingAdvance();
        speechManager.stop();
        setQuizSelectedId(null);
        setQuizRevealedUnknown(false);
        if (nextIndex >= sessionWords.length) {
          void finishSession(nextMistakes, [], nextGraduated, nextCorrect, nextAnswered);
        } else {
          setCurrentIdx(nextIndex);
        }
        transitioningRef.current = false;
      };

      pendingAdvanceRef.current = performAdvance;
      if (isCorrect) {
        quizWaitingManualSpaceRef.current = false;
        advanceTimerRef.current = window.setTimeout(() => {
          advanceTimerRef.current = null;
          if (gen === advanceGenRef.current) {
            performAdvance();
          }
        }, 850);
      } else {
        // On wrong answer / "不认识", stay on the word until the user manually presses Space
        quizWaitingManualSpaceRef.current = true;
      }
    },
    [
      isQuizMode,
      currentWord,
      currentQuizQuestion,
      summary,
      startedAt,
      clearPendingAdvance,
      quizAnsweredCount,
      quizCorrectCount,
      feedbackSoundEnabled,
      soundVolume,
      accent,
      speechRate,
      graduatedCount,
      mistakeGraduateStreak,
      mistakeMap,
      currentIdx,
      sessionWords.length,
      finishSession,
      showToast,
    ],
  );

  const skipCurrentWord = useCallback(() => {
    if (!currentWord || summary) return;
    if (pendingAdvanceRef.current) {
      pendingAdvanceRef.current();
      return;
    }
    if (transitioningRef.current) return;

    if (isQuizMode) {
      const nextIndex = currentIdx + 1;
      setQuizSelectedId(null);
      setQuizRevealedUnknown(false);
      if (nextIndex >= sessionWords.length) {
        void finishSession(mistakeMap, [], graduatedCount, quizCorrectCount, quizAnsweredCount);
      } else {
        setCurrentIdx(nextIndex);
      }
      return;
    }

    const usedPeek = wordUsedPeekRef.current;
    const nextMistakes = usedPeek
      ? { ...mistakeMap, [currentWord.id]: currentWord }
      : mistakeMap;
    const nextPeekedIds =
      usedPeek && !peekedWordIds.includes(currentWord.id)
        ? [...peekedWordIds, currentWord.id]
        : peekedWordIds;

    if (usedPeek) {
      setMistakeMap(nextMistakes);
      if (nextPeekedIds !== peekedWordIds) {
        setPeekedWordIds(nextPeekedIds);
      }
      if (!typingState.wordHadError) {
        setErrorKeystrokes((c) => c + 1);
      }
      void recordWordOutcome({
        word: currentWord.word,
        bookId: currentWord.bookId,
        hadError: true,
        graduateStreak: mistakeGraduateStreak,
        isDictation: dictationEnabled,
        usedPeek: true,
      }).catch(() => {
        // Non-blocking storage error
      });
    }

    const nextIndex = currentIdx + 1;
    if (nextIndex >= sessionWords.length) {
      void finishSession(nextMistakes, nextPeekedIds, graduatedCount, correctChars, totalKeystrokes);
    } else {
      setCurrentIdx(nextIndex);
      setTypingState(createInitialTypingState(sessionWords[nextIndex].word));
      setPeeking(false);
      setCurrentWordPeeked(false);
      wordUsedPeekRef.current = false;
      peekBeforeCurrentAltRef.current = false;
    }
  }, [
    currentWord,
    summary,
    currentIdx,
    sessionWords,
    finishSession,
    mistakeMap,
    peekedWordIds,
    typingState.wordHadError,
    mistakeGraduateStreak,
    dictationEnabled,
    isQuizMode,
    quizCorrectCount,
    quizAnsweredCount,
    graduatedCount,
    correctChars,
    totalKeystrokes,
  ]);

  // Global keyboard handler with full phrase space & shortcut isolation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (summary || !currentWord) return;

      // During post-answer / post-word pause
      if (transitioningRef.current) {
        if (isQuizMode && quizWaitingManualSpaceRef.current) {
          // Wrong answer in quiz mode: MUST press Space manually to continue
          if ((e.key === ' ' || e.code === 'Space') && !e.repeat && pendingAdvanceRef.current) {
            e.preventDefault();
            pendingAdvanceRef.current();
            return;
          }
          // Still allow Tab to replay pronunciation while studying the wrong word
          if (e.key === 'Tab') {
            e.preventDefault();
            if (pronunciationEnabled) {
              void speechManager.speak(currentWord.word, { accent, rate: speechRate });
            } else {
              showToast(`单词读音已关闭，按住 ${shortcuts.eavesdropKey} 可偷听读音`);
            }
            return;
          }
          // Prevent arrow keys from scrolling the page while waiting for Space
          if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
            e.preventDefault();
          }
          return;
        }

        if (isQuizMode) {
          if ((e.key === ' ' || e.code === 'Space' || e.key === 'Enter') && !e.repeat && pendingAdvanceRef.current) {
            e.preventDefault();
            pendingAdvanceRef.current();
          } else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
            e.preventDefault();
          }
          return;
        }

        if ((e.key === 'Enter' || e.key === 'ArrowRight') && pendingAdvanceRef.current) {
          e.preventDefault();
          pendingAdvanceRef.current();
        }
        return;
      }

      // Ignore when user is typing in any input/select/textarea
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      soundManager.unlock();

      // Hold Alt alone in dictation mode to peek spelling (typing mode only)
      if (!isQuizMode && e.key === 'Alt' && dictationEnabled) {
        if (!e.repeat) {
          peekBeforeCurrentAltRef.current = wordUsedPeekRef.current;
        }
        setPeeking(true);
        wordUsedPeekRef.current = true;
        setCurrentWordPeeked(true);
        return;
      }

      // Hold Command (macOS: Meta) / Ctrl (Windows: Control) when pronunciation is OFF to eavesdrop ("偷听")
      const isEavesdropModifier = shortcuts.isMac ? e.key === 'Meta' : e.key === 'Control';
      if (isEavesdropModifier && !pronunciationEnabled) {
        if (!e.repeat) {
          startEavesdrop(currentWord.word, false);
        }
        return;
      }

      // If any other key is pressed while Command/Ctrl is held (e.g. Cmd+C, Cmd+R, Cmd+Enter), cancel pending eavesdrop
      if (e.metaKey || e.ctrlKey) {
        stopEavesdrop(true);
      }

      // Tab: replay pronunciation
      if (e.key === 'Tab') {
        e.preventDefault();
        if (pronunciationEnabled) {
          void speechManager.speak(currentWord.word, { accent, rate: speechRate });
        } else {
          showToast(`单词读音已关闭，按住 ${shortcuts.eavesdropKey} 可偷听读音`);
        }
        return;
      }

      // English-to-Chinese Quiz keyboard controls:
      // ↑ (top=0), ← (left=1), → (right=2), ↓ (bottom=3) to select; 0 for don't know; Cmd/Ctrl+Enter to skip
      if (isQuizMode) {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          skipCurrentWord();
          return;
        }
        if (e.ctrlKey || e.metaKey || e.altKey) return;

        const arrowIndexMap: Record<string, number> = {
          ArrowUp: 0,
          ArrowLeft: 1,
          ArrowRight: 2,
          ArrowDown: 3,
        };
        if (currentQuizQuestion && e.key in arrowIndexMap) {
          e.preventDefault();
          if (e.repeat) return;
          const choice = currentQuizQuestion.choices[arrowIndexMap[e.key]];
          if (choice) {
            void handleQuizAnswer(choice);
          }
          return;
        }
        if (e.key === '0' && !e.repeat) {
          e.preventDefault();
          void handleQuizAnswer(null);
          return;
        }
        if (e.key === ' ' || e.code === 'Space') {
          e.preventDefault();
        }
        return;
      }

      // Option+V (macOS) / Alt+V (Windows): toggle translation visibility
      // Note: On macOS, Option+V produces e.key === '√', so checking e.code === 'KeyV' ensures reliability.
      if (e.altKey && (e.code === 'KeyV' || e.key === 'v' || e.key === 'V')) {
        e.preventDefault();
        setPeeking(false);
        // Do not penalize Option+V / Alt+V translation shortcut as a spelling peek
        if (!peekBeforeCurrentAltRef.current) {
          wordUsedPeekRef.current = false;
          setCurrentWordPeeked(false);
        }
        setShowTranslation(!showTranslation);
        return;
      }

      // Ctrl/Cmd+Enter or ArrowRight: skip / next word
      if (((e.ctrlKey || e.metaKey) && e.key === 'Enter') || e.key === 'ArrowRight') {
        e.preventDefault();
        skipCurrentWord();
        return;
      }

      // Escape: reset current word input buffer
      if (e.key === 'Escape') {
        e.preventDefault();
        setTypingState((prev) => ({ ...prev, typed: '', hasError: false }));
        return;
      }

      // Ignore any other modifier shortcut (Cmd+C, Ctrl+R, etc.)
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      // Prevent browser scrolling when pressing Space during phrase typing
      if (e.key === ' ') {
        e.preventDefault();
      }

      // Backspace in 'block' mode allows manual correction
      if (e.key === 'Backspace') {
        e.preventDefault();
        setTypingState((prev) => ({
          ...prev,
          typed: prev.typed.slice(0, -1),
          hasError: false,
        }));
        return;
      }

      // Only printable 1-char keys reach the typing engine
      if (e.key.length !== 1) return;

      const now = Date.now();
      if (!startedAt) {
        setStartedAt(now);
      }

      const result = evaluateKeystroke(typingState, e.key, errorBehavior);
      if (result.outcome === 'ignored') return;

      const nextTotalKeys = totalKeystrokes + 1;
      setTotalKeystrokes(nextTotalKeys);

      if (result.outcome === 'wrong') {
        setErrorKeystrokes((c) => c + 1);
        setTypingState(result.nextState);
        setShakeKey((k) => k + 1);
        soundManager.playError(feedbackSoundEnabled, soundVolume);

        if (errorResetTimerRef.current) window.clearTimeout(errorResetTimerRef.current);
        errorResetTimerRef.current = window.setTimeout(() => {
          setTypingState((prev) => ({ ...prev, hasError: false }));
        }, 320);
        return;
      }

      // Correct keystroke or word complete
      const nextCorrectChars = correctChars + 1;
      setCorrectChars(nextCorrectChars);
      setTypingState(result.nextState);
      soundManager.playKey(soundPack, soundVolume);

      if (result.outcome === 'complete') {
        soundManager.playCorrect(feedbackSoundEnabled, soundVolume);
        const lastWrong = result.nextState.wrongAttempts[result.nextState.wrongAttempts.length - 1];
        void advanceToNextWord(
          currentWord,
          result.nextState.wordHadError,
          lastWrong,
          nextCorrectChars,
          nextTotalKeys,
        );
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') {
        setPeeking(false);
      }
      if (e.key === 'Meta' || e.key === 'Control') {
        stopEavesdrop(true);
      }
    };

    const handleBlur = () => {
      setPeeking(false);
      stopEavesdrop(true);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [
    summary,
    currentWord,
    dictationEnabled,
    pronunciationEnabled,
    shortcuts,
    startEavesdrop,
    stopEavesdrop,
    accent,
    speechRate,
    showTranslation,
    setShowTranslation,
    skipCurrentWord,
    showToast,
    startedAt,
    typingState,
    errorBehavior,
    totalKeystrokes,
    correctChars,
    soundPack,
    soundVolume,
    feedbackSoundEnabled,
    advanceToNextWord,
    isQuizMode,
    currentQuizQuestion,
    handleQuizAnswer,
  ]);

  const liveWpm = calculateWpm(correctChars, elapsedMs);
  const liveAccuracy = isQuizMode
    ? calculateAccuracy(quizCorrectCount, quizAnsweredCount)
    : calculateAccuracy(correctChars, totalKeystrokes);
  const progressPct =
    sessionWords.length > 0 ? Math.round(((currentIdx + (summary ? 1 : 0)) / sessionWords.length) * 100) : 0;

  // Empty state if user deleted all wordbooks
  if (!practiceQueue && (!books || books.length === 0)) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-2xl flex-col items-center justify-center px-4 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
          <BookOpen className="h-8 w-8" />
        </div>
        <h2 className="mt-5 text-xl font-bold text-slate-900 dark:text-white">
          还没有自定义词书
        </h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 max-w-md">
          导入你的个人英文单词或短语列表，内置离线词典将自动补全英美音标、中文释义与双语例句。
        </p>
        <button
          type="button"
          onClick={() => setActiveTab('books')}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 shadow-sm shadow-indigo-500/25 transition-colors"
        >
          <PlusCircle className="h-4 w-4" />
          前往添加词书
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full flex-1 max-w-5xl flex-col px-4 sm:px-6 py-3 sm:py-4">
      {/* Control Bar: 2 balanced left-right rows, Safari-friendly flat controls */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-slate-900/80 shadow-sm">
        {/* Row 1: Book & Chapter (Left) + Audio & Display Toggles (Right) */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5">
          {/* Left: Book & Chapter OR Active Custom Queue */}
          {practiceQueue ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-indigo-100 dark:bg-indigo-950/80 px-2.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                {practiceQueue.mode === 'review' ? '今日复习专场' : '错题消灭专场'}
              </span>
              <span className="text-sm font-medium text-slate-800 dark:text-slate-100">
                {practiceQueue.title}
              </span>
              <button
                type="button"
                onClick={clearCustomQueue}
                className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="h-3.5 w-3.5" />
                返回词书
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {/* Safari-safe custom flat Book selector */}
              <div className="relative inline-flex items-center">
                <select
                  aria-label="选择词书"
                  value={activeBook?.id ?? ''}
                  onChange={(e) => setActiveBook(e.target.value, 0)}
                  className="h-8 appearance-none rounded-xl border border-slate-200/90 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/90 pl-3 pr-7 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600 focus:border-indigo-500 focus:outline-none max-w-[190px] sm:max-w-[230px] truncate cursor-pointer transition-colors"
                >
                  {books?.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.wordCount})
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-slate-400" />
              </div>

              {/* Safari-safe Chapter stepper + Quick Rename */}
              {renamingChapter && activeBook && !isUnpracticedMode ? (
                <div className="inline-flex h-8 items-center gap-1 rounded-xl border border-indigo-400 dark:border-indigo-500 bg-white dark:bg-slate-900 px-2 shadow-sm">
                  <input
                    type="text"
                    autoFocus
                    maxLength={40}
                    value={chapterNameDraft}
                    onChange={(e) => setChapterNameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleCommitChapterRename();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setRenamingChapter(false);
                      }
                    }}
                    placeholder={`Chapter ${safeChapterIdx + 1}（留空恢复默认）`}
                    className="w-36 sm:w-44 bg-transparent text-xs font-medium text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCommitChapterRename()}
                    className="rounded-md bg-indigo-600 p-1 text-white hover:bg-indigo-500 transition-colors"
                    title="保存章节名称"
                  >
                    <Check className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRenamingChapter(false)}
                    className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
                    title="取消"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <div className="inline-flex items-center gap-1">
                  <div className="inline-flex h-8 items-center rounded-xl border border-slate-200/90 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/90">
                    <button
                      type="button"
                      disabled={isUnpracticedMode || safeChapterIdx <= 0}
                      onClick={() => setActiveChapter(safeChapterIdx - 1)}
                      className="flex h-full items-center px-2 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 disabled:opacity-30 transition-colors"
                      title="上一章"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <div className="relative inline-flex h-full items-center">
                      <select
                        aria-label="选择章节"
                        value={safeChapterIdx}
                        onChange={(e) => setActiveChapter(Number(e.target.value))}
                        className="h-full max-w-[190px] sm:max-w-[235px] truncate appearance-none bg-transparent pl-1.5 pr-6 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
                      >
                        <option value={UNPRACTICED_CHAPTER_INDEX}>
                          未练单词 ({unpracticedWords.length} 词)
                        </option>
                        {Array.from({ length: totalChapters }, (_, i) => {
                          const count = chapterWordCounts.get(i);
                          const customName = activeBook?.chapterNames?.[i]?.trim();
                          const label = customName
                            ? customName
                            : `Chapter ${i + 1} / ${totalChapters}`;
                          return (
                            <option key={i} value={i}>
                              {label}
                              {count !== undefined ? ` (${count} 词)` : ''}
                            </option>
                          );
                        })}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-1.5 h-3 w-3 text-slate-400" />
                    </div>
                    <button
                      type="button"
                      disabled={isUnpracticedMode || safeChapterIdx >= totalChapters - 1}
                      onClick={() => setActiveChapter(safeChapterIdx + 1)}
                      className="flex h-full items-center px-2 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 disabled:opacity-30 transition-colors"
                      title="下一章"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {activeBook && !isUnpracticedMode && (
                    <button
                      type="button"
                      onClick={() => {
                        setChapterNameDraft(activeBook.chapterNames?.[safeChapterIdx] ?? '');
                        setRenamingChapter(true);
                      }}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200/90 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/90 text-slate-400 hover:border-indigo-300 hover:text-indigo-600 dark:hover:border-indigo-700 dark:hover:text-indigo-300 transition-colors"
                      title="自定义当前章节名称"
                      aria-label="自定义当前章节名称"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Right: Audio & Display Segmented Tray */}
          <div className="inline-flex items-center gap-0.5 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 p-1">
            <button
              type="button"
              onClick={() => {
                const next = !pronunciationEnabled;
                setPronunciationEnabled(next);
                if (!next) {
                  speechManager.stop();
                } else if (currentWord) {
                  void speechManager.speak(currentWord.word, { accent, rate: speechRate });
                }
              }}
              title={pronunciationEnabled ? '关闭单词与短语读音' : '开启单词与短语读音'}
              aria-pressed={pronunciationEnabled}
              className={`inline-flex h-6 items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-all ${
                pronunciationEnabled
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-300 shadow-sm'
                  : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
              }`}
            >
              {pronunciationEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              读音
            </button>

            <button
              type="button"
              onClick={() => setShowPhonetic(!showPhonetic)}
              title="显示/隐藏音标"
              aria-pressed={showPhonetic}
              className={`inline-flex h-6 items-center rounded-lg px-2.5 text-xs font-medium transition-all ${
                showPhonetic
                  ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-sm'
                  : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
              }`}
            >
              音标
            </button>

            {!isQuizMode && (
              <button
                type="button"
                onClick={() => setShowTranslation(!showTranslation)}
                title={`显示/隐藏中文释义 (${shortcuts.toggleTransKey})`}
                aria-pressed={showTranslation}
                className={`inline-flex h-6 items-center rounded-lg px-2.5 text-xs font-medium transition-all ${
                  showTranslation
                    ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-sm'
                    : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
                }`}
              >
                释义
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowSentences(!showSentences)}
              title="显示/隐藏双语例句"
              aria-pressed={showSentences}
              className={`inline-flex h-6 items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-all ${
                showSentences
                  ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-sm'
                  : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
              }`}
            >
              <FileText className="h-3 w-3" />
              例句
            </button>
          </div>
        </div>

        {/* Row 2: Learning Mode Switcher + Mode Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800/80 px-3.5 py-2">
          {/* Left: Learning Mode Segmented Switch + Sub-mode Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="学习模式"
              className="inline-flex h-7 items-center rounded-xl bg-slate-100 dark:bg-slate-800/90 p-0.5 border border-slate-200/70 dark:border-slate-700/70"
            >
              <button
                type="button"
                onClick={() => setLearningMode('typing')}
                className={`inline-flex h-full items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-all ${
                  !isQuizMode
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-300 shadow-sm'
                    : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Keyboard className="h-3.5 w-3.5" />
                打字模式
              </button>
              <button
                type="button"
                onClick={() => setLearningMode('en-to-zh')}
                className={`inline-flex h-full items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-all ${
                  isQuizMode
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-300 shadow-sm'
                    : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <ListChecks className="h-3.5 w-3.5" />
                看英选汉
              </button>
            </div>

            {!isQuizMode ? (
              <>
                <button
                  type="button"
                  onClick={() => setDictationEnabled(!dictationEnabled)}
                  aria-pressed={dictationEnabled}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-all ${
                    dictationEnabled
                      ? 'border-violet-500/80 bg-violet-50 text-violet-700 dark:border-violet-500 dark:bg-violet-950/60 dark:text-violet-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {dictationEnabled ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  默写模式
                </button>

                {dictationEnabled && (
                  <div
                    role="group"
                    aria-label="默写模式选项"
                    className="inline-flex h-7 items-center rounded-xl bg-violet-50/80 dark:bg-violet-950/40 p-0.5 border border-violet-200/70 dark:border-violet-800/60"
                  >
                    <button
                      type="button"
                      onClick={() => setDictationHintLevel('hidden')}
                      className={`h-full rounded-lg px-2.5 text-[11px] font-medium transition-all ${
                        dictationHintLevel !== 'audio-only'
                          ? 'bg-white dark:bg-violet-900/80 text-violet-700 dark:text-violet-200 shadow-sm'
                          : 'text-violet-500/80 hover:text-violet-700 dark:text-violet-400'
                      }`}
                    >
                      常规默写
                    </button>
                    <button
                      type="button"
                      onClick={() => setDictationHintLevel('audio-only')}
                      className={`h-full rounded-lg px-2.5 text-[11px] font-medium transition-all ${
                        dictationHintLevel === 'audio-only'
                          ? 'bg-white dark:bg-violet-900/80 text-violet-700 dark:text-violet-200 shadow-sm'
                          : 'text-violet-500/80 hover:text-violet-700 dark:text-violet-400'
                      }`}
                    >
                      纯听写
                    </button>
                  </div>
                )}
              </>
            ) : (
              <span className="hidden sm:inline text-[11px] text-slate-400 dark:text-slate-500">
                四选一词义速记 · 方向键 <kbd className="kbd-pill">↑</kbd><kbd className="kbd-pill">←</kbd><kbd className="kbd-pill">→</kbd><kbd className="kbd-pill">↓</kbd> 快速作答
              </span>
            )}
          </div>

          {/* Right: First-letter Hint & Shuffle Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {!isQuizMode && (
              <button
                type="button"
                onClick={() => {
                  const next = !effectiveFirstLetterHint;
                  setFirstLetterHint(next);
                  if (dictationHintLevel === 'first-letter') {
                    setDictationHintLevel('hidden');
                  }
                }}
                title="默写模式下是否显示每个单词的首字母提示"
                aria-pressed={effectiveFirstLetterHint}
                className={`inline-flex h-7 items-center gap-1 rounded-xl border px-2.5 text-xs font-medium transition-all ${
                  effectiveFirstLetterHint
                    ? 'border-indigo-500/80 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Type className="h-3.5 w-3.5" />
                首字母提示
              </button>
            )}

            {(dictationEnabled || isQuizMode) && (
              <button
                type="button"
                onClick={() => setDictationShuffle(!dictationShuffle)}
                title={isQuizMode ? '乱序出题' : '默写乱序出题'}
                aria-pressed={dictationShuffle}
                className={`inline-flex h-7 items-center gap-1 rounded-xl border px-2.5 text-xs font-medium transition-all ${
                  dictationShuffle
                    ? 'border-violet-500/80 bg-violet-50 text-violet-700 dark:border-violet-500 dark:bg-violet-950/60 dark:text-violet-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Shuffle className="h-3.5 w-3.5" />
                乱序出题
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-40 rounded-full bg-emerald-600 px-4 py-2 text-xs font-medium text-white shadow-lg animate-pop">
          {toastMsg}
        </div>
      )}

      {/* Main Typing Stage */}
      <main
        onClick={() => soundManager.unlock()}
        className="flex flex-1 flex-col items-center justify-center py-5 sm:py-8"
      >
        {currentWord ? (
          isQuizMode && currentQuizQuestion ? (
            <EnglishToChineseQuiz
              question={currentQuizQuestion}
              currentIdx={currentIdx}
              totalWords={sessionWords.length}
              prevWord={currentIdx > 0 ? sessionWords[currentIdx - 1].word : undefined}
              selectedChoiceId={quizSelectedId}
              revealedUnknown={quizRevealedUnknown}
              shakeKey={shakeKey}
              accent={accent}
              speechRate={speechRate}
              pronunciationEnabled={pronunciationEnabled}
              eavesdropping={eavesdropping}
              shortcuts={shortcuts}
              showPhonetic={showPhonetic}
              showSentences={showSentences}
              onSelectChoice={(choice) => void handleQuizAnswer(choice)}
              onDontKnow={() => void handleQuizAnswer(null)}
              onNextNow={skipCurrentWord}
              onStartEavesdrop={startEavesdrop}
              onStopEavesdrop={stopEavesdrop}
            />
          ) : (
            <div className="w-full flex flex-col items-center">
            {/* Previous / Next Subtle Preview */}
            <div className="mb-6 flex items-center gap-6 text-xs text-slate-400 dark:text-slate-600 font-mono">
              <span className="truncate max-w-[140px]">
                {currentIdx > 0 ? `← ${sessionWords[currentIdx - 1].word}` : ''}
              </span>
              <span className="rounded-full bg-slate-100 dark:bg-slate-800/80 px-3 py-0.5 text-[11px] font-sans font-medium text-slate-500 dark:text-slate-400">
                {currentIdx + 1} / {sessionWords.length}
              </span>
              <span className="truncate max-w-[140px]">
                {currentIdx + 1 < sessionWords.length && !dictationEnabled
                  ? `${sessionWords[currentIdx + 1].word} →`
                  : ''}
              </span>
            </div>

            {/* Word / Phrase Display */}
            <WordDisplay
              target={currentWord.word}
              typed={typingState.typed}
              hasError={typingState.hasError}
              shakeKey={shakeKey}
              dictationEnabled={dictationEnabled}
              dictationHintLevel={dictationHintLevel}
              firstLetterHint={effectiveFirstLetterHint}
              isCompleted={wordCompleted}
              peeking={peeking}
            />

            {/* Quick Inline Action Pills */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              {pronunciationEnabled ? (
                <button
                  type="button"
                  onClick={() =>
                    void speechManager.speak(currentWord.word, { accent, rate: speechRate })
                  }
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-indigo-300 transition-colors"
                  title={`重读发音 (${shortcuts.pronounceKey})`}
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  朗读
                </button>
              ) : (
                <button
                  type="button"
                  onMouseDown={() => startEavesdrop(currentWord.word, true)}
                  onMouseUp={() => stopEavesdrop(true)}
                  onMouseLeave={() => stopEavesdrop(true)}
                  onTouchStart={() => startEavesdrop(currentWord.word, true)}
                  onTouchEnd={() => stopEavesdrop(true)}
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

              {dictationEnabled && (
                <button
                  type="button"
                  onMouseDown={() => {
                    setPeeking(true);
                    wordUsedPeekRef.current = true;
                    setCurrentWordPeeked(true);
                  }}
                  onMouseUp={() => setPeeking(false)}
                  onMouseLeave={() => setPeeking(false)}
                  onTouchStart={() => {
                    setPeeking(true);
                    wordUsedPeekRef.current = true;
                    setCurrentWordPeeked(true);
                  }}
                  onTouchEnd={() => setPeeking(false)}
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
              )}

              <button
                type="button"
                onClick={() => setTypingState((prev) => ({ ...prev, typed: '', hasError: false }))}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
                title={`重打当前词 (${shortcuts.resetKey})`}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                重打
              </button>

              <button
                type="button"
                onClick={skipCurrentWord}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
                title={`跳过当前词 (${shortcuts.skipComboTip})`}
              >
                <SkipForward className="h-3.5 w-3.5" />
                跳过
              </button>
            </div>

            {/* Phonetics, Badges, Meaning, Sentences */}
            <WordDetailsCard
              entry={currentWord}
              accent={accent}
              speechRate={speechRate}
              pronunciationEnabled={pronunciationEnabled}
              showPhonetic={showPhonetic}
              showTranslation={showTranslation}
              showSentences={showSentences}
              dictationEnabled={dictationEnabled}
              dictationHintLevel={dictationHintLevel}
              peeking={peeking || wordCompleted}
            />
          </div>
          )
        ) : isUnpracticedMode ? (
          <div className="text-center max-w-sm">
            <CheckCircle2 className="mx-auto h-11 w-11 text-emerald-500 mb-3 opacity-90" />
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
              本词书所有词条均已练习过！
            </h3>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              系统会自动追踪新增或未练词条，当你向本词书追加新词后，它们会自动出现在「未练单词」中。
            </p>
            <div className="mt-5 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setActiveChapter(0)}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 transition-colors"
              >
                回到 {getChapterDisplayName(0, activeBook?.chapterNames)}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('review')}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                查看复习计划
              </button>
            </div>
          </div>
        ) : (
          <div className="text-center text-sm text-slate-400 dark:text-slate-500">
            <Layers className="mx-auto h-10 w-10 mb-3 opacity-40" />
            当前章节暂无词条，请在词书管理中导入或追加单词。
          </div>
        )}
      </main>

      {/* Bottom Live Stats & Shortcut Bar */}
      <footer className="mt-auto space-y-3">
        {/* Progress bar */}
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Metrics & Shortcuts */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/70 px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-4 sm:gap-6">
            {isQuizMode ? (
              <div>
                <span className="text-slate-400 dark:text-slate-500 mr-1.5">已答</span>
                <span className="font-mono text-sm font-bold text-indigo-600 dark:text-indigo-400">
                  {quizAnsweredCount}/{sessionWords.length}
                </span>
              </div>
            ) : (
              <div>
                <span className="text-slate-400 dark:text-slate-500 mr-1.5">速度</span>
                <span className="font-mono text-sm font-bold text-indigo-600 dark:text-indigo-400">
                  {liveWpm}
                </span>
                <span className="ml-0.5 text-[10px] text-slate-400">WPM</span>
              </div>
            )}
            <div>
              <span className="text-slate-400 dark:text-slate-500 mr-1.5">正确率</span>
              <span className="font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400">
                {liveAccuracy}%
              </span>
            </div>
            <div>
              <span className="text-slate-400 dark:text-slate-500 mr-1.5">耗时</span>
              <span className="font-mono text-sm font-semibold text-slate-700 dark:text-slate-200">
                {formatClock(elapsedMs)}
              </span>
            </div>
            <div>
              <span className="text-slate-400 dark:text-slate-500 mr-1.5">失误</span>
              <span
                className={`font-mono text-sm font-semibold ${
                  errorKeystrokes > 0
                    ? 'text-rose-500 dark:text-rose-400'
                    : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                {errorKeystrokes}
              </span>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-3 text-[11px] text-slate-400 dark:text-slate-500">
            {isQuizMode && (
              <span className="flex items-center gap-1">
                <kbd className="kbd-pill">↑↓←→</kbd> 作答
              </span>
            )}
            {pronunciationEnabled ? (
              <span className="flex items-center gap-1">
                <kbd className="kbd-pill">{shortcuts.pronounceKey}</kbd> 发音
              </span>
            ) : (
              <span
                className={`flex items-center gap-1 transition-colors ${
                  eavesdropping ? 'text-indigo-600 dark:text-indigo-400 font-medium' : ''
                }`}
              >
                <kbd className="kbd-pill">{shortcuts.eavesdropKey}</kbd> 偷听
              </span>
            )}
            {isQuizMode ? (
              <>
                <span className="flex items-center gap-1">
                  <kbd className="kbd-pill">Space</kbd> 错词继续
                </span>
                <span className="flex items-center gap-1">
                  <kbd className="kbd-pill">0</kbd> 不认识
                </span>
              </>
            ) : (
              <>
                <span className="flex items-center gap-1">
                  <kbd className="kbd-pill">{shortcuts.toggleTransKey}</kbd> 释义
                </span>
                <span className="flex items-center gap-1">
                  <kbd className="kbd-pill">{shortcuts.resetKey}</kbd> 重打
                </span>
                <span className="flex items-center gap-1">
                  <kbd className="kbd-pill">{shortcuts.skipKey}</kbd> 跳过
                </span>
                {dictationEnabled && (
                  <span className="flex items-center gap-1">
                    <kbd className="kbd-pill">{shortcuts.peekKey}</kbd> 偷看
                  </span>
                )}
              </>
            )}
          </div>
        </div>
      </footer>

      {/* Completion Summary Modal */}
      {summary && (
        <SessionSummaryModal
          summary={summary}
          accent={accent}
          onClose={() => setSummary(null)}
          onRepeat={() => {
            setSummary(null);
            setSessionNonce((n) => n + 1);
          }}
          onEnterDictation={() => {
            const practicedBatch = [...sessionWords];
            setSummary(null);
            if (isUnpracticedMode && practicedBatch.length > 0) {
              startCustomQueue({
                mode: 'chapter',
                title: `${activeBook?.name ?? ''} · 未练单词默写 (${practicedBatch.length} 词)`,
                words: practicedBatch,
                learningMode: 'typing',
                forceDictation: true,
              });
            } else {
              setLearningMode('typing');
              setDictationEnabled(true);
              setSessionNonce((n) => n + 1);
            }
          }}
          onPracticeMistakes={() => {
            const list = summary.mistakeWords;
            setSummary(null);
            if (list.length > 0) {
              startCustomQueue({
                mode: 'mistakes',
                title: isQuizMode
                  ? `看英选汉错词强化 (${list.length} 词)`
                  : `本轮错词强化 (${list.length} 词)`,
                words: list,
                learningMode,
              });
            }
          }}
          onRemoveMistake={(word) => {
            setSummary((prev) =>
              prev
                ? {
                    ...prev,
                    mistakeWords: prev.mistakeWords.filter((item) => item.id !== word.id),
                    peekedWordIds: prev.peekedWordIds?.filter((id) => id !== word.id),
                  }
                : null,
            );
            setMistakeMap((prev) => {
              const next = { ...prev };
              delete next[word.id];
              return next;
            });
            setPeekedWordIds((prev) => prev.filter((id) => id !== word.id));
            void undoMistakeAndAdvanceProgress(word.word, word.bookId, summary.isDictation);
            showToast(`已将「${word.word}」移出本轮错词与错题本`);
          }}
          onNextChapter={() => {
            setSummary(null);
            setDictationEnabled(true);
            setActiveChapter(safeChapterIdx + 1);
          }}
        />
      )}
    </div>
  );
};

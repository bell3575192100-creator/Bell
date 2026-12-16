import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  AccentType,
  ActivePracticeQueue,
  AppSettings,
  DictationHintLevel,
  ErrorBehavior,
  KeyboardSoundPack,
  LearningMode,
  NavTab,
  ThemeMode,
} from '@/types';

/** Sentinel chapterIndex representing the dynamic "未练单词" view for the active book */
export const UNPRACTICED_CHAPTER_INDEX = -1;

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  soundPack: 'cherry-brown',
  soundVolume: 0.7,
  feedbackSoundEnabled: true,
  pronunciationEnabled: true,
  accent: 'us',
  autoPronounceOnNew: true,
  autoPronounceOnComplete: true,
  speechRate: 1.0,
  errorBehavior: 'reset',
  learningMode: 'typing',
  dictationEnabled: true,
  dictationHintLevel: 'hidden',
  firstLetterHint: false,
  dictationShuffle: false,
  showTranslation: true,
  showSentences: true,
  showPhonetic: true,
  mistakeGraduateStreak: 2,
  activeBookId: null,
  activeChapterIndex: 0,
};

interface AppState extends AppSettings {
  activeTab: NavTab;
  practiceQueue: ActivePracticeQueue | null;

  setActiveTab: (tab: NavTab) => void;
  setTheme: (theme: ThemeMode) => void;
  setSoundPack: (pack: KeyboardSoundPack) => void;
  setSoundVolume: (vol: number) => void;
  setFeedbackSoundEnabled: (enabled: boolean) => void;
  setPronunciationEnabled: (enabled: boolean) => void;
  setAccent: (accent: AccentType) => void;
  setAutoPronounceOnNew: (enabled: boolean) => void;
  setAutoPronounceOnComplete: (enabled: boolean) => void;
  setSpeechRate: (rate: number) => void;
  setErrorBehavior: (behavior: ErrorBehavior) => void;
  setLearningMode: (mode: LearningMode) => void;
  setDictationEnabled: (enabled: boolean) => void;
  setDictationHintLevel: (level: DictationHintLevel) => void;
  setFirstLetterHint: (enabled: boolean) => void;
  setDictationShuffle: (shuffle: boolean) => void;
  setShowTranslation: (show: boolean) => void;
  setShowSentences: (show: boolean) => void;
  setShowPhonetic: (show: boolean) => void;
  setMistakeGraduateStreak: (streak: number) => void;
  setActiveBook: (bookId: string | null, chapterIndex?: number) => void;
  setActiveChapter: (chapterIndex: number) => void;
  startCustomQueue: (queue: ActivePracticeQueue) => void;
  clearCustomQueue: () => void;
  applySettings: (partial: Partial<AppSettings>) => void;
  getSettingsSnapshot: () => AppSettings;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      ...DEFAULT_SETTINGS,
      activeTab: 'typing',
      practiceQueue: null,

      setActiveTab: (activeTab) =>
        set((state) => ({
          activeTab,
          dictationEnabled: activeTab === 'typing' ? true : state.dictationEnabled,
        })),
      setTheme: (theme) => set({ theme }),
      setSoundPack: (soundPack) => set({ soundPack }),
      setSoundVolume: (soundVolume) => set({ soundVolume: Math.max(0, Math.min(1, soundVolume)) }),
      setFeedbackSoundEnabled: (feedbackSoundEnabled) => set({ feedbackSoundEnabled }),
      setPronunciationEnabled: (pronunciationEnabled) => set({ pronunciationEnabled }),
      setAccent: (accent) => set({ accent }),
      setAutoPronounceOnNew: (autoPronounceOnNew) => set({ autoPronounceOnNew }),
      setAutoPronounceOnComplete: (autoPronounceOnComplete) => set({ autoPronounceOnComplete }),
      setSpeechRate: (speechRate) => set({ speechRate: Math.max(0.7, Math.min(1.4, speechRate)) }),
      setErrorBehavior: (errorBehavior) => set({ errorBehavior }),
      setLearningMode: (learningMode) =>
        set((state) => ({
          learningMode,
          dictationEnabled: learningMode === 'typing' ? true : state.dictationEnabled,
        })),
      setDictationEnabled: (dictationEnabled) => set({ dictationEnabled }),
      setDictationHintLevel: (dictationHintLevel) => set({ dictationHintLevel }),
      setFirstLetterHint: (firstLetterHint) => set({ firstLetterHint }),
      setDictationShuffle: (dictationShuffle) => set({ dictationShuffle }),
      setShowTranslation: (showTranslation) => set({ showTranslation }),
      setShowSentences: (showSentences) => set({ showSentences }),
      setShowPhonetic: (showPhonetic) => set({ showPhonetic }),
      setMistakeGraduateStreak: (mistakeGraduateStreak) =>
        set({ mistakeGraduateStreak: Math.max(1, Math.min(5, Math.round(mistakeGraduateStreak))) }),
      setActiveBook: (activeBookId, chapterIndex = 0) =>
        set({
          activeBookId,
          activeChapterIndex: chapterIndex,
          practiceQueue: null,
          dictationEnabled: true,
        }),
      setActiveChapter: (activeChapterIndex) =>
        set({
          activeChapterIndex:
            activeChapterIndex === UNPRACTICED_CHAPTER_INDEX
              ? UNPRACTICED_CHAPTER_INDEX
              : Math.max(0, activeChapterIndex),
          practiceQueue: null,
          dictationEnabled: true,
        }),
      startCustomQueue: (practiceQueue) =>
        set((state) => {
          const nextMode = practiceQueue.learningMode ?? state.learningMode;
          return {
            practiceQueue,
            activeTab: 'typing',
            learningMode: nextMode,
            dictationEnabled:
              practiceQueue.forceDictation !== undefined
                ? practiceQueue.forceDictation
                : nextMode === 'typing'
                  ? true
                  : state.dictationEnabled,
          };
        }),
      clearCustomQueue: () => set({ practiceQueue: null, dictationEnabled: true }),
      applySettings: (partial) => set((state) => ({ ...state, ...partial })),
      getSettingsSnapshot: () => {
        const s = get();
        return {
          theme: s.theme,
          soundPack: s.soundPack,
          soundVolume: s.soundVolume,
          feedbackSoundEnabled: s.feedbackSoundEnabled,
          pronunciationEnabled: s.pronunciationEnabled,
          accent: s.accent,
          autoPronounceOnNew: s.autoPronounceOnNew,
          autoPronounceOnComplete: s.autoPronounceOnComplete,
          speechRate: s.speechRate,
          errorBehavior: s.errorBehavior,
          learningMode: s.learningMode,
          dictationEnabled: s.dictationEnabled,
          dictationHintLevel: s.dictationHintLevel,
          firstLetterHint: s.firstLetterHint,
          dictationShuffle: s.dictationShuffle,
          showTranslation: s.showTranslation,
          showSentences: s.showSentences,
          showPhonetic: s.showPhonetic,
          mistakeGraduateStreak: s.mistakeGraduateStreak,
          activeBookId: s.activeBookId,
          activeChapterIndex: s.activeChapterIndex,
        };
      },
    }),
    {
      name: 'typeqwerty-settings-v1',
      partialize: (state) => ({
        theme: state.theme,
        soundPack: state.soundPack,
        soundVolume: state.soundVolume,
        feedbackSoundEnabled: state.feedbackSoundEnabled,
        pronunciationEnabled: state.pronunciationEnabled,
        accent: state.accent,
        autoPronounceOnNew: state.autoPronounceOnNew,
        autoPronounceOnComplete: state.autoPronounceOnComplete,
        speechRate: state.speechRate,
        errorBehavior: state.errorBehavior,
        learningMode: state.learningMode,
        dictationHintLevel: state.dictationHintLevel,
        firstLetterHint: state.firstLetterHint,
        dictationShuffle: state.dictationShuffle,
        showTranslation: state.showTranslation,
        showSentences: state.showSentences,
        showPhonetic: state.showPhonetic,
        mistakeGraduateStreak: state.mistakeGraduateStreak,
        activeBookId: state.activeBookId,
        activeChapterIndex: state.activeChapterIndex,
      }),
      merge: (persistedState, currentState) => {
        const persisted = (persistedState as Partial<AppSettings> | undefined) ?? {};
        return {
          ...currentState,
          ...persisted,
          dictationEnabled: true,
        };
      },
    },
  ),
);

export type EntryType = 'word' | 'phrase';

export type MatchStatus = 'exact' | 'lemma' | 'manual' | 'online' | 'unmatched';

export interface SentenceItem {
  en: string;
  zh: string;
}

export interface WordBook {
  id: string;
  name: string;
  description: string;
  chapterSize: number;
  chapterCount?: number;
  customChapters?: boolean;
  lockedChapters?: number[];
  chapterNames?: Record<number, string>;
  wordCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface WordEntry {
  id: string;
  bookId: string;
  chapterIndex: number;
  orderIndex?: number;
  createdAt?: number;
  word: string;
  entryType: EntryType;
  ukphone: string;
  usphone: string;
  trans: string[];
  sentences: SentenceItem[];
  isOxford: boolean;
  matchStatus: MatchStatus;
}

export type MasteryStatus = 'new' | 'learning' | 'familiar' | 'mastered';

export interface WordProgress {
  wordKey: string;
  bookId: string;
  stage: number;
  easeFactor: number;
  nextReviewDate: number; // timestamp ms
  lastPracticedAt: number;
  correctCount: number;
  status: MasteryStatus;
}

export interface MistakeRecord {
  wordKey: string;
  word: string;
  bookId: string;
  errorCount: number;
  streakCorrect: number;
  lastErrorAt: number;
  wrongInputs: string[];
}

export interface DailyLog {
  date: string; // YYYY-MM-DD
  practicedCount: number;
  correctCount: number;
  mistakeCount: number;
  durationMs: number;
  avgWpm: number;
}

export type ThemeMode = 'light' | 'dark' | 'system';
export type KeyboardSoundPack =
  | 'cherry-blue'
  | 'cherry-red'
  | 'cherry-brown'
  | 'topre'
  | 'typewriter'
  | 'off';
export type AccentType = 'us' | 'uk';
export type ErrorBehavior = 'reset' | 'block';
export type DictationHintLevel = 'hidden' | 'first-letter' | 'audio-only';
export type LearningMode = 'typing' | 'en-to-zh';
export type NavTab = 'typing' | 'books' | 'review' | 'mistakes' | 'settings';

export type PracticeMode = 'chapter' | 'review' | 'mistakes';

export interface ActivePracticeQueue {
  mode: PracticeMode;
  title: string;
  subtitle?: string;
  words: WordEntry[];
  forceDictation?: boolean;
  learningMode?: LearningMode;
  chainDictationAfter?: boolean;
}

export interface AppSettings {
  theme: ThemeMode;
  soundPack: KeyboardSoundPack;
  soundVolume: number; // 0 ~ 1
  feedbackSoundEnabled: boolean;
  pronunciationEnabled: boolean;
  accent: AccentType;
  autoPronounceOnNew: boolean;
  autoPronounceOnComplete: boolean;
  speechRate: number; // 0.7 ~ 1.3
  errorBehavior: ErrorBehavior;
  learningMode: LearningMode;
  dictationEnabled: boolean;
  dictationHintLevel: DictationHintLevel;
  firstLetterHint: boolean;
  dictationShuffle: boolean;
  showTranslation: boolean;
  showSentences: boolean;
  showPhonetic: boolean;
  mistakeGraduateStreak: number;
  activeBookId: string | null;
  activeChapterIndex: number;
}

export interface DictShardEntry {
  uk?: string;
  us?: string;
  tr?: string[];
  ex?: [string, string][];
  ox?: number;
}

export interface DictManifest {
  version: string;
  builtAt: string;
  wordCount: number;
  phraseCount: number;
  lemmaCount: number;
  shards: string[];
  sources: string[];
}

export interface ParsedImportItem {
  word: string;
  importedTrans: string[];
  importedSentences: SentenceItem[];
  importedUkPhone?: string;
  importedUsPhone?: string;
}

export interface MatchedImportItem {
  tempId: string;
  word: string;
  entryType: EntryType;
  ukphone: string;
  usphone: string;
  trans: string[];
  sentences: SentenceItem[];
  isOxford: boolean;
  matchStatus: MatchStatus;
  matchedLemma?: string;
  importedTrans?: string[];
}

export interface BackupPayload {
  app: 'TypeQwerty';
  version: string;
  exportedAt: string;
  settings: AppSettings;
  data: {
    books: WordBook[];
    words: WordEntry[];
    progress: WordProgress[];
    mistakes: MistakeRecord[];
    dailyLogs: DailyLog[];
  };
}

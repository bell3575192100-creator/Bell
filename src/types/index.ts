export type EntryType = 'word' | 'phrase';

export type MatchStatus = 'exact' | 'lemma' | 'manual' | 'online' | 'unmatched';

export interface SentenceItem {
  en: string;
  zh: string;
}

export interface ChapterChallengeRecord {
  clearedAt: number;
  stage1Accuracy: number; // 第 1 关（再认）准确率 %
  stage2Accuracy: number; // 第 2 关（默写）准确率 %
  attempts: number;       // 累计通关次数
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
  challengeClearedChapters?: Record<number, ChapterChallengeRecord>;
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
export type SchedulerAlgorithm = 'fsrs' | 'ebbinghaus';
export type FsrsRating = 1 | 2 | 3 | 4; // 1: Again, 2: Hard, 3: Good, 4: Easy

export interface WordProgress {
  wordKey: string;
  bookId: string;
  stage: number;
  easeFactor: number;
  nextReviewDate: number; // timestamp ms
  lastPracticedAt: number;
  correctCount: number;
  status: MasteryStatus;
  // FSRS-4.5 adaptive memory fields (lazily initialized for legacy records)
  stability?: number;      // memory stability S in days
  difficulty?: number;     // difficulty D in [1.0, 10.0]
  reps?: number;           // successful review count
  lapses?: number;         // lapse/error count
  lastRating?: FsrsRating; // most recent rating
  avgLatencyMs?: number;   // exponential moving average first-key latency (ms)
  // Review Plan completion tracking (3x copy-typing or 1x dictation completes a due review)
  copyReviewCount?: number;  // 0..2 partial copy-typing passes toward current due review
  lastReviewedDate?: string; // local YYYY-MM-DD when a review was last completed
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
export type LearningMode = 'typing' | 'copy-typing' | 'en-to-zh' | 'cloze' | 'challenge';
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
  clozeShowTranslation: boolean;
  showSentences: boolean;
  showPhonetic: boolean;
  mistakeGraduateStreak: number;
  schedulerAlgorithm: SchedulerAlgorithm;
  fsrsTargetRetention: number; // e.g. 0.85 | 0.90 | 0.95
  dailyReviewLimit: number;    // 0 = unlimited, default 60
  enableReviewFuzz: boolean;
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

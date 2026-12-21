import type { DictationHintLevel, ErrorBehavior } from '@/types';

export interface TypingState {
  target: string;
  typed: string;
  hasError: boolean;
  wordHadError: boolean;
  wrongAttempts: string[];
}

export interface KeystrokeResult {
  nextState: TypingState;
  outcome: 'correct' | 'complete' | 'wrong' | 'ignored';
  wrongInputSnapshot?: string;
}

export function createInitialTypingState(target: string): TypingState {
  return {
    target,
    typed: '',
    hasError: false,
    wordHadError: false,
    wrongAttempts: [],
  };
}

/**
 * Evaluate a single printable character keystroke against the target word or phrase.
 * Supports letters, digits, spaces (for phrases), hyphens ('-'), apostrophes ("'"), and punctuation.
 */
export function evaluateKeystroke(
  state: TypingState,
  key: string,
  errorBehavior: ErrorBehavior,
): KeystrokeResult {
  if (key.length !== 1) {
    return { nextState: state, outcome: 'ignored' };
  }
  const index = state.typed.length;
  if (index >= state.target.length) {
    return { nextState: state, outcome: 'ignored' };
  }

  const expectedChar = state.target[index];
  // Case-insensitive for letters, exact for space / hyphen / apostrophe
  const isMatch = expectedChar.toLowerCase() === key.toLowerCase();

  if (isMatch) {
    const nextTyped = state.typed + expectedChar;
    const isComplete = nextTyped.length === state.target.length;
    return {
      nextState: {
        ...state,
        typed: nextTyped,
        hasError: false,
      },
      outcome: isComplete ? 'complete' : 'correct',
    };
  }

  // Wrong character pressed
  const wrongSnapshot = state.typed + key;
  const nextAttempts = [...state.wrongAttempts, wrongSnapshot].slice(-5);

  if (errorBehavior === 'reset') {
    return {
      nextState: {
        ...state,
        typed: '',
        hasError: true,
        wordHadError: true,
        wrongAttempts: nextAttempts,
      },
      outcome: 'wrong',
      wrongInputSnapshot: wrongSnapshot,
    };
  }

  // 'block' mode: keep existing correct prefix, flag error until user hits expected key
  return {
    nextState: {
      ...state,
      hasError: true,
      wordHadError: true,
      wrongAttempts: nextAttempts,
    },
    outcome: 'wrong',
    wrongInputSnapshot: wrongSnapshot,
  };
}

export function calculateWpm(correctChars: number, elapsedMs: number): number {
  if (correctChars <= 0 || elapsedMs <= 500) return 0;
  const minutes = elapsedMs / 60000;
  return Math.round(correctChars / 5 / minutes);
}

export function calculateAccuracy(correctKeystrokes: number, totalKeystrokes: number): number {
  if (totalKeystrokes <= 0) return 100;
  return Math.round((correctKeystrokes / totalKeystrokes) * 100);
}

/**
 * Determine whether character at `index` should be visible in dictation mode.
 */
export function isCharVisibleInDictation(
  target: string,
  index: number,
  typedLength: number,
  hintLevel: DictationHintLevel,
  firstLetterHint = false,
): boolean {
  // Always reveal already-typed correct characters
  if (index < typedLength) return true;
  // Always reveal spaces, hyphens, apostrophes as structural cues
  const ch = target[index];
  if (ch === ' ' || ch === '-' || ch === "'") return true;
  if (firstLetterHint || hintLevel === 'first-letter') {
    // Reveal the very first character and the first letter after each space
    if (index === 0 || target[index - 1] === ' ') return true;
  }
  return false;
}

/**
 * Determine whether pressing Space in repeat copy-typing mode ("跟打巩固") should advance
 * to the next word rather than being treated as an in-phrase space character.
 */
export function canAdvanceCopyTypingWithSpace(
  target: string,
  typed: string,
  repeatCount: number,
  justCompleted: boolean,
): boolean {
  if (justCompleted || typed.length === 0) return true;
  if (target.includes(' ')) return false;
  return repeatCount > 0;
}

export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

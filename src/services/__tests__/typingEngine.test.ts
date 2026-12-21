import { describe, expect, it } from 'vitest';
import {
  calculateAccuracy,
  calculateWpm,
  canAdvanceCopyTypingWithSpace,
  createInitialTypingState,
  evaluateKeystroke,
  isCharVisibleInDictation,
} from '@/services/typingEngine';

describe('typingEngine', () => {
  it('supports words, spaces in phrases, hyphens, and apostrophes', () => {
    let state = createInitialTypingState("don't give-up");
    const target = "don't give-up";
    for (let i = 0; i < target.length; i++) {
      const res = evaluateKeystroke(state, target[i], 'reset');
      state = res.nextState;
      if (i < target.length - 1) {
        expect(res.outcome).toBe('correct');
      } else {
        expect(res.outcome).toBe('complete');
      }
    }
    expect(state.typed).toBe(target);
    expect(state.wordHadError).toBe(false);
  });

  it('clears typed buffer in reset mode and preserves prefix in block mode on error', () => {
    let s1 = createInitialTypingState('study');
    s1 = evaluateKeystroke(s1, 's', 'reset').nextState;
    s1 = evaluateKeystroke(s1, 't', 'reset').nextState;
    const errReset = evaluateKeystroke(s1, 'x', 'reset');
    expect(errReset.outcome).toBe('wrong');
    expect(errReset.nextState.typed).toBe('');
    expect(errReset.nextState.wordHadError).toBe(true);

    let s2 = createInitialTypingState('study');
    s2 = evaluateKeystroke(s2, 's', 'block').nextState;
    s2 = evaluateKeystroke(s2, 't', 'block').nextState;
    const errBlock = evaluateKeystroke(s2, 'x', 'block');
    expect(errBlock.outcome).toBe('wrong');
    expect(errBlock.nextState.typed).toBe('st');
    expect(errBlock.nextState.hasError).toBe(true);
  });

  it('reveals first letters of each phrase word in first-letter dictation mode', () => {
    const phrase = 'look forward to';
    expect(isCharVisibleInDictation(phrase, 0, 0, 'first-letter')).toBe(true); // l
    expect(isCharVisibleInDictation(phrase, 1, 0, 'first-letter')).toBe(false); // o
    expect(isCharVisibleInDictation(phrase, 4, 0, 'first-letter')).toBe(true); // space
    expect(isCharVisibleInDictation(phrase, 5, 0, 'first-letter')).toBe(true); // f
    expect(isCharVisibleInDictation(phrase, 6, 0, 'first-letter')).toBe(false); // o
    expect(isCharVisibleInDictation(phrase, 1, 2, 'hidden')).toBe(true); // already typed
  });

  it('computes WPM and accuracy accurately', () => {
    expect(calculateWpm(250, 60_000)).toBe(50);
    expect(calculateAccuracy(95, 100)).toBe(95);
    expect(calculateAccuracy(0, 0)).toBe(100);
  });

  it('handles Space-to-advance safely for single words and multi-word phrases in copy-typing mode', () => {
    // Single word: advances when empty, right after completion, or after >= 1 completed repeat
    expect(canAdvanceCopyTypingWithSpace('resilience', '', 0, false)).toBe(true);
    expect(canAdvanceCopyTypingWithSpace('resilience', 'resilience', 1, true)).toBe(true);
    expect(canAdvanceCopyTypingWithSpace('resilience', 're', 1, false)).toBe(true);
    expect(canAdvanceCopyTypingWithSpace('resilience', 're', 0, false)).toBe(false);

    // Multi-word phrase: mid-phrase Space types the phrase space; only empty or just-completed advances
    expect(canAdvanceCopyTypingWithSpace('look forward to', 'look', 0, false)).toBe(false);
    expect(canAdvanceCopyTypingWithSpace('look forward to', 'look', 2, false)).toBe(false);
    expect(canAdvanceCopyTypingWithSpace('look forward to', '', 2, false)).toBe(true);
    expect(canAdvanceCopyTypingWithSpace('look forward to', 'look forward to', 1, true)).toBe(true);
  });
});

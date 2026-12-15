import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { WordDisplay } from '@/components/WordDisplay';

describe('WordDisplay', () => {
  it('renders multi-word phrase with space markers and highlights typed letters', () => {
    render(
      <WordDisplay
        target="look forward to"
        typed="look "
        hasError={false}
        shakeKey={0}
        dictationEnabled={false}
        dictationHintLevel="hidden"
        peeking={false}
      />,
    );

    const stage = screen.getByLabelText('typing-word-stage');
    expect(stage.textContent).toContain('l');
    expect(stage.textContent).toContain('␣');
    // 2 spaces in "look forward to"
    expect(screen.getAllByTitle('按空格键 (Space)')).toHaveLength(2);
  });

  it('hides untyped characters in dictation mode and reveals first letters when configured', () => {
    const { rerender } = render(
      <WordDisplay
        target="break the ice"
        typed=""
        hasError={false}
        shakeKey={0}
        dictationEnabled={true}
        dictationHintLevel="hidden"
        peeking={false}
      />,
    );
    expect(screen.getByLabelText('typing-word-stage').textContent).not.toContain('b');

    rerender(
      <WordDisplay
        target="break the ice"
        typed=""
        hasError={false}
        shakeKey={0}
        dictationEnabled={true}
        dictationHintLevel="first-letter"
        peeking={false}
      />,
    );
    const text = screen.getByLabelText('typing-word-stage').textContent ?? '';
    expect(text).toContain('b');
    expect(text).toContain('t');
    expect(text).toContain('i');
    expect(text).not.toContain('r');

    // Independent firstLetterHint switch works even in audio-only dictation mode
    rerender(
      <WordDisplay
        target="break the ice"
        typed=""
        hasError={false}
        shakeKey={0}
        dictationEnabled={true}
        dictationHintLevel="audio-only"
        firstLetterHint={true}
        peeking={false}
      />,
    );
    const audioFirstLetterText = screen.getByLabelText('typing-word-stage').textContent ?? '';
    expect(audioFirstLetterText).toContain('b');
    expect(audioFirstLetterText).toContain('t');
    expect(audioFirstLetterText).toContain('i');
    expect(audioFirstLetterText).not.toContain('r');

    // Completed state reveals full word cleanly during 1.5s pause
    rerender(
      <WordDisplay
        target="study"
        typed="study"
        hasError={false}
        shakeKey={0}
        dictationEnabled={true}
        dictationHintLevel="hidden"
        isCompleted={true}
        peeking={false}
      />,
    );
    expect(screen.getByLabelText('typing-word-stage').textContent).toBe('study');
  });

  it('applies shake class on error', () => {
    render(
      <WordDisplay
        target="study"
        typed=""
        hasError={true}
        shakeKey={1}
        dictationEnabled={false}
        dictationHintLevel="hidden"
        peeking={false}
      />,
    );
    expect(screen.getByLabelText('typing-word-stage').className).toContain('animate-shake');
  });
});

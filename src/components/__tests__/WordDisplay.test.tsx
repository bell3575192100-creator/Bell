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

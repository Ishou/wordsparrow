import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { JoinCodeField } from '@/ui/v2/multiplayer/JoinCodeField';

function renderField(value = '') {
  const onChange = vi.fn();
  const onProblem = vi.fn();
  render(
    <JoinCodeField
      value={value}
      onChange={onChange}
      onProblem={onProblem}
      hintId="join-hint"
      inputRef={() => {}}
    />,
  );
  return { onChange, onProblem, input: screen.getByLabelText('Code de la partie') };
}

describe('JoinCodeField', () => {
  it('extracts the code from a pasted share link', () => {
    const { onChange, onProblem, input } = renderField();
    fireEvent.paste(input, {
      clipboardData: { getData: () => 'https://wordsparrow.io/join/A2B3C4' },
    });
    expect(onChange).toHaveBeenCalledWith('A2B3C4');
    expect(onProblem).not.toHaveBeenCalled();
  });

  it('reports a "pasted" problem when the pasted text holds no valid code', () => {
    const { onChange, onProblem, input } = renderField();
    fireEvent.paste(input, {
      clipboardData: { getData: () => 'Bonjour tout le monde' },
    });
    expect(onProblem).toHaveBeenCalledWith('pasted');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('reports a "character" problem when a disallowed character is typed', () => {
    const { onChange, onProblem, input } = renderField();
    // 'O' is outside the Crockford alphabet (ambiguous with '0') and is
    // dropped by normaliseLobbyCode, so the typed length shrinks.
    fireEvent.input(input, { target: { value: 'O' } });
    expect(onChange).toHaveBeenCalledWith('');
    expect(onProblem).toHaveBeenCalledWith('character');
  });

  it('does not report a "character" problem for an allowed character', () => {
    const { onChange, onProblem, input } = renderField();
    fireEvent.input(input, { target: { value: 'A' } });
    expect(onChange).toHaveBeenCalledWith('A');
    expect(onProblem).not.toHaveBeenCalled();
  });

  it('reports an "incomplete" problem on Enter while the code is short', () => {
    const { onProblem, input } = renderField('A2B');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onProblem).toHaveBeenCalledWith('incomplete');
  });

  it('does not report "incomplete" on Enter once the code is full length', () => {
    const { onProblem, input } = renderField('A2B3C4');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onProblem).not.toHaveBeenCalled();
  });

  it('treats plain input containing a slash as a pasted link (Android fallback)', () => {
    const { onChange, onProblem, input } = renderField();
    fireEvent.input(input, { target: { value: 'wordsparrow.io/join/A2B3C4' } });
    expect(onChange).toHaveBeenCalledWith('A2B3C4');
    expect(onProblem).not.toHaveBeenCalled();
  });

  it('reports "pasted" for Android plain-input-as-link fallback with no valid code', () => {
    const { onChange, onProblem, input } = renderField();
    fireEvent.input(input, { target: { value: 'not/a/code' } });
    expect(onProblem).toHaveBeenCalledWith('pasted');
    expect(onChange).not.toHaveBeenCalled();
  });
});

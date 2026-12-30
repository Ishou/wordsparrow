import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Cell, Puzzle } from '@/domain';
import { GridBoard, click, inputAt } from './fixtures/gridBoard';

// Outbound presence path: clicking a letter cell or auto-advancing
// after a keystroke fires `onFocusChange(position, direction)`
// per the hook's focus / direction transitions. The 200 ms debounce
// lives in `WebSocketGameClient` (`tests/websocket-game-client.test.ts`),
// so this file pins only the hook's surface contract — every transition
// invokes the callback.

const L = (row: number, col: number): Cell =>
  ({ kind: 'letter', position: { row, col }, entry: '' });

const TEST_PUZZLE: Puzzle = {
  id: 'test', title: 'test', language: 'fr', width: 5, height: 4, hintsAllowed: 3, hintsRemaining: 3,
  cells: [
    { kind: 'definition', position: { row: 0, col: 0 }, clues: [{ text: 'a', arrow: 'right' }] },
    L(0, 1), L(0, 2), L(0, 3), L(0, 4),
    { kind: 'definition', position: { row: 1, col: 0 }, clues: [{ text: 'c', arrow: 'right' }] },
    L(1, 1), L(1, 2), L(1, 3), L(1, 4),
  ],
};


describe('Grid — onFocusChange', () => {
  it('fires after the user clicks a letter cell with the new (position, direction)', () => {
    const onFocusChange = vi.fn();
    const { container } = render(
      <GridBoard puzzle={TEST_PUZZLE} onFocusChange={onFocusChange} />,
    );
    onFocusChange.mockClear(); // initial mount fires (null, null)
    click(inputAt(container, 1, 2)!);
    // Last call should reflect the focused cell with `across` direction.
    const calls = onFocusChange.mock.calls;
    const last = calls[calls.length - 1];
    expect(last[0]).toEqual({ row: 1, col: 2 });
    expect(last[1]).toBe('across');
  });

  it('fires again when typing auto-advances along the word', () => {
    const onFocusChange = vi.fn();
    const { container } = render(
      <GridBoard puzzle={TEST_PUZZLE} onFocusChange={onFocusChange} />,
    );
    const start = inputAt(container, 1, 1)!;
    click(start);
    onFocusChange.mockClear();
    fireEvent.keyDown(start, { key: 'a' });
    // The keystroke advanced focus to (1,2) — at least one new
    // (position, direction) tuple should have been emitted with col 2.
    const positions = onFocusChange.mock.calls.map((c) => c[0]);
    expect(positions.some((p) => p && p.row === 1 && p.col === 2)).toBe(true);
  });

  it('does NOT emit (null, null) when focus leaves the grid — presence is sticky', () => {
    // Focus is sticky now (PR #255): tapping outside the grid keeps
    // `focused` set so the local highlight, current-clue panel, and
    // peer-visible cursor all persist. Peers see the local cursor
    // disappear only on disconnect — not every time the user taps the
    // hint button or the URL bar.
    const onFocusChange = vi.fn();
    const { container } = render(
      <GridBoard puzzle={TEST_PUZZLE} onFocusChange={onFocusChange} />,
    );
    const cell = inputAt(container, 1, 1)!;
    click(cell);
    onFocusChange.mockClear();
    fireEvent.blur(cell);
    expect(onFocusChange).not.toHaveBeenCalled();
  });
});

import { render, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Cell, Puzzle } from '@/domain';
import { useGridNavigation, type GridNavigation } from '@/ui/components/grid/useGridNavigation';
import { GridBoard, click, currentClue, inWord, inputAt, stateAt, typeChar, wrapAt } from './fixtures/gridBoard';

// 5×4 grid laid out so cell (1,2) is the intersection
// of an across clue (def at (1,0)) and a down clue (def at (0,2)).
//
// Layout — D = definition, B = block, X = letter:
//   D→  X   D↓  X   X     across-1: (0,1)
//                          down-1:   (1,2),(2,2),(3,2)
//   D→  X   X   X   X     across-2: (1,1)..(1,4)
//   X   X   X   X   X
//   X   B   X   X   X
const L = (row: number, col: number): Cell =>
  ({ kind: 'letter', position: { row, col }, entry: '' });

const TEST_PUZZLE: Puzzle = {
  id: 'test', title: 'test', language: 'fr', width: 5, height: 4, hintsAllowed: 3, hintsRemaining: 3,
  cells: [
    { kind: 'definition', position: { row: 0, col: 0 }, clues: [{ text: 'across-1', arrow: 'right' }] },
    L(0, 1),
    { kind: 'definition', position: { row: 0, col: 2 }, clues: [{ text: 'down-1', arrow: 'down' }] },
    L(0, 3), L(0, 4),
    { kind: 'definition', position: { row: 1, col: 0 }, clues: [{ text: 'across-2', arrow: 'right' }] },
    L(1, 1), L(1, 2), L(1, 3), L(1, 4),
    L(2, 0), L(2, 1), L(2, 2), L(2, 3), L(2, 4),
    L(3, 0),
    { kind: 'block', position: { row: 3, col: 1 } },
    L(3, 2), L(3, 3), L(3, 4),
  ],
};

// Fixture for smart-focus tests. 5×4 grid laid out so cell (1,3) is the
// middle of an across word (across-B, starting at (1,1)) AND the first
// letter of a down word (down-A). Smart-focus widens the candidate set
// when the prefix of across-B (cells (1,1) and (1,2)) is fully filled.
//
//   D→  X   X   D↓  X      across-A: (0,1),(0,2);  down-A: (1,3),(2,3),(3,3)
//   D→  X   X   X   X      across-B: (1,1),(1,2),(1,3),(1,4)
//   X   X   X   X   X
//   X   X   X   X   X
const SMART_PUZZLE: Puzzle = {
  id: 'smart', title: 'smart', language: 'fr', width: 5, height: 4, hintsAllowed: 3, hintsRemaining: 3,
  cells: [
    { kind: 'definition', position: { row: 0, col: 0 }, clues: [{ text: 'across-A', arrow: 'right' }] },
    L(0, 1), L(0, 2),
    { kind: 'definition', position: { row: 0, col: 3 }, clues: [{ text: 'down-A', arrow: 'down' }] },
    L(0, 4),
    { kind: 'definition', position: { row: 1, col: 0 }, clues: [{ text: 'across-B', arrow: 'right' }] },
    L(1, 1), L(1, 2), L(1, 3), L(1, 4),
    L(2, 0), L(2, 1), L(2, 2), L(2, 3), L(2, 4),
    L(3, 0), L(3, 1), L(3, 2), L(3, 3), L(3, 4),
  ],
};

// Fixture for block-sandwiched cells that have a word in only one axis.
// H-case: solving across-2 on row 1, ArrowRight jumps the block at (1,3)
// onto (1,4), whose only word is down (down-1, def at (0,4)). The active
// direction must flip to the surviving axis so the word highlights.
//
//   B    B    B    B    D↓     down-1: (1,4),(2,4)
//   D→   X    X    B    X      across-2: (1,1),(1,2)
//   B    B    B    B    X
const B = (row: number, col: number): Cell => ({ kind: 'block', position: { row, col } });
const H_SANDWICH_PUZZLE: Puzzle = {
  id: 'h-sandwich', title: 'h', language: 'fr', width: 5, height: 3, hintsAllowed: 3, hintsRemaining: 3,
  cells: [
    B(0, 0), B(0, 1), B(0, 2), B(0, 3),
    { kind: 'definition', position: { row: 0, col: 4 }, clues: [{ text: 'down-1', arrow: 'down' }] },
    { kind: 'definition', position: { row: 1, col: 0 }, clues: [{ text: 'across-2', arrow: 'right' }] },
    L(1, 1), L(1, 2), B(1, 3), L(1, 4),
    B(2, 0), B(2, 1), B(2, 2), B(2, 3), L(2, 4),
  ],
};

// V-case (top/middle/bottom analog): solving down-1 on column 1,
// ArrowDown jumps the block at (3,1) onto (4,1), whose only word is
// across (across-2, def at (4,0)).
//
//   B    D↓   B    B      down-1:   (1,1),(2,1)
//   B    X    B    B
//   B    X    B    B
//   B    B    B    B
//   D→   X    X    X      across-2: (4,1),(4,2),(4,3)
const V_SANDWICH_PUZZLE: Puzzle = {
  id: 'v-sandwich', title: 'v', language: 'fr', width: 4, height: 5, hintsAllowed: 3, hintsRemaining: 3,
  cells: [
    B(0, 0),
    { kind: 'definition', position: { row: 0, col: 1 }, clues: [{ text: 'down-1', arrow: 'down' }] },
    B(0, 2), B(0, 3),
    B(1, 0), L(1, 1), B(1, 2), B(1, 3),
    B(2, 0), L(2, 1), B(2, 2), B(2, 3),
    B(3, 0), B(3, 1), B(3, 2), B(3, 3),
    { kind: 'definition', position: { row: 4, col: 0 }, clues: [{ text: 'across-2', arrow: 'right' }] },
    L(4, 1), L(4, 2), L(4, 3),
  ],
};

describe('Grid keyboard interactions', () => {
  it('keeps the keyboard of the phone closed on every letter, since the game has its own', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const letters = [...container.querySelectorAll('[data-cell-kind="letter"]')];
    expect(letters).toHaveLength(TEST_PUZZLE.cells.filter(({ kind }) => kind === 'letter').length);
    for (const letter of letters) expect(letter).toHaveAttribute('inputmode', 'none');
  });

  it('clicking the wrapper div focuses the inner input', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const wrapper = wrapAt(container, 1, 1)!;
    fireEvent.click(wrapper);
    expect(document.activeElement).toBe(inputAt(container, 1, 1));
  });

  it('clicking a letter cell focuses it and highlights the current word', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const target = inputAt(container, 1, 1)!;
    click(target);
    expect(document.activeElement).toBe(target);
    // Focused cell is excluded from currentWord (its `_focus` style is
    // already the strongest visual).
    expect(inWord(container, 1, 1)).toBe(false);
    expect(inWord(container, 1, 2)).toBe(true);
    expect(inWord(container, 1, 4)).toBe(true);
    expect(currentClue(container)).toBe('across-2');
  });

  it('keeps the focused cell and word highlighted after focus leaves the grid', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const target = inputAt(container, 1, 1)!;
    click(target);
    // Pre-blur sanity: the cells along across-2 are highlighted as in-word.
    expect(inWord(container, 1, 2)).toBe(true);
    expect(currentClue(container)).toBe('across-2');
    // Blur the input — simulates the user tapping outside the grid
    // (hint button, page chrome, soft-keyboard transitions). Focus is
    // sticky by design: the player's "active cell" shouldn't disappear
    // every time they tap a non-grid affordance like the hint button,
    // because the next thing they want is for that affordance to act
    // on the cell they were just on. DOM focus also snaps back so
    // typing remains reachable on mobile (soft keyboard up).
    act(() => target.blur());
    expect(inWord(container, 1, 2)).toBe(true);
    expect(inWord(container, 1, 4)).toBe(true);
    expect(currentClue(container)).toBe('across-2');
    expect(document.activeElement).toBe(target);
  });

  it('does not refocus when focus moves to another grid letter cell', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const first = inputAt(container, 1, 1)!;
    const second = inputAt(container, 1, 2)!;
    click(first);
    // Cell-to-cell focus transition (typing auto-advance, arrow-key
    // navigation, repeat-click on a different cell). The refocus
    // heuristic must skip this case so the new cell gets focus, not
    // the previous one. Calling .focus() on `second` triggers blur on
    // `first` with relatedTarget=`second`, exercising the heuristic.
    act(() => second.focus());
    expect(document.activeElement).toBe(second);
  });

  it('does not refocus when focus moves to a text input outside the grid', () => {
    // External text input simulates a search box / form field somewhere
    // else on the page. The user explicitly wants to type there, so the
    // grid must not fight that.
    const external = document.createElement('input');
    external.type = 'text';
    document.body.appendChild(external);
    try {
      const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
      const target = inputAt(container, 1, 1)!;
      click(target);
      const back = vi.spyOn(target, 'focus');
      act(() => external.focus());
      expect(document.activeElement).toBe(external);
      // jsdom ends on `external` even when the cell takes the focus back.
      expect(back).not.toHaveBeenCalled();
    } finally {
      external.remove();
    }
  });

  it('does not refocus when Tab moves focus to a button outside the grid (WCAG 2.1 SC 2.1.2)', () => {
    // Pressing Tab must be able to reach page controls (hint button, nav
    // buttons, etc.). If handleBlur snapped focus back to the grid cell,
    // keyboard users would be trapped — a WCAG A-level failure.
    const btn = document.createElement('button');
    btn.textContent = 'Hint';
    document.body.appendChild(btn);
    try {
      const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
      const target = inputAt(container, 1, 1)!;
      click(target);
      const back = vi.spyOn(target, 'focus');
      act(() => btn.focus());
      expect(document.activeElement).toBe(btn);
      // jsdom ends on `btn` even when the cell takes the focus back.
      expect(back).not.toHaveBeenCalled();
    } finally {
      btn.remove();
    }
  });

  it('typing a letter writes it and advances along the current direction', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const start = inputAt(container, 1, 1)!;
    click(start);
    typeChar(start, 'l');
    expect(start.value).toBe('L');
    expect(document.activeElement).toBe(inputAt(container, 1, 2));
  });

  it('typing past the end of the current word does not advance or crash', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const last = inputAt(container, 1, 4)!;
    click(last);
    typeChar(last, 'z');
    expect(last.value).toBe('Z');
    expect(document.activeElement).toBe(last);
  });

  it('Backspace on a filled first-cell-of-a-clue clears it without moving focus', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const target = inputAt(container, 1, 2)!;
    click(target);
    typeChar(target, 'x');
    click(target); // typeChar advanced focus; come back.
    expect(target.value).toBe('X');
    fireEvent.keyDown(target, { key: 'Backspace' });
    expect(target.value).toBe('');
    expect(document.activeElement).toBe(target);
  });

  it('Backspace on a filled non-first cell clears it and steps focus back', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const first = inputAt(container, 1, 1)!;
    const second = inputAt(container, 1, 2)!;
    const third = inputAt(container, 1, 3)!;
    click(first);
    typeChar(first, 'a');
    typeChar(second, 'b');
    // Step back onto the filled (1,2) without flipping direction (clicking it would select 'down').
    fireEvent.keyDown(third, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(second);
    fireEvent.keyDown(second, { key: 'Backspace' });
    expect(second.value).toBe('');
    expect(document.activeElement).toBe(first);
  });

  it('Backspace on an empty cell moves focus backward and clears that cell', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const first = inputAt(container, 1, 1)!;
    click(first);
    typeChar(first, 'a');
    const second = inputAt(container, 1, 2)!;
    expect(document.activeElement).toBe(second);
    fireEvent.keyDown(second, { key: 'Backspace' });
    expect(document.activeElement).toBe(first);
    expect(first.value).toBe('');
  });

  it('arrow keys move focus and switch direction when perpendicular', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    // Click (1,1) — first of across-2, sets direction = across. Move via
    // ArrowRight to (1,2) so we land there with direction still 'across'
    // (clicking (1,2) directly would now set direction = 'down' because
    // (1,2) is the first cell of down-1; navigation doesn't apply that
    // starting-clue rule).
    click(inputAt(container, 1, 1)!);
    fireEvent.keyDown(inputAt(container, 1, 1)!, { key: 'ArrowRight' });
    const start = inputAt(container, 1, 2)!;
    expect(document.activeElement).toBe(start);
    // First ArrowDown flips direction; second moves down.
    fireEvent.keyDown(start, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(start);
    fireEvent.keyDown(start, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(inputAt(container, 2, 2));
    // Back to the across/down intersection (1,2) — direction still down —
    // to exercise the reverse flip: ArrowRight flips to across (no move),
    // then a second ArrowRight steps along the now-across direction.
    fireEvent.keyDown(inputAt(container, 2, 2)!, { key: 'ArrowUp' });
    const at12 = inputAt(container, 1, 2)!;
    expect(document.activeElement).toBe(at12);
    fireEvent.keyDown(at12, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(at12);
    fireEvent.keyDown(at12, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(inputAt(container, 1, 3));
  });

  it('ArrowRight onto a block-sandwiched cell focuses its only (down) word', () => {
    const { container } = render(<GridBoard puzzle={H_SANDWICH_PUZZLE} />);
    // Solve across-2 rightward, then jump the block onto the down-only cell.
    click(inputAt(container, 1, 1)!);
    fireEvent.keyDown(inputAt(container, 1, 1)!, { key: 'ArrowRight' });
    fireEvent.keyDown(inputAt(container, 1, 2)!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(inputAt(container, 1, 4));
    // Direction must flip to down so the sole available word highlights.
    expect(inWord(container, 2, 4)).toBe(true);
    expect(currentClue(container)).toBe('down-1');
  });

  it('ArrowDown onto a block-sandwiched cell focuses its only (across) word', () => {
    const { container } = render(<GridBoard puzzle={V_SANDWICH_PUZZLE} />);
    // Solve down-1 downward, then jump the block onto the across-only cell.
    click(inputAt(container, 1, 1)!);
    fireEvent.keyDown(inputAt(container, 1, 1)!, { key: 'ArrowDown' });
    fireEvent.keyDown(inputAt(container, 2, 1)!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(inputAt(container, 4, 1));
    expect(inWord(container, 4, 2)).toBe(true);
    expect(inWord(container, 4, 3)).toBe(true);
    expect(currentClue(container)).toBe('across-2');
  });

  // Two related behaviors at multi-clue cells:
  //   1. First click at the FIRST CELL of a word focuses that word,
  //      regardless of the user's previous direction.
  //   2. Repeat-click on the same cell still toggles direction across
  //      ALL clues that pass through it (NYT-style).
  // Cell (1,2) is first of down-1 AND middle of across-2 — perfect for
  // pinning both behaviors.
  it('clicking the first cell of a word focuses that word, then toggles on repeat', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    // Pre-condition: previous selection on across (across-2 starts at (1,1)).
    click(inputAt(container, 1, 1)!);
    // Now click (1,2) — first letter of down-1. Direction must SWITCH to
    // 'down' even though across-2 (the previously active clue) also
    // passes through (1,2).
    const target = inputAt(container, 1, 2)!;
    click(target);
    // down-1 highlighted: cells (2,2) and (3,2) are in-word. across-2's
    // (1,3)/(1,4) are not.
    expect(inWord(container, 2, 2)).toBe(true);
    expect(inWord(container, 3, 2)).toBe(true);
    expect(inWord(container, 1, 3)).toBe(false);
    expect(inWord(container, 1, 4)).toBe(false);
    expect(currentClue(container)).toBe('down-1');
    // Repeat-click toggles to the other clue passing through (1,2) — across-2.
    act(() => click(target));
    expect(inWord(container, 1, 3)).toBe(true);
    expect(inWord(container, 1, 4)).toBe(true);
    expect(inWord(container, 2, 2)).toBe(false);
    expect(inWord(container, 3, 2)).toBe(false);
    expect(currentClue(container)).toBe('across-2');
  });

  // Pins the regression that prompted the lastClickedRef refactor: even if
  // the input blurs between two same-cell clicks (iOS soft-keyboard
  // re-show, stray pointer events), the second click must still toggle
  // direction. `focused` is sticky now and the test still passes against
  // it, but the click history is the load-bearing signal — `focused` can
  // still drift on platforms that yank DOM focus mid-interaction.
  it('toggles direction on second click even if focus was lost between clicks', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    click(inputAt(container, 1, 1)!);
    const target = inputAt(container, 1, 2)!;
    click(target); // direction = down (down-1 starts here)
    expect(inWord(container, 2, 2)).toBe(true);
    // Simulate the input losing focus (e.g. user briefly tapped the
    // page chrome, soft keyboard hid + reshowed, etc.).
    act(() => target.blur());
    // Second click on the same cell should still toggle direction.
    act(() => click(target));
    expect(inWord(container, 1, 3)).toBe(true);
    expect(inWord(container, 1, 4)).toBe(true);
    expect(inWord(container, 2, 2)).toBe(false);
  });

  // Pins the behavioral gap: keyboard navigation away from a cell and back
  // must clear lastClickedRef so the next click is treated as a first click
  // (starting-clue preference), not a repeat-click toggle.
  // Without the handleFocus reset: isRepeatClick=true and toggle → 'across'. ✗
  it('first click after keyboard navigation away and back focuses starting clue, not toggle', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    click(inputAt(container, 1, 2)!); // direction = down (down-1 starts here)
    // Arrow away to (2,2) then back to (1,2) — focus moves through handleFocus twice,
    // never through handleClick, so lastClickedRef must be cleared.
    fireEvent.keyDown(inputAt(container, 1, 2)!, { key: 'ArrowDown' });
    fireEvent.keyDown(inputAt(container, 2, 2)!, { key: 'ArrowUp' });
    // direction is still 'down'. Without the fix, toggle fires and switches to 'across'.
    click(inputAt(container, 1, 2)!);
    expect(inWord(container, 2, 2)).toBe(true);
    expect(inWord(container, 3, 2)).toBe(true);
    expect(inWord(container, 1, 3)).toBe(false);
  });

  // Android Gboard / Samsung keyboards fire `keydown` with
  // `key === "Unidentified"` for printable characters, so the desktop
  // keydown path doesn't help. The real letter only arrives on the
  // `input` event via `InputEvent.data`. This test simulates that
  // soft-keyboard shape by setting the input value and dispatching a
  // native InputEvent (fireEvent.input doesn't expose `inputType` or
  // `data` on the synthetic event).
  it('Android soft-keyboard input writes uppercase and advances focus', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const start = inputAt(container, 1, 1)!;
    click(start);
    start.value = 'l';
    start.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: 'l', bubbles: true }));
    expect(start.value).toBe('L');
    expect(document.activeElement).toBe(inputAt(container, 1, 2));
  });

  // Mobile soft keyboards can't trigger the desktop keydown path (key ===
  // "Unidentified"). Without `maxLength={1}`, the browser is allowed to insert
  // the new char even when the cell is full, and `handleInput` truncates
  // `target.value` to just the new letter. This pins that contract — keep
  // `maxLength` off the input.
  it('Android soft-keyboard input replaces an already-filled letter cell', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const cell = inputAt(container, 1, 1)!;
    click(cell);
    // Pre-fill: simulate the user having previously typed "A" here.
    cell.value = 'A';
    // Soft keyboard inserts "b" — without our fix the browser would have
    // blocked the insertion, but the fix lets value transiently become "Ab".
    cell.value = 'Ab';
    cell.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: 'b', bubbles: true }));
    expect(cell.value).toBe('B');
    expect(document.activeElement).toBe(inputAt(container, 1, 2));
  });

  it('handleInput blanks the cell when a paste produces multi-char content', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const cell = inputAt(container, 1, 1)!;
    click(cell);
    cell.value = 'bonjour';
    cell.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', data: null, bubbles: true }));
    expect(cell.value).toBe('');
  });

  it('handleInput blanks the cell when insertText data is not a single letter', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const cell = inputAt(container, 1, 1)!;
    click(cell);
    cell.value = '12';
    cell.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: '12', bubbles: true }));
    expect(cell.value).toBe('');
  });

  // Mots fléchés grids store unaccented uppercase letters; the validation
  // wire form (`normalizeAnswerLetter`) drops diacritics. Players on AZERTY
  // keyboards emit accented glyphs (é, à, ç, …), so the cell write path
  // must collapse those to their base ASCII letter at type time. Otherwise
  // the cell renders 'É' while the validator compares against 'E', and the
  // first letter of every accented word stays visually wrong.
  it('keydown typing strips diacritics from the written letter', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const start = inputAt(container, 1, 1)!;
    click(start);
    typeChar(start, 'é');
    expect(start.value).toBe('E');
    expect(document.activeElement).toBe(inputAt(container, 1, 2));
  });

  it('Android soft-keyboard input strips diacritics from the written letter', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const start = inputAt(container, 1, 1)!;
    click(start);
    start.value = 'à';
    start.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: 'à', bubbles: true }));
    expect(start.value).toBe('A');
    expect(document.activeElement).toBe(inputAt(container, 1, 2));
  });

  // Mobile soft keyboards (Gboard / iOS) erase via the `input` event with
  // `inputType === 'deleteContentBackward'`, NOT keydown. The browser clears
  // `target.value` *before* handleInput fires, so a before/after diff on
  // `target.value` doesn't detect the deletion. Without reconciling against
  // the cell-values mirror, the cell empties visually but the clue banner
  // (which reads the mirror via `getEntryAt`) keeps showing the stale glyph.
  it('mobile soft-keyboard erase on a filled cell clears the letter of the clue banner too, not just the DOM input', () => {
    const hold: { nav?: GridNavigation } = {};
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} hold={hold} />);
    const target = inputAt(container, 1, 1)!;
    click(target);
    typeChar(target, 'x');
    click(target); // typeChar advanced focus; come back to (1,1).
    expect(hold.nav!.getEntryAt(1, 1)).toBe('X');
    // The browser empties the input first, then dispatches `input`.
    target.value = '';
    act(() => {
      target.dispatchEvent(new InputEvent('input', { inputType: 'deleteContentBackward', data: null, bubbles: true }));
    });
    expect(document.activeElement).toBe(target);
    expect(hold.nav!.getEntryAt(1, 1)).toBe('');
    expect(stateAt(container, 1, 1)).toBe('active');
  });

  it('two letters of the on-screen keyboard in the same tick land on consecutive cells', () => {
    const hold: { nav?: GridNavigation } = {};
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} hold={hold} />);
    click(inputAt(container, 1, 1)!);
    act(() => {
      hold.nav!.enterLetter('A');
      hold.nav!.enterLetter('B');
    });
    expect([1, 2, 3].map((col) => inputAt(container, 1, col)!.value)).toEqual(['A', 'B', '']);
    act(() => hold.nav!.eraseLetter());
    expect([1, 2, 3].map((col) => inputAt(container, 1, col)!.value)).toEqual(['A', '', '']);
    expect(document.activeElement).toBe(inputAt(container, 1, 2));
  });
});

// Tab / Enter cycle across the puzzle's clues in deterministic order:
// by starting (row, col); two clues sharing a start cell (the
// mots-fléchés stacked-clue idiom) have across before down. For
// TEST_PUZZLE this happens to coincide with grouping-by-direction
// because no two clues share a row — see the spatial-interleaving
// test below for a puzzle that exercises the difference.
// Mobile keyboards' "Next" button maps to Enter, so the same handler
// serves the `enterKeyHint="next"` affordance for soft keyboards. Both keys
// wrap at the ends of the list; Shift reverses the direction of travel.
describe('Grid keyboard interactions — Tab / Enter clue cycling', () => {
  it('Tab from a focused cell moves focus to the first cell of the next word', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    // Click (1,1) — first of across-2. orderedClues index = 1.
    const start = inputAt(container, 1, 1)!;
    click(start);
    fireEvent.keyDown(start, { key: 'Tab' });
    // Next clue in order is down-1, starting at (1,2). Direction must
    // flip to 'down' so the new word's cells highlight.
    expect(document.activeElement).toBe(inputAt(container, 1, 2));
    expect(inWord(container, 2, 2)).toBe(true);
    expect(inWord(container, 3, 2)).toBe(true);
    // across-2's perpendicular cells must NOT remain highlighted.
    expect(inWord(container, 1, 3)).toBe(false);
    expect(inWord(container, 1, 4)).toBe(false);
  });

  it('Tab from the last word wraps to the first word', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    // Click (1,2) — first cell of down-1 (the last clue in orderedClues).
    // Repeat-click logic doesn't apply on the first click; the
    // starting-clue preference picks down-1 → direction='down'.
    const start = inputAt(container, 1, 2)!;
    click(start);
    fireEvent.keyDown(start, { key: 'Tab' });
    // Wraps to across-1, whose only cell is (0,1).
    expect(document.activeElement).toBe(inputAt(container, 0, 1));
  });

  it('Shift+Tab from the first word wraps to the last word', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    // Click (0,1) — across-1. Shift+Tab walks to down-1's start (1,2).
    const start = inputAt(container, 0, 1)!;
    click(start);
    fireEvent.keyDown(start, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(inputAt(container, 1, 2));
    // Direction must be 'down' — verify via the down-1 in-word stripe.
    expect(inWord(container, 2, 2)).toBe(true);
    expect(inWord(container, 3, 2)).toBe(true);
  });

  it('Enter behaves identically to Tab (advances to the next word)', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const start = inputAt(container, 1, 1)!;
    click(start);
    fireEvent.keyDown(start, { key: 'Enter' });
    expect(document.activeElement).toBe(inputAt(container, 1, 2));
  });

  it('Shift+Enter walks backward like Shift+Tab', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    // Click (1,1) [across-2, idx 1]. Shift+Enter steps back to across-1 [idx 0].
    const start = inputAt(container, 1, 1)!;
    click(start);
    fireEvent.keyDown(start, { key: 'Enter', shiftKey: true });
    expect(document.activeElement).toBe(inputAt(container, 0, 1));
  });

  it('Tab when no cell is focused picks the first word\'s first cell', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    // No click — `focused` is still null. Fire Tab on any cell input;
    // the React onKeyDown handler runs regardless of whether the input
    // is the document's activeElement, and the no-focus branch must
    // pick orderedClues[0] = across-1 at (0,1).
    fireEvent.keyDown(inputAt(container, 2, 0)!, { key: 'Tab' });
    expect(document.activeElement).toBe(inputAt(container, 0, 1));
  });

  it('direction flips when Tab moves between an across-word and a down-word', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    // Start at across-1 (idx 0, across). Tab → across-2 (idx 1, still across).
    click(inputAt(container, 0, 1)!);
    fireEvent.keyDown(inputAt(container, 0, 1)!, { key: 'Tab' });
    expect(document.activeElement).toBe(inputAt(container, 1, 1));
    // across-2's stripe should be highlighted (cells (1,2)..(1,4) in word).
    expect(inWord(container, 1, 2)).toBe(true);
    expect(inWord(container, 1, 4)).toBe(true);
    // Tab again → down-1 (idx 2). Direction must flip to 'down'.
    fireEvent.keyDown(inputAt(container, 1, 1)!, { key: 'Tab' });
    expect(document.activeElement).toBe(inputAt(container, 1, 2));
    expect(inWord(container, 2, 2)).toBe(true);
    expect(inWord(container, 3, 2)).toBe(true);
    // The across-2 cells perpendicular to (1,2) must not stay lit.
    expect(inWord(container, 1, 3)).toBe(false);
  });

  it('Tab calls preventDefault so the browser does not move focus out of the grid', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const start = inputAt(container, 1, 1)!;
    click(start);
    // fireEvent.keyDown returns false when any handler called preventDefault.
    const notDefaulted = fireEvent.keyDown(start, { key: 'Tab' });
    expect(notDefaulted).toBe(false);
  });

  // Regression for the by-direction → by-position sort flip. Three-clue
  // puzzle whose old / new orderings actually diverge:
  //   across-A  start (0,1)  cells (0,1)..(0,3)   from a stacked def at (0,0)
  //   down-1    start (1,0)  cells (1,0),(2,0)    same stacked def
  //   across-B  start (2,2)  cells (2,2)..(2,3)   from def at (2,1)
  // Old ordering (group across then down): A → B → down-1.
  // New ordering (row,col then across-before-down at same start):
  //   A (0,1) → down-1 (1,0) → B (2,2).
  it('cycle interleaves across and down by spatial position, not by direction', () => {
    const SPATIAL: Puzzle = {
      id: 'spatial-test', title: 'spatial test', language: 'fr',
      width: 4, height: 3, hintsAllowed: 3, hintsRemaining: 3,
      cells: [
        // Stacked def at (0,0): across at (0,1)..(0,3) and down at (1,0)..(2,0).
        {
          kind: 'definition', position: { row: 0, col: 0 },
          clues: [
            { text: 'A', arrow: 'right' },     // across-A: (0,1)..
            { text: 'D', arrow: 'down' },       // down-1:  (1,0)..
          ],
        },
        { kind: 'letter', position: { row: 0, col: 1 }, entry: '' },
        { kind: 'letter', position: { row: 0, col: 2 }, entry: '' },
        { kind: 'letter', position: { row: 0, col: 3 }, entry: '' },
        { kind: 'letter', position: { row: 1, col: 0 }, entry: '' },
        { kind: 'letter', position: { row: 1, col: 1 }, entry: '' },
        { kind: 'letter', position: { row: 1, col: 2 }, entry: '' },
        { kind: 'letter', position: { row: 1, col: 3 }, entry: '' },
        { kind: 'letter', position: { row: 2, col: 0 }, entry: '' },
        // def at (2,1): across-B at (2,2)..(2,3).
        { kind: 'definition', position: { row: 2, col: 1 }, clues: [{ text: 'B', arrow: 'right' }] },
        { kind: 'letter', position: { row: 2, col: 2 }, entry: '' },
        { kind: 'letter', position: { row: 2, col: 3 }, entry: '' },
      ],
    };
    const { container } = render(<GridBoard puzzle={SPATIAL} />);
    // Click the first cell of across-A → (0,1).
    const startA = inputAt(container, 0, 1)!;
    click(startA);
    // Tab: by-position cycle expects down-1 next, NOT across-B.
    fireEvent.keyDown(startA, { key: 'Tab' });
    expect(document.activeElement).toBe(inputAt(container, 1, 0));
    // Tab again: across-B.
    fireEvent.keyDown(inputAt(container, 1, 0)!, { key: 'Tab' });
    expect(document.activeElement).toBe(inputAt(container, 2, 2));
    // Tab once more: wraps to across-A.
    fireEvent.keyDown(inputAt(container, 2, 2)!, { key: 'Tab' });
    expect(document.activeElement).toBe(inputAt(container, 0, 1));
  });
});

// onCellChange is the multiplayer hook (Wave H · PR #19) that lets a
// parent broadcast cell writes over the WebSocket without coupling the
// hook to any transport. Solo mode passes nothing and observes no
// behavior change — the existing `Grid keyboard interactions` block
// above is the regression net for that. These tests pin the new
// callback's contract: fires with `(row, col, letter|null)` after the
// uncontrolled <input> has been mutated, exactly once per write site.
describe('Grid keyboard interactions — onCellChange callback', () => {
  it('fires (row, col, "L") when desktop letter typing writes a cell', () => {
    const onCellChange = vi.fn();
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} onCellChange={onCellChange} />);
    const start = inputAt(container, 1, 1)!;
    click(start);
    typeChar(start, 'l');
    expect(onCellChange).toHaveBeenCalledTimes(1);
    expect(onCellChange).toHaveBeenCalledWith(1, 1, 'L');
  });

  it('fires (row, col, null) when Backspace clears a filled cell', () => {
    const onCellChange = vi.fn();
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} onCellChange={onCellChange} />);
    const target = inputAt(container, 1, 2)!;
    click(target);
    typeChar(target, 'x');           // (1,2,'X')
    click(target);                   // typeChar advanced focus; come back.
    onCellChange.mockClear();
    fireEvent.keyDown(target, { key: 'Backspace' });
    expect(onCellChange).toHaveBeenCalledTimes(1);
    expect(onCellChange).toHaveBeenCalledWith(1, 2, null);
  });

  it('fires (prevRow, prevCol, null) when Backspace on an empty cell clears the previous cell', () => {
    const onCellChange = vi.fn();
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} onCellChange={onCellChange} />);
    const first = inputAt(container, 1, 1)!;
    click(first);
    typeChar(first, 'a');            // (1,1,'A'), focus advances to (1,2)
    onCellChange.mockClear();
    const second = inputAt(container, 1, 2)!;
    fireEvent.keyDown(second, { key: 'Backspace' });
    expect(onCellChange).toHaveBeenCalledTimes(1);
    expect(onCellChange).toHaveBeenCalledWith(1, 1, null);
  });

  it('fires (row, col, "L") on Android InputEvent insertText', () => {
    const onCellChange = vi.fn();
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} onCellChange={onCellChange} />);
    const start = inputAt(container, 1, 1)!;
    click(start);
    start.value = 'l';
    start.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: 'l', bubbles: true }));
    expect(onCellChange).toHaveBeenCalledWith(1, 1, 'L');
  });

  it('does not fire when typing the same letter that is already in the cell', () => {
    const onCellChange = vi.fn();
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} onCellChange={onCellChange} />);
    const start = inputAt(container, 1, 1)!;
    click(start);
    typeChar(start, 'l');            // (1,1,'L')
    click(start);                    // come back: typeChar advanced focus.
    onCellChange.mockClear();
    typeChar(start, 'l');            // same letter — no change → no callback.
    expect(onCellChange).not.toHaveBeenCalled();
  });

  it('does not fire on Android insertText when typing the same letter already in the cell', () => {
    const onCellChange = vi.fn();
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} onCellChange={onCellChange} />);
    const start = inputAt(container, 1, 1)!;
    click(start);
    start.value = 'l';
    start.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: 'l', bubbles: true }));
    expect(onCellChange).toHaveBeenCalledTimes(1);
    click(start);                    // insertText advanced focus; come back.
    onCellChange.mockClear();
    start.value = 'l';
    start.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: 'l', bubbles: true }));
    expect(onCellChange).not.toHaveBeenCalled();
  });

  it('does not fire when Backspace on an already-empty first cell has nowhere to walk back', () => {
    const onCellChange = vi.fn();
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} onCellChange={onCellChange} />);
    const first = inputAt(container, 1, 1)!;
    click(first);
    fireEvent.keyDown(first, { key: 'Backspace' });
    expect(onCellChange).not.toHaveBeenCalled();
  });

  it('fires onCellFilled on desktop letter typing (the keydown path, not just the Android insertText path)', () => {
    // Reproduces the user-reported "no network at all when I type" in
    // solo: on desktop, typing a letter goes through `handleKeyDown`'s
    // printable-letter branch, which preventDefaults the event and
    // writes the value manually. The `input` event never fires, so
    // `handleInput` (and the `onCellFilled` it carries) was unreachable
    // on every desktop keystroke. The fix must fire `onCellFilled` from
    // the keydown path too — otherwise auto-validation only fires on
    // Android soft-keyboards.
    const onCellFilled = vi.fn();
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} onCellFilled={onCellFilled} />);
    const start = inputAt(container, 1, 1)!;
    click(start);
    typeChar(start, 'l');
    expect(onCellFilled).toHaveBeenCalledTimes(1);
    expect(onCellFilled.mock.calls[0]![0]).toEqual({ row: 1, col: 1 });
  });

  it('fires (row, col, null) when defensive paste-blanking clears the cell', () => {
    const onCellChange = vi.fn();
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} onCellChange={onCellChange} />);
    const cell = inputAt(container, 1, 1)!;
    click(cell);
    cell.value = 'bonjour';
    cell.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', data: null, bubbles: true }));
    expect(cell.value).toBe('');
    expect(onCellChange).toHaveBeenCalledWith(1, 1, null);
  });
});

describe('scheduleVisibleScroll', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

  it('debounces: only the last cell in a rapid focus burst triggers scrollBy', () => {
    const scrollBy = vi.spyOn(window, 'scrollBy');
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const cell1 = inputAt(container, 1, 1)!;
    const cell2 = inputAt(container, 1, 2)!;
    // Two focus events before the 250 ms window elapses — first timer is
    // cancelled, only the second one fires.
    act(() => { cell1.focus(); });
    act(() => { cell2.focus(); });
    act(() => { vi.advanceTimersByTime(300); });
    expect(scrollBy).toHaveBeenCalledTimes(1);
  });

  it('does not call scrollBy after the component unmounts within the debounce window', () => {
    const scrollBy = vi.spyOn(window, 'scrollBy');
    const { container, unmount } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    act(() => { inputAt(container, 1, 1)!.focus(); });
    // Unmount clears the pending timeout via the useEffect cleanup.
    act(() => { unmount(); });
    act(() => { vi.advanceTimersByTime(300); });
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it('does not call scrollBy when the focused cell is already in the visible region', () => {
    const scrollBy = vi.spyOn(window, 'scrollBy');
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const cell = inputAt(container, 1, 1)!;
    // jsdom: window.visualViewport is undefined → vvTop=0, vvHeight=innerHeight.
    // SCROLL_TOP_MARGIN_PX=64, SCROLL_BOTTOM_MARGIN_PX=24.
    // rect(top:100, bottom:200) lies within [64, innerHeight-24] → dy===0.
    vi.spyOn(cell, 'getBoundingClientRect').mockReturnValue(
      { top: 100, bottom: 200, left: 0, right: 100, width: 100, height: 100, x: 0, y: 100, toJSON: () => ({}) } as DOMRect,
    );
    act(() => { cell.focus(); });
    act(() => { vi.advanceTimersByTime(300); });
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it('keeps scrolling when the grid is at its rest scale (1) — keyboard avoidance still works', () => {
    // Sanity sibling for the pinch-zoom guard below: at scale 1 (the
    // steady state in solo mode and in multiplayer when the user has
    // not pinched), the keyboard-avoidance scroll fires unchanged.
    const scrollBy = vi.spyOn(window, 'scrollBy');
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const cell = inputAt(container, 3, 4)!;
    vi.spyOn(cell, 'getBoundingClientRect').mockReturnValue({
      top: window.innerHeight + 50,
      bottom: window.innerHeight + 150,
      left: 0, right: 100, width: 100, height: 100,
      x: 0, y: window.innerHeight + 50, toJSON: () => ({}),
    } as DOMRect);
    act(() => { cell.focus(); });
    act(() => { vi.advanceTimersByTime(300); });
    expect(scrollBy).toHaveBeenCalledTimes(1);
  });

  it('does not call scrollBy while the grid is pinch-zoomed (scale > 1)', () => {
    const scrollBy = vi.spyOn(window, 'scrollBy');
    let resolvedScale = 1;
    const Harness = () => {
      const nav = useGridNavigation(TEST_PUZZLE, {
        getZoomScale: () => resolvedScale,
      });
      return (
        <input
          ref={nav.registerCellRef}
          data-row="3"
          data-col="4"
          data-cell-kind="letter"
          onFocus={nav.handleFocus}
        />
      );
    };
    const { container } = render(<Harness />);
    const input = container.querySelector<HTMLInputElement>('input')!;
    // Force a rect that would otherwise trigger scrollBy.
    vi.spyOn(input, 'getBoundingClientRect').mockReturnValue({
      top: window.innerHeight + 50,
      bottom: window.innerHeight + 150,
      left: 0, right: 100, width: 100, height: 100,
      x: 0, y: window.innerHeight + 50, toJSON: () => ({}),
    } as DOMRect);
    resolvedScale = 2; // simulate post-pinch scale
    act(() => { input.focus(); });
    act(() => { vi.advanceTimersByTime(300); });
    expect(scrollBy).not.toHaveBeenCalled();
  });
});

describe('Grid keyboard interactions — space-bar direction toggle', () => {
  it('desktop space keydown at an intersection toggles direction', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    // (1,2) is an intersection; click selects down-1 via the starting-clue preference.
    const target = inputAt(container, 1, 2)!;
    click(target);
    expect(inWord(container, 2, 2)).toBe(true);
    fireEvent.keyDown(target, { key: ' ' });
    // After the toggle, across-2 is the active word — (1,3)/(1,4) light up.
    expect(inWord(container, 1, 3)).toBe(true);
    expect(inWord(container, 1, 4)).toBe(true);
    expect(inWord(container, 2, 2)).toBe(false);
    expect(inWord(container, 3, 2)).toBe(false);
  });

  it('mobile soft-keyboard space input at an intersection toggles direction', () => {
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const target = inputAt(container, 1, 2)!;
    click(target);
    expect(inWord(container, 2, 2)).toBe(true);
    // Mobile: browser stuffs ' ' into target.value; input event carries data === ' '.
    target.value = ' ';
    act(() => {
      target.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: ' ', bubbles: true }));
    });
    // Direction toggled to across; (1,3)/(1,4) now in-word.
    expect(inWord(container, 1, 3)).toBe(true);
    expect(inWord(container, 1, 4)).toBe(true);
    expect(inWord(container, 2, 2)).toBe(false);
    // The space must NOT land in the cell — it's a navigation key, not a letter.
    expect(target.value).toBe('');
    // Focus stays on the same cell — direction toggle never moves the caret.
    expect(document.activeElement).toBe(target);
  });

  it('mobile soft-keyboard space input on a single-clue cell is a no-op', () => {
    // (0,1) is on a single clue — toggling direction would strand the user; handler bails.
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const target = inputAt(container, 0, 1)!;
    click(target);
    target.value = ' ';
    act(() => {
      target.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: ' ', bubbles: true }));
    });
    // Cell stays empty; direction unchanged (still across).
    expect(target.value).toBe('');
    expect(document.activeElement).toBe(target);
  });

  it('mobile soft-keyboard space on a filled cell does not erase the letter', () => {
    // Space-detection runs before the non-letter blanking branch — typed letter survives.
    const { container } = render(<GridBoard puzzle={TEST_PUZZLE} />);
    const target = inputAt(container, 1, 2)!;
    click(target);
    // Type a letter, then come back to the same cell.
    typeChar(target, 'a');
    click(target);
    expect(target.value).toBe('A');
    // Now press space on mobile — typing a space concatenates onto 'A'.
    target.value = 'A ';
    act(() => {
      target.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: ' ', bubbles: true }));
    });
    // The space is rejected; the letter is preserved.
    expect(target.value).toBe('A');
  });
});

describe('Grid keyboard interactions — validated cells preserve focus', () => {
  it('tapping a validated cell does not move focus off the previously focused mutable cell', () => {
    const validated = new Set<string>(['1,3']);
    const { container } = render(
      <GridBoard puzzle={TEST_PUZZLE} validatedPositions={validated} />,
    );
    const editable = inputAt(container, 1, 1)!;
    click(editable);
    expect(document.activeElement).toBe(editable);
    // Sanity: the targeted cell really is readOnly.
    const locked = inputAt(container, 1, 3)!;
    expect(locked.readOnly).toBe(true);
    // Tap the wrapper — touch target on mobile (input has pointerEvents: 'none').
    const lockedWrapper = wrapAt(container, 1, 3)!;
    fireEvent.mouseDown(lockedWrapper);
    fireEvent.click(lockedWrapper);
    // Focus must stay on the mutable cell — soft keyboard stays up.
    expect(document.activeElement).toBe(editable);
  });

  it('tapping a validated cell does not change the active word', () => {
    const validated = new Set<string>(['1,2']);
    const { container } = render(
      <GridBoard puzzle={TEST_PUZZLE} validatedPositions={validated} />,
    );
    // Focus across-2 via (1,1).
    click(inputAt(container, 1, 1)!);
    expect(inWord(container, 1, 4)).toBe(true);
    // Tap the validated cell at (1,2) — would otherwise switch to down-1.
    const lockedWrapper = wrapAt(container, 1, 2)!;
    fireEvent.mouseDown(lockedWrapper);
    fireEvent.click(lockedWrapper);
    // across-2 still active — (1,4) still in-word, (2,2) not.
    expect(inWord(container, 1, 4)).toBe(true);
    expect(inWord(container, 2, 2)).toBe(false);
  });
});

// Smart-focus on first click. When the player has filled the prefix of a
// word that passes through the clicked cell, the click should route them
// into THAT word — even if the cell is the structural start of a
// perpendicular word. Without smart-focus, the existing handleClick
// picks the perpendicular real-start, kicking the player off the streak
// they were on. See docs/superpowers/specs/2026-05-17-grid-smart-focus-design.md.
describe('Grid smart-focus on click', () => {
  it('routes click into the clue with a fully filled prefix', () => {
    // Setup: type 'H' 'E' on across-B so cells (1,1) and (1,2) are
    // filled. Auto-advance leaves focus at (1,3) with direction
    // 'across'. Then click (1,3) — which is also the first letter of
    // down-A. Smart-focus must keep direction 'across' because
    // across-B's prefix is fully filled at (1,3).
    const { container } = render(<GridBoard puzzle={SMART_PUZZLE} />);
    const start = inputAt(container, 1, 1)!;
    click(start);
    typeChar(start, 'h');
    const c12 = inputAt(container, 1, 2)!;
    typeChar(c12, 'e');
    // After two auto-advances, focus is at (1,3). Click it.
    const c13 = inputAt(container, 1, 3)!;
    click(c13);
    // across-B remains current → cells (1,4) along the row are in-word,
    // and down-A's cells (2,3)/(3,3) are NOT in-word.
    expect(inWord(container, 1, 4)).toBe(true);
    expect(inWord(container, 2, 3)).toBe(false);
    expect(inWord(container, 3, 3)).toBe(false);
    expect(currentClue(container)).toBe('across-B');
  });

  it('with unfilled prefix, still routes to the perpendicular real-start (regression guard)', () => {
    // No typing — cells (1,1) and (1,2) have no values. across-B at
    // (1,3) sits at idx 2 with two preceding prefix cells, both
    // unfilled → prefixFilled returns false. down-A is the first cell
    // of its word (idx 0 → vacuously filled) → only down-A is a
    // smart-start candidate → switch direction to down.
    const { container } = render(<GridBoard puzzle={SMART_PUZZLE} />);
    click(inputAt(container, 1, 1)!);  // direction = 'across'
    click(inputAt(container, 1, 3)!);
    expect(inWord(container, 2, 3)).toBe(true);  // down-A
    expect(inWord(container, 3, 3)).toBe(true);
    expect(inWord(container, 1, 4)).toBe(false); // not across-B
    expect(currentClue(container)).toBe('down-A');
  });

  it('partial prefix does not trigger smart-start', () => {
    // Fill only (1,1), leave (1,2) empty. across-B prefix at (1,3) has
    // a gap → smart-start fails. down-A vacuously smart-start → wins.
    const { container } = render(<GridBoard puzzle={SMART_PUZZLE} />);
    const c11 = inputAt(container, 1, 1)!;
    click(c11);
    typeChar(c11, 'h');
    // Auto-advance landed focus on (1,2); click (1,3) directly without
    // typing into (1,2).
    click(inputAt(container, 1, 3)!);
    expect(inWord(container, 2, 3)).toBe(true);  // down-A wins
    expect(inWord(container, 1, 4)).toBe(false);
    expect(currentClue(container)).toBe('down-A');
  });

  it('filled-prefix smart-start outranks a perpendicular real-start, even when current direction matches the real-start', () => {
    // Reported bug: with HE filled on across-B and direction set to
    // 'down' from working elsewhere, clicking (1,3) used to land on
    // down-A because the global current direction (down) matched the
    // vacuous real-start at (1,3). The fix: real-starts are NOT smart-
    // starts — only clues with at least one filled prefix cell are.
    // So across-B's non-vacuous smart-start outranks down-A's real-
    // start regardless of current direction.
    const { container } = render(<GridBoard puzzle={SMART_PUZZLE} />);
    click(inputAt(container, 1, 1)!);
    typeChar(inputAt(container, 1, 1)!, 'h');
    typeChar(inputAt(container, 1, 2)!, 'e');
    // Move direction to 'down' via a down-only cell (cell (2,3) — row
    // 2 has no across clue, so only down-A passes through).
    click(inputAt(container, 2, 3)!);
    expect(inWord(container, 1, 3)).toBe(true);  // sanity: down-A active
    // Now click (1,3). across-B has filled prefix (smart-start);
    // down-A has only a real-start (vacuous, no longer a smart-start).
    // across-B wins — current direction is overridden.
    click(inputAt(container, 1, 3)!);
    expect(inWord(container, 1, 4)).toBe(true);  // across-B
    expect(inWord(container, 2, 3)).toBe(false); // not down-A
    expect(inWord(container, 3, 3)).toBe(false);
    expect(currentClue(container)).toBe('across-B');
  });
});

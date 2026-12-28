import { act, render } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import type { Cell, Puzzle } from '@/domain';
import { AnnouncerProvider } from '@/ui/components/a11y/Announcer';
import { useGridNavigation } from '@/ui/components/grid/useGridNavigation';
import { posKey } from '@/ui/components/grid/playLayout';
import { useAdvanceOnValidation } from '@/ui/components/grid/useAdvanceOnValidation';

const L = (row: number, col: number): Cell => ({ kind: 'letter', position: { row, col }, entry: '' });

// Three stacked across words: A = (0,1)(0,2), B = (1,1)(1,2), C = (2,1)(2,2).
const PUZZLE: Puzzle = {
  id: 'test',
  title: 'test',
  language: 'fr',
  width: 3,
  height: 3,
  hintsAllowed: 0,
  hintsRemaining: 0,
  cells: [
    { kind: 'definition', position: { row: 0, col: 0 }, clues: [{ text: 'mot-A', arrow: 'right' }] },
    L(0, 1),
    L(0, 2),
    { kind: 'definition', position: { row: 1, col: 0 }, clues: [{ text: 'mot-B', arrow: 'right' }] },
    L(1, 1),
    L(1, 2),
    { kind: 'definition', position: { row: 2, col: 0 }, clues: [{ text: 'mot-C', arrow: 'right' }] },
    L(2, 1),
    L(2, 2),
  ],
};

const WORD_A = [posKey(0, 1), posKey(0, 2)];
const WORD_B = [posKey(1, 1), posKey(1, 2)];

interface Handles {
  readonly validate: (keys: string[]) => void;
  readonly runBeat: () => void;
  readonly markJump: (dir: 1 | -1) => void;
}

// Real nav + DOM inputs; validatedPositions driven imperatively; board beat simulated via onBeatComplete.
function Harness({ completed = false, ownLocks, onReady }: { completed?: boolean; ownLocks?: ReadonlySet<string>; onReady: (h: Handles) => void }) {
  const [validated, setValidated] = useState<ReadonlySet<string>>(() => new Set());
  const nav = useGridNavigation(PUZZLE, {
    isCellValidated: (row, col) => validated.has(posKey(row, col)),
  });
  const advance = useAdvanceOnValidation({
    puzzle: PUZZLE,
    nav,
    validatedPositions: validated,
    currentClue: nav.currentClue,
    completed,
    ownLocks,
  });
  onReady({
    validate: (keys) => act(() => setValidated((prev) => new Set([...prev, ...keys]))),
    runBeat: () => act(() => advance.onBeatComplete()),
    markJump: advance.markJump,
  });
  const letters = PUZZLE.cells.filter((c) => c.kind === 'letter');
  return (
    <div>
      {letters.map((c) => (
        <input
          key={posKey(c.position.row, c.position.col)}
          ref={nav.registerCellRef}
          data-cell-kind="letter"
          data-row={c.position.row}
          data-col={c.position.col}
          readOnly={validated.has(posKey(c.position.row, c.position.col))}
          onFocus={nav.handleFocus}
          onKeyDown={nav.handleKeyDown}
          onInput={nav.handleInput}
        />
      ))}
    </div>
  );
}

const inputAt = (root: HTMLElement, row: number, col: number) =>
  root.querySelector<HTMLInputElement>(`[data-cell-kind="letter"][data-row="${row}"][data-col="${col}"]`);

function renderHarness(completed = false, ownLocks?: ReadonlySet<string>) {
  let handles!: Handles;
  const { container } = render(
    <AnnouncerProvider>
      <Harness completed={completed} ownLocks={ownLocks} onReady={(h) => { handles = h; }} />
    </AnnouncerProvider>,
  );
  return { container, ...handles };
}

describe('useAdvanceOnValidation', () => {
  it('advances to the next clue as soon as the focused word validates, without waiting for the solve beat', () => {
    const { container, validate, runBeat } = renderHarness();
    act(() => inputAt(container, 0, 2)!.focus());

    validate(WORD_A);
    expect(document.activeElement).toBe(inputAt(container, 1, 1));

    runBeat();
    expect(document.activeElement).toBe(inputAt(container, 1, 1));
  });

  it('advances backwards after Shift+Tab', () => {
    const { container, validate, markJump } = renderHarness();
    markJump(-1);
    act(() => inputAt(container, 2, 1)!.focus());
    act(() => inputAt(container, 2, 2)!.focus());

    validate([posKey(2, 1), posKey(2, 2)]);
    expect(document.activeElement).toBe(inputAt(container, 1, 1));
  });

  it('goes past the next word when it validates at the same time', () => {
    const { container, validate } = renderHarness();
    act(() => inputAt(container, 0, 2)!.focus());

    validate([...WORD_A, ...WORD_B]);
    expect(document.activeElement).toBe(inputAt(container, 2, 1));
  });

  it('leaves the player where they went when the validation comes late', () => {
    const { container, validate, runBeat } = renderHarness();
    act(() => inputAt(container, 0, 2)!.focus());
    act(() => inputAt(container, 2, 2)!.focus());

    validate(WORD_A);
    runBeat();
    expect(document.activeElement).toBe(inputAt(container, 2, 2));
  });

  it('keeps the cursor on a cell that a crossing word locks under it', () => {
    const { container, validate, runBeat } = renderHarness();
    act(() => inputAt(container, 0, 1)!.focus());

    validate([posKey(0, 1)]);
    runBeat();
    expect(document.activeElement).toBe(inputAt(container, 0, 1));
  });

  it("waits for the beat when another player completes the focused word, and forgets it if the player moves", () => {
    const { container, validate, runBeat } = renderHarness(false, new Set());
    act(() => inputAt(container, 0, 2)!.focus());
    validate(WORD_A);
    expect(document.activeElement).toBe(inputAt(container, 0, 2));
    runBeat();
    expect(document.activeElement).toBe(inputAt(container, 1, 1));

    validate(WORD_B);
    act(() => inputAt(container, 2, 2)!.focus());
    runBeat();
    expect(document.activeElement).toBe(inputAt(container, 2, 2));
  });

  it('does NOT advance when only part of the word has validated', () => {
    const { container, validate, runBeat } = renderHarness();
    const lastA = inputAt(container, 0, 2)!;
    act(() => lastA.focus());

    // Only the focused cell validates; the rest of word A is unsolved.
    validate([posKey(0, 2)]);
    runBeat();

    // Partial solve keeps focus put — no jump to word B.
    expect(document.activeElement).toBe(lastA);
  });

  it('does NOT advance when focus lands on an already-validated word (tap-to-report)', () => {
    const { container, validate } = renderHarness();
    // Word A is already fully validated from a prior tick; nothing is focused yet.
    validate(WORD_A);

    // The player taps word A's definition cell → focus lands on its first (locked) cell.
    const firstA = inputAt(container, 0, 1)!;
    act(() => firstA.focus());

    // Focus must STAY on the tapped validated word so its clue can be reported —
    // the firewall must not bounce the cursor to the next unsolved word.
    expect(document.activeElement).toBe(firstA);
  });

  it('stays on the last word when it locks before the game is declared over', () => {
    const { container, validate } = renderHarness();
    validate([...WORD_A, ...WORD_B]);
    act(() => inputAt(container, 2, 1)!.focus());
    act(() => inputAt(container, 2, 2)!.focus());

    validate([posKey(2, 1), posKey(2, 2)]);
    expect(document.activeElement).toBe(inputAt(container, 2, 2));
  });

  it('suppresses advancing once the whole grid is completed', () => {
    const { container, validate, runBeat } = renderHarness(true);
    const lastA = inputAt(container, 0, 2)!;
    act(() => lastA.focus());

    validate(WORD_A);
    runBeat();

    // completed === true: the next-clue advance is suppressed.
    expect(document.activeElement).toBe(lastA);
  });
});

import { fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Cell, DefinitionCell, Puzzle } from '@/domain';
import { PuzzleBoard } from '@/ui/components/grid/PuzzleBoard';
import { useGridNavigation } from '@/ui/components/grid/useGridNavigation';

// The reported grid: C I E _ | G E | port / sacrum | T R I _ , with letters already found (`#`).
const CLUES: Record<string, DefinitionCell['clues']> = {
  a: [{ text: 'Chandelle', arrow: 'right' }],
  b: [{ text: 'Port', arrow: 'right' }, { text: 'Os', arrow: 'down' }],
  c: [{ text: 'Trouvée', arrow: 'right' }],
};
const ROWS = ['a..##b##.', 'a.......c', 'c###.....'];
const puzzle: Puzzle = {
  id: 'stop', title: 't', language: 'fr', width: 9, height: ROWS.length, hintsAllowed: 0, hintsRemaining: 0,
  cells: ROWS.flatMap((line, row) => [...line].map((mark, col): Cell => (CLUES[mark]
    ? { kind: 'definition' as const, position: { row, col }, clues: CLUES[mark] }
    : { kind: 'letter' as const, position: { row, col }, entry: '' }))),
};
const found = new Set(ROWS.flatMap((line, row) => [...line].flatMap((mark, col) => (mark === '#' ? [`${row},${col}`] : []))));

function Board({ onCellChange }: { readonly onCellChange: () => void }) {
  const nav = useGridNavigation(puzzle, { isCellValidated: (row, col) => found.has(`${row},${col}`), onCellChange });
  return <PuzzleBoard puzzle={puzzle} nav={nav} entryAt={new Map()} validatedPositions={found} />;
}

const cell = (row: number, col: number) => document.querySelector<HTMLInputElement>(`input[data-row="${row}"][data-col="${col}"]`)!;
const at = () => { const { row, col } = (document.activeElement as HTMLElement).dataset; return [Number(row), Number(col)]; };
const press = (...keys: string[]) => keys.forEach((key) => fireEvent.keyDown(document.activeElement!, { key }));
const stopped = () => document.querySelector('[data-in-hand]');
const clue = () => document.querySelector('[data-current]')?.textContent;

const onCellChange = vi.fn();
function open(row: number, col: number) {
  render(<Board onCellChange={onCellChange} />);
  fireEvent.click(cell(row, col));
}

describe('arrow keys and definitions', () => {
  const atFirst = [...found];
  afterEach(() => {
    vi.clearAllMocks();
    found.clear();
    atFirst.forEach((position) => found.add(position));
  });

  it('stop on a definition with a word left, past the letters already found', () => {
    open(0, 2);
    press('ArrowRight');
    expect(stopped()).not.toBeNull();
    expect(clue()).toBe('Port');
  });

  it('then go to the word that leaves the way they point', () => {
    open(0, 2);
    press('ArrowRight', 'ArrowDown');
    expect(at()).toEqual([1, 5]);
    expect(clue()).toBe('Os');
    expect(stopped()).toBeNull();
  });

  it('or straight on, into the word on the right', () => {
    open(0, 2);
    press('ArrowRight', 'ArrowRight');
    expect(at()).toEqual([0, 8]);
    expect(stopped()).toBeNull();
  });

  it('go straight into the word when it is the only one left and leaves their way', () => {
    found.add('1,5').add('2,5');
    open(0, 2);
    press('ArrowRight');
    expect(at()).toEqual([0, 8]);
    expect(clue()).toBe('Port');
    expect(stopped()).toBeNull();
  });

  it('enter a word at its first letter still open, written or not', () => {
    found.clear();
    atFirst.filter((position) => !position.startsWith('0,')).concat('1,5', '2,5').forEach((position) => found.add(position));
    open(0, 6);
    press('x');
    fireEvent.click(cell(0, 4));
    press('ArrowRight');
    expect(at()).toEqual([0, 6]);
    expect(clue()).toBe('Port');
  });

  it('stop when the only word left goes another way', () => {
    found.add('0,8');
    open(0, 2);
    press('ArrowRight');
    expect(clue()).toBe('Os');
    expect(stopped()).not.toBeNull();
  });

  it('go back where they came from', () => {
    open(0, 2);
    press('ArrowRight', 'ArrowLeft');
    expect(at()).toEqual([0, 2]);
    expect(stopped()).toBeNull();
  });

  it('write in the word on show', () => {
    open(0, 2);
    press('ArrowRight', 'x');
    expect(onCellChange).toHaveBeenCalledWith(0, 8, 'X');
    expect(stopped()).toBeNull();
  });

  it('pass a definition whose words are all found, and the one of the word in hand', () => {
    open(1, 7);
    press('ArrowRight');
    expect(stopped()).toBeNull();
    fireEvent.click(cell(1, 1));
    press('ArrowLeft');
    expect(stopped()).toBeNull();
  });
});

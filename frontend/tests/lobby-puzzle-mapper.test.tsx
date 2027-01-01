import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { GamePuzzle } from '@/domain/game';
import { gamePuzzleToPuzzle } from '@/ui/components/lobby/lobbyEvents';
import { PuzzleBoard } from '@/ui/components/grid/PuzzleBoard';
import { useGridNavigation } from '@/ui/components/grid/useGridNavigation';

// BELLE-MERE across, from a corner that also holds a plain word going down.
const shared = (separators?: readonly number[]): GamePuzzle => ({
  id: 'shared', title: 't', language: 'fr', width: 10, height: 3, hintsAllowed: 0, clues: [], createdAt: '2026-05-02T15:30:00Z',
  cells: [
    {
      kind: 'definition', position: { row: 0, column: 0 },
      clues: [{ id: 'c1', text: 'Reine du tiramisu', arrow: 'right', separators }, { id: 'c2', text: 'Note', arrow: 'down', separators: [] }],
    },
    ...Array.from({ length: 9 }, (_, i) => ({ kind: 'letter' as const, position: { row: 0, column: i + 1 }, letter: null })),
    ...[1, 2].map((row) => ({ kind: 'letter' as const, position: { row, column: 0 }, letter: null })),
  ],
});

const hyphensOf = (puzzle: GamePuzzle) =>
  gamePuzzleToPuzzle(puzzle).cells.flatMap((cell) => (cell.kind === 'definition' ? cell.clues.map((clue) => clue.separators) : []));

function Board({ puzzle }: { readonly puzzle: GamePuzzle }) {
  const solo = gamePuzzleToPuzzle(puzzle);
  return <PuzzleBoard puzzle={solo} nav={useGridNavigation(solo)} entryAt={new Map()} validatedPositions={new Set()} />;
}

describe('the hyphens of a compound word in a shared game', () => {
  it('stay with the clue they belong to', () => {
    expect(hyphensOf(shared([5]))).toEqual([[5], []]);
    const [corner, ...rest] = shared([5]).cells;
    if (corner?.kind !== 'definition') throw new Error('the first cell is the corner');
    const [across, down] = corner.clues;
    expect(hyphensOf({ ...shared(), cells: [{ ...corner, clues: [down!, across] }, ...rest] })).toEqual([[], [5]]);
  });

  it('are none when the server does not send them', () => {
    expect(hyphensOf(shared())).toEqual([[], []]);
  });

  it('are drawn on the grid', () => {
    const { unmount } = render(<Board puzzle={shared([5])} />);
    expect(screen.getAllByTestId('sep-mark')).toHaveLength(1);
    unmount();
    render(<Board puzzle={shared()} />);
    expect(screen.queryByTestId('sep-mark')).toBeNull();
  });
});

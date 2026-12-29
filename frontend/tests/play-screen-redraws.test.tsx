import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PuzzleRepository, PuzzleSolver } from '@/application';
import type { Puzzle } from '@/domain';
import { AuthProvider } from '@/ui/components/auth';
import { PlayScreen } from '@/ui/play/PlayScreen';
import { createInMemorySoloEntriesStore } from './fixtures/inMemorySoloEntriesStore';

const drawn = vi.hoisted(() => ({ letters: [] as string[], clues: [] as string[] }));
// The real cells, which also say when they are drawn.
vi.mock('@/design-system', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/design-system')>();
  return {
    ...real,
    Cell: (props: Parameters<typeof real.Cell>[0]) => {
      drawn.letters.push(props.state);
      return real.Cell(props);
    },
    DefCell: (props: Parameters<typeof real.DefCell>[0]) => {
      drawn.clues.push(props.clues.join());
      return real.DefCell(props);
    },
  };
});

const ROWS = 6;
const puzzle: Puzzle = {
  id: 'grid-1', title: 't', language: 'fr', width: 4, height: ROWS, hintsAllowed: 3, hintsRemaining: 3,
  cells: Array.from({ length: ROWS }, (_, row) => [
    { kind: 'definition' as const, position: { row, col: 0 }, clues: [{ text: `Mot ${row}`, arrow: 'right' as const }] as const },
    ...[1, 2, 3].map((col) => ({ kind: 'letter' as const, position: { row, col }, entry: '' })),
  ]).flat(),
};
const cell = (row: number, col: number) => document.querySelector<HTMLInputElement>(`input[data-row="${row}"][data-col="${col}"]`)!;
const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
const forget = () => { drawn.letters.length = 0; drawn.clues.length = 0; };

describe('PlayScreen — what it redraws', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const rootRoute = createRootRoute({
      component: () => (
        <AuthProvider authClient={{ whoami: async () => null } as never} getPseudonym={() => 'Lapin 1'}>
          <PlayScreen
            puzzle={puzzle}
            puzzleRepository={{} as PuzzleRepository}
            puzzleSolver={{ validate: async () => ({ solved: false }) } as unknown as PuzzleSolver}
            soloEntriesStore={createInMemorySoloEntriesStore()}
          />
        </AuthProvider>
      ),
    });
    render(<RouterProvider router={createRouter({ routeTree: rootRoute, history: createMemoryHistory() })} />);
    await waitFor(() => expect(cell(0, 1)).not.toBeNull());
    act(() => cell(0, 1).focus());
    forget();
  });
  afterEach(() => vi.useRealTimers());

  it('draws only the cells a letter changes: the one written and the next', () => {
    press('A');
    expect(cell(0, 1)).toHaveValue('A');
    expect(cell(0, 2)).toHaveFocus();
    expect(new Set(drawn.letters)).toEqual(new Set(['activeWord', 'active']));
    expect(drawn.letters.length).toBeLessThanOrEqual(4);
    expect(drawn.clues).toEqual([]);
  });

  it('draws only the two words and their clues when the player goes to another', () => {
    press('Tab');
    expect(cell(1, 1)).toHaveFocus();
    expect(new Set(drawn.clues)).toEqual(new Set(['Mot 0', 'Mot 1']));
    expect(drawn.letters.length).toBeLessThanOrEqual(12);
  });

  it('draws no cell when the clock ticks', () => {
    const label = screen.getAllByRole('timer')[0]!;
    const before = label.textContent;
    act(() => vi.advanceTimersByTime(2000));
    expect(label.textContent).not.toBe(before);
    expect(drawn).toEqual({ letters: [], clues: [] });
  });
});

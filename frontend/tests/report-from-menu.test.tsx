import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { expect, it, vi } from 'vitest';
import type { PuzzleRepository, PuzzleSolver } from '@/application';
import type { SurveyClient } from '@/application/survey';
import type { Puzzle } from '@/domain';
import { AuthProvider } from '@/ui/components/auth';
import { ToastProvider } from '@/ui/components/primitives';
import { PlayScreen } from '@/ui/play/PlayScreen';
import { createInMemorySoloEntriesStore } from './fixtures/inMemorySoloEntriesStore';

const puzzle: Puzzle = {
  id: 'grid-1', title: 't', language: 'fr', width: 3, height: 1, hintsAllowed: 0, hintsRemaining: 0,
  cells: [
    { kind: 'definition', position: { row: 0, col: 0 }, clues: [{ text: 'Félin domestique', arrow: 'right' }] },
    { kind: 'letter', position: { row: 0, col: 1 }, entry: '' },
    { kind: 'letter', position: { row: 0, col: 2 }, entry: '' },
  ],
};

it('reports the clue being played from the game menu', async () => {
  const rootRoute = createRootRoute({
    component: () => (
      <AuthProvider authClient={{ whoami: async () => null } as never} getPseudonym={() => 'Lapin 1'}>
        <ToastProvider>
          <PlayScreen
            puzzle={puzzle}
            puzzleRepository={{ listDailySummaries: async () => ({ items: [], hasMore: false }) } as unknown as PuzzleRepository}
            puzzleSolver={{ validate: async () => ({ solved: false }) } as unknown as PuzzleSolver}
            soloEntriesStore={createInMemorySoloEntriesStore()}
            surveyClient={{ submitSignalement: vi.fn() } as unknown as SurveyClient}
          />
        </ToastProvider>
      </AuthProvider>
    ),
  });
  render(<RouterProvider router={createRouter({ routeTree: rootRoute, history: createMemoryHistory() })} />);
  const cell = await screen.findByRole('textbox', { name: 'Ligne 1, colonne 2' });
  act(() => cell.focus());

  const button = screen.getByRole('button', { name: 'Options de la grille' });
  fireEvent.pointerDown(button);
  fireEvent.click(button);
  const menu = await screen.findByRole('dialog', { name: 'Options de la grille' });
  fireEvent.click(within(menu).getByRole('button', { name: /^Signaler/ }));

  const sheet = await screen.findByRole('dialog', { name: 'Signaler cette définition' });
  expect(sheet).toHaveTextContent('Félin domestique');
  expect(screen.queryByRole('dialog', { name: 'Options de la grille' })).toBeNull();
  await waitFor(() => expect(sheet).toContainElement(document.activeElement as HTMLElement));
  fireEvent.keyDown(sheet, { key: 'Escape' });
  await waitFor(() => expect(cell).toHaveFocus());
});

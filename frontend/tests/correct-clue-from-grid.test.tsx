import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { expect, it, vi } from 'vitest';
import type { PuzzleRepository, PuzzleSolver } from '@/application';
import type { CorrectionClient } from '@/application/correction';
import type { Puzzle } from '@/domain';
import { AuthProvider } from '@/ui/components/auth';
import { ToastProvider } from '@/ui/components/primitives';
import { PlayScreen } from '@/ui/play/PlayScreen';
import { createInMemorySoloEntriesStore } from './fixtures/inMemorySoloEntriesStore';

const puzzle: Puzzle = {
  id: 'grid-1', title: 't', language: 'fr', width: 3, height: 2, hintsAllowed: 0, hintsRemaining: 0,
  cells: [0, 1].flatMap((row) => [
    { kind: 'definition' as const, position: { row, col: 0 }, clues: [{ text: row === 0 ? 'Félin domestiques' : 'Article', arrow: 'right' as const }] as const },
    { kind: 'letter' as const, position: { row, col: 1 }, entry: '' },
    { kind: 'letter' as const, position: { row, col: 2 }, entry: '' },
  ]),
};
const MAINTAINER = ['hint', 'admin:signalements'];

async function open({ capabilities = MAINTAINER, found = false, grid = puzzle }: { capabilities?: string[]; found?: boolean; grid?: Puzzle } = {}) {
  const store = createInMemorySoloEntriesStore();
  store.save(grid.id, 0, 1, 'O');
  if (found) {
    store.save(grid.id, 0, 2, 'R');
    for (const col of [1, 2]) store.lockCell(grid.id, 0, col);
  }
  const client = { previewCorrection: vi.fn().mockResolvedValue({ affectedDailies: 1, affectedSolo: 0 }), submitCorrection: vi.fn().mockResolvedValue({ correctionId: 'c1', backfillStatus: 'pending' }) };
  const authClient = { whoami: async () => ({ userId: 'u1', displayName: 'Mésange', role: 'player', capabilities }) } as never;
  const validate = vi.fn().mockResolvedValue({ solved: false });
  const root = createRootRoute({
    component: () => (
      <AuthProvider authClient={authClient} getPseudonym={() => 'Lapin 1'}>
        <ToastProvider>
          <PlayScreen puzzle={grid} puzzleRepository={{ listDailySummaries: async () => ({ items: [], hasMore: false }) } as unknown as PuzzleRepository} puzzleSolver={{ validate } as unknown as PuzzleSolver} soloEntriesStore={store} correctionClient={client as unknown as CorrectionClient} />
        </ToastProvider>
      </AuthProvider>
    ),
  });
  render(<RouterProvider router={createRouter({ routeTree: root, history: createMemoryHistory() })} />);
  const cell = await screen.findByRole<HTMLInputElement>('textbox', { name: 'Ligne 1, colonne 2' });
  await act(async () => cell.focus());
  return { client, cell, validate };
}
const CLUE = 'Corriger la définition : Félin domestiques';
const field = () => screen.findByRole('textbox', { name: 'Définition' });
const card = () => screen.getByRole('group', { name: 'Définition' });
async function openMenu() {
  const button = screen.getByRole('button', { name: 'Options de la grille' });
  fireEvent.pointerDown(button);
  fireEvent.click(button);
  return within(await screen.findByRole('dialog', { name: 'Options de la grille' }));
}

it('changes the clue on show at once, and keeps the letters and the cursor', async () => {
  const { client, cell, validate } = await open();
  const checks = validate.mock.calls.length;
  fireEvent.click(await screen.findByRole('button', { name: CLUE }));
  fireEvent.change(await field(), { target: { value: 'Félin domestique' } });
  fireEvent.keyDown(await field(), { key: 'Enter' });

  await waitFor(() => expect(within(card()).getByText('Félin domestique')).toBeInTheDocument());
  expect(screen.queryByText('Félin domestiques')).toBeNull();
  await waitFor(() => expect(cell).toHaveFocus());
  expect(cell).toBe(screen.getByRole('textbox', { name: 'Ligne 1, colonne 2' }));
  expect(cell.value).toBe('O');
  expect(validate.mock.calls).toHaveLength(checks);
  expect(client.submitCorrection).toHaveBeenCalledWith({ kind: 'replace', oldClueText: 'Félin domestiques', newClueText: 'Félin domestique', puzzleId: 'grid-1' });
  expect(screen.getByText('Corrigée, en ligne d’ici 10 min')).toBeInTheDocument();
});

it('never shows nor sends a word that is not found yet', async () => {
  const { client } = await open();
  fireEvent.click(await screen.findByRole('button', { name: CLUE }));
  const sheet = within(await screen.findByRole('dialog', { name: 'Corriger la définition' }));
  expect(sheet.getAllByRole('button').map((b) => b.textContent)).toEqual(['Enregistrer']);
  expect(client.previewCorrection.mock.calls).toEqual([['Félin domestiques', { puzzleId: 'grid-1' }]]);
});

it('names the word once it is found', async () => {
  const { client } = await open({ found: true });
  fireEvent.click(await screen.findByRole('button', { name: CLUE }));
  const sheet = within(await screen.findByRole('dialog', { name: 'OR' }));
  expect(sheet.getByRole('button', { name: 'Autres définitions du mot' })).toBeInTheDocument();
  expect(client.previewCorrection).toHaveBeenCalledWith('Félin domestiques', { wordText: 'OR' });
});

it('leaves the other word of the grid that has the same clue', async () => {
  const twin = { ...puzzle, cells: puzzle.cells.map((cell) => (cell.kind === 'definition' ? { ...cell, clues: [{ ...cell.clues[0], text: 'Félin domestiques' }] as const } : cell)) };
  await open({ found: true, grid: twin });
  fireEvent.click(await screen.findByRole('button', { name: CLUE }));
  fireEvent.change(await field(), { target: { value: 'Métal' } });
  fireEvent.keyDown(await field(), { key: 'Enter' });
  await waitFor(() => expect(within(card()).getByText('Métal')).toBeInTheDocument());
  expect(screen.getAllByText('Félin domestiques')).not.toHaveLength(0);
});

it('opens from the menu of the grid too', async () => {
  await open();
  await screen.findByRole('button', { name: CLUE });
  fireEvent.click((await openMenu()).getByRole('button', { name: /^Corriger/ }));
  expect(await field()).toHaveValue('Félin domestiques');
});

it.each([
  ['a player', { capabilities: ['hint'] }],
  ['a grid a player made', { grid: { ...puzzle, authored: { authorName: 'Camille' } } as Puzzle }],
])('offers nothing for %s', async (_, options) => {
  await open(options);
  expect(card()).toHaveTextContent('Félin domestiques');
  expect(screen.queryByRole('button', { name: /^Corriger/ })).toBeNull();
  expect((await openMenu()).queryByRole('button', { name: /^Corriger/ })).toBeNull();
});

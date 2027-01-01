import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { AuthoredPuzzles, PuzzleRepository, PuzzleSolver } from '@/application';
import type { SurveyClient } from '@/application/survey';
import type { Puzzle } from '@/domain';
import { ReportGridSheet } from '@/ui/authored/ReportGridSheet';
import { AuthProvider } from '@/ui/components/auth';
import { ToastProvider } from '@/ui/components/primitives';
import { GridPicture } from '@/ui/page/GridPicture';
import { PlayScreen } from '@/ui/play/PlayScreen';
import { createInMemorySoloEntriesStore } from './fixtures/inMemorySoloEntriesStore';

const puzzle: Puzzle = {
  id: 'grid-1', title: 't', language: 'fr', width: 3, height: 1, hintsAllowed: 0, hintsRemaining: 0, authored: { authorName: 'Yann' },
  cells: [
    { kind: 'definition', position: { row: 0, col: 0 }, clues: [{ text: 'Chien de Léa', arrow: 'right' }] },
    { kind: 'letter', position: { row: 0, col: 1 }, entry: '' },
    { kind: 'letter', position: { row: 0, col: 2 }, entry: '' },
  ],
};

async function show(node: React.ReactNode) {
  const root = createRootRoute({
    component: () => <AuthProvider authClient={{ whoami: async () => null } as never} getPseudonym={() => 'Lapin 1'}><ToastProvider>{node}</ToastProvider></AuthProvider>,
  });
  render(<RouterProvider router={createRouter({ routeTree: root, history: createMemoryHistory() })} />);
}
async function play(onReportGrid?: () => void, grid = puzzle) {
  await show(
    <PlayScreen
      puzzle={grid} onReportGrid={onReportGrid} soloEntriesStore={createInMemorySoloEntriesStore()} surveyClient={{ submitSignalement: vi.fn() } as unknown as SurveyClient}
      puzzleRepository={{ listDailySummaries: async () => ({ items: [], hasMore: false }) } as unknown as PuzzleRepository} puzzleSolver={{ validate: async () => ({ solved: false }) } as unknown as PuzzleSolver}
    />,
  );
  const cell = await screen.findByRole('textbox', { name: 'Ligne 1, colonne 2' });
  act(() => cell.focus());
  const options = screen.getByRole('button', { name: 'Options de la grille' });
  fireEvent.pointerDown(options);
  fireEvent.click(options);
  return within(await screen.findByRole('dialog', { name: 'Options de la grille' }));
}

describe('playing a grid another player made', () => {
  it('offers to report the whole grid', async () => {
    const onReportGrid = vi.fn();
    const menu = await play(onReportGrid);
    fireEvent.click(menu.getByRole('button', { name: /^Signaler.*Toute la grille/ }));
    await waitFor(() => expect(onReportGrid).toHaveBeenCalledOnce());
    expect(screen.queryByRole('dialog', { name: 'Signaler cette définition' })).toBeNull();
  });

  it('never offers to report one of its clues, even with a survey at hand', async () => {
    const menu = await play();
    expect(menu.queryByRole('button', { name: /^Signaler/ })).toBeNull();
  });

  it('is called after its author, whatever their name starts with', async () => {
    await play();
    expect(screen.getByRole('heading', { name: 'Signée Yann', hidden: true })).toBeInTheDocument();
  });
});

describe('the words of the author', () => {
  const wide: Puzzle = {
    ...puzzle, height: 2,
    cells: [
      { kind: 'definition', position: { row: 0, col: 0 }, clues: [{ text: 'Chien de Léa', arrow: 'right', byAuthor: true }, { text: 'Note', arrow: 'down' }] },
      ...puzzle.cells.slice(1),
      { kind: 'letter', position: { row: 1, col: 0 }, entry: '' }, { kind: 'letter', position: { row: 1, col: 1 }, entry: '' }, { kind: 'letter', position: { row: 1, col: 2 }, entry: '' },
    ],
  };

  it('are named in the panel with their clue, once, and the others are not', async () => {
    await play(undefined, wide);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    const panel = screen.getByRole('group', { name: 'Définition', hidden: true });
    expect(panel).toHaveTextContent('Chien de Léa');
    expect(screen.getAllByText('Mot signé Yann')).toHaveLength(1);
    expect(panel).toContainElement(screen.getByText('Mot signé Yann'));
    fireEvent.click(within(panel).getByRole('button', { name: 'Définition suivante', hidden: true }));
    await waitFor(() => expect(panel).toHaveTextContent('Note'));
    expect(screen.queryByText('Mot signé Yann')).toBeNull();
  });

  it('are violet in the grid, on their half of a shared cell only', async () => {
    const [shared, ...letters] = wide.cells;
    if (shared?.kind !== 'definition' || shared.clues.length !== 2) throw new Error('the first cell holds two clues');
    const [theirs, note] = shared.clues;
    await play(undefined, { ...wide, cells: [{ ...shared, clues: [note, theirs] }, ...letters] });
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    const panel = screen.getByRole('group', { name: 'Définition', hidden: true });
    const half = (text: string) => screen.getAllByText(text).filter((node) => !panel.contains(node)).map((node) => node.parentElement!)[0];
    expect(half('Note')).not.toHaveClass('bg-c_ws.authorClue');
    fireEvent.click(within(panel).getByRole('button', { name: 'Définition suivante', hidden: true }));
    await waitFor(() => expect(half('Chien de Léa')).toHaveClass('bg-c_ws.authorClue'));
    expect(half('Note')).not.toHaveClass('bg-c_ws.authorClue');
  });

  it('keep their colour in the picture, on their half of a shared cell only', () => {
    const { container } = render(<GridPicture puzzle={wide} />);
    const halves = [...container.querySelector('[data-defcell]')!.children].map((half) => half.classList.contains('bg-c_ws.authorClue'));
    expect(halves).toEqual([true, false]);
  });

  it('stand out empty for who receives the grid, and written for their author when they are seen whole', () => {
    const seen = (letters?: { row: number; column: number; letter: string }[]) => {
      const { container, unmount } = render(<GridPicture puzzle={puzzle} letters={letters} />);
      const words = [...container.querySelectorAll('[data-cell-state="activeWord"]')].map((face) => face.textContent);
      unmount();
      return words;
    };
    expect(seen()).toEqual(['', '']);
    expect(seen([{ row: 0, column: 1, letter: 'R' }, { row: 0, column: 2, letter: 'E' }])).toEqual(['R', 'E']);
    expect(seen([{ row: 0, column: 1, letter: 'R' }])).toEqual([]);
  });
});

describe('the report of a grid', () => {
  it('sends the reason chosen, and says when it could not', async () => {
    const report = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined);
    const onClose = vi.fn();
    await show(<ReportGridSheet puzzleId="grid-1" authoredPuzzles={{ report } as unknown as AuthoredPuzzles} open onClose={onClose} />);
    const send = await screen.findByRole('button', { name: 'Envoyer' });
    expect(send).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: 'Une insulte' }));
    fireEvent.click(send);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(send);
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(report.mock.calls).toEqual([['grid-1', 'insult'], ['grid-1', 'insult']]);
  });

  it('opens again without the error nor the choice of the last time', async () => {
    const authoredPuzzles = { report: vi.fn().mockRejectedValue(new Error('offline')) } as unknown as AuthoredPuzzles;
    function Page() {
      const [open, setOpen] = useState(true);
      return <><button type="button" onClick={() => setOpen(true)}>Rouvrir</button><ReportGridSheet puzzleId="grid-1" authoredPuzzles={authoredPuzzles} open={open} onClose={() => setOpen(false)} /></>;
    }
    await show(<Page />);
    fireEvent.click(await screen.findByRole('radio', { name: 'Une insulte' }));
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Rouvrir' }));
    expect(await screen.findByRole('radio', { name: 'Une insulte' })).not.toBeChecked();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

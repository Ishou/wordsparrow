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
async function play(onReportGrid?: () => void) {
  await show(
    <PlayScreen
      puzzle={puzzle} onReportGrid={onReportGrid} soloEntriesStore={createInMemorySoloEntriesStore()} surveyClient={{ submitSignalement: vi.fn() } as unknown as SurveyClient}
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

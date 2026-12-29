import { act, fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider } from '@tanstack/react-router';
import { describe, expect, it, vi } from 'vitest';
import type { Puzzle } from '@/domain';
import { AuthProvider } from '@/ui/components/auth';
import { ToastProvider } from '@/ui/components/primitives';
import { createAppRouter } from '@/ui/router';
import type { AppRouterContext } from '@/ui/routes/__root';
import { createInMemorySoloEntriesStore } from './fixtures/inMemorySoloEntriesStore';

const grid = (id: string, authorName: string): Puzzle => ({
  id, title: 't', language: 'fr', width: 3, height: 1, hintsAllowed: 0, hintsRemaining: 0, authored: { authorName },
  cells: [
    { kind: 'definition', position: { row: 0, col: 0 }, clues: [{ text: `Chien de ${authorName}`, arrow: 'right' }] },
    { kind: 'letter', position: { row: 0, col: 1 }, entry: '' },
    { kind: 'letter', position: { row: 0, col: 2 }, entry: '' },
  ],
});

describe('the link to a grid made for a friend', () => {
  it('leaves nothing of a grid on the one opened after it', async () => {
    const grids: Record<string, Puzzle> = { a: grid('a', 'Camille'), b: grid('b', 'Yann') };
    const context = {
      authoredPuzzles: { open: async (id: string) => grids[id]! },
      soloEntriesStore: createInMemorySoloEntriesStore(),
      puzzleRepository: { listDailySummaries: async () => ({ items: [], hasMore: false }) },
      puzzleSolver: { validate: async () => ({ solved: false }) },
    } as unknown as AppRouterContext;
    window.history.replaceState({}, '', '/pour-toi/a');
    const router = createAppRouter({ context, multiplayer: false, emailAuth: false });
    render(<AuthProvider authClient={{ whoami: vi.fn().mockResolvedValue(null) } as never} getPseudonym={() => 'Lapin 1'}><ToastProvider><RouterProvider router={router} /></ToastProvider></AuthProvider>);
    fireEvent.click(await screen.findByRole('button', { name: 'Jouer' }));
    expect(await screen.findByRole('heading', { name: 'Signée Camille' })).toBeInTheDocument();
    await act(() => router.navigate({ to: '/pour-toi/$puzzleId', params: { puzzleId: 'b' } }));
    expect(await screen.findByRole('heading', { name: 'Yann t’a fait une grille' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Signée Camille' })).toBeNull();
  });
});

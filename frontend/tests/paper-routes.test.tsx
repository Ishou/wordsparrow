import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RouterContextProvider, RouterProvider } from '@tanstack/react-router';
import { describe, expect, it, vi } from 'vitest';
import type { PaperGrids } from '@/application';
import { progressOf } from '@/application/solo/SoloEntriesStore';
import { deriveReceived } from '@/ui/home/homeModel';
import { GridLink } from '@/ui/resume/GridLink';
import { gridName } from '@/ui/resume/gridWords';
import { deriveDayInfos } from '@/ui/v2/dailyCalendarModel';
import { localStorageHome } from '@/infrastructure/session/localStorageHome';
import { expectAxeClean } from '@/test/a11y';
import { AuthProvider } from '@/ui/components/auth';
import { ToastProvider } from '@/ui/components/primitives';
import { createAppRouter } from '@/ui/router';
import type { AppRouterContext } from '@/ui/routes/__root';
import { createInMemorySoloEntriesStore } from './fixtures/inMemorySoloEntriesStore';
import { puzzle, solution } from './fixtures/pastDaily';

const known: PaperGrids['open'] = async (number) => (number === 12 ? { puzzle: { ...puzzle, paper: { number } }, solution, dailyId: 'daily-1' } : null);

async function visit(path: string, answer = known, given: Partial<AppRouterContext> = {}) {
  const open = vi.fn(answer);
  const context = { paperGrids: { open }, soloEntriesStore: createInMemorySoloEntriesStore(), puzzleRepository: { listDailySummaries: async () => ({ items: [], hasMore: false }) }, ...given } as unknown as AppRouterContext;
  window.history.replaceState({}, '', path);
  const router = createAppRouter({ context, multiplayer: false, emailAuth: false });
  const { container, unmount } = render(<AuthProvider authClient={{ whoami: vi.fn().mockResolvedValue(null) } as never} getPseudonym={() => 'Lapin 1'}><ToastProvider><RouterProvider router={router} /></ToastProvider></AuthProvider>);
  await waitFor(() => expect(router.state.status).toBe('idle'));
  return { open, router, container, unmount };
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('/papier (ADR-0136)', () => {
  it('asks for the number with the digits of the phone, and opens its grid', async () => {
    const { router, container } = await visit('/papier');
    const field = await screen.findByRole('textbox', { name: 'Numéro de la feuille' });
    expect(field).toHaveAttribute('inputmode', 'numeric');
    expect(field).toHaveAttribute('autocomplete', 'off');
    await expectAxeClean(container);
    fireEvent.change(field, { target: { value: ' n° 012' } });
    expect(field).toHaveValue('12');
    press('Ouvrir la grille');
    expect(await screen.findByRole('heading', { level: 1, name: 'Grille papier n° 12' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/papier/12');
  });

  it('says what is missing, and gives the field back', async () => {
    const { container } = await visit('/papier');
    const field = await screen.findByRole('textbox', { name: 'Numéro de la feuille' });
    press('Ouvrir la grille');
    expect(await screen.findByRole('alert')).toHaveTextContent('Tape d’abord le numéro de ta feuille.');
    expect(field).toHaveFocus();
    await expectAxeClean(container);
    fireEvent.change(field, { target: { value: '1' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('/papier/<number>', () => {
  it('says that no sheet has the number, and offers to correct it or to play today', async () => {
    const { router, container } = await visit('/papier/99');
    expect(await screen.findByRole('heading', { name: 'Numéro inconnu' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Jouer la grille du jour' })).toBeInTheDocument();
    await expectAxeClean(container);
    await act(async () => press('Corriger le numéro'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/papier'));
  });

  it('asks nothing of the site for what is not a number', async () => {
    const { open } = await visit('/papier/..%2Fpuzzles');
    expect(await screen.findByRole('heading', { name: 'Numéro inconnu' })).toBeInTheDocument();
    expect(open).not.toHaveBeenCalled();
  });

  it('tells a failure from an unknown number', async () => {
    let up = false;
    await visit('/papier/12', async (number) => {
      if (!up) throw new Error('offline');
      return known(number);
    });
    up = true;
    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Grille papier n° 12' })).toBeInTheDocument();
  });
});

describe('a paper grid begun, seen from the rest of the site', () => {
  it('is resumed under its own number, and fills in no day of the calendar', async () => {
    const store = createInMemorySoloEntriesStore();
    localStorageHome.clear();
    const { router } = await visit('/papier/12', known, { soloEntriesStore: store, homeMemory: localStorageHome });
    await screen.findByRole('heading', { level: 1, name: 'Grille papier n° 12' });
    store.save(puzzle.id, 0, 1, 'O');
    const progress = (id: string) => progressOf(store, id);

    const [grid] = deriveReceived(localStorageHome.load()!.received!, progress, () => null);
    expect(gridName(grid!)).toBe('Grille papier n° 12');
    const days = deriveDayInfos([{ id: 'daily-1', date: '2026-05-04', gridNumber: 1, difficulty: null, totalLetterCells: 3 }], progress, '2026-05-06', false);
    expect(days.get('2026-05-04')?.status).toBe('new');

    await act(() => router.navigate({ to: '/papier' }));
    render(<RouterContextProvider router={router}><GridLink grid={grid!} className="">Reprendre</GridLink></RouterContextProvider>);
    expect(screen.getByRole('link', { name: 'Reprendre' })).toHaveAttribute('href', '/papier/12');
    localStorageHome.clear();
  });

  it('is no longer offered once its number was withdrawn, but stays after a failure', async () => {
    const received = [{ id: 'link', width: 9, height: 9, total: 40 }, { id: puzzle.id, width: 4, height: 1, total: 3, paper: 12 }];
    localStorageHome.remember({ received });
    const { unmount } = await visit('/papier/12', async () => { throw new Error('HTTP 503'); }, { homeMemory: localStorageHome });
    await screen.findByRole('button', { name: 'Réessayer' });
    expect(localStorageHome.load()!.received).toEqual(received);
    unmount();
    await visit('/papier/12', async () => null, { homeMemory: localStorageHome });
    await screen.findByRole('heading', { name: 'Numéro inconnu' });
    expect(localStorageHome.load()!.received).toEqual([received[0]]);
    localStorageHome.clear();
  });
});

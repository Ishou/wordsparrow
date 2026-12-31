import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider } from '@tanstack/react-router';
import { describe, expect, it, vi } from 'vitest';
import type { PaperGrids } from '@/application';
import { expectAxeClean } from '@/test/a11y';
import { AuthProvider } from '@/ui/components/auth';
import { ToastProvider } from '@/ui/components/primitives';
import { createAppRouter } from '@/ui/router';
import type { AppRouterContext } from '@/ui/routes/__root';
import { createInMemorySoloEntriesStore } from './fixtures/inMemorySoloEntriesStore';
import { puzzle, solution } from './fixtures/pastDaily';

const known: PaperGrids['open'] = async (number) => (number === 12 ? { puzzle: { ...puzzle, paper: { number } }, solution, dailyId: 'daily-1' } : null);

async function visit(path: string, answer = known) {
  const open = vi.fn(answer);
  const context = { paperGrids: { open }, soloEntriesStore: createInMemorySoloEntriesStore(), puzzleRepository: { listDailySummaries: async () => ({ items: [], hasMore: false }) } } as unknown as AppRouterContext;
  window.history.replaceState({}, '', path);
  const router = createAppRouter({ context, multiplayer: false, emailAuth: false });
  const { container } = render(<AuthProvider authClient={{ whoami: vi.fn().mockResolvedValue(null) } as never} getPseudonym={() => 'Lapin 1'}><ToastProvider><RouterProvider router={router} /></ToastProvider></AuthProvider>);
  await waitFor(() => expect(router.state.status).toBe('idle'));
  return { open, router, container };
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

import { act, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryHistory, createRootRoute, createRouter } from '@tanstack/react-router';
import { describe, expect, it } from 'vitest';
import type { AuthoredPuzzles, AuthoredPuzzleSummary } from '@/application';
import { localStorageAuthored as drafts } from '@/infrastructure/session/localStorageAuthored';
import { LeftOutSheet } from '@/ui/authored/LeftOutSheet';
import { OfferScreen } from '@/ui/authored/OfferScreen';
import { AuthProvider } from '@/ui/components/auth';
import { PLAYER, summary } from './fixtures/authoredSite';

it('offers to try without the words that found no place', () => {
  const entries = [{ word: 'Léa', clue: 'La fêtée' }, { word: 'Judo', clue: 'Le mercredi' }];
  const sheet = (leftOut: typeof entries) => <LeftOutSheet open leftOut={leftOut} enoughWithout onClose={() => {}} onWithout={() => {}} onAgain={() => {}} />;
  const { rerender } = render(sheet(entries));
  expect(screen.getByRole('dialog', { name: '2 mots n’ont pas trouvé leur place' })).toHaveTextContent('Sans eux, la grille a plus de chances de se faire.');
  expect(screen.getByRole('button', { name: 'Essayer sans ces mots' })).toBeInTheDocument();
  rerender(sheet(entries.slice(1)));
  expect(screen.getByRole('dialog', { name: '1 mot n’a pas trouvé sa place' })).toHaveTextContent('Sans lui, la grille a plus de chances de se faire.');
  expect(screen.getByRole('button', { name: 'Essayer sans ce mot' })).toBeInTheDocument();
});

describe('the page before the offer', () => {
  async function offer(player: object | null, list: AuthoredPuzzles['list'] = async () => []) {
    const component = () => <OfferScreen authoredPuzzles={{ list } as AuthoredPuzzles} authoredDrafts={drafts} />;
    const router = createRouter({ routeTree: createRootRoute({ component }), history: createMemoryHistory() });
    render(<AuthProvider authClient={{ whoami: async () => player } as never} getPseudonym={() => 'Lapin 1'}><RouterProvider router={router} /></AuthProvider>);
    await screen.findByRole('heading', { name: 'Tes mots, ta grille' });
  }

  it('speaks of the kept words to the player who wrote them only', async () => {
    drafts.save('someone else', { entries: summary.entries, open: { word: '', clue: '' } });
    await offer(PLAYER);
    expect(screen.queryByText('Ton mot est gardé ici.')).toBeNull();
    drafts.save(PLAYER.userId, { entries: summary.entries, open: { word: '', clue: '' } });
    await offer(PLAYER);
    expect(await screen.findByText('Ton mot est gardé ici.')).toBeInTheDocument();
  });

  it('keeps the place of the way to the grids already made', async () => {
    let answer: (grids: AuthoredPuzzleSummary[]) => void = () => {};
    await offer(PLAYER, () => new Promise((resolve) => { answer = resolve; }));
    await screen.findByRole('link', { name: /Voir l’abonnement/ });
    expect(document.querySelector('ul[aria-busy="true"]')).not.toBeNull();
    await act(async () => answer([summary]));
    expect(screen.getByRole('link', { name: /Tes grilles.*1 grille/ })).toBeInTheDocument();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });
});

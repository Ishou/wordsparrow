import { render, screen } from '@testing-library/react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { describe, expect, it } from 'vitest';
import { ConfidentialiteScreen } from '@/ui/texts/ConfidentialiteScreen';
import { AuthProvider } from '@/ui/components/auth';
import { signedOutAuthClient } from '@/test/auth';
import { expectAxeClean } from '@/test/a11y';

function renderScreen() {
  const rootRoute = createRootRoute();
  const route = createRoute({
    getParentRoute: () => rootRoute,
    path: '/confidentialite',
    component: () => <ConfidentialiteScreen />,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([route]),
    history: createMemoryHistory({ initialEntries: ['/confidentialite'] }),
  });
  return render(
    <AuthProvider authClient={signedOutAuthClient()} getPseudonym={() => 'Renard 423'}>
      <RouterProvider router={router} />
    </AuthProvider>,
  );
}

describe('ConfidentialiteScreen — signalements RGPD section', () => {
  it('renders the signalements heading as an h2 with what/why/retention/rights', async () => {
    const { container } = renderScreen();

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Signaler une définition' }),
    ).toBeTruthy();
    expect(screen.getByText(/On garde le mot, la définition, la raison et ta note/)).toBeTruthy();
    expect(screen.getByText(/Ta note est effacée dès que le signalement est traité\. Le reste l’est un an plus tard/)).toBeTruthy();

    await expectAxeClean(container);
  });
});

describe('the groups of friends in the privacy page', () => {
  it('says what is kept, who sees it, what the group keeps, until when, and how a guest leaves', async () => {
    renderScreen();
    expect(await screen.findByRole('heading', { level: 2, name: 'Les groupes d’amis' })).toBeTruthy();
    for (const said of [/date de ton arrivée et celle de ta dernière visite/, /Ils ne voient jamais tes lettres/, /jours d’affilée où au moins l’un d’eux en a fini une/, /au plus tard 12 mois après ta dernière visite/, /quitte tes groupes avant de vider les données du site/]) {
      expect(screen.getByText(said)).toBeTruthy();
    }
  });
});

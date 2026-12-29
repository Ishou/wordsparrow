import { render, screen } from '@testing-library/react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { MentionsLegalesScreen } from '@/ui/texts/MentionsLegalesScreen';
import { ConfidentialiteScreen } from '@/ui/texts/ConfidentialiteScreen';
import { AuthProvider } from '@/ui/components/auth';
import { signedOutAuthClient } from '@/test/auth';
import { expectAxeClean } from '@/test/a11y';

function renderInRouter(node: ReactNode, path: string) {
  const rootRoute = createRootRoute();
  const route = createRoute({
    getParentRoute: () => rootRoute,
    path,
    component: () => <>{node}</>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([route]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  return render(
    <AuthProvider authClient={signedOutAuthClient()} getPseudonym={() => 'Renard 423'}>
      <RouterProvider router={router} />
    </AuthProvider>,
  );
}

describe('v2 legal screens', () => {
  it('mentions légales: h1 + sections + back link, a11y clean', async () => {
    const { container } = renderInRouter(<MentionsLegalesScreen />, '/v2/mentions-legales');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Mentions légales' }),
    ).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Éditeur' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Hébergement' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Données personnelles' })).toBeTruthy();
    for (const back of screen.getAllByRole('link', { name: /Retour/ })) {
      expect(back).toHaveAttribute('href', '/');
    }
    expect(container.querySelector('main#main-content')).toBeTruthy();

    await expectAxeClean(container);
  });

  it('confidentialité: concise lede + three sections + CTA, a11y clean', async () => {
    const { container } = renderInRouter(<ConfidentialiteScreen />, '/v2/confidentialite');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Confidentialité' }),
    ).toBeTruthy();
    expect(screen.getByText(/On garde les choses simples/)).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: /Ce que l’on collecte/ })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Ton adresse e-mail' })).toBeTruthy();
    expect(screen.getByText(/Elle sert à retrouver ton compte et à t’envoyer un code/)).toBeTruthy();
    expect(screen.getByText(/par notre prestataire, Brevo/)).toBeTruthy();
    expect(screen.getByText(/transmise à notre prestataire de paiement, Mollie/)).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Cookies' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Tes droits' })).toBeTruthy();
    // Server-side erasure needs an account, so a signed-out visitor sees no erase button.
    expect(screen.queryByRole('button', { name: 'Effacer mes données' })).toBeNull();
    for (const back of screen.getAllByRole('link', { name: /Retour/ })) {
      expect(back).toHaveAttribute('href', '/');
    }
    expect(container.querySelector('main#main-content')).toBeTruthy();

    await expectAxeClean(container);
  });
});

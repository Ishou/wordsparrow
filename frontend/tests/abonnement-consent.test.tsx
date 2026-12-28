import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthClient, WhoAmIResult } from '@/application/auth';
import type { BillingClient } from '@/application/billing';
import { AuthProvider } from '@/ui/components/auth';
import { CGV_VERSION } from '@/ui/v2/cgv';

// AppShell pulls router primitives; stub them so the offer renders without a full router.
const trackEvent = vi.fn();
vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>();
  return {
    ...actual,
    Link: ({ to, children, onClick }: { to: string; children: ReactNode; onClick?: (e: unknown) => void }) => (
      <a href={String(to)} onClick={onClick}>
        {children}
      </a>
    ),
    useNavigate: () => vi.fn(),
    useRouteContext: () => ({
      analytics: { trackEvent },
      authClient: { signInUrl: (provider: string, returnTo: string) => `https://auth.test/${provider}?return_to=${returnTo}` },
    }),
  };
});

const { AbonnementOffer } = await import('@/ui/v2/AbonnementScreen');

const USER_ID = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b';

const ELIGIBLE: WhoAmIResult = {
  userId: USER_ID,
  displayName: 'Lapin 472',
  role: 'maintainer',
  capabilities: ['billing:subscribe'],
};

function fakeAuthClient(): AuthClient {
  return {
    whoami: vi.fn().mockResolvedValue(ELIGIBLE),
    getMe: vi.fn(),
    updateMe: vi.fn(),
    deleteMe: vi.fn(),
    logout: vi.fn(),
    logoutAll: vi.fn(),
    startEmailOtp: vi.fn(),
    verifyEmailOtp: vi.fn(),
    signInUrl: (provider, returnTo) => `https://auth.test/${provider}?return_to=${returnTo}`,
  };
}

function fakeBillingClient(overrides: Partial<BillingClient> = {}): BillingClient {
  return {
    getSubscription: vi.fn().mockResolvedValue({ tier: 'free', status: 'none', periodEnd: null }),
    createCheckoutSession: vi.fn().mockResolvedValue({
      checkoutUrl: 'https://checkout.test/session/abc',
      successUrl: 'https://wordsparrow.io/abonnement/merci',
      cancelUrl: 'https://wordsparrow.io/abonnement',
    }),
    cancelSubscription: vi.fn(),
    reactivateSubscription: vi.fn(),
    listReceipts: vi.fn().mockResolvedValue({ receipts: [], nextCursor: null }),
    ...overrides,
  };
}

function Wrapper({ children }: { children: ReactNode }) {
  return (
    <AuthProvider authClient={fakeAuthClient()} getPseudonym={() => 'Renard 423'}>
      {children}
    </AuthProvider>
  );
}

const cgvBox = () => screen.getByRole('checkbox', { name: /Conditions de vente/ });
const waiverBox = () => screen.getByRole('checkbox', { name: /droit de rétractation/ });
const payButton = () => screen.getByRole('button', { name: 'Confirmer et payer' });
// The order is only reached through S’abonner: the first of the two clicks.
const openOrder = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'S’abonner' }));
  return screen.findByRole('dialog', { name: 'Vérifie ta commande' });
};

const originalLocation = window.location;

beforeEach(() => {
  trackEvent.mockClear();
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
});

afterEach(() => {
  Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
});

describe('AbonnementOffer consent gate (ADR-0094)', () => {
  it('asks a guest to sign in first, by any means, with no consent step', async () => {
    const anon: AuthClient = { ...fakeAuthClient(), whoami: vi.fn().mockResolvedValue(null) };
    render(
      <AuthProvider authClient={anon} getPseudonym={() => 'Renard 423'}>
        <AbonnementOffer client={fakeBillingClient()} />
      </AuthProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Se connecter pour s’abonner/ }));
    await screen.findByRole('dialog', { name: 'Connecte-toi d’abord' });
    expect(screen.getByRole('link', { name: 'Continuer avec Google' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(trackEvent.mock.calls).toEqual([['frontend', 'offer_viewed:v1', 'visitor=guest', undefined]]);
  });

  it('shows the order before payment with price, first charge and renewal terms', async () => {
    render(<AbonnementOffer client={fakeBillingClient()} />, { wrapper: Wrapper });
    fireEvent.click(screen.getByRole('radio', { name: /Annuel/ }));

    const order = await openOrder();
    expect(order).toHaveTextContent('Accès complet');
    expect(order).toHaveTextContent('20 € TTC par an');
    expect(order).toHaveTextContent('Aujourd’hui');
    expect(order).toHaveTextContent('Tacite, chaque année');
    expect(order).toHaveTextContent('se renouvelle tout seul chaque année');
  });

  it('takes no payment until both boxes are checked', async () => {
    render(<AbonnementOffer client={fakeBillingClient()} />, { wrapper: Wrapper });
    await openOrder();

    expect(payButton()).toBeDisabled();
    fireEvent.click(cgvBox());
    expect(payButton()).toBeDisabled();
    fireEvent.click(waiverBox());
    expect(payButton()).toBeEnabled();
    fireEvent.click(cgvBox());
    expect(payButton()).toBeDisabled();
  });

  it('opens the order on the first click, and pays with the consents on the second', async () => {
    const assign = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { href: 'http://localhost/abonnement', origin: 'http://localhost', assign },
    });
    const client = fakeBillingClient();
    render(<AbonnementOffer client={client} />, { wrapper: Wrapper });

    await openOrder();
    fireEvent.click(cgvBox());
    fireEvent.click(waiverBox());
    expect(client.createCheckoutSession).not.toHaveBeenCalled();
    fireEvent.click(payButton());

    await waitFor(() =>
      expect(client.createCheckoutSession).toHaveBeenCalledWith('subscriber', 'monthly', {
        cgvAccepted: true,
        cgvVersion: CGV_VERSION,
        withdrawalWaiver: true,
      }),
    );
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://checkout.test/session/abc'));
    expect(trackEvent.mock.calls).toEqual([
      ['frontend', 'offer_viewed:v1', 'visitor=signed_in', undefined],
      ['frontend', 'checkout_started:v1', 'cadence=monthly', undefined],
    ]);
  });

  it('asks for the consents again after a correction', async () => {
    render(<AbonnementOffer client={fakeBillingClient()} />, { wrapper: Wrapper });
    await openOrder();
    fireEvent.click(cgvBox());
    fireEvent.click(waiverBox());
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await openOrder();
    expect(payButton()).toBeDisabled();
  });
});

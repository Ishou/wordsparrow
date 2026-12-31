import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { AuthClient } from '@/application/auth';
import { SignInBanner } from '@/ui/components/sondage';
import { LinksOnly } from './fixtures/linksOnly';

function stubAuthClient(): AuthClient {
  return {
    whoami: vi.fn().mockResolvedValue(null),
    getMe: vi.fn(),
    updateMe: vi.fn(),
    deleteMe: vi.fn(),
    logout: vi.fn(),
    logoutAll: vi.fn(),
    startEmailOtp: vi.fn(),
    verifyEmailOtp: vi.fn(),
    signInUrl: (provider, returnTo) =>
      `https://auth.test/${provider}?return=${encodeURIComponent(returnTo)}`,
  };
}

describe('SignInBanner', () => {
  it('renders the invitation copy and a CTA pointing at signInUrl', async () => {
    const authClient = stubAuthClient();
    await act(async () => { render(<SignInBanner authClient={authClient} onClick={() => {}} />, { wrapper: LinksOnly }); });
    expect(
      screen.getByText(/Connecte-toi pour proposer tes propres indices/i),
    ).toBeInTheDocument();
    const cta = screen.getByRole('link', { name: /Se connecter/i });
    expect(cta.getAttribute('href')).toMatch(/^https:\/\/auth\.test\/google\?return=/);
  });

  it('fires the onClick callback when the CTA is activated', async () => {
    const authClient = stubAuthClient();
    const onClick = vi.fn();
    await act(async () => { render(<SignInBanner authClient={authClient} onClick={onClick} />, { wrapper: LinksOnly }); });
    const cta = screen.getByRole('link', { name: /Se connecter/i });
    fireEvent.click(cta);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  // ADR-0082 "Transparency": the sign-in surface must disclose email collection.
  it('discloses that signing in stores the player email, and what for', async () => {
    const authClient = stubAuthClient();
    await act(async () => { render(<SignInBanner authClient={authClient} onClick={() => {}} />, { wrapper: LinksOnly }); });
    expect(
      screen.getByText(/Ton adresse e-mail sert à retrouver ton compte, et à gérer ton abonnement/),
    ).toBeInTheDocument();
  });
});

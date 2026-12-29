import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ReactNode } from 'react';
import type { AuthClient, WhoAmIResult } from '@/application/auth';
import { AuthProvider, useAssistGate } from '@/ui/components/auth';

const USER: WhoAmIResult = {
  userId: '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b',
  displayName: 'Lapin 472',
  role: 'player',
  capabilities: ['hint'],
};

const USER_NO_HINT: WhoAmIResult = {
  userId: '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b',
  displayName: 'Lapin 472',
  role: 'player',
  capabilities: [],
};

function makeClient(opts: { whoami: WhoAmIResult | null | Error; latch?: Promise<void> }): AuthClient {
  return {
    async whoami() {
      if (opts.latch) await opts.latch;
      if (opts.whoami instanceof Error) throw opts.whoami;
      return opts.whoami;
    },
    async getMe() { throw new Error('not used'); },
    async updateMe() {},
    async deleteMe() {},
    async logout() {},
    async logoutAll() {},
    async startEmailOtp() { return 'sent' as const; },
    async verifyEmailOtp() { return 'ok' as const; },
    signInUrl(provider, returnTo) {
      return `https://auth.test/v1/auth/${provider}/login?return_to=${encodeURIComponent(returnTo)}`;
    },
  };
}

function withAuth(client: AuthClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <AuthProvider authClient={client} getPseudonym={() => 'Renard 423'}>
        {children}
      </AuthProvider>
    );
  };
}

describe('useAssistGate', () => {
  it('leads a guest to sign in', async () => {
    const { result } = renderHook(
      () => useAssistGate(),
      { wrapper: withAuth(makeClient({ whoami: null })) },
    );
    await waitFor(() =>
      expect(result.current).toEqual({ reason: 'Connecte-toi pour vérifier ta grille.', signIn: true }),
    );
  });

  it('says the page is loading until the session is known', () => {
    const latch = new Promise<void>(() => {});
    const { result } = renderHook(
      () => useAssistGate(),
      { wrapper: withAuth(makeClient({ whoami: null, latch })) },
    );
    expect(result.current).toEqual({ reason: 'Chargement…', signIn: false });
  });

  it('returns null when authed and holding the hint capability', async () => {
    const { result } = renderHook(
      () => useAssistGate(),
      { wrapper: withAuth(makeClient({ whoami: USER })) },
    );
    await waitFor(() => expect(result.current).toBeNull());
  });

  it('does not offer to sign in to someone who already is', async () => {
    const { result } = renderHook(
      () => useAssistGate(),
      { wrapper: withAuth(makeClient({ whoami: USER_NO_HINT })) },
    );
    await waitFor(() =>
      expect(result.current).toEqual({ reason: 'Connecte-toi pour vérifier ta grille.', signIn: false }),
    );
  });

  it('returns null when rendered outside an AuthProvider', () => {
    const { result } = renderHook(() => useAssistGate());
    expect(result.current).toBeNull();
  });
});

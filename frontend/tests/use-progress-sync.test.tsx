import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthClient, WhoAmIResult } from '@/application/auth';
import type { ProgressSyncService } from '@/application/progress';
import { AuthProvider } from '@/ui/components/auth';
import { useProgressSync } from '@/ui/components/auth/useProgressSync';

const USER_ID = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b';

function fakeAuthClient(whoami: WhoAmIResult | null): AuthClient {
  return {
    async whoami() {
      return whoami;
    },
    async getMe() {
      throw new Error('not used');
    },
    async updateMe() {},
    async deleteMe() {},
    async logout() {},
    async logoutAll() {},
    async startEmailOtp() { return 'sent' as const; },
    async verifyEmailOtp() { return 'ok' as const; },
    signInUrl() {
      return 'https://auth.test';
    },
  };
}

function fakeService(): ProgressSyncService & {
  readonly enabledCalls: boolean[];
  readonly reconciledUsers: string[];
  resetCount: number;
  flushCount: number;
} {
  return {
    enabledCalls: [],
    reconciledUsers: [],
    resetCount: 0,
    flushCount: 0,
    setEnabled(next: boolean) {
      this.enabledCalls.push(next);
    },
    async pullAndMergeAll() {},
    async pullAndMergeOne() {},
    async reconcileOnAuth(userId: string) {
      this.reconciledUsers.push(userId);
    },
    resetReconciled() {
      this.resetCount += 1;
    },
    schedulePush() {},
    flushPending() {
      this.flushCount += 1;
    },
    dispose() {},
    subscribe: () => () => {},
    getPuzzleRevision: () => 0,
    getRevision: () => 0,
  };
}

function Harness({ service }: { service: ProgressSyncService }) {
  useProgressSync(service);
  return <span data-testid="ready">ready</span>;
}

describe('useProgressSync', () => {
  beforeEach(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  });
  afterEach(() => vi.restoreAllMocks());

  it('is a no-op when the user is anonymous', async () => {
    const service = fakeService();
    render(
      <AuthProvider authClient={fakeAuthClient(null)} getPseudonym={() => 'Renard 423'}>
        <Harness service={service} />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('ready')).toBeTruthy());
    expect(service.reconciledUsers).toHaveLength(0);
    // The gate is told to stay disabled.
    expect(service.enabledCalls).not.toContain(true);
  });

  it('reconciles the signed-in account once and enables the gate when authed', async () => {
    const service = fakeService();
    render(
      <AuthProvider
        authClient={fakeAuthClient({ userId: USER_ID, displayName: 'Lapin 472' })}
        getPseudonym={() => 'Renard 423'}
      >
        <Harness service={service} />
      </AuthProvider>,
    );
    await waitFor(() => expect(service.reconciledUsers).toEqual([USER_ID]));
    expect(service.enabledCalls).toContain(true);
  });

  it('flushes pending pushes when the page is hidden (pagehide)', async () => {
    const service = fakeService();
    render(
      <AuthProvider authClient={fakeAuthClient({ userId: USER_ID, displayName: 'Lapin 472' })} getPseudonym={() => 'Renard 423'}>
        <Harness service={service} />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('ready')).toBeTruthy());

    window.dispatchEvent(new Event('pagehide'));
    expect(service.flushCount).toBe(1);
  });

  it('flushes when the tab is backgrounded (visibilitychange → hidden) but not when it becomes visible', async () => {
    const service = fakeService();
    render(
      <AuthProvider authClient={fakeAuthClient(null)} getPseudonym={() => 'Renard 423'}>
        <Harness service={service} />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('ready')).toBeTruthy());

    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(service.flushCount).toBe(1);

    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(service.flushCount).toBe(1);
  });

  it('removes the hide listeners on unmount', async () => {
    const service = fakeService();
    const { unmount } = render(
      <AuthProvider authClient={fakeAuthClient(null)} getPseudonym={() => 'Renard 423'}>
        <Harness service={service} />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('ready')).toBeTruthy());
    unmount();

    window.dispatchEvent(new Event('pagehide'));
    expect(service.flushCount).toBe(0);
  });
});

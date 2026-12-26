import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthClient, WhoAmIResult } from '@/application/auth';
import type { ProgressSyncService } from '@/application/progress';
import { AuthProvider } from '@/ui/components/auth';
import { useProgressSync } from '@/ui/components/auth/useProgressSync';
import { fakeProgressSync } from './fixtures/fakeProgressSync';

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
    const service = fakeProgressSync();
    render(
      <AuthProvider authClient={fakeAuthClient(null)} getPseudonym={() => 'Renard 423'}>
        <Harness service={service} />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('ready')).toBeTruthy());
    expect(service.setAccount.mock.calls.every(([userId]) => userId === null)).toBe(true);
    expect(service.sync).not.toHaveBeenCalled();
  });

  it('hands over the signed-in account and syncs once', async () => {
    const service = fakeProgressSync();
    render(
      <AuthProvider
        authClient={fakeAuthClient({ userId: USER_ID, displayName: 'Lapin 472' })}
        getPseudonym={() => 'Renard 423'}
      >
        <Harness service={service} />
      </AuthProvider>,
    );
    await waitFor(() => expect(service.sync).toHaveBeenCalledTimes(1));
    expect(service.setAccount).toHaveBeenLastCalledWith(USER_ID);
  });

  it('flushes pending pushes when the page is hidden (pagehide)', async () => {
    const service = fakeProgressSync();
    render(
      <AuthProvider authClient={fakeAuthClient({ userId: USER_ID, displayName: 'Lapin 472' })} getPseudonym={() => 'Renard 423'}>
        <Harness service={service} />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('ready')).toBeTruthy());

    window.dispatchEvent(new Event('pagehide'));
    expect(service.flushPending).toHaveBeenCalledTimes(1);
  });

  it('flushes when the tab is backgrounded and syncs when it comes back or the network does', async () => {
    const service = fakeProgressSync();
    render(
      <AuthProvider authClient={fakeAuthClient(null)} getPseudonym={() => 'Renard 423'}>
        <Harness service={service} />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('ready')).toBeTruthy());

    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(service.flushPending).toHaveBeenCalledTimes(1);

    expect(service.sync).not.toHaveBeenCalled();

    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(service.flushPending).toHaveBeenCalledTimes(1);
    expect(service.sync).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('online'));
    expect(service.sync).toHaveBeenCalledTimes(2);
  });

  it('removes the hide listeners on unmount', async () => {
    const service = fakeProgressSync();
    const { unmount } = render(
      <AuthProvider authClient={fakeAuthClient(null)} getPseudonym={() => 'Renard 423'}>
        <Harness service={service} />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('ready')).toBeTruthy());
    unmount();

    window.dispatchEvent(new Event('pagehide'));
    expect(service.flushPending).toHaveBeenCalledTimes(0);
  });
});

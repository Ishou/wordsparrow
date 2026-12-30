import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthClient } from '@/application/auth';
import type { AuthState } from '@/ui/components/auth';

const USER_ID = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b';
const DISPLAY_NAME = 'Lapin 472';

let routeContext: Record<string, unknown> = {};
let authState: AuthState = { status: 'authed', whoami: { userId: USER_ID, displayName: DISPLAY_NAME } };

// Stub authClient + useAuth directly rather than driving a real AuthProvider round-trip.
vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>();
  return {
    ...actual,
    useRouteContext: () => routeContext,
  };
});

vi.mock('@/ui/components/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/ui/components/auth')>();
  return {
    ...actual,
    useAuth: () => ({ state: authState, status: authState.status }),
  };
});

const { EraseData } = await import('@/ui/player/EraseData');

function fakeAuthClient(overrides: Partial<AuthClient> = {}): AuthClient {
  return {
    whoami: vi.fn(),
    getMe: vi.fn(),
    updateMe: vi.fn(),
    deleteMe: vi.fn(),
    logout: vi.fn(),
    logoutAll: vi.fn(),
    startEmailOtp: vi.fn(),
    verifyEmailOtp: vi.fn(),
    signInUrl: (provider, returnTo) => `https://auth.test/${provider}?return=${returnTo}`,
    ...overrides,
  };
}

const originalLocation = window.location;

beforeEach(() => {
  authState = { status: 'authed', whoami: { userId: USER_ID, displayName: DISPLAY_NAME } };
  routeContext = {};
});

afterEach(() => {
  Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
});

async function openAndTypeConfirmation() {
  fireEvent.click(screen.getByRole('button', { name: 'Effacer mes données' }));
  const input = await screen.findByLabelText('Ton pseudo');
  expect(input).toHaveAttribute('type', 'search');
  fireEvent.change(input, { target: { value: DISPLAY_NAME } });
}

describe('EraseData', () => {
  it('erases the device once the account is erased, then loads the home afresh', async () => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, href: 'http://localhost/compte' },
    });
    const clearLocalSession = vi.fn(() => expect(window.location.href).not.toBe('/'));
    routeContext = { authClient: fakeAuthClient({ deleteMe: vi.fn().mockResolvedValue(undefined) }), sessionClient: { clearLocalSession } };

    render(<EraseData />);
    await openAndTypeConfirmation();
    expect(screen.getByRole('dialog')).toHaveTextContent('Les grilles commencées dans ce navigateur sont effacées aussi, même celles d’un autre joueur.');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Effacer définitivement' }));
    });

    await waitFor(() => expect(window.location.href).toBe('/'));
    expect(clearLocalSession).toHaveBeenCalledOnce();
  });

  it('shows an inline error and stays open when deleteMe itself fails', async () => {
    const clearLocalSession = vi.fn();
    routeContext = { authClient: fakeAuthClient({ deleteMe: vi.fn().mockRejectedValue(new Error('boom')) }), sessionClient: { clearLocalSession } };

    render(<EraseData />);
    await openAndTypeConfirmation();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Effacer définitivement' }));
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(/La suppression a échoué/i);
    expect(clearLocalSession).not.toHaveBeenCalled();
  });
});

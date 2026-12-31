import { render, screen, waitFor } from '@testing-library/react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthClient } from '@/application/auth';
import { SignInSheet } from '@/ui/v2/SignInSheet';
import { expectAxeClean } from '@/test/a11y';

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
    signInUrl: (provider, returnTo) => `https://auth.test/${provider}?return=${encodeURIComponent(returnTo)}`,
  };
}

// The sheet reads window.location so it returns the player to the page it mounted on, which memory history does not drive.
function renderSheetAt(path: string, onClose = vi.fn()) {
  window.history.pushState({}, '', path);
  const rootRoute = createRootRoute({
    component: () => (
      <SignInSheet
        open
        authClient={stubAuthClient()}
        onClose={onClose}
        title="Garde ta progression"
        description="Connecte-toi pour retrouver tes grilles."
      />
    ),
  });
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  return render(<RouterProvider router={router} />);
}

afterEach(() => {
  window.history.pushState({}, '', '/');
});

describe('SignInSheet', () => {
  it('renders the copy it is given', async () => {
    renderSheetAt('/play?id=abc');
    expect(await screen.findByText('Garde ta progression')).toBeTruthy();
    expect(screen.getByText('Connecte-toi pour retrouver tes grilles.')).toBeTruthy();
  });

  it.each([
    ['inside an app, that Google refuses', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 380.0.0.0', 1],
    ['in a browser, nothing of it', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1', 0],
  ])('says, %s', async (_where, userAgent, times) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
    renderSheetAt('/play?id=abc');
    await screen.findByText('Garde ta progression');
    expect(screen.queryAllByText(/^Google refuse la connexion dans cette application/)).toHaveLength(times);
    vi.restoreAllMocks();
  });

  it('sends the page it was opened from as the OAuth return_to', async () => {
    renderSheetAt('/play?id=abc');
    const google = await screen.findByRole('link', { name: /Google/ });
    await waitFor(() => expect(google.getAttribute('href')).toContain('return='));
    expect(decodeURIComponent(google.getAttribute('href') ?? '')).toContain('/play?id=abc');
  });

  it('keeps the Google control an anchor so the browser follows the 302 chain', async () => {
    renderSheetAt('/grilles');
    const google = await screen.findByRole('link', { name: /Google/ });
    expect(google.tagName).toBe('A');
    await waitFor(() => expect(google.getAttribute('aria-disabled')).toBeNull());
  });

  it('leads to a code by e-mail, and from there back to the page it was opened from', async () => {
    renderSheetAt('/play?id=abc');
    const email = await screen.findByRole('link', { name: /e-mail/i });
    await waitFor(() => expect(decodeURIComponent(email.getAttribute('href') ?? '')).toBe('/connexion?returnTo=/play?id=abc'));
  });

  it('is axe-clean when open (ADR-0050)', async () => {
    const { baseElement } = renderSheetAt('/play?id=abc');
    await screen.findByRole('dialog');
    await expectAxeClean(baseElement);
  });
});

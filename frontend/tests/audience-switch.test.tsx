import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryHistory, createRootRouteWithContext, createRoute, createRouter } from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudienceChoice } from '@/application/analytics';
import { audienceAllowed, createAudienceChoice } from '@/infrastructure/analytics/localStorageAudience';
import { AuthProvider } from '@/ui/components/auth';
import { ConfidentialiteScreen } from '@/ui/texts/ConfidentialiteScreen';
import { expectAxeClean } from '@/test/a11y';
import { signedOutAuthClient } from '@/test/auth';

function renderPage(audienceChoice: AudienceChoice) {
  const root = createRootRouteWithContext<{ audienceChoice: AudienceChoice }>()();
  const page = createRoute({ getParentRoute: () => root, path: '/confidentialite', component: ConfidentialiteScreen });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    context: { audienceChoice },
    history: createMemoryHistory({ initialEntries: ['/confidentialite'] }),
  });
  return render(
    <AuthProvider authClient={signedOutAuthClient()} getPseudonym={() => 'Renard 423'}>
      <RouterProvider router={router as never} />
    </AuthProvider>,
  );
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('the audience switch on the privacy page', () => {
  it('is on at first, and objects at once when pressed', async () => {
    const onRefused = vi.fn();
    localStorage.setItem('wordsparrow.audience.days', '["2026-12-28"]');
    const { container } = renderPage(createAudienceChoice(onRefused));
    const toggle = await screen.findByRole('switch', { name: 'Mesure d’audience' });
    expect(toggle).toBeChecked();

    fireEvent.click(toggle);
    await waitFor(() => expect(audienceAllowed()).toBe(false));
    expect(toggle).not.toBeChecked();
    expect(onRefused).toHaveBeenCalledOnce();
    expect(localStorage.getItem('wordsparrow.audience.days')).toBeNull();

    fireEvent.click(toggle);
    await waitFor(() => expect(audienceAllowed()).toBe(true));
    expect(onRefused).toHaveBeenCalledOnce();
    await expectAxeClean(container);
  });

  it('says so, without a switch, when the browser already objects', async () => {
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { doNotTrack: '1' }));
    renderPage(createAudienceChoice(() => {}));
    expect(await screen.findByText(/^Coupée/)).toBeInTheDocument();
    expect(screen.queryByRole('switch')).toBeNull();
  });
});

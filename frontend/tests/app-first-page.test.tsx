import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { createRootRoute, createRoute, createRouter, Outlet } from '@tanstack/react-router';
import { expect, it } from 'vitest';
import { AuthProvider } from '@/ui/components/auth';
import { App } from '@/ui/App';
import type { AppRouter } from '@/ui/router';

it('keeps the page that was there until the first one it draws', async () => {
  const root = createRootRoute({ component: Outlet });
  const page = createRoute({ getParentRoute: () => root, path: '/', loader: () => new Promise(() => {}), pendingComponent: () => <h1>Drawn</h1>, pendingMs: 0 });
  const container = document.createElement('div');
  container.innerHTML = '<h1>Prerendered</h1>';
  const shown = [container.textContent];
  new MutationObserver(() => shown.push(container.textContent)).observe(container, { childList: true, subtree: true });
  const drawing = createRoot(container);
  const before = [...container.childNodes];
  const router = createRouter({ routeTree: root.addChildren([page]) }) as unknown as AppRouter;
  flushSync(() => drawing.render(<AuthProvider authClient={{ whoami: async () => null } as never} getPseudonym={() => 'Lapin 1'}><App router={router} before={before} /></AuthProvider>));
  expect(container.textContent).toBe('Prerendered');
  await expect.poll(() => container.textContent).toBe('Drawn');
  expect(new Set(shown)).toEqual(new Set(['Prerendered', 'Drawn']));
  drawing.unmount();
});

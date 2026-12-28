import { afterEach, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from '@tanstack/react-router';
import { watchPages } from '@/ui/lib/pageMoves';
import { SkyPage } from '@/ui/page/SkyPage';

afterEach(cleanup);

async function open() {
  const root = createRootRoute({ component: Outlet });
  const page = (path: string, title: string) => createRoute({ getParentRoute: () => root, path, component: () => <SkyPage title={title} backTo="/"><p>Suite</p></SkyPage> });
  const router = createRouter({ routeTree: root.addChildren([page('/', 'Toi'), page('/aide', 'Aide')]), history: createMemoryHistory({ initialEntries: ['/'] }) });
  watchPages(router as never);
  render(<RouterProvider router={router as never} />);
  await screen.findByRole('heading', { name: 'Toi' });
  const goes = async (move: () => unknown, title: string) => {
    await act(async () => { await move(); });
    await screen.findByRole('heading', { name: title });
    await waitFor(() => expect(router.state.resolvedLocation).toBe(router.state.location));
  };
  return { router, goes };
}

const arrives = () => screen.getByRole('main').querySelectorAll('[data-arrives]').length > 0;
const scrollTo = (height: number) => {
  screen.getByRole('main').scrollTop = height;
  fireEvent.scroll(screen.getByRole('main'));
};

it('lets a page come in only when the player goes on to it', async () => {
  const { router, goes } = await open();
  expect(arrives()).toBe(false);
  await goes(() => router.navigate({ to: '/aide' }), 'Aide');
  expect(arrives()).toBe(true);
  await goes(() => router.history.back(), 'Toi');
  expect(arrives()).toBe(false);
  await goes(() => router.history.forward(), 'Aide');
  expect(arrives()).toBe(false);
  await goes(() => router.navigate({ to: '/', replace: true }), 'Toi');
  expect(arrives()).toBe(false);
});

it('finds each page at the height it was left, and a new one at its top', async () => {
  const { router, goes } = await open();
  scrollTo(330);
  await goes(() => router.navigate({ to: '/aide' }), 'Aide');
  expect(screen.getByRole('main').scrollTop).toBe(0);
  scrollTo(80);
  await goes(() => router.history.back(), 'Toi');
  expect(screen.getByRole('main').scrollTop).toBe(330);
  expect(screen.getByRole('banner').dataset.scrolled).toBe('true');
  await goes(() => router.history.forward(), 'Aide');
  expect(screen.getByRole('main').scrollTop).toBe(80);
  await goes(() => router.navigate({ to: '/' }), 'Toi');
  expect(screen.getByRole('main').scrollTop).toBe(0);
});

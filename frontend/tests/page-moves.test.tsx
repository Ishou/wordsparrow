import { afterEach, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from '@tanstack/react-router';
import { watchPages } from '@/ui/lib/pageMoves';
import { SkyPage } from '@/ui/page/SkyPage';

afterEach(cleanup);

/** One address, two pages: before the game, and its end. */
function Game() {
  const [page, setPage] = useState('Salon');
  return <SkyPage key={page} title={page} backTo="/"><button onClick={() => setPage('Fin')}>Finir</button></SkyPage>;
}
const ends = () => fireEvent.click(screen.getByRole('button', { name: 'Finir' }));

async function open() {
  const root = createRootRoute({ component: Outlet });
  const page = (path: string, title: string) => createRoute({ getParentRoute: () => root, path, component: () => <SkyPage title={title} backTo="/"><p>Suite</p></SkyPage> });
  const router = createRouter({ routeTree: root.addChildren([page('/', 'Toi'), page('/aide', 'Aide'), createRoute({ getParentRoute: () => root, path: '/finish', component: Game })]), history: createMemoryHistory({ initialEntries: ['/'] }) });
  watchPages(router as never);
  render(<RouterProvider router={router as never} />);
  // A height is kept only once the move to its page has ended, which can be after its title shows.
  const shows = async (title: string) => {
    await screen.findByRole('heading', { name: title });
    await waitFor(() => expect(router.state.resolvedLocation).toBe(router.state.location));
  };
  await shows('Toi');
  const goes = async (move: () => unknown, title: string) => {
    await act(async () => { await move(); });
    await shows(title);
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

it('opens at its top a page that takes the place of another at the same address', async () => {
  const { router, goes } = await open();
  await goes(() => router.navigate({ to: '/finish' }), 'Salon');
  scrollTo(83);
  ends();
  expect(screen.getByRole('main').scrollTop).toBe(0);
  expect(screen.getByRole('banner').dataset.scrolled).toBe('false');

  // Come back to, it is where it was left, even when the first page shows again for a moment.
  scrollTo(140);
  await goes(() => router.navigate({ to: '/aide' }), 'Aide');
  await goes(() => router.history.back(), 'Salon');
  fireEvent.scroll(screen.getByRole('main'));
  ends();
  expect(screen.getByRole('main').scrollTop).toBe(140);
});

it('does not take for the player’s own the height a page still too short stops at', async () => {
  const { router, goes } = await open();
  scrollTo(330);
  await goes(() => router.navigate({ to: '/aide' }), 'Aide');
  const short = vi.spyOn(Element.prototype, 'scrollTop', 'set').mockImplementation(() => {});
  await goes(() => router.history.back(), 'Toi');
  fireEvent.scroll(screen.getByRole('main'));
  short.mockRestore();
  await goes(() => router.navigate({ to: '/aide' }), 'Aide');
  await goes(() => router.history.back(), 'Toi');
  expect(screen.getByRole('main').scrollTop).toBe(330);
});

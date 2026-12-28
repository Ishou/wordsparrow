import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { SkyPage } from '@/ui/page/SkyPage';

afterEach(cleanup);

it('gives the bar a background once the page scrolls, and clears it back at the top', async () => {
  const root = createRootRoute({ component: () => <SkyPage title="Toi" backTo="/"><p>Suite</p></SkyPage> });
  render(<RouterProvider router={createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ['/'] }) })} />);
  const bar = (await screen.findByRole('heading', { name: 'Toi' })).closest('header')!;
  const page = screen.getByRole('main');
  expect(bar.dataset.scrolled).toBe('false');
  page.scrollTop = 200;
  fireEvent.scroll(page);
  expect(bar.dataset.scrolled).toBe('true');
  page.scrollTop = 0;
  fireEvent.scroll(page);
  expect(bar.dataset.scrolled).toBe('false');
});

import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { SkyPage } from '@/ui/page/SkyPage';
import { expectAxeClean } from '@/test/a11y';

afterEach(cleanup);

it('lets the controls float once the page scrolls, and settles them back at the top', async () => {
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

it('has one title on a two-column page, where the bar repeats it for a phone', async () => {
  const root = createRootRoute({ component: () => <SkyPage title="Compte" backTo="/" wide><p>Suite</p></SkyPage> });
  const { container } = render(<RouterProvider router={createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ['/'] }) })} />);
  expect(await screen.findAllByRole('heading', { level: 1 })).toHaveLength(1);
  await expectAxeClean(container);
});

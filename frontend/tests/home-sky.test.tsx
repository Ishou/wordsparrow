import { render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryHistory, createRootRoute, createRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { HomeBar } from '@/ui/home/HomeBar';
import { HomeSky } from '@/ui/home/HomeSky';
import { expectAxeClean } from '@/test/a11y';

async function show(node: ReactNode) {
  const router = createRouter({ routeTree: createRootRoute({ component: () => <main>{node}</main> }), history: createMemoryHistory() });
  const view = render(<RouterProvider router={router} />);
  await screen.findByRole('main');
  return view;
}

describe('HomeSky', () => {
  it('leads to the account and keeps the bough out of the accessible tree', async () => {
    const { container } = await show(<><HomeBar playerName="mésange" /><HomeSky now={new Date()} week={['solved', 'started']} hello="Bonsoir" title={'Dimanche\n27 décembre'} action={<button type="button">Jouer</button>} /></>);
    expect(screen.getByRole('heading', { level: 1, name: /Dimanche\s27 décembre/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ton espace, mésange' })).toHaveAttribute('href', '/reglages');
    expect(container.querySelector('[data-bloom="solved"]')?.closest('[aria-hidden="true"]')).toBeTruthy();
    await expectAxeClean(container);
  });

  it('shows a visitor the way to the settings', async () => {
    await show(<HomeBar />);
    expect(screen.getByRole('link', { name: 'Ton espace et tes réglages' })).toBeInTheDocument();
  });
});

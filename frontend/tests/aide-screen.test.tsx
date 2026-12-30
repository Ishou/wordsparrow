import { render, screen, within } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { expect, it } from 'vitest';
import { expectAxeClean } from '@/test/a11y';
import { AideScreen } from '@/ui/texts/AideScreen';
import { TIPS } from '@/ui/texts/tips';

it('says how to fill a grid, arrows included, then gives the tips', async () => {
  const router = createRouter({ routeTree: createRootRoute({ component: AideScreen }), history: createMemoryHistory() });
  const { container } = render(<RouterProvider router={router} />);
  const headings = (await screen.findAllByRole('heading', { level: 2 })).map((h) => h.textContent);
  expect(headings.slice(0, 4)).toEqual(['Remplir', 'Vérifier', 'Astuces', 'Au clavier']);
  expect(within(screen.getByRole('heading', { name: 'Remplir' }).closest('section')!).getByText('tout droit')).toBeInTheDocument();
  expect(within(screen.getByRole('heading', { name: 'Astuces' }).closest('section')!).getAllByRole('term')).toHaveLength(TIPS.length);
  const keyboard = within(screen.getByRole('heading', { name: 'Au clavier' }).closest('section')!);
  expect(keyboard.getByText('Échap').closest('dt')!.nextElementSibling).toHaveTextContent('sortir de la grille, encore Échap : y revenir');
  await expectAxeClean(container);
});

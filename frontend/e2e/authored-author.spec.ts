// A grid made from a player's own words, from the first letter typed to its link (ADR-0132).
import { expect, test } from '@playwright/test';

import { GUEST, signedIn } from './lib/api';
import { checked, openAs } from './lib/authored';

const SUBSCRIBER = signedIn({ displayName: 'Camille', capabilities: ['grilles:all', 'grilles:generate'] });

test.describe('the author', () => {
  test('finds a grid again', async ({ page }) => {
    await openAs(page, SUBSCRIBER, '/mes-grilles');
    await expect(page.getByRole('link', { name: /Léa, Licorne/ })).toBeVisible();
    await checked(page, 'list of grids');
  });

  test('is asked to sign in first', async ({ page }) => {
    await openAs(page, GUEST, '/mes-grilles');
    await expect(page.getByRole('button', { name: 'Se connecter' })).toBeVisible();
    await checked(page, 'list of grids of a guest');
  });
});

// A player finds their multiplayer games again, on the home page and in « Tes parties ».
import { expect, test } from '@playwright/test';
import type { components } from '../src/infrastructure/api/game/types';

import { answerWith, GUEST, signedIn } from './lib/api';
import { writeLetter } from './lib/play';

type Game = components['schemas']['LobbySummary'];

const NOW = new Date('2026-05-11T10:00:00');
const game = (own: Partial<Game> & Pick<Game, 'id'>): Game => ({
  code: 'A2B3C4', state: 'IN_PROGRESS', gridConfig: { width: 11, height: 11 }, playerCount: 1, connectedCount: 0,
  lastActivityAt: '2026-05-10T18:00:00Z', progress: { solvedCells: 0, totalCells: 100 }, ownerless: false, owned: false, ...own,
});
const GAMES: Game[] = [
  game({ id: '9zN4tVwX', state: 'WAITING', lastActivityAt: '2026-05-08T12:00:00Z', players: [{ pseudonym: 'Mésange 12', self: true }] }),
  game({ id: '7Hk2pQrS', playerCount: 3, progress: { solvedCells: 12, totalCells: 50 }, players: [{ pseudonym: 'Mésange 12', self: true }, { pseudonym: 'Léa', self: false }, { pseudonym: 'Tom', self: false }] }),
  game({ id: '5cD6eFgH', state: 'COMPLETED', title: 'Partie du soir', lastActivityAt: '2026-05-09T12:00:00Z' }),
];

test.beforeEach(({ page }) => page.clock.setFixedTime(NOW));

for (const [who, session, path] of [['guest', GUEST, '/v1/sessions/:sessionId/lobbies'], ['signed-in player', signedIn(), '/v1/users/me/lobbies']] as const) {
  test(`a ${who} opens a game again from the home page`, async ({ page }) => {
    await answerWith(page, [...session, { path, body: GAMES }]);
    // A guest without a single letter on this device gets the page of a newcomer.
    if (who === 'guest') await writeLetter(page);
    await page.goto('/');

    const games = page.locator('section', { has: page.getByRole('heading', { name: 'Tes parties' }) });
    const latest = games.getByRole('listitem').first();
    await expect(latest).toContainText('Avec Léa et Tom');
    await expect(latest).toContainText('24 %, hier');
    await latest.getByRole('link').click();
    await expect(page).toHaveURL(/\/lobby\/7Hk2pQrS$/);
  });
}

test('« Tes parties » sorts the games under way from the finished ones', async ({ page }) => {
  await answerWith(page, [...signedIn(), { path: '/v1/users/me/lobbies', body: GAMES }]);
  await page.goto('/grilles/multijoueur');

  const section = (name: string) => page.locator('section', { has: page.getByRole('heading', { name, exact: true }) });
  await expect(section('En cours').getByRole('listitem')).toContainText(['Avec Léa et Tom', 'Juste toi']);
  await expect(section('En cours').getByRole('listitem').nth(1)).toContainText('pas encore lancée');
  await expect(section('Finies').getByRole('listitem')).toContainText(['Partie du soir']);
});

test('without a game, « Tes parties » offers to start or join one', async ({ page }) => {
  await answerWith(page, [...signedIn(), { path: '/v1/users/me/lobbies', body: [] }]);
  await page.goto('/grilles/multijoueur');

  await expect(page.getByText('La même grille, à deux ou jusqu’à huit.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nouvelle partie' })).toBeEnabled();
  await page.getByRole('link', { name: 'Rejoindre' }).click();
  await expect(page).toHaveURL(/\/join$/);
});

import type { Locator, Page } from '@playwright/test';

import { startMultiplayerGame } from './multiHelpers';

interface MockedRacer { percent: number; playing: boolean }
declare global {
  // The seam of the preview server (`mocks/handlers/game.ts`), reduced to what a race needs.
  var __gameWsTest__: { setOutage(value: boolean): void; dropAll(): void; addRacers(id: string, count: number): void; hostLeaves(id: string): void; getLobby(id: string): { mode?: string; game: { entries: ReadonlyArray<{ letter: string }>; race: { standings: MockedRacer[] } } } };
}

/** Presses « Lancer » for a race with these friends and the robot. */
export async function startRace(page: Page, friends: number): Promise<void> {
  await startMultiplayerGame(page, { stopBeforeStart: true });
  await page.evaluate((count) => {
    const id = location.pathname.split('/').pop()!;
    __gameWsTest__.addRacers(id, count);
    __gameWsTest__.getLobby(id).mode = 'RACE';
  }, friends);
  // Any change sends the lobby again.
  await page.getByRole('button', { name: 'Nouveau code' }).click();
  await page.getByText('Lucie').first().waitFor();
  await page.getByRole('button', { name: 'Lancer la course' }).click();
}

/** Where the racers are from the next tick of the preview server on, a step further for those who play. */
export const placeRacers = (page: Page, racers: ReadonlyArray<Partial<MockedRacer>>): Promise<void> =>
  page.evaluate((all) => {
    const { standings } = __gameWsTest__.getLobby(location.pathname.split('/').pop()!).game.race;
    all.forEach((racer, i) => Object.assign(standings[i]!, racer));
  }, racers);

export const raceTrack = (page: Page): Locator => page.getByRole('img', { name: /Toi : place/ });

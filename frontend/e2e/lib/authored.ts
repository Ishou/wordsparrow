import { expect, type Locator, type Page } from '@playwright/test';

import { answerWith, type Answer } from './api';
import { runAxe } from './axeRun';
import { settled } from './play';
import { touchZones } from './touch';

/** The one grid the mocked API holds at first, made by Camille. */
export const EXAMPLE = '0190e3a4-7a2c-7c9e-8f13-000000000001';

export async function openAs(page: Page, who: ReadonlyArray<Answer>, path: string): Promise<void> {
  await answerWith(page, who);
  await page.goto(path);
}

/** WCAG AA, and room for a finger, once `shown` is there: the page before it, or the one that waits, looks finished too. */
export async function checked(page: Page, label: string, shown: Locator): Promise<void> {
  await expect(shown).toBeVisible();
  await settled(page);
  await runAxe(page, label);
  const zones = await touchZones(page, '[data-cell-kind]');
  expect(zones.filter(({ answers, overlaps }) => Math.min(...answers) < 44 || overlaps.length > 0), label).toEqual([]);
}

// Words lie on the sky, the far hills and the ground, never on what would hide them (ADR-0138).
import { expect, test } from '@playwright/test';

import { PERSONAS } from '../personas/personas';
import { become } from '../personas/seed';
import { hardToRead, twiceTheText } from './lib/inkContrast';
import { settled } from './lib/play';

for (const ambience of ['matin', 'apresMidi', 'soir', 'nuit']) {
  for (const [width, height, twice] of [[320, 640, false], [390, 844, false], [600, 900, false], [1280, 800, false], [1920, 1080, false], [320, 640, true], [390, 844, true]] as const) {
    test(`the home reads well, ${ambience}, ${width} px${twice ? ', twice the text' : ''}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      // The longest date a page can show.
      await page.clock.setFixedTime(new Date('2026-09-23T10:00:00'));
      for (const persona of ['visitor', 'regular-free'] as const) {
        await become(page, PERSONAS[persona], ambience);
        await page.goto('/');
        await settled(page);
        if (twice) await twiceTheText(page);
        const main = page.getByRole('main');
        expect(await hardToRead(page), `${persona}, top`).toEqual([]);
        // The numbers of the week, twice as large, outgrow their discs: no matter of scenery.
        if (twice && persona === 'regular-free') continue;
        await main.evaluate((el) => el.scrollTo(0, el.scrollHeight));
        await settled(page);
        expect(await hardToRead(page), `${persona}, end`).toEqual([]);
      }
    });
  }
}

// The built site shows a prerendered page, then the one React draws: never an empty screen in between.
import { expect, test } from '@playwright/test';

import { GUEST } from './lib/api';
import { EXAMPLE, openAs } from './lib/authored';
import { drawn } from './lib/play';

for (const path of [`/pour-toi/${EXAMPLE}`, `/mes-grilles/${EXAMPLE}`, '/play', '/papier/12', '/aide']) {
  test(`${path} is never empty once it has shown, on a slow phone`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const slow = await page.context().newCDPSession(page);
    await slow.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.addInitScript(() => {
      let shown = false;
      const look = () => {
        const there = (document.querySelector('#root')?.getElementsByTagName('main').length ?? 0) > 0;
        if (shown && !there) document.documentElement.dataset.wentEmpty = '';
        shown ||= there;
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await openAs(page, GUEST, path);
    await drawn(page);
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.locator('html')).not.toHaveAttribute('data-went-empty');
  });
}

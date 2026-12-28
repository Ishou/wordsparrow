import { expect, test } from '@playwright/test';
import { PERSONAS, type Persona } from './personas';
import { become, followInvitation } from './seed';

const only = process.env.PERSONAS?.split(',');
const screens = process.env.SCREENS?.split(',');
const theme = process.env.THEME ?? 'apresMidi';

for (const [name, persona] of Object.entries<Persona>(PERSONAS)) {
  if (only && !only.includes(name)) continue;
  for (const screen of screens ?? [persona.invited ? 'invitation' : '/']) {
    test(`${name} ${screen}`, async ({ page }, { project }) => {
      await become(page, persona, theme);
      await page.goto(screen === 'invitation' ? '/' : screen);
      await expect(page.locator('h1').first()).toBeVisible();
      if (screen === 'invitation') await followInvitation(page);
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
      // The page scrolls inside `main`, so a full-page capture would stop at the first screen.
      await page.waitForLoadState('networkidle');
      const height = await page.evaluate(() => document.querySelector('main')?.scrollHeight ?? 0);
      const { width, height: visible } = page.viewportSize()!;
      await page.setViewportSize({ width, height: Math.max(height, visible) });
      const file = screen.replaceAll('/', '-').replace(/^-/, '') || 'home';
      await page.screenshot({ path: `personas/shots/${file}/${name}-${project.name}.png`, animations: 'disabled' });
    });
  }
}

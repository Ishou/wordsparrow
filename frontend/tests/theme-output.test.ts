import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ASSETS = resolve(__dirname, '../dist/assets');

// Runs after `pnpm build` (`pnpm test:post-build`): the dark palette can vanish in the CSS toolchain with every other test green.
describe.skipIf(!existsSync(ASSETS))('theme output (post-build)', () => {
  it('ships a dark value for the page, card and text colours', () => {
    const css = readdirSync(ASSETS)
      .filter((file) => file.endsWith('.css'))
      .map((file) => readFileSync(resolve(ASSETS, file), 'utf8'))
      .join('\n');
    const dark = [...css.matchAll(/\[data-theme=["']?dark["']?\]\s*\{([^}]*)\}/g)].map((match) => match[1]).join(';');

    for (const token of ['--colors-bg', '--colors-ws-card', '--colors-ws-jade-ink', '--colors-fg']) {
      expect(dark).toContain(`${token}:`);
    }
  });
});

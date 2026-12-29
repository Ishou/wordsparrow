import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ASSETS = resolve(__dirname, '../dist/assets');

// Runs after `pnpm build` (`pnpm test:post-build`): the dark palette can vanish in the CSS toolchain with every other test green.
const builtCss = () => readdirSync(ASSETS)
  .filter((file) => file.endsWith('.css'))
  .map((file) => readFileSync(resolve(ASSETS, file), 'utf8'))
  .join('\n');

describe.skipIf(!existsSync(ASSETS))('theme output (post-build)', () => {
  it('shortens every duration for a player who chose less motion, and leaves none short for one who wants them', () => {
    const css = builtCss();
    const chosen = [...css.matchAll(/\[data-motion=["']?reduced["']?\]\s*\{([^}]*)\}/g)].map((match) => match[1]).join(';');
    for (const duration of ['geste', 'passage', 'eclosion', 'fete']) {
      expect(chosen).toMatch(new RegExp(`--durations-${duration}:\\s*1ms`));
    }
// Outside this selector, a rule of the device would still hold for a player who wants the animations.
    for (const [, rules] of css.matchAll(/@media \(prefers-reduced-motion:\s*reduce\)\s*\{((?:[^{}]*\{[^{}]*\})*)/g)) {
      const selectors = [...rules!.matchAll(/([^{}]+)\{[^{}]*\}/g)].flatMap((rule) => rule[1]!.split(/,(?=:root)/));
      expect(selectors.length).toBeGreaterThan(0);
      for (const selector of selectors) expect(selector).toMatch(/^\s*:root:not\(\[data-motion=["']?full["']?\]\)/);
    }
  });

  it('ships a dark value for the page, card and text colours', () => {
    const css = builtCss();
    const dark = [...css.matchAll(/\[data-theme=["']?dark["']?\]\s*\{([^}]*)\}/g)].map((match) => match[1]).join(';');

    for (const token of ['--colors-bg', '--colors-ws-card', '--colors-ws-jade-ink', '--colors-fg']) {
      expect(dark).toContain(`${token}:`);
    }
  });
});

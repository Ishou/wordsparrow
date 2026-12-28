import { describe, expect, it } from 'vitest';
import { isShellOfThisVersion } from './shellVersion';

const FILES = new Set(['/assets/index-a1.css', '/assets/index-b_2-.js']);
const page = (css: string) => `<link rel="stylesheet" href="/assets/${css}"><script type="module" src="/assets/index-b_2-.js"></script>`;

describe('isShellOfThisVersion', () => {
  it('accepts a page whose files are all in this version', () => {
    expect(isShellOfThisVersion(page('index-a1.css'), FILES)).toBe(true);
  });
  it.each([['another version', page('index-OLD.css')], ['no app at all', '<p>Error</p>']])('refuses a page with %s', (_, html) => {
    expect(isShellOfThisVersion(html, FILES)).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { MAX_HEADER_RULES, countHeaderRules, renderAssetHeaders } from '../scripts/generate-asset-headers';

const paths = (count: number) => Array.from({ length: count }, (_, i) => `/assets/chunk-${i}.js`);

describe('asset headers', () => {
  it('gives each file its own immutable rule', () => {
    expect(renderAssetHeaders(['/assets/b.css', '/assets/a.js'], 0)).toBe(
      '\n/assets/a.js\n  Cache-Control: public, max-age=31536000, immutable\n' +
        '\n/assets/b.css\n  Cache-Control: public, max-age=31536000, immutable\n',
    );
  });

  it('counts rules, not comments or header lines', () => {
    expect(countHeaderRules('# /note\n/sw.js\n  Cache-Control: no-cache\n\n/*\n  X-Frame-Options: DENY\n')).toBe(2);
  });

  it('fails the build rather than let Cloudflare drop rules past its limit', () => {
    expect(() => renderAssetHeaders(paths(MAX_HEADER_RULES - 3), 3)).not.toThrow();
    expect(() => renderAssetHeaders(paths(MAX_HEADER_RULES - 2), 3)).toThrow(/101 rules/);
  });
});

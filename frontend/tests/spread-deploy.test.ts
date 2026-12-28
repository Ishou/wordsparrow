// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addNewAssets, keepReplacedAssets } from '../scripts/spread-deploy';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 0, 10);
let root: string;

function site(name: string, assets: ReadonlyArray<string>): string {
  const dir = join(root, name);
  mkdirSync(join(dir, 'assets'), { recursive: true });
  writeFileSync(join(dir, 'index.html'), name);
  for (const asset of assets) {
    mkdirSync(dirname(join(dir, 'assets', asset)), { recursive: true });
    writeFileSync(join(dir, 'assets', asset), asset);
  }
  return dir;
}
const assets = (dir: string) => readdirSync(join(dir, 'assets')).sort();
const page = (dir: string) => readFileSync(join(dir, 'index.html'), 'utf8');

beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'spread-deploy-')); });
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

describe('a deploy that spreads server by server', () => {
  it('sends the new assets out under the pages still live', () => {
    const live = site('live', ['a-1.css', 'font.woff2']);
    addNewAssets(live, site('next', ['a-2.css', 'font.woff2']));
    expect(assets(live)).toEqual(['a-1.css', 'a-2.css', 'font.woff2']);
    expect(page(live)).toBe('live');
  });

  it('keeps the replaced assets beside the new pages, without their source maps', () => {
    const live = site('live', ['a-1.css', 'a-1.js', 'a-1.js.map']);
    const next = site('next', ['a-2.css']);
    addNewAssets(live, next);
    keepReplacedAssets(live, next, new Date(NOW));
    expect(assets(next)).toEqual(['a-1.css', 'a-1.js', 'a-2.css']);
    expect(page(next)).toBe('next');
  });

  it('counts the days from the replacement, however old the build was, then lets go', () => {
    const one = site('one', ['a-1.css']);
    const two = site('two', ['a-2.css']);
    keepReplacedAssets(one, two, new Date(NOW));
    const three = site('three', ['a-3.css']);
    keepReplacedAssets(two, three, new Date(NOW + 2 * DAY));
    expect(assets(three)).toEqual(['a-1.css', 'a-2.css', 'a-3.css']);
    const four = site('four', ['a-4.css']);
    keepReplacedAssets(three, four, new Date(NOW + 4 * DAY));
    expect(assets(four)).toEqual(['a-2.css', 'a-3.css', 'a-4.css']);
  });

  it('follows assets into their folders', () => {
    const live = site('live', ['fonts/a-1.woff2']);
    const next = site('next', ['fonts/a-2.woff2']);
    addNewAssets(live, next);
    keepReplacedAssets(live, next, new Date(NOW));
    for (const dir of [live, next]) expect(readdirSync(join(dir, 'assets/fonts')).sort()).toEqual(['a-1.woff2', 'a-2.woff2']);
  });

  it('creates a subfolder the destination has never seen before', () => {
    const live = site('live', ['a-1.css']);
    const next = site('next', ['a-2.css', 'fonts/a-2.woff2']);
    addNewAssets(live, next);
    expect(readdirSync(join(live, 'assets/fonts'))).toEqual(['a-2.woff2']);
  });

  it('keeps its own list out of both published sites', () => {
    const live = site('live', ['a-1.css']);
    const next = site('next', ['a-2.css']);
    addNewAssets(live, next);
    keepReplacedAssets(live, next, new Date(NOW));
    for (const dir of [live, next]) expect(readFileSync(join(dir, '.assetsignore'), 'utf8')).toBe('replaced-assets.json\n');
  });
});

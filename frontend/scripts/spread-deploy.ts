// Deploy-time step: `first` adds the new assets to the live site, `then` adds the replaced ones to the new site, so either page finds its files (ADR-0090).

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

export const KEPT_DAYS = 3;
const KEPT_LIST = 'replaced-assets.json';

type Replaced = Readonly<Record<string, string>>;

const assetsOf = (site: string): string[] =>
  readdirSync(join(site, 'assets'), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(join(site, 'assets'), join(entry.parentPath, entry.name)));

/** The list serves the next deploy only: wrangler leaves out what `.assetsignore` names. */
const keepListPrivate = (site: string): void => writeFileSync(join(site, '.assetsignore'), `${KEPT_LIST}\n`);

function copyAssets(names: ReadonlyArray<string>, from: string, to: string): void {
  for (const name of names) {
    const dest = join(to, 'assets', name);
    mkdirSync(dirname(dest), { recursive: true });
    cpSync(join(from, 'assets', name), dest);
  }
}

const missingFrom = (site: string, names: ReadonlyArray<string>): string[] => {
  const there = new Set(assetsOf(site));
  return names.filter((name) => !there.has(name));
};

/** The live pages, with the assets of the build that follows them. */
export function addNewAssets(live: string, build: string): string[] {
  const added = missingFrom(live, assetsOf(build));
  copyAssets(added, build, live);
  keepListPrivate(live);
  return added;
}

/** The new build, with the assets that open tabs and late servers can still ask for. */
export function keepReplacedAssets(live: string, build: string, now: Date): string[] {
  const listed = join(live, KEPT_LIST);
  const before: Replaced = existsSync(listed) ? (JSON.parse(readFileSync(listed, 'utf8')) as Replaced) : {};
  const oldest = now.getTime() - KEPT_DAYS * 86_400_000;
  const replaced: Record<string, string> = {};
  for (const name of missingFrom(build, assetsOf(live))) {
    const since = before[name] ?? now.toISOString();
    if (!name.endsWith('.map') && Date.parse(since) >= oldest) replaced[name] = since;
  }
  copyAssets(Object.keys(replaced), live, build);
  writeFileSync(join(build, KEPT_LIST), JSON.stringify(replaced));
  keepListPrivate(build);
  return Object.keys(replaced);
}

function main(): void {
  const [step, live, build] = process.argv.slice(2);
  if (!live || !build || (step !== 'first' && step !== 'then')) throw new Error('usage: spread-deploy.ts first|then <live site> <new build>');
  const names = step === 'first' ? addNewAssets(resolve(live), resolve(build)) : keepReplacedAssets(resolve(live), resolve(build), new Date());
  console.warn(`[spread-deploy] ${step}: ${names.length} assets added`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();

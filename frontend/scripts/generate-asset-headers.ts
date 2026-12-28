// Build-time step: one immutable `_headers` rule per file in dist/assets, because Cloudflare applies a `/assets/*` rule to its 404s too (ADR-0090).

import { appendFileSync, readFileSync, readdirSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';

// Cloudflare's limit per `_headers` file; rules past it are dropped without failing the deploy.
export const MAX_HEADER_RULES = 100;

export function renderAssetHeaders(assetPaths: ReadonlyArray<string>, existingRules: number): string {
  const total = existingRules + assetPaths.length;
  if (total > MAX_HEADER_RULES) {
    throw new Error(`[asset-headers] ${total} rules, Cloudflare reads ${MAX_HEADER_RULES}: leave out the .map files or merge chunks`);
  }
  return [...assetPaths].sort().map((path) => `\n${path}\n  Cache-Control: public, max-age=31536000, immutable\n`).join('');
}

export function countHeaderRules(headers: string): number {
  return headers.split('\n').filter((line) => /^(\/|https?:\/\/)/.test(line)).length;
}

function main(): void {
  const dist = resolve(import.meta.dirname, '../dist');
  const assets = readdirSync(resolve(dist, 'assets'), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => `/${relative(dist, resolve(entry.parentPath, entry.name)).split(sep).join('/')}`);
  const headersFile = resolve(dist, '_headers');
  appendFileSync(headersFile, renderAssetHeaders(assets, countHeaderRules(readFileSync(headersFile, 'utf8'))), 'utf8');
  console.warn(`[asset-headers] ${assets.length} immutable assets`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();

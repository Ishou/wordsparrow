// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { USED_WEIGHTS, assertUsedWeights, keepUsedWeights } from '../scripts/usedIconWeights';

const TABLES = resolve(dirname(createRequire(import.meta.url).resolve('@phosphor-icons/react')), 'defs');
const tables = readdirSync(TABLES).filter((name) => name.endsWith('.es.js'));
const weightsOf = (code: string) => [...code.matchAll(/^ {4}"(\w+)",$/gm)].map((match) => match[1]);

describe('icon weights in the bundle', () => {
  it('keeps the used weights of every icon of the package, each drawing untouched', () => {
    expect(tables.length).toBeGreaterThan(1000);
    for (const name of tables) {
      const table = readFileSync(resolve(TABLES, name), 'utf8');
      const pruned = keepUsedWeights(table, name);
      expect(new Set(weightsOf(pruned))).toEqual(USED_WEIGHTS);
      expect(pruned.length).toBe(table.length);
      const lines = table.split('\n');
      expect(pruned.split('\n').every((line, i) => line === lines[i] || line.trim() === '')).toBe(true);
    }
  });

  it('refuses a table whose shape changed, rather than ship empty icons', () => {
    expect(() => keepUsedWeights('const a = new Map();', 'Moon.es.js')).toThrow(/Moon\.es\.js/);
  });

  it('refuses an icon asked for in a weight that is left out', () => {
    expect(() => assertUsedWeights('<Moon weight="thin" />', 'Sky.tsx')).toThrow(/"thin"/);
    expect(() => assertUsedWeights(`<Moon weight={on ? 'fill' : 'light'} />`, 'Sky.tsx')).toThrow(/"light"/);
    expect(() => assertUsedWeights("function Face({ weight = 'duotone' }) {", 'Sky.tsx')).toThrow(/"duotone"/);
    expect(() => assertUsedWeights("const weight: IconWeight = 'light';", 'Sky.tsx')).toThrow(/"light"/);
    expect(() => assertUsedWeights(`const face = { 'weight': \`thin\` };`, 'sky.ts')).toThrow(/"thin"/);
    expect(() => assertUsedWeights('<Moon weight="bold" className="light" />', 'Sky.tsx')).not.toThrow();
  });
});

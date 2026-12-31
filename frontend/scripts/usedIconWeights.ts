import type { Plugin } from 'vite';

// Phosphor ships six drawings of every icon in one table: no bundler can tell which ones the app never asks for.
export const USED_WEIGHTS: ReadonlySet<string> = new Set(['regular', 'bold', 'fill']);

const ICON_TABLE = /@phosphor-icons\/react\/dist\/defs\/[^/]+\.es\.js$/;
const ENTRY = /^ {2}\[\n {4}"(\w+)",\n[\s\S]*?\n {2}\],?$/gm;
const UNUSED_ASKED = /\b(?:weight["']?|IconWeight)\s*[=:]\s*(?:\{[^}]*)?["'`](thin|light|duotone)["'`]/;

/** Blanks the unused drawings and keeps every other character in place, so that the source map stays right. */
export function keepUsedWeights(table: string, file: string): string {
  const kept: string[] = [];
  const pruned = table.replace(ENTRY, (entry, weight: string) => {
    if (!USED_WEIGHTS.has(weight)) return entry.replace(/\S/g, ' ');
    kept.push(weight);
    return entry;
  });
  if (kept.length !== USED_WEIGHTS.size) throw new Error(`${file}: expected ${[...USED_WEIGHTS].join(', ')}, found ${kept.join(', ') || 'none'}`);
  return pruned;
}

/** An icon asked for in a removed weight would be drawn empty. */
export function assertUsedWeights(code: string, file: string): void {
  const asked = UNUSED_ASKED.exec(code)?.[1];
  if (asked) throw new Error(`${file}: icon weight "${asked}" is left out of the bundle, add it to USED_WEIGHTS`);
}

export function usedIconWeights(): Plugin {
  return {
    name: 'used-icon-weights',
    enforce: 'pre',
    apply: 'build',
    transform(code, id) {
      if (ICON_TABLE.test(id)) return { code: keepUsedWeights(code, id), map: null };
      if (/\.tsx?$/.test(id) && !id.includes('node_modules')) assertUsedWeights(code, id);
      return null;
    },
  };
}

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const src = join(import.meta.dirname, '../src');
// Pages of the moderators, and buttons that hold an arrow or an icon alone: no words to read.
const NO_WORDS = ['ui/components/signalements/', 'ui/play/ClueCard.tsx', 'ui/components/primitives/IconButton.tsx'];
const FADED = /(?:_disabled: \{|(?:aria-|data-)?disabled[^{;]*\{)[^}]*opacity/g;

it('fades nothing that has words to read while it cannot be pressed: the looks of `notReady.ts` stand in', () => {
  const faded = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file) && !NO_WORDS.some((path) => file.startsWith(path)))
    .flatMap((file) => [...readFileSync(join(src, file), 'utf8').matchAll(FADED)].map(([found]) => `${file}: ${found}`));
  // The round button of `pageStyles` holds an arrow too.
  expect(faded).toEqual(["ui/page/pageStyles.ts: _disabled: { bg: 'transparent', color: 'inherit', boxShadow: 'inset 0 0 0 2px currentColor', opacity"]);
});

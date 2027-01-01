import { describe, expect, it } from 'vitest';
import type { PaperFile } from '../scripts/paper/paperFile';
import { sheetAddress, sheetPage } from '../scripts/paper/sheet';
import { COLUMNS, DOT, INK, ROWS } from '../scripts/paper/sheetGrid';

type Cell = PaperFile['puzzle']['cells'][number];
const CLUES: Readonly<Record<string, ReadonlyArray<readonly [text: string, arrow: string]>>> = {
  '0,0': [['Il établit les bilans', 'down-right'], ['En surplus', 'right-down']],
  '2,3': [['Inflammation de l\'os', 'right'], ['Pluie & <vent>', 'down']],
};
const cells = Array.from({ length: ROWS * COLUMNS }, (_, i): Cell[] => {
  const position = { row: Math.floor(i / COLUMNS), column: i % COLUMNS };
  const clues = CLUES[`${position.row},${position.column}`];
  return clues ? clues.map(([text, arrow]) => ({ kind: 'definition', position, clueId: text, text, arrow, separators: arrow === 'right' ? [2] : [] }) as Cell) : [{ kind: 'letter', position }];
}).flat();
const puzzle = { id: 'own', width: COLUMNS, height: ROWS, cells } as unknown as PaperFile['puzzle'];
const { html, smallest } = sheetPage({ number: 12, puzzle }, 'essai');
const grid = html.slice(html.indexOf('<svg class="grid"'), html.indexOf('<aside>'));

describe('the sheet of a paper grid (ADR-0136)', () => {
  it('leads to its own number, from its place', () => {
    expect(sheetAddress(12, 'essai')).toBe('https://wordsparrow.io/papier/12?de=essai');
    for (const place of ['', 'Café', 'un lieu', 'a&b=c', 'x'.repeat(17)]) expect(() => sheetAddress(12, place)).toThrow('the place takes');
    expect(html).toContain('<b>Grille n° 12</b>wordsparrow.io/papier');
    const code = (page: string) => /<div class="code">.*?<\/div>/s.exec(page)![0];
    expect(code(html)).toMatch(/<path d="M/);
    expect(code(sheetPage({ number: 13, puzzle }, 'essai').html)).not.toBe(code(html));
  });

  it('writes the name as the site draws it, in the one ink of a printer without colours', () => {
    const name = /<svg class="name".*?<\/svg>/s.exec(html)![0];
    expect(name).toContain('aria-label="WordSparrow" lang="en"');
    expect([...name.matchAll(/fill="([^"]+)"/g)].map(([, colour]) => colour)).toEqual([INK]);
    expect(name.match(/<path/g)).toHaveLength(1);
  });

  it('draws every line of the grid one dot wide, from a whole dot', () => {
    const lines = [...grid.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"\/>/g)].map(([, ...sides]) => sides.map(Number)).filter(([, , width, height]) => Math.min(width!, height!) < 1);
    expect(lines).toHaveLength(COLUMNS - 1 + ROWS - 1 + 2);
    for (const [x, y, width, height] of lines) {
      expect(Math.min(width!, height!)).toBe(DOT);
      const start = (width! < height! ? x! : y!) / DOT / 3;
      expect(start).toBeCloseTo(Math.round(start), 2);
    }
  });

  it('shows every clue, whatever its signs, large enough to read', () => {
    const said = [...grid.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(([, line]) => line).join(' ').replaceAll('- ', '');
    for (const words of ['Il établit les bilans', 'En surplus', 'Inflammation de l’os', 'Pluie &#38; &#60;vent&#62;']) expect(said).toContain(words);
    expect(smallest).toBeGreaterThanOrEqual(8);
  });

  it('refuses a grid of another size', () => {
    expect(() => sheetPage({ number: 12, puzzle: { ...puzzle, width: 10 } }, 'essai')).toThrow('15 × 12');
  });
});

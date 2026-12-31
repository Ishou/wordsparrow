import { clueSplitter, MAX_LINES } from '../../src/design-system/components/DefCell/clueLayout.ts';
import type { PaperFile } from './paperFile.ts';

type Definition = Extract<PaperFile['puzzle']['cells'][number], { kind: 'definition' }>;
interface Clue { readonly text: string; readonly arrow: string; readonly separators: readonly number[]; middle: number }

export const COLUMNS = 15;
export const ROWS = 12;
/** One dot at 150 to the inch, in millimetres: every line is one dot wide and starts on a multiple of 1/50 inch, so no printer thickens some of them. */
export const DOT = 25.4 / 150;
const CELL = 93 * DOT;
const POINT = 25.4 / 72;
const LINE_HEIGHT = 0.97;
const LARGEST = 11;
// The sizes of the site would go down to 7 pt here; paper has no zoom. In order of preference: whether a word may be cut, and the smallest size in points it is tried at.
const ATTEMPTS = [[false, 8.5], [true, 8.5], [false, 8], [true, 4]] as const;
export const INK = '#214B40';

export const round = (value: number): number => Number(value.toFixed(4));
/** The nearest place, in millimetres, where a line may start. */
export const onDots = (mm: number): number => Math.round(mm / DOT / 3) * DOT * 3;
const escape = (text: string) => text.replace(/[&<>]/g, (char) => `&#${char.charCodeAt(0)};`);
const isDown = (arrow: string) => arrow.startsWith('down');

function fit(clues: readonly Clue[]) {
  const splitters = clues.map(({ text }) => clueSplitter(text));
  for (const [mayCut, smallest] of ATTEMPTS) {
    for (let size = LARGEST; size >= smallest; size -= 0.25) {
      const room = (CELL - 2 * (size > 9.5 ? 0.85 : 0.42)) / (size * POINT);
      const parts = splitters.flatMap((split) => split(room, MAX_LINES, mayCut) ?? []);
      const count = parts.reduce((sum, { lines }) => sum + lines.length, 0);
      if (parts.length === clues.length && count * size * POINT * LINE_HEIGHT + 0.3 * clues.length <= CELL) return { size, parts, count };
    }
  }
  throw new Error(`a clue does not fit in its cell: ${clues.map(({ text }) => text).join(' / ')}`);
}

const ARROWS: Readonly<Record<string, readonly [path: string, x: number, y: number]>> = {
  right: ['M0 7h7M4.2 3.8 7.4 7 4.2 10.2', 0, 0],
  down: ['M7 0v7M3.8 4.2 7 7.4 10.2 4.2', 0.38, 0],
  'right-down': ['M0 3h4.5a2.5 2.5 0 0 1 2.5 2.5V10M4 7.2 7 10.2 10 7.2', 0, 0.05],
  'down-right': ['M3 0v4.5A2.5 2.5 0 0 0 5.5 7H10M7.2 4 10.2 7 7.2 10', 0.05, 0],
};

export interface SheetGrid {
  readonly svg: string;
  readonly width: number;
  readonly height: number;
  /** Of the smallest clue, in points. */
  readonly smallest: number;
}

/** The empty grid with its clues, in millimetres. It never sees the letters. */
export function sheetGrid({ width: columns, height: rows, cells }: PaperFile['puzzle']): SheetGrid {
  if (columns !== COLUMNS || rows !== ROWS) throw new Error(`the sheet holds a grid of ${COLUMNS} × ${ROWS}, not ${columns} × ${rows}`);
  const byCell = new Map<string, { readonly row: number; readonly column: number; readonly clues: Clue[] }>();
  for (const cell of cells) {
    if (cell.kind === 'letter') continue;
    const { row, column } = cell.position;
    const at = byCell.get(`${row},${column}`) ?? { row, column, clues: [] };
    byCell.set(`${row},${column}`, at);
    if (cell.kind !== 'definition') continue;
    const { text, arrow, separators } = cell as Definition;
    at.clues.push({ text: text.replaceAll('\'', '’'), arrow, separators: separators ?? [], middle: 0 });
  }
  let [fills, texts, rules, arrows, hyphens, smallest] = ['', '', '', '', '', LARGEST];
  const bent = new Set([...byCell.values()].flatMap(({ row, column, clues }) => (clues.some(({ arrow }) => arrow === 'right-down') ? [`${row},${column + 1}`] : [])));
  for (const { row, column, clues } of byCell.values()) {
    const [x, y] = [column * CELL, row * CELL];
    fills += `<rect x="${round(x)}" y="${round(y)}" width="${round(CELL)}" height="${round(CELL)}"/>`;
    if (clues.length === 0) continue;
    clues.sort((a, b) => Number(isDown(a.arrow)) - Number(isDown(b.arrow)));
    const { size, parts, count } = fit(clues);
    smallest = Math.min(smallest, size);
    const line = size * POINT * LINE_HEIGHT;
    const spare = (CELL - count * line) / clues.length;
    let top = y;
    parts.forEach(({ lines }, i) => {
      const height = (i === parts.length - 1 ? y + CELL : onDots(top + lines.length * line + spare)) - top;
      clues[i]!.middle = (top + height / 2 - y) / CELL;
      if (i > 0) rules += `<rect x="${round(x)}" y="${round(top)}" width="${round(CELL)}" height="${DOT}"/>`;
      // The line above and the one on the left take a dot of the cell: the words are centred in what is left.
      const capital = 0.7 * size * POINT;
      const tail = lines.length > 1 || /[gjpqyç,]/.test(lines[0]!) ? 0.05 * size * POINT : 0;
      const first = top + DOT / 2 + (height - (lines.length - 1) * line - capital) / 2 + capital - tail;
      lines.forEach((words, k) => { texts += `<text x="${round(x + (CELL + DOT) / 2)}" y="${round(first + k * line)}" font-size="${round(size * POINT)}">${escape(words)}</text>`; });
      top += height;
    });
    for (const { arrow, separators, middle } of clues) {
      const [toRow, toColumn] = [row + Number(isDown(arrow)), column + Number(arrow.startsWith('right'))];
      const [path, left, above] = ARROWS[arrow]!;
      const aside = arrow === 'down-right' && bent.has(`${toRow},${toColumn}`) ? 0.375 : left;
      arrows += `<path transform="translate(${round((toColumn + aside) * CELL + DOT)} ${round((toRow + (arrow === 'right' ? middle - 0.125 : above)) * CELL + DOT)}) scale(${round(CELL / 56)})" d="${path}"/>`;
      const across = arrow === 'right' || arrow === 'down-right';
      for (const after of separators) {
        const [cx, cy] = across ? [toColumn + after, toRow + 0.5] : [toColumn + 0.5, toRow + after];
        hyphens += `<rect x="${round(cx * CELL + DOT / 2 - 2)}" y="${round(cy * CELL + DOT / 2 - 0.55)}" width="4" height="1.1" rx=".55"/>`;
      }
    }
  }
  const [width, height] = [round(columns * CELL + DOT), round(rows * CELL + DOT)];
  let lines = '';
  for (let i = 1; i < columns; i += 1) lines += `<rect x="${round(i * CELL)}" y="0" width="${DOT}" height="${height}"/>`;
  for (let i = 1; i < rows; i += 1) lines += `<rect x="0" y="${round(i * CELL)}" width="${width}" height="${DOT}"/>`;
  return {
    width, height, smallest,
    svg: `<svg class="grid" viewBox="0 0 ${width} ${height}" style="width:${width}mm;height:${height}mm">
<clipPath id="r"><rect width="${width}" height="${height}" rx="2.4"/></clipPath>
<g clip-path="url(#r)"><g fill="#E6F2EA">${fills}</g><g fill="#6E9A86">${lines}${rules}</g></g>
<rect width="${width}" height="${height}" rx="2.4" fill="none" stroke="${INK}" stroke-width="${2 * DOT}"/>
<g fill="none" stroke="#5A3C00" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${arrows}</g>
<g fill="#5A3C00" stroke="#fff" stroke-width=".5" paint-order="stroke">${hyphens}</g>
<g font-family="Clue" font-weight="500" text-anchor="middle">${texts}</g></svg>`,
  };
}

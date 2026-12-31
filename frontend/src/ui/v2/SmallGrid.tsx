import { css, cx } from 'styled-system/css';
import { cell, clue } from './gridDrawing';

const open = cx(cell, css({ stroke: 'ws.drawnEdge' }));
const KINDS: Readonly<Record<string, string>> = { '#': clue, o: css({ fill: 'ws.thumbLetter' }), '.': open, '-': css({ fill: 'ws.thumbEmpty' }) };

/** A few large cells that stand for a grid, `width` wide: '#' a clue, 'o' a letter, '.' an open cell, '-' room left. Never a real grid in miniature: many small dark cells are unpleasant to look at. */
export function SmallGrid({ rows, width }: { readonly rows: readonly string[]; readonly width: number }) {
  const step = width / rows[0]!.length;
  const gap = step * 0.12;
  return rows.flatMap((row, y) => [...row].map((kind, x) => (
    <rect key={`${x}-${y}`} className={KINDS[kind]} x={x * step + gap / 2} y={y * step + gap / 2} width={step - gap} height={step - gap} rx={step * 0.16} />
  )));
}

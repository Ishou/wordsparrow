import { css, cx } from 'styled-system/css';
import { cell, clue } from './gridDrawing';

const open = cx(cell, css({ stroke: 'ws.drawnEdge' }));
const line = css({ fill: 'ws.surface', opacity: 0.75, _dark: { fill: 'ws.ground' } });
const KINDS: Readonly<Record<string, string>> = { '#': clue, o: css({ fill: 'ws.thumbLetter' }), '.': open, '-': css({ fill: 'ws.thumbEmpty' }) };

/** A few large cells that stand for a grid, `width` wide: '#' a clue, whose words are two pale lines, 'o' a letter, '.' an open cell, '-' room left. Never a real grid in miniature: many small dark cells are unpleasant to look at. */
export function SmallGrid({ rows, width }: { readonly rows: readonly string[]; readonly width: number }) {
  const step = width / rows[0]!.length;
  const gap = step * 0.12;
  return rows.flatMap((row, y) => [...row].map((kind, x) => (
    <g key={`${x}-${y}`} transform={`translate(${x * step} ${y * step})`}>
      <rect className={KINDS[kind]} x={gap / 2} y={gap / 2} width={step - gap} height={step - gap} rx={step * 0.16} />
      {kind === '#' ? <><rect className={line} x={step * 0.24} y={step * 0.34} width={step * 0.52} height={step * 0.1} rx={step * 0.05} /><rect className={line} x={step * 0.32} y={step * 0.56} width={step * 0.36} height={step * 0.1} rx={step * 0.05} /></> : null}
    </g>
  )));
}

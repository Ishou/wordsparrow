import { css } from 'styled-system/css';
import { clue, filledPlaces } from '@/ui/v2/gridDrawing';

const thumb = css({ flex: 'none' });
const PARTS = { letter: css({ fill: 'ws.thumbLetter' }), empty: css({ fill: 'ws.thumbEmpty' }), clue } as const;
const lines = css({ stroke: 'ws.cell', strokeWidth: '1.3', strokeLinecap: 'round' });
const arrows = css({ fill: 'none', stroke: 'ws.drawnClue', strokeWidth: '1.1', strokeLinecap: 'round', strokeLinejoin: 'round' });
const STEP = 15;
const SIDE = 13.4;
const CLUES = [[0, 0], [1, 2]] as const;
const isClue = (x: number, y: number) => CLUES.some(([cx, cy]) => cx === x && cy === y);
const PLACES = Array.from({ length: 12 }, (_, i) => [i % 4, Math.floor(i / 4)] as const).filter(([x, y]) => !isClue(x, y));
const cells = (places: ReadonlyArray<readonly [number, number]>) => places.map(([x, y]) => `M${x * STEP + 2.8} ${y * STEP + 0.8}h${SIDE - 4}a2 2 0 0 1 2 2v${SIDE - 4}a2 2 0 0 1-2 2h-${SIDE - 4}a2 2 0 0 1-2-2v-${SIDE - 4}a2 2 0 0 1 2-2z`).join('');
const each = (draw: (x: number, y: number) => string) => CLUES.map(([x, y]) => draw(x * STEP, y * STEP)).join('');
const CLUE_CELLS = cells(CLUES);
const CLUE_LINES = each((x, y) => `M${x + 3.8} ${y + 5.6}h7.4M${x + 3.8} ${y + 9.2}h4.8`);
const CLUE_ARROWS = each((x, y) => `M${x + 16} ${y + 7.5}h3.6m-1.6-1.6l1.6 1.6l-1.6 1.6`);

/** A few large cells of a grid, as full as the one it stands for: each clue with its text and its arrow. */
export function Thumb({ pct }: { readonly pct: number }) {
  const full = filledPlaces(pct / 100, PLACES.length);
  return (
    <svg className={thumb} width="53" height="53" viewBox="0 -7.5 60 60" aria-hidden="true">
      <path className={PARTS.empty} d={cells(PLACES.slice(full))} />
      <path data-played="" className={PARTS.letter} d={cells(PLACES.slice(0, full))} />
      <path className={PARTS.clue} d={CLUE_CELLS} />
      <path className={lines} d={CLUE_LINES} />
      <path className={arrows} d={CLUE_ARROWS} />
    </svg>
  );
}

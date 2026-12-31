import { css, cx } from 'styled-system/css';
import { Cell, DefCell, type AnswerDirection } from '@/design-system';
import { seatColorVars } from '@/ui/lib/playerColor';
import { BirdShapes } from './Bird';

// '#' a clue, '.' a cell still open. The words cross as in the grid they come from.
const ROWS = ['....#.', '.#..J.', '#TROUE', '.O.#DU', '#MEDOR'];
const CLUES: Readonly<Record<string, { readonly text: string; readonly byAuthor?: boolean }>> = {
  '0,4': { text: 'Sport de Léa', byAuthor: true }, '1,1': { text: 'Petit Thomas' }, '2,0': { text: 'Perce' }, '3,3': { text: 'Article' }, '4,0': { text: 'Notre chien', byAuthor: true },
};
const STARTS: Readonly<Record<string, AnswerDirection>> = { '1,4': 'down', '2,1': 'right', '3,4': 'right', '4,1': 'right' };
const COLUMNS = ROWS[0]!.length;

const isAuthors = (row: number, column: number) => row === 4 || column === 4;
// A word each; where two cross, the one across keeps its colour.
const seatAt = (row: number, column: number) => (row === 2 ? 0 : row === 3 && column > 3 ? 4 : row === 4 ? 1 : column === 4 ? 2 : 3);

const place = css({ position: 'relative', width: 'min(100%, calc(var(--picture-max, 100dvh) * 1.1))', marginInline: 'auto', containerType: 'inline-size', userSelect: 'none' });
const board = css({ display: 'grid', gap: '0.9cqw', padding: '1.5cqw', borderRadius: '2.4cqw', bg: 'ws.popBoard', fontSize: '4.3cqw', boxShadow: 'wsCard' });
const underBird = css({ paddingTop: '12cqw' });
const bird = css({ position: 'absolute', zIndex: 1, top: 0, right: '5cqw', width: '17cqw', overflow: 'visible' });

/** Few large cells with words that cross: what an own grid, or one filled by several, looks like. Decoration: the words around it carry the facts. */
export function ExampleGrid({ shows }: { readonly shows: 'author' | 'seats' }) {
  const seats = shows === 'seats';
  return (
    <div data-picture="" className={place} aria-hidden="true">
      <div className={cx(!seats && underBird)}>
        {seats ? null : <svg className={bird} viewBox="-30 -24 60 48"><BirdShapes mirrored /></svg>}
        <div className={board} style={{ gridTemplateColumns: `repeat(${COLUMNS}, minmax(0, 1fr))` }}>
          {ROWS.flatMap((line, row) => [...line].map((kind, column) => {
            const key = `${row},${column}`;
            const clue = CLUES[key];
            if (clue) return <DefCell key={key} clues={[clue.text]} authorClues={[!seats && clue.byAuthor === true]} />;
            const written = kind !== '.' && (seats || isAuthors(row, column));
            const state = !written ? 'empty' : seats ? 'solved' : 'activeWord';
            return <div key={key} style={seats && written ? seatColorVars(seatAt(row, column)) : undefined}><Cell state={state} tinted={seats} letter={written ? kind : undefined} arrows={STARTS[key] ? [STARTS[key]] : []} /></div>;
          }))}
        </div>
      </div>
    </div>
  );
}

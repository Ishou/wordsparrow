import { Cell, DefCell, type AnswerDirection } from '@/design-system';
import { seatColorVars } from '@/ui/lib/playerColor';
import { FlatBoard } from './FlatBoard';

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

/** Few large cells with words that cross: what an own grid, or one filled by several, looks like. Decoration: the words around it carry the facts. */
export function ExampleGrid({ shows, players = 8 }: {
  readonly shows: 'author' | 'seats';
  /** Only the colours of that many seats. */
  readonly players?: number;
}) {
  const seats = shows === 'seats';
  return (
    <FlatBoard columns={COLUMNS} bird={seats ? 'none' : 'stands'}>
      {ROWS.flatMap((line, row) => [...line].map((kind, column) => {
        const key = `${row},${column}`;
        const clue = CLUES[key];
        if (clue) return <DefCell key={key} clues={[clue.text]} authorClues={[!seats && clue.byAuthor === true]} />;
        const written = kind !== '.' && (seats || isAuthors(row, column));
        const state = !written ? 'empty' : seats ? 'solved' : 'activeWord';
        return <div key={key} style={seats && written ? seatColorVars(seatAt(row, column) % players) : undefined}><Cell state={state} tinted={seats} letter={written ? kind : undefined} arrows={STARTS[key] ? [STARTS[key]] : []} /></div>;
      }))}
    </FlatBoard>
  );
}

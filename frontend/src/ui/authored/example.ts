import type { Cell, Puzzle } from '@/domain';

// A made grid to look at: `#` a clue, a capital a word of its author, a small letter the site's.
const ROWS = ['#d#n#o#p#r', 'mediocrite', '#salut#LEA', 'van#buLot#', '#c#GloIres', 'eclAirCi#a', '#o#Te#O#Jp', 'eriE#tRoUe', '#DRAGON#Du', 'esaU#MEDOR'];

const letters = ROWS.flatMap((line, row) => [...line].flatMap((letter, column) => (letter === '#' ? [] : [{ row, column, letter: letter.toUpperCase(), own: letter !== letter.toLowerCase() }])));
const cells = ROWS.flatMap((line, row) => [...line].map((letter, col): Cell => (letter === '#' ? { kind: 'definition', position: { row, col }, clues: [{ text: '', arrow: 'right' }] } : { kind: 'letter', position: { row, col }, entry: '' })));

export const EXAMPLE = {
  puzzle: { id: 'example', title: '', language: 'fr', width: 10, height: 10, hintsAllowed: 0, hintsRemaining: 0, cells } satisfies Puzzle,
  letters: letters.filter(({ own }) => own),
  own: new Set(letters.filter(({ own }) => own).map(({ row, column }) => `${row},${column}`)),
};

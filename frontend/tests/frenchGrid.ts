import type { ArrowDirection, Cell, Puzzle } from '@/domain';

const ROWS = ['#D#N#O#P#R', 'MEDIOCRITE', '#SALUT#LEA', 'VAN#BULOT#', '#C#GLOIRES', 'ECLAIRCI#A', '#O#TE#O#JP', 'ERIE#TROUE', '#DRAGON#DU', 'ESAU#MEDOR'];
const CLUES: Record<string, ReadonlyArray<readonly [ArrowDirection, string]>> = {
  '0,0': [['down-right', 'Peu brillante'], ['right-down', 'Différends']],
  '0,2': [['down', 'Judoka gradé'], ['right-down', 'Grand fleuve']],
  '0,4': [['down', 'Pain d’hostie'], ['right-down', 'Huit musiciens']],
  '0,6': [['right-down', 'Mis en public']],
  '0,8': [['down', 'Prend le sein'], ['right-down', 'Soins intensifs']],
  '2,0': [['right', 'Bonjour bref'], ['down-right', 'Petit camion']],
  '2,6': [['right', 'Prénom court'], ['down', 'Cheval à corne']],
  '3,3': [['right', 'Coquillage'], ['down', 'Il a des bougies']],
  '3,9': [['down', 'Soldat du génie']],
  '4,0': [['down-right', 'Gâteau long']],
  '4,2': [['right', 'Célébrités']],
  '5,8': [['down', 'Sport sur tatami']],
  '6,0': [['down-right', 'Lac américain']],
  '6,2': [['right', 'Équerre'], ['down', 'Partira']],
  '6,5': [['down', 'Petit Thomas']],
  '6,7': [['right', 'Voisin de Séoul']],
  '7,4': [['right', 'Perce']],
  '8,0': [['right', 'Il crache du feu'], ['down-right', 'Jumeau de Jacob']],
  '8,7': [['right', 'Article']],
  '9,4': [['right', 'Chien fidèle']],
};

export const LETTERS = ROWS.flatMap((line, row) => [...line].flatMap((letter, column) => (letter === '#' ? [] : [{ row, column, letter }])));

/** A small grid of real words that cross. */
export const FRENCH: Puzzle = {
  id: 'french', title: 't', language: 'fr', width: 10, height: 10, hintsAllowed: 0, hintsRemaining: 0,
  cells: ROWS.flatMap((line, row) => [...line].map((letter, col): Cell => {
    if (letter !== '#') return { kind: 'letter', position: { row, col }, entry: '' };
    const [first, second] = CLUES[`${row},${col}`]!.map(([arrow, text]) => ({ arrow, text }));
    return { kind: 'definition', position: { row, col }, clues: second ? [first!, second] : [first!] };
  })),
};

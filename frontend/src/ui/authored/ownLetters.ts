import { wordInCells, type AuthoredEntry, type Puzzle } from '@/domain';
import { orderClues } from '@/ui/components/grid/orderClues';
import { posKey } from '@/ui/components/grid/playLayout';

/** Where the author's words stand in their grid. The server never sends letters, so only the browser they were written in knows. */
export function ownLetters(puzzle: Puzzle, entries: readonly AuthoredEntry[]) {
  const clues = orderClues(puzzle);
  const letters = entries.flatMap(({ word, clue }) => {
    const { letters: inCells } = wordInCells(word);
    const places = clues.filter((c) => c.text === clue.trim() && c.cells.length === inCells.length);
    // Two places look alike when the site gave one of its words the same clue: better none than the wrong one.
    const cells = places.length === 1 ? places[0]!.cells : [];
    return cells.map(({ row, col }, i) => ({ row, column: col, letter: inCells[i]! }));
  });
  return { letters, own: new Set(letters.map(({ row, column }) => posKey(row, column))) };
}

import type { OrderedClue } from './orderClues';
import { posKey } from './playLayout';

export interface FoundClues {
  /** The clue cells whose every word is found. */
  readonly solved: ReadonlySet<string>;
  /** Those found without a revealed letter: a flower takes their place. */
  readonly bloomed: ReadonlySet<string>;
}

const NONE: ReadonlySet<string> = new Set();

export function foundClues(clues: readonly OrderedClue[], validated: ReadonlySet<string>, revealed: ReadonlySet<string> = NONE): FoundClues {
  const lettersOf = new Map<string, string[]>();
  for (const { key, cells } of clues) {
    const cell = key.split(':').slice(0, 2).join(',');
    lettersOf.set(cell, [...(lettersOf.get(cell) ?? []), ...cells.map(({ row, col }) => posKey(row, col))]);
  }
  const solved = [...lettersOf].filter(([, letters]) => letters.every((k) => validated.has(k)));
  return {
    solved: new Set(solved.map(([cell]) => cell)),
    bloomed: new Set(solved.filter(([, letters]) => !letters.some((k) => revealed.has(k))).map(([cell]) => cell)),
  };
}

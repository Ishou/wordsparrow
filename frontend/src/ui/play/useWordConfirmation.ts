import { useCallback, useEffect, useMemo, useRef } from 'react';
import { normalizeAnswerLetter, type Position, type Puzzle } from '@/domain';
import type { CustomPuzzles, FilledCellInput } from '@/application';
import { inputAt, useLockedLetters } from '@/ui/components/grid/lockedLetters';
import { orderClues } from '@/ui/components/grid/orderClues';
import { posKey } from '@/ui/components/grid/playLayout';
import { useCoopValidating } from '@/ui/v2/multiplayer/useCoopValidating';

function readWord(cells: ReadonlyArray<Position>): FilledCellInput[] | null {
  const word: FilledCellInput[] = [];
  for (const { row, col } of cells) {
    const letter = normalizeAnswerLetter(inputAt(row, col)?.value ?? '');
    if (!letter) return null;
    word.push({ row, column: col, letter });
  }
  return word;
}

const spell = (word: ReadonlyArray<FilledCellInput> | null) => word?.map((c) => c.letter).join('');

/** Confirms each word as soon as it is complete, on a custom grid started with that option (ADR-0128). */
export function useWordConfirmation({
  puzzle,
  customPuzzles,
  lockedPositions,
  onCorrect,
  onRestored,
  onWrong,
}: {
  readonly puzzle: Puzzle;
  readonly customPuzzles?: CustomPuzzles;
  readonly lockedPositions: ReadonlySet<string>;
  readonly onCorrect: (cells: ReadonlyArray<{ row: number; column: number }>) => void;
  // A letter of a right word is back, after the player had changed it while the answer was on its way.
  readonly onRestored: (row: number, col: number, letter: string) => void;
  // Wrong, and just completed by the player.
  readonly onWrong: (cells: ReadonlyArray<{ row: number; column: number }>) => void;
}) {
  const checker = puzzle.custom?.confirmWords ? customPuzzles : undefined;
  const words = useMemo(() => (checker ? orderClues(puzzle).map((c) => c.cells).filter((w) => w.length > 1) : []), [checker, puzzle]);
  const { validating, noteLocalFill, noteServerReject } = useCoopValidating(puzzle, lockedPositions);
  const lockedRef = useRef(lockedPositions);
  lockedRef.current = lockedPositions;
  const onCorrectRef = useRef(onCorrect);
  onCorrectRef.current = onCorrect;
  const known = useRef(new Map<string, string>());
  useLockedLetters(lockedPositions, known, onRestored);
  const onWrongRef = useRef(onWrong);
  onWrongRef.current = onWrong;

  const check = useCallback(
    async (cells: ReadonlyArray<Position>, justCompleted: boolean) => {
      if (!checker || cells.every((p) => lockedRef.current.has(posKey(p.row, p.col)))) return;
      const word = readWord(cells);
      if (!word) return;
      const correct = await checker.checkWord(puzzle.id, word);
      if (correct) {
        for (const { row, column, letter } of word) known.current.set(posKey(row, column), letter);
        return onCorrectRef.current(word);
      }
      // A letter changed while the answer was on its way: that newer word has its own check.
      if (spell(readWord(cells)) !== spell(word)) return;
      noteServerReject(word);
      if (justCompleted) onWrongRef.current(word);
    },
    [checker, puzzle.id, noteServerReject],
  );

  // Words completed while the server was out of reach get their answer at the next opening.
  useEffect(() => {
    for (const cells of words) void check(cells, false).catch(() => {});
  }, [words, check]);

  const confirmWordsAt = useCallback(
    (row: number, col: number) => {
      if (!checker) return;
      noteLocalFill(row, col);
      for (const cells of words) {
        if (cells.some((p) => p.row === row && p.col === col)) void check(cells, true).catch(() => {});
      }
    },
    [checker, words, check, noteLocalFill],
  );

  return { confirmWordsAt, validatingPositions: validating };
}

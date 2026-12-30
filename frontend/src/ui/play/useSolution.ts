import { useEffect, useRef, useState } from 'react';
import type { GridSolution } from '@/application';
import { NOOP_ANALYTICS, trackSolutionViewed, type AnalyticsPort, type SolutionPart } from '@/application/analytics';
import type { Puzzle } from '@/domain';

/** What the sheet says; null while it is closed. */
export type SolutionStep = 'choose' | 'confirm' | 'tomorrow' | 'replaced' | null;

export interface SolutionOptions {
  readonly puzzle: Puzzle;
  /** Where the letters come from; null when it is too early for them. */
  readonly source?: () => Promise<GridSolution | null>;
  /** The whole solution is there from the first choice on: only the part that was asked for may be shown. */
  readonly onReveal: (part: 'letter' | 'word', solution: GridSolution) => void;
  readonly analytics?: AnalyticsPort;
}

/** Gives a letter, a word or the whole grid, on request only (ADR-0135). */
export function useSolution({ puzzle, source, onReveal, analytics = NOOP_ANALYTICS }: SolutionOptions) {
  const [step, setStep] = useState<SolutionStep>(null);
  const [state, setState] = useState<'idle' | 'waiting' | 'failed'>('idle');
  const [known, setKnown] = useState<GridSolution | null>(null);
  const [tooEarly, setTooEarly] = useState(false);
  const [isShown, setIsShown] = useState(false);
  const [lastPart, setLastPart] = useState<SolutionPart | null>(null);
  const counted = useRef(new Set<SolutionPart>());
  // An answer that comes once the sheet is closed, or the grid left, gives nothing.
  const turn = useRef(0);
  useEffect(() => () => void (turn.current += 1), [puzzle.id]);
  const reveal = useRef(onReveal);
  reveal.current = onReveal;

  const go = (next: SolutionStep) => {
    turn.current += 1;
    setState('idle');
    setStep(next);
  };
  const give = (part: SolutionPart, solution: GridSolution) => {
    go(null);
    setLastPart(part);
    if (!counted.current.has(part)) trackSolutionViewed(analytics, puzzle, part);
    counted.current.add(part);
    if (part === 'grid') setIsShown(true);
    else reveal.current(part, solution);
  };
  /** The letters to compare with; null when the sheet explains why there are none. */
  const lettersToCheck = async (): Promise<GridSolution | 'tooEarly' | null> => {
    if (known || !source) return known;
    const solution = await source();
    if (solution?.puzzleId === puzzle.id) {
      setKnown(solution);
      return solution;
    }
    if (!solution) {
      setTooEarly(true);
      return 'tooEarly';
    }
    go('replaced');
    return null;
  };
  const ask = (part: SolutionPart) => {
    if (known) return give(part, known);
    if (!source) return;
    const mine = ++turn.current;
    setState('waiting');
    source().then((solution) => {
      if (mine !== turn.current) return;
      if (!solution) {
        setTooEarly(true);
        return go('tomorrow');
      }
      if (solution.puzzleId !== puzzle.id) return go('replaced');
      setKnown(solution);
      give(part, solution);
    }, () => { if (mine === turn.current) setState('failed'); });
  };

  return {
    step,
    state,
    /** The day is not over for the server, whatever the clock of the device says. */
    tooEarly,
    /** The whole solution, while it shows in place of the player's grid. */
    shown: isShown ? known : null,
    /** The next letter needs no question. */
    givesLetters: lastPart === 'letter',
    open: () => go('choose'),
    confirm: () => go('confirm'),
    close: () => go(null),
    ask,
    lettersToCheck,
    back: () => setIsShown(false),
  };
}

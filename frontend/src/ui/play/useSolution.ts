import { useEffect, useRef, useState } from 'react';
import { CustomPuzzleError, type GridSolution } from '@/application';
import { NOOP_ANALYTICS, trackSolutionViewed, type AnalyticsPort, type SolutionPart } from '@/application/analytics';
import type { Puzzle } from '@/domain';

/** What the sheet says; null while it is closed. */
export type SolutionStep = 'choose' | 'confirm' | 'tomorrow' | 'replaced' | 'notYours' | null;

export interface SolutionOptions {
  readonly puzzle: Puzzle;
  /** Where the letters come from; null when it is too early for them, or when the grid is another player's. */
  readonly source?: () => Promise<GridSolution | null>;
  /** The whole solution is there from the first choice on: only the part that was asked for may be shown. */
  readonly onReveal: (part: 'letter' | 'word', solution: GridSolution) => void;
  /** The letters are for an account, and the session has ended. */
  readonly onSignedOut?: () => void;
  readonly analytics?: AnalyticsPort;
}

const isSignedOut = (error: unknown) => error instanceof CustomPuzzleError && error.kind === 'signed-out';

/** Gives a letter, a word or the whole grid, on request only (ADR-0135). */
export function useSolution({ puzzle, source, onReveal, onSignedOut, analytics = NOOP_ANALYTICS }: SolutionOptions) {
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
  const explain = (answer: GridSolution | null) => {
    if (!answer && !puzzle.custom) setTooEarly(true);
    go(answer ? 'replaced' : puzzle.custom ? 'notYours' : 'tomorrow');
  };
  const askToSignIn = () => {
    go(null);
    onSignedOut?.();
  };
  /** The letters to compare with; null when the sheet explains why there are none. */
  const lettersToCheck = async (): Promise<GridSolution | 'tooEarly' | null> => {
    if (known || !source) return known;
    const solution = await source().catch((error: unknown) => {
      if (!isSignedOut(error)) throw error;
      return undefined;
    });
    if (solution === undefined) {
      askToSignIn();
      return null;
    }
    if (solution?.puzzleId === puzzle.id) {
      setKnown(solution);
      return solution;
    }
    if (!solution && !puzzle.custom) {
      setTooEarly(true);
      return 'tooEarly';
    }
    explain(solution);
    return null;
  };
  const ask = (part: SolutionPart) => {
    if (known) return give(part, known);
    if (!source) return;
    const mine = ++turn.current;
    setState('waiting');
    source().then((solution) => {
      if (mine !== turn.current) return;
      if (solution?.puzzleId !== puzzle.id) return explain(solution);
      setKnown(solution);
      give(part, solution);
    }, (error: unknown) => {
      if (mine !== turn.current) return;
      if (isSignedOut(error)) askToSignIn();
      else setState('failed');
    });
  };

  return {
    step,
    state,
    /** The letters are here: nothing more is asked of the server. */
    isKnown: known !== null,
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

import { useCallback, useEffect, useRef, useState } from 'react';
import { normalizeAnswerLetter, type Puzzle } from '@/domain';
import { VerifyRequestError, type PuzzleSolver } from '@/application';
import type { SoundPlayer } from '@/application/session/SoundPlayer';
import { t } from '@/ui/i18n';
import { useCountdownTicker } from './useCountdownTicker';

const ERROR_MS = 6000;

const posKey = (row: number, col: number): string => `${row},${col}`;

export interface GridVerificationState {
  readonly pending: boolean;
  /** Live seconds until the next allowed call; `null` before any call has seeded a cooldown this session. */
  readonly secondsUntilNextVerify: number | null;
  /** Letters found wrong, until they are written again. */
  readonly wrongPositions: ReadonlySet<string>;
  readonly noteRewritten: (row: number, col: number) => void;
  readonly errorMessage: string | null;
  // Gathers filled, not-yet-locked cells from the DOM and submits them; no-ops while pending/cooling or with nothing to check.
  readonly verify: () => void;
}

const letterIn = (row: number, col: number) =>
  normalizeAnswerLetter(document.querySelector<HTMLInputElement>(`input[data-cell-kind="letter"][data-row="${row}"][data-col="${col}"]`)?.value ?? '');

export function useGridVerification(
  puzzle: Puzzle,
  solver: Pick<PuzzleSolver, 'verify'>,
  // Cells to exclude from submission — already locked via an earlier correct verify, hint, or auto-validation.
  lockedPositions: ReadonlySet<string>,
  // Fired with every cell verified correct so the route can lock + persist them via the existing hint/co-op path.
  onCorrect: (positions: ReadonlyArray<{ row: number; column: number }>) => void,
  soundPlayer?: SoundPlayer,
  // Verify plays its own woven sweep; this one-shot flag tells useGridSounds to skip the generic cue for the lock it triggers.
  suppressWordCueRef?: { current: boolean },
  // How many of the letters were right and wrong; none of either when there was nothing to check.
  onVerdict?: (verdict: { readonly right: number; readonly wrong: number }) => void,
  // The session has ended: whoever listens says it, in place of the message.
  onSignedOut?: () => void,
): GridVerificationState {
  const [pending, setPending] = useState(false);
  // Seed from the server-authoritative cooldown on the puzzle so a reload shows the countdown synced from the first paint (ADR-0099), not "available until the first click".
  const [serverSeconds, setServerSeconds] = useState<number | null>(
    () => puzzle.secondsUntilNextVerify ?? null,
  );
  const [wrongPositions, setWrongPositions] = useState<ReadonlySet<string>>(() => new Set());
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Display-only ticker; the server stays source of truth for the cooldown gate itself.
  const secondsUntilNextVerify = useCountdownTicker(serverSeconds);
  const liveSecondsRef = useRef(secondsUntilNextVerify);
  liveSecondsRef.current = secondsUntilNextVerify;

  const lockedRef = useRef(lockedPositions);
  lockedRef.current = lockedPositions;
  const onCorrectRef = useRef(onCorrect);
  const onVerdictRef = useRef(onVerdict);
  const onSignedOutRef = useRef(onSignedOut);
  const soundPlayerRef = useRef(soundPlayer);
  useEffect(() => {
    onCorrectRef.current = onCorrect;
    onVerdictRef.current = onVerdict;
    onSignedOutRef.current = onSignedOut;
    soundPlayerRef.current = soundPlayer;
  }, [onCorrect, onVerdict, onSignedOut, soundPlayer]);

  const requestSeqRef = useRef(0);

  // On a phone the error stands in place of the title and the time, which must come back.
  useEffect(() => {
    if (errorMessage === null) return;
    const id = window.setTimeout(() => setErrorMessage(null), ERROR_MS);
    return () => window.clearTimeout(id);
  }, [errorMessage]);

  // Reset on puzzle change; re-seed from the new puzzle's server cooldown.
  useEffect(() => {
    setPending(false);
    setServerSeconds(puzzle.secondsUntilNextVerify ?? null);
    setWrongPositions(new Set());
    setErrorMessage(null);
    requestSeqRef.current += 1;
  }, [puzzle.id, puzzle.secondsUntilNextVerify]);

  const noteRewritten = useCallback((row: number, col: number) => {
    const key = posKey(row, col);
    setWrongPositions((prev) => (prev.has(key) ? new Set([...prev].filter((k) => k !== key)) : prev));
  }, []);

  const verify = useCallback(() => {
    if (pending || (liveSecondsRef.current ?? 0) > 0) return;

    const cells: { row: number; column: number; letter: string }[] = [];
    for (const cell of puzzle.cells) {
      if (cell.kind !== 'letter') continue;
      const key = posKey(cell.position.row, cell.position.col);
      if (lockedRef.current.has(key)) continue;
      const normalized = letterIn(cell.position.row, cell.position.col);
      if (!normalized) continue;
      cells.push({ row: cell.position.row, column: cell.position.col, letter: normalized });
    }
    if (cells.length === 0) {
      onVerdictRef.current?.({ right: 0, wrong: 0 });
      return;
    }

    const seq = ++requestSeqRef.current;
    setPending(true);
    setErrorMessage(null);
    void solver
      .verify(puzzle.id, cells)
      .then((result) => {
        if (seq !== requestSeqRef.current) return;
        setServerSeconds(result.secondsUntilNextVerify);

        // A letter changed while the answer was on its way has no answer.
        const sent = new Map(cells.map((c) => [posKey(c.row, c.column), c.letter]));
        const still = result.cells.filter((c) => letterIn(c.row, c.column) === sent.get(posKey(c.row, c.column)));
        if (still.length === 0) return;

        // The sound follows the pass over the grid, one diagonal after the other: correct → rising tick, wrong → thud.
        const ordered = still.sort((a, b) => a.row + a.column - (b.row + b.column) || a.row - b.row);
        const verdicts = ordered.map((c) => c.correct);
        const correct = ordered.filter((c) => c.correct).map((c) => ({ row: c.row, column: c.column }));

        if (soundPlayerRef.current) {
          // Only suppress the generic cue when a lock will fire it (there is at least one correct cell).
          if (suppressWordCueRef && correct.length > 0) suppressWordCueRef.current = true;
          soundPlayerRef.current.playVerifySweep(verdicts);
        }

        onVerdictRef.current?.({ right: correct.length, wrong: ordered.length - correct.length });
        setWrongPositions(new Set(ordered.filter((c) => !c.correct).map((c) => posKey(c.row, c.column))));
        if (correct.length > 0) onCorrectRef.current(correct);
      })
      .catch((err: unknown) => {
        if (seq !== requestSeqRef.current) return;
        if (err instanceof VerifyRequestError) {
          if (err.kind === 'cooldown-active') {
            setServerSeconds(err.secondsUntilNextVerify ?? 0);
            setErrorMessage(t('grid.verify.error.cooldown'));
          } else if (err.kind === 'auth-required') {
            if (onSignedOutRef.current) onSignedOutRef.current();
            else setErrorMessage(t('grid.verify.error.authRequired'));
          } else {
            setErrorMessage(t('grid.verify.error.generic'));
          }
        } else {
          setErrorMessage(t('grid.verify.error.generic'));
        }
      })
      .finally(() => {
        if (seq !== requestSeqRef.current) return;
        setPending(false);
      });
  }, [pending, puzzle, solver, suppressWordCueRef]);

  return { pending, secondsUntilNextVerify, wrongPositions, noteRewritten, errorMessage, verify };
}

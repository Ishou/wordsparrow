import { useCallback, useEffect, useRef } from 'react';
import type { Position, Puzzle } from '@/domain';
import { posKey } from './playLayout';
import type { Clue, GridNavigation } from './useGridNavigation';

// Reads the live <input> for a letter cell — values live in the DOM (ADR-0002 §4), not React state.
export function inputAt(row: number, col: number): HTMLInputElement | null {
  return document.querySelector<HTMLInputElement>(`input[data-cell-kind="letter"][data-row="${row}"][data-col="${col}"]`);
}

export interface UseAdvanceOnValidationOptions {
  readonly puzzle: Puzzle;
  readonly nav: GridNavigation;
  // Validated/locked cells keyed `row,col`; solo client-validates, coop gets server `wordLocked` — both feed here.
  readonly validatedPositions: ReadonlySet<string>;
  // The clue under the focused cell (`nav.currentClue`) — the word the firewall may advance past.
  readonly currentClue: Clue | null;
  // Whole grid solved: suppress advancing so the cursor never chases past the last word.
  readonly completed: boolean;
  // Coop: the locked cells this player completed; omit when every word is the player's own.
  readonly ownLocks?: ReadonlySet<string>;
}

export interface AdvanceOnValidation {
  // Wire to PuzzleBoard's `onBeatComplete`: runs the advance queued when another player completed the focused word.
  readonly onBeatComplete: () => void;
  // Signal a Tab/cycle move (jump) before its validation lands, so the firewall steps to the next clue.
  readonly markJump: (dir: 1 | -1) => void;
  // Whether the cursor is on its way out of a word another player completed; to read before this hook's effect, in a layout effect.
  readonly movedByOther: () => boolean;
}

// Shared focus-advance firewall: derives "just validated this tick" from a diff of `validatedPositions`, so solo (client validate) and coop (server `wordLocked`) share one advance-to-next-word path.
export function useAdvanceOnValidation({
  puzzle,
  nav,
  validatedPositions,
  currentClue,
  completed,
  ownLocks,
}: UseAdvanceOnValidationOptions): AdvanceOnValidation {
  const byPos = useRef(new Map<string, { kind: string }>());
  const builtForRef = useRef<Puzzle | null>(null);
  if (builtForRef.current !== puzzle) {
    const m = new Map<string, { kind: string }>();
    for (const c of puzzle.cells) m.set(posKey(c.position.row, c.position.col), { kind: c.kind });
    byPos.current = m;
    builtForRef.current = puzzle;
  }

  // Tab/cycle direction + jump flag so a validated-cell skip distinguishes arrow moves from Tab/cycle.
  const tabDirRef = useRef<1 | -1>(1);
  const jumpPendingRef = useRef(false);
  const cycleClueRef = useRef(nav.cycleClue);
  cycleClueRef.current = nav.cycleClue;
  const cluesRef = useRef(nav.allClues);
  cluesRef.current = nav.allClues;
  const currentClueRef = useRef<Clue | null>(currentClue);
  currentClueRef.current = currentClue;
  const ownLocksRef = useRef(ownLocks);
  ownLocksRef.current = ownLocks;
  // Another player's word may lock while this one is still typing it: that advance waits here for the end of the beat.
  const pendingAdvanceRef = useRef<(() => void) | null>(null);
  // Holds along the whole walk over words already solved.
  const movedByOtherRef = useRef(false);
  const movedByOther = useCallback(() => movedByOtherRef.current, []);
  // Previous validation set — its diff yields the cells that just validated this tick.
  const prevValidatedRef = useRef<ReadonlySet<string>>(validatedPositions);

  // Walks along vec skipping validated cells; adjacent crosses gaps, jump stops at word boundary.
  const findNextEditable = useCallback(
    (from: Position, vec: { dr: number; dc: number }, validated: ReadonlySet<string>, adjacent: boolean): Position | null => {
      if (vec.dr === 0 && vec.dc === 0) return null;
      let r = from.row + vec.dr;
      let c = from.col + vec.dc;
      while (r >= 0 && r < puzzle.height && c >= 0 && c < puzzle.width) {
        const cell = byPos.current.get(posKey(r, c));
        if (!cell || cell.kind !== 'letter') {
          if (!adjacent) break;
        } else if (!validated.has(posKey(r, c))) {
          return { row: r, col: c };
        }
        r += vec.dr;
        c += vec.dc;
      }
      return null;
    },
    [puzzle.height, puzzle.width],
  );

  const onBeatComplete = useCallback(() => {
    const advance = pendingAdvanceRef.current;
    pendingAdvanceRef.current = null;
    advance?.();
  }, []);

  const cursor = nav.localCursor;
  const fRow = cursor?.position.row ?? -1;
  const fCol = cursor?.position.col ?? -1;
  const fDir = cursor?.direction ?? 'across';
  // Lets the host signal a Tab/cycle move (jump) vs an arrow step before validation lands.
  const markJump = useCallback((dir: 1 | -1) => {
    tabDirRef.current = dir;
    jumpPendingRef.current = true;
  }, []);
  const prevFocusRef = useRef<Position | null>(null);
  const prevDirRef = useRef(fDir);
  useEffect(() => {
    const wasJump = jumpPendingRef.current;
    jumpPendingRef.current = false;
    const prevValidated = prevValidatedRef.current;
    prevValidatedRef.current = validatedPositions;
    const cur = fRow >= 0 ? { row: fRow, col: fCol } : null;
    const prev = prevFocusRef.current;
    prevFocusRef.current = cur;
    const moved = cur?.row !== prev?.row || cur?.col !== prev?.col;
    if (moved) pendingAdvanceRef.current = null;
    const byOther = movedByOtherRef.current;
    if (moved || prevDirRef.current !== fDir) movedByOtherRef.current = false;
    prevDirRef.current = fDir;
    if (!cur || !validatedPositions.has(posKey(cur.row, cur.col))) return;
    const adjacent = !wasJump && !!prev && Math.abs(cur.row - prev.row) + Math.abs(cur.col - prev.col) === 1;
    // Only advance if the WHOLE current word is solved; partial or wrong keeps focus.
    const wordKeys = (currentClueRef.current?.cells ?? []).map((c) => posKey(c.position.row, c.position.col));
    const justLocked = wordKeys.filter((k) => !prevValidated.has(k) && validatedPositions.has(k));
    const justValidated = justLocked.length > 0;
    // Deliberately selecting an already-solved word (a tap/click landing focus on it — not an arrow step, a Tab jump, or a fresh this-tick completion) keeps focus so the player can act on its clue (e.g. report it). Without this the firewall bounces to the next unsolved word.
    if (!adjacent && !wasJump && !justValidated) return;
    const vec =
      adjacent && prev
        ? { dr: cur.row - prev.row, dc: cur.col - prev.col }
        : { dr: fDir === 'down' ? 1 : 0, dc: fDir === 'across' ? 1 : 0 };
    const target = findNextEditable(cur, vec, validatedPositions, adjacent);
    const fullySolved = wordKeys.length > 0 && wordKeys.every((k) => validatedPositions.has(k));
    // A crossing word that locks the cell in hand must not move the player: their next letter belongs to this cell.
    if (!moved && !fullySolved) return;
    if (target && (fullySolved || wordKeys.includes(posKey(target.row, target.col)))) {
      inputAt(target.row, target.col)?.focus();
    } else if (adjacent && prev) {
      inputAt(prev.row, prev.col)?.focus();
    } else if (!adjacent && !completed && fullySolved) {
      // The last word locks before `completed` in coop: with nowhere left to go, cycling would never end.
      if (cluesRef.current.every((clue) => clue.cells.every((c) => validatedPositions.has(posKey(c.position.row, c.position.col))))) return;
      const theirs = justValidated ? ownLocksRef.current !== undefined && !justLocked.some((k) => ownLocksRef.current!.has(k)) : byOther;
      const advance = () => {
        jumpPendingRef.current = true;
        movedByOtherRef.current = theirs;
        cycleClueRef.current(tabDirRef.current);
      };
      if (justValidated && theirs) {
        pendingAdvanceRef.current = advance;
        return;
      }
      advance();
    }
  }, [fRow, fCol, fDir, validatedPositions, findNextEditable, completed]);

  return { onBeatComplete, markJump, movedByOther };
}

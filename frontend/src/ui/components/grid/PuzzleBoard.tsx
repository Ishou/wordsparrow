import {
  forwardRef,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { css, cx } from 'styled-system/css';
import type { Cell as DomainCell, Position, Puzzle } from '@/domain';
import { Cell, DefCell, type AnswerDirection, type CellState } from '@/design-system';
import { seatColorVars } from '@/ui/lib/playerColor';
import { type CellHighlight, type Clue, type GridNavigation } from './useGridNavigation';
import { t } from '@/ui/i18n';
import { GRID_INPUT_GUARDS } from './gridInputGuards';
import { useTouchPrimary } from '@/ui/components/keyboard/useTouchPrimary';
import { solvePulseCellDelaysMs } from '@/application/grid/solvePulse';
import { CELL, GAP, STRIDE, posKey, exitsRight } from './playLayout';
import { PanZoom, type BoardView, type PanZoomHandle } from '@/ui/play/PanZoom';
import type { Word } from '@/ui/play/camera';
import { SeparatorOverlay } from './SeparatorOverlay';
import { useBoardMotion } from './useBoardMotion';

const boardWrap = css({ position: 'relative', width: 'max-content' });
const srOnly = css({ srOnly: true });
const boardGrid = css({ display: 'grid', position: 'relative', zIndex: 1 });
const spacer = css({ borderRadius: '8px' });

// Keycap (state visuals) + transparent uncontrolled input on top; cell values in the DOM (ADR-0002 §4).
const cellWrap = css({ position: 'relative', cursor: 'pointer' });
// Sakura halo bloomed around a freshly-solved word's cells during the solve beat.
const cellGlow = css({ borderRadius: '13px', zIndex: 1, animation: 'wsSolveGlow 0.45s ease-out both' });
// Discreet "checking with the server" ring on a completed word awaiting its verdict; outline (not box-shadow) so it never clobbers the cell's state ring.
const cellValidating = css({ borderRadius: '8px', outline: '2px solid', outlineOffset: '-2px', animation: 'wsValidating 1.1s ease-in-out infinite' });
// Quick rotational wobble on a completed-but-wrong word's cells ("not quite"); reduced motion swaps to a static outline (ADR-0050).
const cellShake = css({
  zIndex: 1,
  animation: 'wsShake 0.4s ease-in-out both',
  '@media (prefers-reduced-motion: reduce)': {
    animation: 'none',
    outline: '2px solid token(colors.ws.sakuraDark)',
    outlineOffset: '-2px',
  },
});
const letterInput = css({
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  appearance: 'none',
  WebkitAppearance: 'none',
  border: 'none',
  outline: 'none',
  background: 'transparent',
  // Centres the letter on the face, above the edge.
  padding: '0 0 2px',
  margin: 0,
  textAlign: 'center',
  fontFamily: 'wsDisplay',
  fontWeight: 'semibold',
  fontSize: '1.95em',
  caretColor: 'transparent',
  borderRadius: '8px',
  cursor: 'pointer',
  '&::-webkit-search-cancel-button, &::-webkit-search-decoration': { WebkitAppearance: 'none', display: 'none' },
  '&::selection': { background: 'transparent' },
  '&:read-only': { cursor: 'default' },
});
// Exclusive classes: two `color` utilities on one element would race on stylesheet order.
const letterInputIdle = css({ color: 'ws.text' });
const letterInputOnActive = css({ color: 'ws.onAction' });
const letterInputOnSeat = css({ color: 'ws.onSeat' });

// One letter slot: keycap (state visuals) + transparent input (live value).
function LetterSlot({
  row,
  col,
  entry,
  validated,
  validating,
  touchPrimary,
  highlight,
  nav,
  onKeyDown,
  solveDelay,
  celebrateDelay,
  rejectShake,
  seat,
  arrows,
}: {
  readonly row: number;
  readonly col: number;
  readonly entry: string;
  readonly validated: boolean;
  // Seat of the player who found this cell; tints the solved fill. Absent in solo, and once they have left.
  readonly seat?: number;
  // A completed word whose server validation is slow to respond — discreet jade ring until the verdict lands (gated upstream).
  readonly validating?: boolean;
  // On touch the cell is read-only so no editing caret/selection appears; letters arrive from the on-screen keyboard.
  readonly touchPrimary: boolean;
  readonly highlight: CellHighlight;
  readonly nav: GridNavigation;
  readonly onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void;
  // ms stagger for the flatten ripple when this cell just validated; omit for a static solved tile.
  readonly solveDelay?: number;
  // ms stagger for the sakura solve-beat halo; omit when not celebrating.
  readonly celebrateDelay?: number;
  // true while this cell's word wobbles after a wrong completion.
  readonly rejectShake?: boolean;
  readonly arrows?: readonly AnswerDirection[];
}) {
  // Live per-cell mirror (not the frozen `entry` seed prop) — updates the tier as the player types. Callers must seed the mirror at mount for resumed cells (see LiveCoopScreen/PlayScreen's rejoin-resync effect).
  const liveEntry = nav.getEntryAt(row, col);
  const state: CellState = validated
    ? 'solved'
    : highlight.focused
      ? 'active'
      : highlight.currentWord
        ? 'activeWord'
        : liveEntry !== ''
          ? 'filled'
          : 'empty';
  const tinted = validated && seat !== undefined;
  const wrapStyle: Record<string, string> = {};
  if (celebrateDelay !== undefined) wrapStyle.animationDelay = `${celebrateDelay}ms`;
  if (tinted) Object.assign(wrapStyle, seatColorVars(seat));
  return (
    // mousedown-preventDefault keeps pan-start on a cell from stealing focus.
    <div
      className={cx(cellWrap, celebrateDelay !== undefined && cellGlow, rejectShake && cellShake, validating && !validated && cellValidating)}
      style={Object.keys(wrapStyle).length > 0 ? wrapStyle : undefined}
      data-row={row}
      data-col={col}
      data-validating={validating && !validated ? 'true' : undefined}
      onClick={nav.handleClick}
      onMouseDown={(e) => e.preventDefault()}
    >
      <Cell state={state} solveDelay={solveDelay} tinted={tinted} selected={highlight.focused || highlight.currentWord} arrows={arrows} />
      <input
        ref={nav.registerCellRef}
        {...GRID_INPUT_GUARDS}
        aria-label={`Ligne ${row + 1}, colonne ${col + 1}`}
        defaultValue={entry}
        readOnly={validated || touchPrimary}
        aria-readonly={validated || undefined}
        tabIndex={validated ? -1 : undefined}
        className={cx(letterInput, state === 'active' ? letterInputOnActive : tinted ? letterInputOnSeat : letterInputIdle)}
        data-row={row}
        data-col={col}
        data-cell-kind="letter"
        onKeyDown={onKeyDown}
        onFocus={nav.handleFocus}
        onBlur={nav.handleBlur}
        onInput={nav.handleInput}
      />
    </div>
  );
}

function wordAt({ definition, direction, cells }: Clue, { row, col }: Position): Word {
  const across = direction === 'across';
  const along = (p: Position) => (across ? p.col : p.row);
  return { across, line: across ? row : col, from: along(cells[0]!.position), to: along(cells[cells.length - 1]!.position), at: across ? col : row, clue: definition.position };
}

export interface PuzzleBoardHandle {
  // From the whole grid to a close view of the word in hand, or back.
  readonly toggleZoom: () => void;
  // The player wrote or erased a letter: their cell comes back into view, wherever they had dragged the grid.
  readonly wrote: (row: number, col: number, letter: string | null) => void;
}

export interface PuzzleBoardProps {
  readonly puzzle: Puzzle;
  // The screen's grid navigation — owned by the screen so its rail/clue panel re-render on focus.
  readonly nav: GridNavigation;
  // Solved/locked cells, keyed `row,col`. A new key in this set fires the solve beat.
  readonly validatedPositions: ReadonlySet<string>;
  // ADR-0086: per-cell locking session keyed `row,col`; tints solved co-op cells. Solo omits.
  readonly seatAt?: ReadonlyMap<string, number>;
  // Seat of this player, whose finds alone move their view.
  readonly ownSeat?: number;
  // Key of the clue on show (see orderClues), which the grid opens on before any cell is in hand.
  readonly clueKey?: string;
  // Delay-gated upstream; solo uses the auto-validation hook, coop uses locally-completed-not-yet-locked.
  readonly validatingPositions?: ReadonlySet<string>;
  // Seed letters for the uncontrolled inputs, keyed `row,col`.
  readonly entryAt: ReadonlyMap<string, string>;
  // Definition cells whose every clue word is fully solved → lit "done" surface (solo only).
  readonly solvedDefCells?: ReadonlySet<string>;
  // Cells of a completed-but-wrong word currently wobbling (solo only).
  readonly rejectingPositions?: ReadonlySet<string>;
  // Forwarded to PanZoom's viewport element — the screen owns sizing + background.
  readonly className?: string;
  // PanZoom pan-inset overrides.
  readonly padTop?: number;
  readonly padBottom?: number;
  readonly padX?: number;
  readonly maxScale?: number;
  readonly edgeFade?: boolean;
  readonly onViewChange?: (view: BoardView) => void;
  // Per-cell keydown handler (solo wires its always-move backspace + tab tracking here).
  readonly onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
  // Guards against celebrating async-restored cells on mount (solo resume); omit to always celebrate.
  readonly celebrateGuard?: () => boolean;
  // Coop: the locked cells this player completed, the only ones to vibrate; omit when every word is the player's own.
  readonly ownLocks?: ReadonlySet<string>;
  // Called after the solve-beat halo completes.
  readonly onBeatComplete?: (positions: ReadonlyArray<Position>) => void;
  // Overlay rendered over the board grid inside the same pan/zoom stage (coop presence).
  readonly overlay?: ReactNode;
}

export const PuzzleBoard = forwardRef<PuzzleBoardHandle, PuzzleBoardProps>(function PuzzleBoard(
  {
    puzzle,
    nav,
    validatedPositions,
    seatAt,
    ownSeat,
    clueKey,
    validatingPositions,
    entryAt,
    solvedDefCells,
    rejectingPositions,
    className,
    padTop,
    padBottom,
    padX,
    maxScale = 2.6,
    edgeFade,
    onViewChange,
    onKeyDown,
    celebrateGuard,
    ownLocks,
    onBeatComplete,
    overlay,
  },
  ref,
) {
  const pzRef = useRef<PanZoomHandle>(null);
  const touchPrimary = useTouchPrimary();
  const keysId = useId();

  const board = useMemo(() => ({ columns: puzzle.width, rows: puzzle.height, cell: CELL, stride: STRIDE }), [puzzle.width, puzzle.height]);

  const byPos = useMemo(() => {
    const m = new Map<string, DomainCell>();
    for (const c of puzzle.cells) m.set(posKey(c.position.row, c.position.col), c);
    return m;
  }, [puzzle]);

  const arrowsAt = useMemo(() => {
    const m = new Map<string, AnswerDirection[]>();
    for (const { cells, clue } of nav.allClues) {
      const first = cells[0]?.position;
      if (!first) continue;
      const key = posKey(first.row, first.col);
      m.set(key, [...(m.get(key) ?? []), clue.arrow]);
    }
    return m;
  }, [nav.allClues]);

  // Solve beat: sakura halo + flatten ripple + haptic when cells newly validate; reduced-motion skips the visuals.
  const [celebrating, setCelebrating] = useState<ReadonlyMap<string, number>>(() => new Map());
  const [solveDelays, setSolveDelays] = useState<ReadonlyMap<string, number>>(() => new Map());
  const solveBeatRef = useRef<number | null>(null);
  const rippleTimerRef = useRef<number | null>(null);
  const reduceMotionRef = useRef(false);
  // Seeds prev with the hydration set so an in-progress board (coop rejoin / solo resume) never celebrates already-solved cells.
  const prevValidatedRef = useRef<ReadonlySet<string>>(validatedPositions);
  const onBeatCompleteRef = useRef(onBeatComplete);
  onBeatCompleteRef.current = onBeatComplete;
  const celebrateGuardRef = useRef(celebrateGuard);
  celebrateGuardRef.current = celebrateGuard;

  const ownLocksRef = useRef(ownLocks);
  ownLocksRef.current = ownLocks;

  useEffect(() => () => {
    if (solveBeatRef.current) window.clearTimeout(solveBeatRef.current);
    if (rippleTimerRef.current) window.clearTimeout(rippleTimerRef.current);
  }, []);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reduceMotionRef.current = mq.matches;
    const onChange = () => { reduceMotionRef.current = mq.matches; };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Universal solve beat: diff the validation set so newly-solved cells celebrate on any path (local solve, hint, or remote wordLocked).
  useEffect(() => {
    const prev = prevValidatedRef.current;
    prevValidatedRef.current = validatedPositions;
    const added = [...validatedPositions].filter((k) => !prev.has(k));
    if (added.length === 0) return;
    // Hydration restore (solo resume / pre-user-action): absorb the cells silently, no beat.
    if (celebrateGuardRef.current?.() === false) return;
    added.sort((a, b) => {
      const [ar, ac] = a.split(',').map(Number);
      const [br, bc] = b.split(',').map(Number);
      return ar - br || ac - bc;
    });
    const addedPositions = added.map((k) => {
      const [r, c] = k.split(',').map(Number);
      return { row: r, col: c };
    });
    const own = ownLocksRef.current;
    if ((!own || added.some((k) => own.has(k))) && typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(14);
    // Flatten ripple: drop the keycaps on the shared accelerando cadence (solvePulse.ts),
    // locked to the audio pulse, then clear.
    const delays = solvePulseCellDelaysMs(added.length);
    const maxDelay = delays.length ? delays[delays.length - 1] : 0;
    const ripple = new Map<string, number>();
    added.forEach((k, i) => ripple.set(k, delays[i]));
    setSolveDelays(ripple);
    if (rippleTimerRef.current) window.clearTimeout(rippleTimerRef.current);
    rippleTimerRef.current = window.setTimeout(() => setSolveDelays(new Map()), maxDelay + 340);
    if (reduceMotionRef.current) {
      // Microtask defer so the parent's solve-firewall effect (which queues the advance) runs first.
      queueMicrotask(() => onBeatCompleteRef.current?.(addedPositions));
      return;
    }
    setCelebrating(new Map(ripple));
    let last = 0;
    for (const d of ripple.values()) last = Math.max(last, d);
    if (solveBeatRef.current) window.clearTimeout(solveBeatRef.current);
    solveBeatRef.current = window.setTimeout(() => {
      solveBeatRef.current = null;
      setCelebrating(new Map());
      onBeatCompleteRef.current?.(addedPositions);
    }, last + 480);
  }, [validatedPositions]);

  const { currentClue, localCursor, getEntryAt } = nav;
  const cursor = localCursor?.position;
  const isEmpty = ({ position: { row, col } }: { readonly position: Position }) => !entryAt.get(posKey(row, col)) && !validatedPositions.has(posKey(row, col));
  const resting = nav.allClues.find(({ definition: { position }, clue }) => `${position.row}:${position.col}:${clue.arrow}` === clueKey);
  const inHand = currentClue && cursor ? wordAt(currentClue, cursor) : resting && wordAt(resting, (resting.cells.find(isEmpty) ?? resting.cells[0]!).position);
  const inHandRef = useRef(inHand);
  inHandRef.current = inHand;

  const [far, setFar] = useState(false);
  const wrote = useRef(false);
  // The cell last pressed, until the cursor gets there.
  const pressed = useRef<string | null>(null);
  const last = useRef<{ readonly clue: Clue; readonly cell: string; readonly at: number; readonly locked: boolean } | null>(null);
  const cell = cursor && posKey(cursor.row, cursor.col);
  // True while a click or a key of this player is being handled.
  const acting = useRef(false);
  useEffect(() => {
    let handled = 0;
    const note = () => {
      acting.current = true;
      window.clearTimeout(handled);
      handled = window.setTimeout(() => { acting.current = false; });
    };
    window.addEventListener('click', note, true);
    window.addEventListener('keydown', note, true);
    return () => {
      window.clearTimeout(handled);
      window.removeEventListener('click', note, true);
      window.removeEventListener('keydown', note, true);
    };
  }, []);
  const boardRef = useRef<HTMLDivElement>(null);
  const { wrote: moveLetter, chose } = useBoardMotion(boardRef, nav, seatAt);
  const choseRef = useRef(chose);
  choseRef.current = chose;
  // Before the paint, so the letter and the view move as one.
  useLayoutEffect(() => {
    const word = inHandRef.current;
    if (!currentClue || !cell || !word) return;
    const before = last.current;
    const byWriting = wrote.current;
    const byPress = pressed.current === cell;
    wrote.current = false;
    const sameWord = before?.clue === currentClue;
    if (sameWord && before.cell === cell && !byWriting) return;
    // The word the page opens on has not been chosen, so it does not unfold.
    if (!sameWord && (before || acting.current)) choseRef.current(currentClue, cell);
    pressed.current = null;
    last.current = { clue: currentClue, cell, at: word.at, locked: validatedPositions.has(cell) };
    // Another player's find sends the cursor on to another word: their move, so the view stays.
    const finder = before && !before.locked && validatedPositions.has(before.cell) ? seatAt?.get(before.cell) : undefined;
    if (finder !== undefined && finder !== ownSeat && !acting.current && !byWriting) return;
    pzRef.current?.follow(word, byPress ? 'tap' : !sameWord ? 'choose' : word.at < before.at ? 'back' : 'write');
  }, [currentClue, cell, getEntryAt, validatedPositions, seatAt, ownSeat]);

  // On the whole view, a press only says where to look closer; the cell already in hand must not turn to its other word.
  const onPress = (e: MouseEvent<HTMLDivElement>) => {
    const target = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-row]') : null;
    pressed.current = target ? posKey(Number(target.dataset.row), Number(target.dataset.col)) : null;
    if (!pzRef.current?.approach(e.clientX, e.clientY)) return;
    if (pressed.current === cell && inHand) {
      e.stopPropagation();
      pzRef.current.follow(inHand, 'choose');
    }
    pressed.current = null;
  };

  useImperativeHandle(
    ref,
    () => ({
      toggleZoom: () => inHandRef.current && pzRef.current?.toggle(inHandRef.current),
      wrote: (...cell) => {
        wrote.current = true;
        moveLetter(...cell);
      },
    }),
    [moveLetter],
  );

  return (
    <PanZoom
      ref={pzRef}
      className={className}
      board={board}
      openOn={inHand}
      padTop={padTop}
      padBottom={padBottom}
      padX={padX}
      maxScale={maxScale}
      edgeFade={edgeFade}
      onViewChange={(view) => {
        setFar(view.far);
        onViewChange?.(view);
      }}
    >
      <div ref={boardRef} className={boardWrap} role="group" aria-label={t('grid.aria.label')} aria-describedby={keysId} onClickCapture={onPress}>
        <span id={keysId} className={srOnly}>{t('grid.aria.keys')}</span>
        <div className={boardGrid} style={{ gridTemplateColumns: `repeat(${puzzle.width}, ${CELL}px)`, gridAutoRows: `${CELL}px`, gap: `${GAP}px` }}>
          {Array.from({ length: puzzle.height * puzzle.width }, (_, i) => {
            const row = Math.floor(i / puzzle.width);
            const col = i % puzzle.width;
            const cell = byPos.get(posKey(row, col));
            if (cell?.kind === 'definition') {
              const sorted = [...cell.clues].sort((x, y) => Number(!exitsRight(x.arrow)) - Number(!exitsRight(y.arrow)));
              const { currentArrow } = nav.highlightFor({ row, col });
              return (
                <DefCell
                  key={i}
                  clues={sorted.map((c) => c.text)}
                  compoundClues={sorted.map((c) => (c.separators?.length ?? 0) > 0)}
                  activeClue={currentArrow === null ? undefined : sorted.findIndex((c) => c.arrow === currentArrow)}
                  validated={solvedDefCells?.has(posKey(row, col))}
                  textHidden={far}
                  onClick={() => nav.handleDefinitionClick({ row, col })}
                />
              );
            }
            if (cell?.kind === 'letter') {
              const k = posKey(row, col);
              return (
                <LetterSlot
                  key={i}
                  row={row}
                  col={col}
                  entry={entryAt.get(k) ?? ''}
                  validated={validatedPositions.has(k)}
                  validating={validatingPositions?.has(k) ?? false}
                  touchPrimary={touchPrimary}
                  highlight={nav.highlightFor({ row, col })}
                  nav={nav}
                  onKeyDown={onKeyDown ?? nav.handleKeyDown}
                  solveDelay={solveDelays.get(k)}
                  celebrateDelay={celebrating.get(k)}
                  rejectShake={rejectingPositions?.has(k)}
                  seat={seatAt?.get(k)}
                  arrows={arrowsAt.get(k)}
                />
              );
            }
            return <div key={i} className={spacer} />;
          })}
        </div>
        <SeparatorOverlay clues={nav.allClues} />
        {overlay}
      </div>
    </PanZoom>
  );
});

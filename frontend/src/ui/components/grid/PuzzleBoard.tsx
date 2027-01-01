import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type FocusEvent,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { css, cx } from 'styled-system/css';
import type { GridView } from '@/application/session/GridPlaceStore';
import type { Vibration } from '@/application/session/Vibration';
import type { ArrowDirection, Cell as DomainCell, DefinitionClue, Position, Puzzle } from '@/domain';
import { Cell, DefCell, letterInk, onCellFace, type AnswerDirection, type CellState } from '@/design-system';
import { seatColorVars } from '@/ui/lib/playerColor';
import type { Clue, GridNavigation } from './useGridNavigation';
import { t } from '@/ui/i18n';
import { GRID_INPUT_GUARDS } from './gridInputGuards';
import { useTouchPrimary } from '@/ui/components/keyboard/useTouchPrimary';
import { posKey, stacked } from './playLayout';
import { PanZoom, type BoardView, type PanZoomHandle } from '@/ui/play/PanZoom';
import type { Word } from '@/ui/play/camera';
import { nextCell } from '@/ui/play/clueOnShow';
import { SeparatorOverlay } from './SeparatorOverlay';
import { play } from '@/ui/lib/motion';
import { useBoardGeometry } from './useBoardGeometry';
import { useBoardMotion, type BoardMotion } from './useBoardMotion';

const NONE: ReadonlySet<string> = new Set();

// The grid lies on a sheet of its own size on a computer, and slides over a whole hill elsewhere.
const boardWrap = css({ position: 'relative', width: 'max-content', '@media (min-width: 1024px) and (pointer: fine)': { _before: { content: '""', position: 'absolute', inset: '-6px', borderRadius: '10px', bg: 'ws.board', boxShadow: 'calc(var(--paper-side) * 2px) 3px 0 token(colors.ws.shade)', pointerEvents: 'none' } } });
const ground = css({ '@media (max-width: 1023.98px), (pointer: coarse)': { '--play-sky': 'linear-gradient(token(colors.ws.board), token(colors.ws.board))', bg: 'ws.board' } });
const srOnly = css({ srOnly: true });
const boardGrid = css({ display: 'grid', position: 'relative', zIndex: 1 });
const spacer = css({ borderRadius: 'wsCell' });

// Keycap (state visuals) + transparent uncontrolled input on top; cell values in the DOM (ADR-0002 §4).
const cellWrap = css({ position: 'relative', cursor: 'pointer' });
// Waiting for the server's verdict on a full word: a seam of dots over the face, inside the line of the state, which it never replaces.
const seam = css({ _after: { content: '""', position: 'absolute', inset: '7px', zIndex: 1, border: '2.5px dotted', pointerEvents: 'none' } });
const seamInk = {
  idle: css({ _after: { borderColor: 'ws.cellSeam', '@media (forced-colors: active)': { borderColor: 'CanvasText' } } }),
  active: css({ _after: { borderColor: 'ws.onCellAction', '@media (forced-colors: active)': { forcedColorAdjust: 'none', borderColor: 'HighlightText' } } }),
};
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
  paddingTop: 0,
  paddingLeft: 0,
  margin: 0,
  textAlign: 'center',
  fontFamily: 'wsDisplay',
  fontWeight: 'semibold',
  fontSize: '1.95em',
  caretColor: 'transparent',
  borderRadius: 'wsCell',
  // Above the flower of two words found at once.
  zIndex: 2,
  cursor: 'pointer',
  '&::-webkit-search-cancel-button, &::-webkit-search-decoration': { WebkitAppearance: 'none', display: 'none' },
  '&::selection': { background: 'transparent' },
  // `outline: none` is a transparent line, which the colours of the device would draw around every cell.
  '@media (forced-colors: active)': { outline: '0' },
  '&:read-only': { cursor: 'default' },
});
// The end of its animation, in useBoardMotion.
const leaning = css({ transform: 'rotate(-9deg) translateY(1px)' });

/** What the cells call; never changes, so that a letter or a tick of the clock redraws only the cells it concerns. */
interface CellEvents {
  readonly click: (e: MouseEvent<HTMLDivElement>) => void;
  readonly define: (position: Position) => void;
  readonly focus: (e: FocusEvent<HTMLInputElement>) => void;
  readonly blur: (e: FocusEvent<HTMLInputElement>) => void;
  readonly input: (e: FormEvent<HTMLInputElement>) => void;
  readonly keyDown: (e: KeyboardEvent<HTMLInputElement>) => void;
}

// One letter slot: keycap (state visuals) + transparent input (live value).
const LetterSlot = memo(function LetterSlot({
  row,
  col,
  entry,
  validated,
  validating,
  touchPrimary,
  written,
  focused,
  tabStop,
  currentWord,
  registerCellRef,
  on,
  wrong,
  given,
  readOnly,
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
  // The live letter, not the `entry` it was opened with: a resumed cell must be seeded before it shows as written.
  readonly written: boolean;
  readonly focused: boolean;
  // The one letter Tab reaches from outside the grid.
  readonly tabStop: boolean;
  readonly currentWord: boolean;
  readonly registerCellRef: GridNavigation['registerCellRef'];
  readonly on: CellEvents;
  // « Vérifier » found this letter wrong, and it has not been written again.
  readonly wrong: boolean;
  // A letter of the solution, which the player did not find.
  readonly given: boolean;
  readonly readOnly: boolean;
  readonly arrows?: readonly AnswerDirection[];
}) {
  const state: CellState = given
    ? 'given'
    : validated
      ? 'solved'
      : focused
        ? 'active'
        : currentWord
          ? 'activeWord'
          : wrong
            ? 'wrong'
            : written
              ? 'filled'
              : 'empty';
  const tinted = validated && seat !== undefined;
  return (
    // mousedown-preventDefault keeps pan-start on a cell from stealing focus.
    <div
      className={cx(cellWrap, validating && !validated && cx(seam, seamInk[state === 'active' ? 'active' : 'idle']))}
      style={tinted ? seatColorVars(seat) : undefined}
      data-row={row}
      data-col={col}
      data-validating={validating && !validated ? 'true' : undefined}
      onClick={on.click}
      onMouseDown={(e) => e.preventDefault()}
    >
      <Cell state={state} tinted={tinted} wrong={wrong} selected={focused || currentWord} inHand={focused} arrows={arrows} />
      <input
        ref={registerCellRef}
        {...GRID_INPUT_GUARDS}
        aria-label={`Ligne ${row + 1}, colonne ${col + 1}${given ? t('grid.aria.given') : ''}`}
        defaultValue={entry}
        readOnly={validated || readOnly || touchPrimary}
        aria-readonly={validated || readOnly || undefined}
        aria-invalid={wrong || undefined}
        tabIndex={tabStop ? 0 : -1}
        className={cx(letterInput, onCellFace, letterInk[state === 'active' ? 'active' : given ? 'given' : tinted ? 'seat' : wrong ? 'wrong' : 'idle'], wrong && leaning)}
        data-row={row}
        data-col={col}
        data-cell-kind="letter"
        onKeyDown={on.keyDown}
        onFocus={on.focus}
        onBlur={on.blur}
        onInput={on.input}
      />
    </div>
  );
});

const ClueSlot = memo(function ClueSlot({ row, col, clues, currentArrow, stoppedOn, solved, blooms, mayOpen, on }: {
  readonly row: number;
  readonly col: number;
  readonly clues: readonly DefinitionClue[];
  readonly currentArrow: ArrowDirection | null;
  readonly stoppedOn?: boolean;
  readonly solved?: boolean;
  readonly blooms?: boolean;
  // False while the grid is being put back as it was.
  readonly mayOpen: () => boolean;
  readonly on: CellEvents;
}) {
  const sorted = stacked(clues);
  const flower = useRef<SVGSVGElement>(null);
  const inFlower = blooms === true && currentArrow === null && !stoppedOn;
  const wasInFlower = useRef(inFlower);
  useLayoutEffect(() => {
    if (inFlower && !wasInFlower.current && mayOpen()) play(flower.current, 'open', [{ transform: 'scale(0) rotate(-40deg)' }, { transform: 'none' }], { duration: 'passage' });
    wasInFlower.current = inFlower;
  }, [inFlower, mayOpen]);
  return (
    <DefCell
      clues={sorted.map((c) => c.text)}
      compoundClues={sorted.map((c) => (c.separators?.length ?? 0) > 0)}
      authorClues={sorted.map((c) => c.byAuthor ?? false)}
      activeClue={currentArrow === null ? undefined : sorted.findIndex((c) => c.arrow === currentArrow)}
      inHand={stoppedOn}
      validated={solved}
      blooms={blooms}
      angle={(row * 31 + col * 17) % 72}
      flowerRef={flower}
      onClick={() => on.define({ row, col })}
    />
  );
});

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
  // The word the player completed is wrong.
  readonly leaned: BoardMotion['leaned'];
  // Another player wrote in this cell.
  readonly received: BoardMotion['received'];
  // The confirmed and the wrong letters about to change are the answer to « Vérifier ».
  readonly checked: () => void;
  // Where the grid stands in the window.
  readonly place: () => DOMRect | undefined;
  // What the player sees of the grid, to open it there again.
  readonly view: () => GridView | null;
}

export interface PuzzleBoardProps {
  readonly puzzle: Puzzle;
  // The screen's grid navigation — owned by the screen so its rail/clue panel re-render on focus.
  readonly nav: GridNavigation;
  // Solved/locked cells, keyed `row,col`. A new key in this set fires the solve beat.
  readonly validatedPositions: ReadonlySet<string>;
  // ADR-0086: per-cell locking session keyed `row,col`; tints solved co-op cells. Solo omits.
  readonly seatAt?: ReadonlyMap<string, number>;
  // Key of the clue on show (see orderClues), which the grid opens on before any cell is in hand.
  readonly clueKey?: string;
  // The view to come back to after the page was loaded again.
  readonly openAt?: GridView;
  // Delay-gated upstream; solo uses the auto-validation hook, coop uses locally-completed-not-yet-locked.
  readonly validatingPositions?: ReadonlySet<string>;
  // Seed letters for the uncontrolled inputs, keyed `row,col`.
  readonly entryAt: ReadonlyMap<string, string>;
  // Definition cells whose every clue word is fully solved → lit "done" surface (solo only).
  readonly solvedDefCells?: ReadonlySet<string>;
  // Those whose words the player found alone: their clue turns into a flower.
  readonly bloomedDefCells?: ReadonlySet<string>;
  // Letters « Vérifier » found wrong, until they are written again (solo only).
  readonly wrongPositions?: ReadonlySet<string>;
  // Letters that came from the solution (ADR-0135).
  readonly givenPositions?: ReadonlySet<string>;
  readonly readOnly?: boolean;
  // Forwarded to PanZoom's viewport element — the screen owns sizing + background.
  readonly className?: string;
  // PanZoom pan-inset overrides.
  readonly padTop?: number;
  readonly padBottom?: number;
  readonly padX?: number;
  readonly maxScale?: number;
  readonly edgeFade?: boolean;
  readonly onViewChange?: (view: BoardView) => void;
  // Guards against celebrating async-restored cells on mount (solo resume); omit to always celebrate.
  readonly celebrateGuard?: () => boolean;
  // Coop: the locked cells this player completed, the only ones that vibrate; omit when every word is the player's own.
  readonly ownLocks?: ReadonlySet<string>;
  readonly vibration?: Vibration;
  // Overlay rendered over the board grid inside the same pan/zoom stage (coop presence).
  readonly overlay?: ReactNode;
}

export const PuzzleBoard = forwardRef<PuzzleBoardHandle, PuzzleBoardProps>(function PuzzleBoard(
  {
    puzzle,
    nav,
    validatedPositions,
    seatAt,
    clueKey,
    openAt,
    validatingPositions,
    entryAt,
    solvedDefCells,
    bloomedDefCells,
    wrongPositions = NONE,
    givenPositions = NONE,
    readOnly = false,
    className,
    padTop,
    padBottom,
    padX,
    maxScale = 2.6,
    edgeFade,
    onViewChange,
    celebrateGuard,
    vibration,
    ownLocks,
    overlay,
  },
  ref,
) {
  const pzRef = useRef<PanZoomHandle>(null);
  const touchPrimary = useTouchPrimary();
  const keysId = useId();

  const geometry = useBoardGeometry();
  const { cell: size, gap, edge, letters } = geometry;
  const board = useMemo(() => ({ columns: puzzle.width, rows: puzzle.height, ...geometry }), [puzzle.width, puzzle.height, geometry]);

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

  const boardRef = useRef<HTMLDivElement>(null);
  const { wrote: moveLetter, chose, found, checked, leaned, received } = useBoardMotion(boardRef, nav, seatAt);

  // Seeds prev with the hydration set so an in-progress board (coop rejoin / solo resume) never celebrates already-solved cells.
  const prevValidatedRef = useRef<ReadonlySet<string>>(validatedPositions);
  const solvedRef = useRef<(added: ReadonlySet<string>) => void>(() => {});
  const checking = useRef(false);
  const guardRef = useRef(celebrateGuard);
  useLayoutEffect(() => { guardRef.current = celebrateGuard; });
  const mayOpen = useCallback(() => guardRef.current?.() !== false, []);
  const prevWrongRef = useRef(wrongPositions);
  solvedRef.current = (added) => {
    // Hydration restore (solo resume / pre-user-action): absorb the cells silently.
    if (celebrateGuard?.() === false) return;
    // After a lost connection, words of several players can arrive at once.
    const own = new Set([...added].filter((k) => !ownLocks || ownLocks.has(k)));
    const mine = own.size > 0;
    if (!checking.current && own.size < added.size) found(new Set([...added].filter((k) => !own.has(k))), validatedPositions, false);
    const two = !checking.current && mine && found(own, validatedPositions, true);
    if (mine) vibration?.buzz(two ? 'words' : 'word');
  };
  // Before the paint, or a solved cell would show its new colour for a frame, then lose it.
  useLayoutEffect(() => {
    const prev = prevValidatedRef.current;
    prevValidatedRef.current = validatedPositions;
    const added = new Set([...validatedPositions].filter((k) => !prev.has(k)));
    const wasWrong = prevWrongRef.current;
    prevWrongRef.current = wrongPositions;
    if (checking.current) checked(added, wrongPositions, wasWrong);
    if (added.size > 0) solvedRef.current(added);
    checking.current = false;
  }, [validatedPositions, wrongPositions, checked]);

  const { currentClue, localCursor, getEntryAt } = nav;
  const cursor = localCursor?.position;
  const onArrival = { getEntryAt: (row: number, col: number) => entryAt.get(posKey(row, col)) ?? '', isCellValidated: (row: number, col: number) => validatedPositions.has(posKey(row, col)) };
  const resting = nav.allClues.find(({ definition: { position }, clue }) => `${position.row}:${position.col}:${clue.arrow}` === clueKey);
  const inHand = currentClue && cursor ? wordAt(currentClue, cursor) : resting && wordAt(resting, nextCell(onArrival, resting.cells.map((c) => c.position)) ?? resting.cells[0]!.position);
  const inHandRef = useRef(inHand);
  inHandRef.current = inHand;

  // Apart from the highlight, which leaves the letter when the arrows stop on a definition.
  const letter = cursor ?? (inHand && (inHand.across ? { row: inHand.line, col: inHand.at } : { row: inHand.at, col: inHand.line })) ?? puzzle.cells.find(({ kind }) => kind === 'letter')?.position;
  const tabStop = letter && posKey(letter.row, letter.col);

  const wrote = useRef(false);
  // The cell or the clue last pressed, until the cursor gets there.
  const pressed = useRef<string | null>(null);
  const last = useRef<{ readonly clue: Clue; readonly cell: string; readonly at: number } | null>(null);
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
  useEffect(() => {
    // Escape again, from anywhere on the page; whatever is open over it has taken the key first.
    const comeBack = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) boardRef.current?.querySelector<HTMLElement>('input[tabindex="0"]')?.focus({ preventScroll: true });
    };
    window.addEventListener('keydown', comeBack);
    return () => window.removeEventListener('keydown', comeBack);
  }, []);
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
    const byClue = !sameWord && pressed.current === posKey(word.clue.row, word.clue.col);
    if (sameWord && before.cell === cell && !byWriting) return;
    // The word the page opens on has not been chosen, so it does not unfold.
    if (!sameWord && (before || acting.current)) choseRef.current(currentClue, cell);
    pressed.current = null;
    last.current = { clue: currentClue, cell, at: word.at };
    pzRef.current?.follow(word, byClue ? 'clue' : !byPress && !sameWord ? 'choose' : byPress ? 'tap' : word.at < before!.at ? 'back' : 'write');
  }, [currentClue, cell, getEntryAt]);

  const live = useRef(nav);
  live.current = nav;
  const on = useMemo<CellEvents>(() => ({
    click: (e) => live.current.handleClick(e),
    define: (position) => {
      pressed.current = posKey(position.row, position.col);
      live.current.handleDefinitionClick(position);
    },
    focus: (e) => {
      live.current.handleFocus(e);
      // Back from a button, on the cell left in hand: nothing else moves, so nothing else would bring it into view.
      if (posKey(Number(e.currentTarget.dataset.row), Number(e.currentTarget.dataset.col)) === last.current?.cell) pzRef.current?.scrollPage();
    },
    blur: (e) => live.current.handleBlur(e),
    input: (e) => live.current.handleInput(e),
    keyDown: (e) => live.current.handleKeyDown(e),
  }), []);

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
      toggleZoom: () => {
        if (inHandRef.current) pzRef.current?.toggle(inHandRef.current);
      },
      wrote: (...cell) => {
        wrote.current = true;
        moveLetter(...cell);
        vibration?.buzz('key');
      },
      place: () => boardRef.current?.getBoundingClientRect(),
      view: () => pzRef.current?.view() ?? null,
      checked: () => { checking.current = true; },
      leaned,
      received,
    }),
    [moveLetter, leaned, received, vibration],
  );

  return (
    <PanZoom
      ref={pzRef}
      className={cx(className, ground)}
      board={board}
      openOn={inHand}
      openAt={openAt}
      padTop={padTop}
      padBottom={padBottom}
      padX={padX}
      maxScale={maxScale}
      edgeFade={edgeFade}
      onViewChange={onViewChange}
    >
      <div ref={boardRef} className={boardWrap} role="group" aria-label={t('grid.aria.label')} aria-describedby={keysId} onClickCapture={onPress}>
        <span id={keysId} className={srOnly}>{t('grid.aria.keys')}</span>
        <div className={boardGrid} style={{ gridTemplateColumns: `repeat(${puzzle.width}, ${size}px)`, gridAutoRows: `${size}px`, gap: `${gap}px`, fontSize: letters && `${letters}px`, '--spacing-cell-edge': `${edge}px` } as CSSProperties}>
          {Array.from({ length: puzzle.height * puzzle.width }, (_, i) => {
            const row = Math.floor(i / puzzle.width);
            const col = i % puzzle.width;
            const cell = byPos.get(posKey(row, col));
            if (cell?.kind === 'definition') {
              return (
                <ClueSlot
                  stoppedOn={nav.highlightFor({ row, col }).stoppedOn}
                  key={i}
                  row={row}
                  col={col}
                  clues={cell.clues}
                  currentArrow={nav.highlightFor({ row, col }).currentArrow}
                  solved={solvedDefCells?.has(posKey(row, col))}
                  blooms={bloomedDefCells?.has(posKey(row, col))}
                  mayOpen={mayOpen}
                  on={on}
                />
              );
            }
            if (cell?.kind === 'letter') {
              const k = posKey(row, col);
              const { focused, currentWord } = nav.highlightFor({ row, col });
              return (
                <LetterSlot
                  key={i}
                  row={row}
                  col={col}
                  entry={entryAt.get(k) ?? ''}
                  validated={validatedPositions.has(k)}
                  validating={validatingPositions?.has(k) ?? false}
                  touchPrimary={touchPrimary}
                  written={getEntryAt(row, col) !== ''}
                  focused={focused}
                  tabStop={k === tabStop}
                  currentWord={currentWord}
                  registerCellRef={nav.registerCellRef}
                  on={on}
                  wrong={wrongPositions.has(k) && !validatedPositions.has(k)}
                  given={givenPositions.has(k)}
                  readOnly={readOnly}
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

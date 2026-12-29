import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Puzzle } from '@/domain';
import { AnnouncerProvider } from '@/ui/components/a11y/Announcer';
import { PuzzleBoard, type PuzzleBoardHandle } from '@/ui/components/grid/PuzzleBoard';
import { useGridNavigation, type GridNavigation } from '@/ui/components/grid/useGridNavigation';
import { forgetAnimations, recordAnimations, type Played } from './fixtures/animations';

const PUZZLE: Puzzle = {
  id: 't', title: 't', language: 'fr', width: 5, height: 2, hintsAllowed: 0, hintsRemaining: 0,
  cells: [0, 1].flatMap((row) => [
    { kind: 'definition' as const, position: { row, col: 0 }, clues: [{ text: `Mot ${row}`, arrow: 'right' as const }] as const },
    ...[1, 2, 3, 4].map((col) => ({ kind: 'letter' as const, position: { row, col }, entry: '' })),
  ]),
};
const LOCKED: ReadonlySet<string> = new Set(['1,2']);

const remote: { write?: GridNavigation['applyRemoteCellUpdate'] } = {};
function Game() {
  const board = useRef<PuzzleBoardHandle>(null);
  const nav = useGridNavigation(PUZZLE, {
    onCellChange: (row, col, letter) => board.current?.wrote(row, col, letter),
    isCellValidated: (row, col) => LOCKED.has(`${row},${col}`),
  });
  remote.write = nav.applyRemoteCellUpdate;
  return <PuzzleBoard ref={board} puzzle={PUZZLE} nav={nav} validatedPositions={LOCKED} entryAt={new Map()} />;
}

const input = (row: number, col: number) => document.querySelector<HTMLInputElement>(`input[data-row="${row}"][data-col="${col}"]`)!;
const press = (row: number, col: number) => fireEvent.click(input(row, col).parentElement!);
const type = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
const placeOf = ({ element }: Played) => {
  const { row, col } = (element.closest('[data-row]') as HTMLElement).dataset;
  return `${row},${col}`;
};

function open(options?: { reduced: boolean }): Played[] {
  const played = recordAnimations(options);
  render(<AnnouncerProvider><Game /></AnnouncerProvider>);
  press(0, 1);
  played.length = 0;
  return played;
}

afterEach(() => {
  forgetAnimations();
  vi.restoreAllMocks();
});

describe('the grid answers the player', () => {
  it('settles the letter just written, and nothing else', () => {
    const played = open();
    type('a');
    expect(played.map(placeOf)).toEqual(['0,1']);
    expect(played[0]!.element).toBe(input(0, 1));
    expect(played[0]!.options.duration).toBe(120);
  });

  it('shows the erased letter leaving, then removes it', async () => {
    const played = open();
    type('a');
    type('Backspace');
    const gone = played.at(-1)!;
    expect([gone.element.textContent, placeOf(gone), gone.element.getAttribute('aria-hidden')]).toEqual(['A', '0,1', 'true']);
    expect(input(0, 1).value).toBe('');
    await act(async () => gone.finish());
    expect(gone.element.isConnected).toBe(false);
  });

  it('unfolds the word in hand in reading order, but not the cell of the cursor', () => {
    const played = open();
    press(1, 1);
    expect(played.map(placeOf)).toEqual(['1,2', '1,3', '1,4']);
    const delays = played.map(({ options }) => options.delay as number);
    expect([...delays].sort((a, b) => a - b)).toEqual(delays);
    expect(delays.at(-1)).toBeLessThan(120);
  });

  it('does not move a cell for a letter written by someone else', () => {
    const played = open();
    act(() => remote.write!(0, 3, 'X'));
    expect(input(0, 3).value).toBe('X');
    expect(played).toEqual([]);
  });

  it('moves nothing with reduced motion', () => {
    const played = open({ reduced: true });
    type('a');
    type('Backspace');
    press(1, 1);
    expect(played).toEqual([]);
  });
});

// Two words of three letters that share the cell 1,3, and a letter apart that keeps the grid unfinished.
const CROSS: Puzzle = {
  id: 'x', title: 'x', language: 'fr', width: 5, height: 3, hintsAllowed: 0, hintsRemaining: 0,
  cells: [
    { kind: 'definition' as const, position: { row: 1, col: 0 }, clues: [{ text: 'Félin', arrow: 'right' as const }] as const },
    { kind: 'definition' as const, position: { row: 0, col: 2 }, clues: [{ text: 'Bière', arrow: 'right-down' as const }] as const },
    { kind: 'definition' as const, position: { row: 2, col: 0 }, clues: [{ text: 'Seule', arrow: 'right' as const }] as const },
    ...[[0, 3], [1, 1], [1, 2], [1, 3], [2, 3], [2, 1]].map(([row, col]) => ({ kind: 'letter' as const, position: { row: row!, col: col! }, entry: '' })),
  ],
};
const ACROSS = ['1,1', '1,2', '1,3'];
const DOWN = ['0,3', '1,3', '2,3'];

const cross: { lock: (keys: ReadonlyArray<string>) => void; leaned: () => void; check: (right: ReadonlyArray<string>, wrong: ReadonlyArray<string>) => void } = { lock: () => {}, leaned: () => {}, check: () => {} };
function Crossing({ own }: { readonly own?: ReadonlySet<string> }) {
  const board = useRef<PuzzleBoardHandle>(null);
  const [locked, setLocked] = useState<ReadonlySet<string>>(() => new Set());
  const nav = useGridNavigation(CROSS, {
    onCellChange: (row, col, letter) => board.current?.wrote(row, col, letter),
    isCellValidated: (row, col) => locked.has(`${row},${col}`),
  });
  cross.lock = (keys) => act(() => setLocked((prev) => new Set([...prev, ...keys])));
  const [wrong, setWrong] = useState<ReadonlySet<string>>(() => new Set());
  cross.check = (right, bad) => act(() => {
    board.current?.checked();
    setLocked((prev) => new Set([...prev, ...right]));
    setWrong(new Set(bad));
  });
  cross.leaned = () => board.current?.leaned([{ row: 1, column: 1 }, { row: 1, column: 2 }]);
  return <PuzzleBoard ref={board} puzzle={CROSS} nav={nav} validatedPositions={locked} wrongPositions={wrong} ownLocks={own} entryAt={new Map()} />;
}
const lifts = (played: Played[]) => new Map(played.filter(({ element, frames }) => element.tagName === 'INPUT' && frames.some((f) => String(f.transform).includes('translateY'))).map((p) => [placeOf(p), p.options.delay as number]));
const flowers = (played: Played[]) => played.filter(({ options }) => options.duration === 420);
const startsOf = (played: Played[], keys: ReadonlyArray<string>) => keys.map((k) => lifts(played).get(k)!);

describe('a confirmed word', () => {
  function writeLast(own?: ReadonlySet<string>) {
    const played = recordAnimations();
    render(<AnnouncerProvider><Crossing own={own} /></AnnouncerProvider>);
    press(1, 3);
    type('a');
    played.length = 0;
    return played;
  }

  it('rises in reading order', () => {
    const played = writeLast();
    cross.lock(ACROSS);
    const starts = startsOf(played, ACROSS);
    expect(starts[0]).toBe(0);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    expect(new Set(starts).size).toBe(3);
    expect(flowers(played)).toHaveLength(0);
  });

  it.each([{ how: 'at once', answers: [[...ACROSS, ...DOWN]] }, { how: 'one answer after the other', answers: [ACROSS, DOWN] }])('starts from the letter shared by two words found $how, and a flower opens there', ({ answers }) => {
    const played = writeLast();
    for (const keys of answers) cross.lock(keys);
    expect(startsOf(played, ['1,3'])).toEqual([0]);
    const [before, after] = startsOf(played, ['0,3', '2,3']);
    expect(before).toBeGreaterThan(0);
    expect(after).toBe(before);
    expect(flowers(played)).toHaveLength(1);
  });

  it('rises whole, a letter already green in another word included, which grows no second leaf', () => {
    const played = writeLast();
    cross.lock(DOWN);
    press(1, 1);
    type('b');
    played.length = 0;
    cross.lock(ACROSS);
    expect([...lifts(played).keys()].sort()).toEqual(ACROSS);
    const leaves = played.filter(({ frames }) => frames.some((f) => String(f.transform).includes('scale(0)')));
    expect(leaves).toHaveLength(2);
    expect(flowers(played)).toHaveLength(0);
  });

  it('rises alone when the word of someone else arrives with it', () => {
    const played = writeLast(new Set(ACROSS));
    press(1, 1);
    type('b');
    played.length = 0;
    cross.lock([...ACROSS, ...DOWN]);
    expect([...lifts(played).keys()].sort()).toEqual(ACROSS);
    expect(flowers(played)).toHaveLength(0);
  });

  it('only changes colour when someone else found it', () => {
    const played = writeLast(new Set());
    cross.lock(DOWN);
    expect(lifts(played).size).toBe(0);
    expect(played.every(({ frames }) => frames.every((f) => !('transform' in f)))).toBe(true);
    expect(played.length).toBeGreaterThan(0);
  });

  it('comes in along the word when someone else found it, but at once while the player is writing', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(10_000);
    const played = writeLast(new Set());
    const delays = () => ['0,3', '2,3'].map((key) => played.find((p) => placeOf(p) === key)!.options.delay as number);
    cross.lock(DOWN);
    expect(delays()).toEqual([0, 0]);
    cleanup();
    writeLast(new Set());
    now.mockReturnValue(11_000);
    const later = recordAnimations();
    cross.lock(DOWN);
    expect(later.find((p) => placeOf(p) === '2,3')!.options.delay).toBeGreaterThan(0);
  });

  it('leans the letters of a wrong word, and nothing else', () => {
    const played = writeLast();
    act(() => cross.leaned());
    expect(played.map(placeOf)).toEqual(['1,1', '1,2']);
  });
});

describe('« Vérifier »', () => {
  const startAt = (played: Played[], key: string) => played.find((p) => placeOf(p) === key)?.options.delay as number;

  it('passes over the grid once, lifting nothing, and leaves the wrong letters leaning', () => {
    const played = recordAnimations();
    render(<AnnouncerProvider><Crossing /></AnnouncerProvider>);
    cross.check(ACROSS, ['0,3', '2,3']);
    expect(lifts(played.filter(({ frames }) => frames.length > 2)).size).toBe(0);
    expect(startAt(played, '1,1')).toBe(0);
    expect(startAt(played, '1,2')).toBeGreaterThan(0);
    expect(startAt(played, '0,3')).toBe(startAt(played, '1,2'));
    expect(startAt(played, '2,3')).toBeGreaterThan(startAt(played, '1,3'));
    expect(input(2, 3)).toBeInvalid();
    expect(input(1, 3)).toBeValid();
  });

  it('keeps a wrong letter in its colour when its word is chosen', () => {
    const played = recordAnimations();
    render(<AnnouncerProvider><Crossing /></AnnouncerProvider>);
    cross.check([], ['0,3', '2,3']);
    press(1, 1);
    played.length = 0;
    press(0, 3);
    const laid = (key: string) => played.find((p) => placeOf(p) === key)!.element.className;
    expect(laid('2,3')).toContain('cellWrong');
    expect(laid('1,3')).not.toContain('cellWrong');
  });

  it('does not take the next word for its answer when nothing was right', () => {
    const played = recordAnimations();
    render(<AnnouncerProvider><Crossing /></AnnouncerProvider>);
    cross.check([], ['0,3']);
    played.length = 0;
    cross.lock(ACROSS);
    expect(lifts(played).size).toBe(3);
  });
});

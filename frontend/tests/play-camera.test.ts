import { describe, expect, it } from 'vitest';
import { approach, follow, frameOn, isSingleView, wholeView, type Board, type Camera, type Frame, type Word } from '@/ui/play/camera';

const BOARD: Board = { columns: 15, rows: 12, cell: 56, stride: 60, dpr: 1, readable: 44 };
const PHONE: Frame = { width: 390, height: 330, side: 4, top: 4, bottom: 4 };
const SMALL: Frame = { ...PHONE, width: 320, height: 230 };

const across = (row: number, from: number, to: number, at = from): Word => ({ across: true, line: row, from, to, at, clue: { row, col: from - 1 } });
const down = (col: number, from: number, to: number, at = from): Word => ({ across: false, line: col, from, to, at, clue: { row: from - 1, col } });
const at = (scale: number, x: number, y: number): Camera => ({ scale, x, y });

/** Whether that cell is fully inside the view. */
function shows({ scale, x, y }: Camera, { width, height }: Frame, row: number, col: number): boolean {
  const left = col * BOARD.stride * scale + x;
  const top = row * BOARD.stride * scale + y;
  return left >= 0 && top >= 0 && left + BOARD.cell * scale <= width && top + BOARD.cell * scale <= height;
}
const columnsShown = (camera: Camera, frame: Frame, row: number) => Array.from({ length: BOARD.columns }, (_, col) => col).filter((col) => shows(camera, frame, row, col));

/** Every place the camera takes while the word is written from its first letter to its last. */
function write(frame: Frame, word: Word, start = frameOn(word, 1, frame, BOARD)): Camera[] {
  const places: Camera[] = [start];
  for (let cell = word.from + 1; cell <= word.to; cell++) places.push(follow(places[places.length - 1]!, { ...word, at: cell }, 'write', frame, BOARD));
  return places;
}
const moves = (places: Camera[]) => places.filter((place, i) => i > 0 && place !== places[i - 1]).length;

describe('the whole grid', () => {
  it('fills the width of a phone and sits in the middle of the height', () => {
    const { scale, x, y } = wholeView({ ...PHONE, height: 600 }, BOARD);
    expect(scale * 896).toBeCloseTo(25 / 60 * 896);
    expect(x).toBeCloseTo((390 - 896 * scale) / 2);
    expect(y).toBeCloseTo((600 - 716 * scale) / 2);
  });

  it('fits closer on a finer screen', () => {
    const { scale } = wholeView({ ...PHONE, height: 600 }, { ...BOARD, dpr: 3 });
    expect(scale * 60 * 3).toBeCloseTo(77);
    // A little into the margins, and still centred.
    expect(wholeView({ ...PHONE, height: 600 }, { ...BOARD, dpr: 3 }).x).toBeCloseTo((390 - 896 * scale) / 2);
  });

  it('is the only view when its cells are at least 44 px', () => {
    expect(isSingleView(PHONE, BOARD)).toBe(false);
    expect(isSingleView(PHONE, { ...BOARD, columns: 6, rows: 6 })).toBe(true);
    expect(isSingleView({ ...PHONE, width: 1000, height: 800 }, BOARD)).toBe(true);
    // One pixel less in height than 12 cells of 44 px need.
    expect(isSingleView({ ...PHONE, width: 1000, height: 569 }, BOARD)).toBe(false);
  });
});

describe('writing', () => {
  const long = across(5, 2, 12);

  it('follows an 11-letter word in two moves, always with a cell to come', () => {
    const places = write(PHONE, long);
    expect(columnsShown(places[0]!, PHONE, 5)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(moves(places)).toBe(2);
    places.forEach((place, i) => {
      expect(shows(place, PHONE, 5, 2 + i)).toBe(true);
      expect(shows(place, PHONE, 5, Math.min(12, 3 + i))).toBe(true);
    });
  });

  it('shows several cells ahead after a move, and one behind', () => {
    const places = write(PHONE, long);
    const moved = places.findIndex((place, i) => i > 0 && place !== places[i - 1]);
    const shown = columnsShown(places[moved]!, PHONE, 5);
    expect(shown[0]).toBe(2 + moved - 1);
    expect(shown[shown.length - 1]! - (2 + moved)).toBeGreaterThanOrEqual(4);
  });

  it('does not move at every letter on a small phone either, across or down', () => {
    expect(moves(write(SMALL, long))).toBeLessThanOrEqual(3);
    expect(moves(write(SMALL, down(4, 1, 11)))).toBeLessThanOrEqual(5);
  });

  it('keeps still for a word that is all in view', () => {
    expect(moves(write(PHONE, across(5, 4, 8)))).toBe(0);
  });

  it('goes back with the erased letters, which show what comes before them', () => {
    const start = at(1, -60 * 7 + 14, -200);
    const back = follow(start, { ...long, at: 6 }, 'back', PHONE, BOARD);
    expect(columnsShown(back, PHONE, 5)).toEqual([2, 3, 4, 5, 6, 7]);
  });

  it('shows the clue again once the player has erased back to the first letter', () => {
    const turning: Word = { ...down(6, 5, 9), clue: { row: 5, col: 5 } };
    for (const frame of [PHONE, SMALL]) {
      for (const word of [long, across(5, 4, 8), across(5, 4, 9), down(6, 3, 11)]) {
        const places = write(frame, word);
        let place = places[places.length - 1]!;
        for (let cell = word.to - 1; cell >= word.from; cell--) place = follow(place, { ...word, at: cell }, 'back', frame, BOARD);
        expect(shows(place, frame, word.clue.row, word.clue.col)).toBe(true);
        expect(shows(place, frame, word.across ? word.line : word.from, word.across ? word.from : word.line)).toBe(true);
      }
      const beside = follow(at(1, -360, -290), turning, 'back', frame, BOARD);
      expect(shows(beside, frame, 5, 5)).toBe(true);
      expect(shows(beside, frame, 5, 6)).toBe(true);
    }
  });

  it('leaves the grid where the player dragged it as long as the cell is in view', () => {
    const word = across(5, 4, 8);
    const dragged = at(1, -60 * 5 + 20, -200);
    expect(follow(dragged, { ...word, at: 6 }, 'write', PHONE, BOARD)).toBe(dragged);
  });

  it('comes back to the word when the player writes after dragging it away', () => {
    const word = across(1, 1, 4, 2);
    const back = follow(at(1, -500, -380), word, 'write', PHONE, BOARD);
    for (const col of [1, 2, 3, 4]) expect(shows(back, PHONE, 1, col)).toBe(true);
  });

  it('never moves the whole view', () => {
    const whole = wholeView(PHONE, BOARD);
    for (const move of ['write', 'back', 'choose', 'tap'] as const) expect(follow(whole, long, move, PHONE, BOARD)).toBe(whole);
  });

  it('keeps still at the edges of the grid, where there is nothing more to show', () => {
    const corner = frameOn(across(0, 1, 4), 1, PHONE, BOARD);
    expect(follow(corner, across(0, 1, 4, 2), 'write', PHONE, BOARD)).toBe(corner);
  });
});

describe('choosing another word', () => {
  it('shows all of a word that fits, with its clue', () => {
    const chosen = follow(at(1, 0, 0), across(8, 9, 13), 'choose', PHONE, BOARD);
    for (const col of [8, 9, 10, 11, 12, 13]) expect(shows(chosen, PHONE, 8, col)).toBe(true);
  });

  it('shows the clue beside the first cell of a word that turns', () => {
    const turning: Word = { ...down(6, 5, 8), clue: { row: 5, col: 5 } };
    const chosen = follow(at(1, -360, -290), turning, 'choose', PHONE, BOARD);
    expect(shows(chosen, PHONE, 5, 5)).toBe(true);
    expect(shows(chosen, PHONE, 8, 6)).toBe(true);
  });

  it('moves no further than it takes when the word is close by', () => {
    const start = at(1, -120, -120);
    const chosen = follow(start, across(7, 3, 6), 'choose', PHONE, BOARD);
    expect(chosen.x).toBe(start.x);
    expect(start.y - chosen.y).toBeLessThan(2 * BOARD.stride);
  });

  it('puts a word that was out of sight in the middle', () => {
    const chosen = follow(at(1, 0, 0), across(8, 1, 4), 'choose', PHONE, BOARD);
    expect(chosen.y + (8 * 60 + 28)).toBeCloseTo(330 / 2);
  });
});

describe('pressing a cell', () => {
  it('does not move for a word in view', () => {
    const camera = at(1, -120, -120);
    expect(follow(camera, across(4, 3, 6, 5), 'tap', PHONE, BOARD)).toBe(camera);
  });

  it('shows the clue of a word whose first cell is pressed', () => {
    const tapped = follow(at(1, -60 * 5 + 2, -200), across(5, 5, 9), 'tap', PHONE, BOARD);
    expect(shows(tapped, PHONE, 5, 4)).toBe(true);
    expect(shows(tapped, PHONE, 5, 5)).toBe(true);
  });

  it('shows what comes next rather than going all the way to the start of the word', () => {
    const camera = at(1, -300 + 14, -200);
    const tapped = follow(camera, across(5, 1, 5, 5), 'tap', PHONE, BOARD);
    expect(Math.abs(tapped.x - camera.x)).toBeLessThanOrEqual(2 * BOARD.stride);
    expect(shows(tapped, PHONE, 5, 5)).toBe(true);
  });

  it('on the whole view, comes close with that point still under the finger', () => {
    const whole = wholeView(PHONE, BOARD);
    const [x, y] = [200, 160];
    const near = approach(whole, 1, { x, y }, PHONE, BOARD);
    expect((x - near.x) / near.scale).toBeCloseTo((x - whole.x) / whole.scale);
    expect((y - near.y) / near.scale).toBeCloseTo((y - whole.y) / whole.scale);
  });
});

describe('any frame', () => {
  it('keeps the cell in hand in view, wherever it is', () => {
    for (const frame of [PHONE, SMALL, { ...PHONE, width: 664, height: 90 }]) {
      for (let row = 0; row < BOARD.rows; row++) {
        for (let cell = 0; cell < BOARD.columns; cell++) {
          for (const word of [across(row, 0, 14, cell), ...(cell < BOARD.rows ? [down(row, 0, 11, cell)] : [])]) {
            for (const move of ['write', 'back', 'choose', 'tap'] as const) {
              const camera = follow(at(1, -230, -170), word, move, frame, BOARD);
              expect(shows(camera, frame, word.across ? row : cell, word.across ? cell : row)).toBe(true);
            }
          }
        }
      }
    }
  });
});

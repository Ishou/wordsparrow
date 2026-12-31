import type { GridView } from '@/application/session/GridPlaceStore';
import type { Position } from '@/domain';

/** Where the grid is drawn in its frame: a point p of the grid shows at p × scale + (x, y). */
export interface Camera {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

/** The part of the screen the grid shows through, and the space left around the grid once at its edge. */
export interface Frame {
  readonly width: number;
  readonly height: number;
  readonly side: number;
  readonly top: number;
  readonly bottom: number;
}

/** The size of the grid at scale 1; `stride` goes from one cell to the next. */
export interface Board {
  readonly columns: number;
  readonly rows: number;
  readonly cell: number;
  readonly stride: number;
  /** Pixels of the screen in one px. */
  readonly dpr: number;
  /** Under this size on screen, the whole grid is played from closer. */
  readonly readable: number;
}

/** A word and the cell in hand: rows or columns `from` to `to` of a `line`. */
export interface Word {
  readonly across: boolean;
  readonly line: number;
  readonly from: number;
  readonly to: number;
  readonly at: number;
  readonly clue: Position;
}

/** How the cell in hand changed: written, erased, or in another word reached from beside the grid, by a press on its clue or on the cell. */
export type Move = 'write' | 'back' | 'choose' | 'clue' | 'tap';

/** The grid is laid out at the size it is played at. */
export const CLOSE_SCALE = 1;
// Under this size the clues can no longer be read.
export const READABLE_CELL_PX = 44;
// Keeps a cell clear of the faded edge.
const EDGE_PX = 14;
const LONGEST_TAP_MOVE = 2;

export const boardSize = ({ columns, rows, cell, stride }: Board) => ({ width: (columns - 1) * stride + cell, height: (rows - 1) * stride + cell });

/** The nearest scale that puts the cells a whole number of screen pixels apart, so that every gap is drawn the same. */
export const crisp = (scale: number, board: Board, round = Math.round): number => Math.max(1, round(Number((scale * board.stride * board.dpr).toFixed(6)))) / (board.stride * board.dpr);

export function wholeScale(frame: Frame, board: Board): number {
  const { width, height } = boardSize(board);
  const within = (margins: number) => Math.min((frame.width - 2 * frame.side * margins) / width, (frame.height - (frame.top + frame.bottom) * margins) / height);
  // Rounded up, the grid may take up to half of its margins, no more.
  const nearest = crisp(within(1), board);
  return nearest <= within(0.5) ? nearest : crisp(within(1), board, Math.floor);
}

/** A grid readable as a whole has no close view. */
export const isSingleView = (frame: Frame, board: Board): boolean => wholeScale(frame, board) * board.cell >= board.readable;

// WCAG 2.5.8: a smaller target is missed by a finger.
const LEAST_PRESSED_PX = 24;
export const tooSmallToPress = (scale: number, { cell }: Board): boolean => scale * cell < LEAST_PRESSED_PX;

interface Axis {
  readonly scale: number;
  readonly offset: number;
  /** Length of the frame and of the grid, on screen. */
  readonly view: number;
  readonly length: number;
  readonly before: number;
  readonly after: number;
}

interface Span {
  readonly lo: number;
  readonly hi: number;
}

function axes({ scale, x, y }: Camera, frame: Frame, board: Board): { readonly x: Axis; readonly y: Axis } {
  const { width, height } = boardSize(board);
  return {
    x: { scale, offset: x, view: frame.width, length: width * scale, before: frame.side, after: frame.side },
    y: { scale, offset: y, view: frame.height, length: height * scale, before: frame.top, after: frame.bottom },
  };
}

function hold({ view, length, before, after }: Axis, offset: number, gap = 0): number {
  const room = view - before - after;
  // `wholeScale` lets the whole grid into half of its margins; it stays centred there.
  const centred = length <= view - (before + after) / 2;
  const first = centred ? before + (room - length) / 2 : before;
  return Math.min(first + gap, Math.max((centred ? first : view - after - length) - gap, offset));
}

/** How far a hand has moved the grid out of its bounds. */
export interface Gap {
  readonly x: number;
  readonly y: number;
}
const NO_GAP: Gap = { x: 0, y: 0 };

/** Keeps the grid in its frame: centred when it is smaller, with no more than this gap past its edges when it is larger. */
export function bound(camera: Camera, frame: Frame, board: Board, gap = NO_GAP): Camera {
  const { x, y } = axes(camera, frame, board);
  return { scale: camera.scale, x: hold(x, camera.x, gap.x), y: hold(y, camera.y, gap.y) };
}

export function gapOf(camera: Camera, frame: Frame, board: Board): Gap {
  const { x, y } = bound(camera, frame, board);
  return { x: Math.abs(camera.x - x), y: Math.abs(camera.y - y) };
}

// The room to slide comes little by little, so that a pinch back to the whole grid ends in the middle without a jump.
const FREE_FROM = 1.5;

/** How far a hand may take the grid: any of its cells to the middle of the frame, but for the whole grid, which stays centred. */
export function reach(camera: Camera, frame: Frame, board: Board): Camera {
  const whole = wholeScale(frame, board);
  const free = isSingleView(frame, board) ? whole * FREE_FROM : Math.min(whole * FREE_FROM, CLOSE_SCALE);
  const share = Math.max(0, Math.min(1, (camera.scale - whole) / (free - whole)));
  const within = (axis: Axis) => {
    const [least, most] = [hold(axis, -Infinity), hold(axis, Infinity)];
    const middle = (axis.view - board.cell * camera.scale) / 2;
    const [last, first] = [Math.min(least, axis.view - middle - axis.length), Math.max(most, middle)];
    return Math.min(most + (first - most) * share, Math.max(least + (last - least) * share, axis.offset));
  };
  const { x, y } = axes(camera, frame, board);
  return { scale: camera.scale, x: within(x), y: within(y) };
}

/** Another scale, with the same point of the grid at this place of the frame. */
export function approach({ scale, x, y }: Camera, next: number, point: { readonly x: number; readonly y: number }, frame: Frame, board: Board, within: typeof reach = bound): Camera {
  const k = next / scale;
  return within({ scale: next, x: point.x - (point.x - x) * k, y: point.y - (point.y - y) * k }, frame, board);
}

/** The zoom of a hand. Closer, the point stays under it; further away, to see more of the grid, it adds no empty space. */
export function zoomBy(camera: Camera, next: number, point: { readonly x: number; readonly y: number }, frame: Frame, board: Board): Camera {
  const zoomed = approach(camera, next, point, frame, board, reach);
  return next < camera.scale ? bound(zoomed, frame, board, gapOf(camera, frame, board)) : zoomed;
}

export const wholeView = (frame: Frame, board: Board): Camera => bound({ scale: wholeScale(frame, board), x: 0, y: 0 }, frame, board);

/** The offset that brings these cells into view with this margin: the nearest one, or the middle when none of them showed. */
function reveal(axis: Axis, { lo, hi }: Span, { cell, stride }: Board, wanted: number): number {
  const { scale, offset, view, length, before, after } = axis;
  const [from, to] = [lo * stride * scale, (hi * stride + cell) * scale];
  const margin = Math.max(0, Math.min(wanted, (view - to + from) / 2));
  const [first, last] = [Math.max(from - margin, -before), Math.min(to + margin, length + after)];
  if (offset + first >= -0.5 && offset + last <= view + 0.5) return offset;
  if (offset + to <= 0 || offset + from >= view || last - first > view) return hold(axis, view / 2 - (from + to) / 2);
  return hold(axis, offset + first < 0 ? -first : view - last);
}

/** Along the word: the cells to show, and the few around the one in hand it cannot do without. */
function wanted({ across, line, from, to, at, clue }: Word, move: Move, { scale, view }: Axis, { cell, stride }: Board): { readonly goal: Span; readonly near: Span } {
  const cells = Math.max(1, Math.floor((view - 2 * EDGE_PX + (stride - cell) * scale + 0.5) / (stride * scale)));
  const ahead = cells >= 6 ? 2 : cells >= 2 ? 1 : 0;
  const behind = cells >= 5 ? 1 : 0;
  const start = (across ? clue.row : clue.col) === line ? from - 1 : from;
  const near = move === 'back' ? { lo: Math.max(start, at - ahead), hi: at } : { lo: move === 'tap' && at === from && cells > 1 ? start : at, hi: Math.min(to, at + ahead) };
  if (to - start < cells) return { goal: { lo: start, hi: to }, near };
  if (move === 'back') {
    const hi = Math.min(to, at + behind);
    return { goal: { lo: Math.max(start, hi - cells + 1), hi }, near };
  }
  if (to - from < cells) return { goal: { lo: from, hi: to }, near };
  const lo = Math.max(start, at - behind);
  return { goal: { lo, hi: Math.min(to, lo + cells - 1) }, near };
}

function besides({ across, line, from, at, clue }: Word, move: Move, goal: Span): Span {
  const clueLine = across ? clue.row : clue.col;
  const withClue = move === 'choose' ? goal.lo <= from : move !== 'write' && at === from;
  return withClue ? { lo: Math.min(line, clueLine), hi: Math.max(line, clueLine) } : { lo: line, hi: line };
}

/** Where the camera goes for the cell in hand; the very same camera when it has no reason to move. */
export function follow(camera: Camera, word: Word, how: Move, frame: Frame, board: Board): Camera {
  if (camera.scale <= wholeScale(frame, board) * 1.001) return camera;
  const { x, y } = axes(camera, frame, board);
  const [along, cross] = word.across ? [x, y] : [y, x];
  const move = how === 'clue' ? 'choose' : how;
  const { goal, near } = wanted(word, move, along, board);
  const inHand = { lo: word.at, hi: word.at };
  const inView = how === 'tap' || how === 'clue' ? showsCell(camera, word, frame, board) : reveal(along, inHand, board, 0) === along.offset && reveal(cross, { lo: word.line, hi: word.line }, board, 0) === cross.offset;
  const gap = gapOf(camera, frame, board);
  // Any move would bring back at once a grid that a hand has just slid.
  if (how !== 'choose' && inView && Math.max(gap.x, gap.y) > 1) return camera;
  const offsetFor = (span: Span) => (reveal(along, span, board, 0) === along.offset ? along.offset : reveal(along, span, board, EDGE_PX));
  const newWord = move === 'choose' || move === 'tap';
  let alongTo = newWord || offsetFor(near) !== along.offset ? offsetFor(goal) : along.offset;
  if (move === 'tap' && Math.abs(alongTo - along.offset) > LONGEST_TAP_MOVE * board.stride * camera.scale) alongTo = offsetFor(near);
  const lines = besides(word, move, goal);
  const crossTo = reveal(cross, lines, board, 0) === cross.offset ? cross.offset : reveal(cross, lines, board, (board.cell / 2) * camera.scale);
  if (alongTo === along.offset && crossTo === cross.offset) return camera;
  return { scale: camera.scale, x: word.across ? alongTo : crossTo, y: word.across ? crossTo : alongTo };
}

/** That word in the middle of the frame, or its cells around the one in hand when it is too long. */
export function frameOn(word: Word, scale: number, frame: Frame, board: Board): Camera {
  const { x, y } = axes({ scale, x: 0, y: 0 }, frame, board);
  const { goal } = wanted(word, 'choose', word.across ? x : y, board);
  const lines = besides(word, 'choose', goal);
  const middle = ({ lo, hi }: Span) => (((lo + hi) * board.stride + board.cell) / 2) * scale;
  const [across, down] = word.across ? [goal, lines] : [lines, goal];
  return bound({ scale, x: frame.width / 2 - middle(across), y: frame.height / 2 - middle(down) }, frame, board);
}

/** Whether the cell in hand shows, at least by half. */
export function showsCell(camera: Camera, { across, line, at }: Word, frame: Frame, { cell, stride }: Board): boolean {
  const middle = (index: number) => (index * stride + cell / 2) * camera.scale;
  const [x, y] = [camera.x + middle(across ? at : line), camera.y + middle(across ? line : at)];
  return x >= 0 && x <= frame.width && y >= 0 && y <= frame.height;
}

/** The view a player left, shown again: exactly in the same frame, otherwise what a change of size would have made of it. */
export function reopen(left: GridView, word: Word | undefined, frame: Frame, board: Board): { readonly camera: Camera; readonly chosen: boolean } {
  const single = isSingleView(frame, board);
  const chosen = left.chosen && single === left.single;
  const { scale, x, y } = left;
  const [leftFrame, leftBoard] = [{ ...frame, width: left.width, height: left.height }, { ...board, cell: left.cell, stride: left.stride, dpr: left.dpr }];
  if (left.width === frame.width && left.height === frame.height && left.cell === board.cell && left.stride === board.stride && left.dpr === board.dpr) return { camera: { scale, x, y }, chosen };
  if (chosen ? left.whole : single) return { camera: wholeView(frame, board), chosen };
  const next = chosen ? Math.max(crisp(scale, board), wholeScale(frame, board)) : CLOSE_SCALE;
  // The same point of the grid stays in the middle.
  const middle = (length: number, offset: number, now: number) => now / 2 - ((length / 2 - offset) / (scale * left.stride)) * next * board.stride;
  const camera = bound(reach({ scale: next, x: middle(left.width, x, frame.width), y: middle(left.height, y, frame.height) }, frame, board), frame, board, gapOf({ scale, x, y }, leftFrame, leftBoard));
  const inView = word && showsCell({ scale, x, y }, word, leftFrame, leftBoard);
  return { camera: inView ? follow(camera, word, 'write', frame, board) : camera, chosen };
}

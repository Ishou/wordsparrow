import { createRef } from 'react';
import { render, act, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { PanZoom, type PanZoomHandle, type PanZoomProps } from '@/ui/play/PanZoom';
import type { Board, Word } from '@/ui/play/camera';

// 896 by 716 px: too wide for the 400 px frame to be readable as a whole.
const BOARD: Board = { columns: 15, rows: 12, cell: 56, stride: 60, dpr: 1, readable: 44 };
const WORD: Word = { across: true, line: 6, from: 5, to: 8, at: 5, clue: { row: 6, col: 4 } };
// The cells are drawn a whole number of pixels apart: 26, for 26.8 at the very width of the frame.
const WHOLE = 26 / 60;

let size = { width: 400, height: 500 };

function stageOf(container: HTMLElement): HTMLElement {
  const stage = Array.from(container.querySelectorAll('div')).find((el) => el.style.transform.includes('scale('));
  if (!stage) throw new Error('no stage element with a scale transform');
  return stage;
}
function camera(container: HTMLElement) {
  const [, x, y, scale] = stageOf(container).style.transform.match(/translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([-\d.]+)\)/)!.map(Number);
  return { x: x!, y: y!, scale: scale! };
}

function open(props: Partial<PanZoomProps> = {}) {
  const ref = createRef<PanZoomHandle>();
  const element = (more: Partial<PanZoomProps> = {}) => (
    <PanZoom ref={ref} board={BOARD} openOn={WORD} {...props} {...more}>
      <span>grille</span>
    </PanZoom>
  );
  const { container, rerender, unmount } = render(element());
  return { ref, container, unmount, update: (more: Partial<PanZoomProps>) => rerender(element(more)) };
}

const drag = (container: HTMLElement, by: number, down = 0) => {
  const target = stageOf(container);
  fireEvent.pointerDown(target, { pointerId: 1, clientX: 200, clientY: 200 });
  fireEvent.pointerMove(target, { pointerId: 1, clientX: 200 + by, clientY: 200 + down });
  fireEvent.pointerUp(target, { pointerId: 1, clientX: 200 + by, clientY: 200 + down });
};

beforeEach(() => {
  size = { width: 400, height: 500 };
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => size.width);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => size.height);
});
afterEach(() => vi.restoreAllMocks());

describe('PanZoom, first view', () => {
  it('opens close, on the word and its clue, and says there is a whole view to go to', () => {
    const onViewChange = vi.fn();
    const { container } = open({ onViewChange });
    const { scale, x, y } = camera(container);
    expect(scale).toBe(1);
    // Columns 4 to 8 and row 6, in the middle.
    expect(x).toBe(200 - (4 * 60 + 8 * 60 + 56) / 2);
    expect(y).toBe(250 - (6 * 60 + 28));
    expect(onViewChange.mock.calls).toEqual([[{ whole: false, single: false }]]);
  });

  it('opens whole when its cells are readable that way, with no other view', () => {
    size = { width: 1000, height: 800 };
    const onViewChange = vi.fn();
    const { container } = open({ onViewChange });
    expect(camera(container).scale).toBeCloseTo(66 / 60);
    expect(onViewChange.mock.calls).toEqual([[{ whole: true, single: true }]]);
  });

  it('opens again on a change of room before the player moves anything', () => {
    const { container, update } = open();
    const { y } = camera(container);
    size = { width: 400, height: 300 };
    update({ padBottom: 1 });
    expect(camera(container).y).toBe(y - 100);
  });

  it('opens again for another grid, on the word of that grid', () => {
    const { ref, container, update } = open();
    act(() => ref.current!.toggle(WORD));
    expect(camera(container).scale).toBeCloseTo(WHOLE);
    update({ board: { ...BOARD, columns: 13 }, openOn: { ...WORD, line: 4, clue: { row: 4, col: 4 } } });
    const { scale, x, y } = camera(container);
    expect(scale).toBe(1);
    expect(x).toBe(200 - (4 * 60 + 8 * 60 + 56) / 2);
    expect(y).toBe(250 - (4 * 60 + 28));
  });
});

describe('PanZoom, once the player has moved', () => {
  it('goes to the whole grid and back to the word', () => {
    const onViewChange = vi.fn();
    const { ref, container } = open({ onViewChange });
    const near = camera(container);
    act(() => ref.current!.toggle(WORD));
    expect(camera(container).scale).toBeCloseTo(WHOLE);
    act(() => ref.current!.toggle(WORD));
    expect(camera(container)).toEqual(near);
    expect(onViewChange.mock.calls.map(([{ whole }]) => whole)).toEqual([false, true, false]);
  });

  it('keeps the view when the room changes and the word was dragged out of it', () => {
    const { container, update } = open();
    drag(container, -400);
    const dragged = camera(container);
    size = { width: 400, height: 400 };
    update({ padBottom: 2 });
    expect(camera(container).x).toBe(dragged.x);
    expect(camera(container).scale).toBe(1);
  });

  it('keeps the cell in hand in view when the room shrinks', () => {
    const { ref, container, update } = open();
    act(() => ref.current!.follow({ ...WORD, line: 11 }, 'choose'));
    size = { width: 400, height: 160 };
    update({ padBottom: 2 });
    const bottom = camera(container).y + 11 * 60 + 56;
    expect(bottom).toBeLessThanOrEqual(160);
    expect(bottom).toBeGreaterThan(56);
  });

  it('stays whole when the room changes', () => {
    const { ref, container, update } = open();
    act(() => ref.current!.toggle(WORD));
    size = { width: 500, height: 500 };
    update({ padBottom: 1 });
    expect(camera(container).scale).toBeCloseTo(33 / 60);
  });

  it('glides, or jumps when the player asked for less motion', () => {
    const { ref, container } = open();
    act(() => ref.current!.toggle(WORD));
    expect(stageOf(container).style.transition).toContain('transform');
    const matchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({ matches: query.includes('reduce') })) as never;
    act(() => ref.current!.toggle(WORD));
    window.matchMedia = matchMedia;
    expect(stageOf(container).style.transition).toBe('none');
    document.documentElement.dataset.motion = 'reduced';
    act(() => ref.current!.toggle(WORD));
    expect(stageOf(container).style.transition).toBe('none');
    delete document.documentElement.dataset.motion;
    act(() => ref.current!.toggle(WORD));
    expect(stageOf(container).style.transition).toContain('transform');
  });
});

describe('PanZoom, slid past the edge of the grid', () => {
  const FIRST = { ...WORD, line: 0, from: 1, to: 9, at: 1, clue: { row: 0, col: 0 } };
  const middle = { x: 200 - 28, y: 250 - 28, scale: 1 };

  it('stops with the first cell in the middle, and stays there at rest', () => {
    vi.useFakeTimers();
    const { container } = open();
    drag(container, 5000, 5000);
    expect(camera(container)).toEqual(middle);
    act(() => vi.advanceTimersByTime(1000));
    expect(camera(container)).toEqual(middle);
    vi.useRealTimers();
  });

  it('stays for the letters in view and for a change of room, then comes back with the word', () => {
    const { ref, container, update } = open();
    drag(container, 5000, 5000);
    act(() => ref.current!.follow(FIRST, 'tap'));
    act(() => ref.current!.follow({ ...FIRST, at: 2 }, 'write'));
    expect(camera(container)).toEqual(middle);
    for (const height of [560, 500]) {
      size = { width: 400, height };
      update({ padBottom: height });
      expect(camera(container)).toEqual(middle);
    }
    act(() => ref.current!.follow({ ...FIRST, at: 4 }, 'write'));
    expect(camera(container).x).toBeLessThanOrEqual(0);
  });

  it('adds no empty space for a change of room', () => {
    const { container, update } = open();
    drag(container, -5000, -5000);
    const { y } = camera(container);
    size = { width: 400, height: 560 };
    update({ padBottom: 1 });
    expect(camera(container).y).toBeCloseTo(y + 60, -1);
  });

  it.each([['first', 5000], ['last', -5000], ['last in bounds', -300]])('is back in place once the room is: the %s cells', (_, by) => {
    const { container, update } = open();
    drag(container, by, by);
    const slid = camera(container);
    for (const [width, height] of [[400, 436], [500, 250], [400, 500]] as const) {
      size = { width, height };
      update({ onViewChange: () => {}, className: `${width}-${height}`, padBottom: 0, padTop: height === 500 ? 0 : 0.001 });
    }
    expect(camera(container)).toEqual(slid);
  });

  it('is within its bounds again from the whole grid', () => {
    const { ref, container } = open();
    drag(container, 5000, 5000);
    act(() => ref.current!.toggle(FIRST));
    const whole = camera(container);
    drag(container, 90, 90);
    expect(camera(container)).toEqual(whole);
    act(() => ref.current!.toggle(FIRST));
    expect(camera(container)).toMatchObject({ x: 0, y: 0 });
  });
});

describe('PanZoom, on the pixels of the screen', () => {
  it('keeps the same cells in the same place when the pixels of the screen change', () => {
    const { container, update } = open();
    drag(container, -200);
    const before = camera(container);
    // The same grid at 125 % of zoom, its cells a little further apart.
    const stride = 76 / 1.25;
    update({ board: { ...BOARD, stride, dpr: 1.25 } });
    const after = camera(container);
    expect(after.scale * stride * 1.25).toBeCloseTo(Math.round(after.scale * stride * 1.25));
    const [col, row] = [(200 - before.x) / (60 * before.scale), (250 - before.y) / (60 * before.scale)];
    expect(Math.abs((200 - after.x) / (stride * after.scale) - col)).toBeLessThan(0.1);
    expect(Math.abs((250 - after.y) / (stride * after.scale) - row)).toBeLessThan(0.1);
  });

  it('comes to rest with the cells a whole number of pixels apart after a wheel', () => {
    vi.useFakeTimers();
    const { container } = open();
    fireEvent.wheel(stageOf(container), { deltaY: -37, clientX: 120, clientY: 90 });
    expect((camera(container).scale * 60) % 1).not.toBeCloseTo(0);
    act(() => vi.advanceTimersByTime(1000));
    expect(camera(container).scale * 60).toBeCloseTo(68);
    vi.useRealTimers();
  });
});

describe('PanZoom, at rest after a zoom', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const wheel = (container: HTMLElement, deltaY: number, clientX = 200, clientY = 250) => fireEvent.wheel(stageOf(container), { deltaY, clientX, clientY });
  const pause = () => act(() => vi.advanceTimersByTime(1000));

  it('keeps the point of the last gesture where it is', () => {
    const { container } = open();
    wheel(container, -37, 390, 480);
    const before = camera(container);
    pause();
    const after = camera(container);
    expect(after.scale).not.toBe(before.scale);
    // Half a pixel at most: the place of the grid is a whole pixel of the screen.
    expect(Math.abs(after.x + ((390 - before.x) / before.scale) * after.scale - 390)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.y + ((480 - before.y) / before.scale) * after.scale - 480)).toBeLessThanOrEqual(1);
  });

  it.each([['closer', -1], ['away', 1]])('goes %s at every slow step, however small', (_, way) => {
    const { container } = open();
    // Each step alone is a fifth of a pixel per cell.
    for (let step = 1; step <= 3; step++) {
      wheel(container, way);
      pause();
      expect(camera(container).scale * 60).toBeCloseTo(60 - way * step);
    }
  });

  it('stays at the closest scale once there', () => {
    const { container } = open({ maxScale: 1.51 });
    for (let step = 0; step < 9; step++) wheel(container, -100);
    pause();
    expect(camera(container).scale * 60).toBeCloseTo(90);
    wheel(container, -100);
    pause();
    expect(camera(container).scale * 60).toBeCloseTo(90);
  });

  it('comes to whole pixels when a finger stops a glide midway, once it is lifted', () => {
    const { ref, container } = open();
    act(() => ref.current!.toggle(WORD));
    const onScreen = vi.spyOn(window, 'getComputedStyle').mockReturnValue({ transform: 'matrix(0.8488, 0, 0, 0.8488, -100, -50)' } as CSSStyleDeclaration);
    const stage = stageOf(container);
    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 200, clientY: 200 });
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 180, clientY: 200 });
    onScreen.mockRestore();
    pause();
    expect(camera(container).scale).toBe(0.8488);
    fireEvent.pointerUp(stage, { pointerId: 1 });
    pause();
    expect(camera(container).scale * 60).toBeCloseTo(51);
  });

  it('stays whole when the fingers open a little as they leave', () => {
    const { ref, container } = open();
    act(() => ref.current!.toggle(WORD));
    pause();
    const whole = camera(container);
    const stage = stageOf(container);
    const second = (clientX: number) => fireEvent.pointerMove(stage, { pointerId: 2, clientX, clientY: 200 });
    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 100, clientY: 200 });
    fireEvent.pointerDown(stage, { pointerId: 2, clientX: 250, clientY: 200 });
    for (const x of [250, 230, 210, 211]) second(x);
    expect(camera(container).scale).toBeGreaterThan(whole.scale);
    fireEvent.pointerUp(stage, { pointerId: 2 });
    fireEvent.pointerUp(stage, { pointerId: 1 });
    pause();
    expect(camera(container)).toEqual(whole);
  });

  it('leaves the whole view at a slow step closer', () => {
    const { ref, container } = open();
    act(() => ref.current!.toggle(WORD));
    pause();
    wheel(container, -1);
    pause();
    expect(camera(container).scale * 60).toBeCloseTo(WHOLE * 60 + 1);
  });

  it('leaves a dragged grid where it was dropped', () => {
    const { container } = open();
    drag(container, -80);
    const dropped = camera(container);
    pause();
    expect(camera(container)).toEqual(dropped);
  });
});

describe('PanZoom, a press on a cell', () => {
  const press = (opened: ReturnType<typeof open>) => opened.ref.current!.approach(200, 250);

  it('comes close to that point from the whole grid', () => {
    const opened = open();
    act(() => opened.ref.current!.toggle(WORD));
    act(() => expect(press(opened)).toBe(true));
    expect(camera(opened.container).scale).toBe(1);
  });

  it('keeps the size a player chose, however small, short of the whole grid', () => {
    const opened = open();
    act(() => opened.ref.current!.toggle(WORD));
    const whole = camera(opened.container).scale;
    fireEvent.wheel(stageOf(opened.container), { deltaY: -90, clientX: 120, clientY: 300 });
    const chosen = camera(opened.container).scale;
    expect(chosen).toBeGreaterThan(whole);
    expect(chosen).toBeLessThan(0.7);
    act(() => expect(press(opened)).toBe(false));
    expect(camera(opened.container).scale).toBe(chosen);
  });

  it('comes close when the cells are too small for a finger, whole grid or not', () => {
    const opened = open({ board: { ...BOARD, columns: 28, rows: 20 } });
    act(() => opened.ref.current!.toggle(WORD));
    const whole = camera(opened.container).scale;
    fireEvent.wheel(stageOf(opened.container), { deltaY: -90, clientX: 120, clientY: 300 });
    const { scale } = camera(opened.container);
    expect(scale).toBeGreaterThan(whole * 1.1);
    expect(scale * BOARD.cell).toBeLessThan(24);
    act(() => expect(press(opened)).toBe(true));
    expect(camera(opened.container).scale).toBe(1);
  });
});

describe('PanZoom, opened again where it was left', () => {
  /** What a player saw after moving the grid, or after going to the whole of it. */
  function left(act: (opened: ReturnType<typeof open>) => void) {
    const opened = open();
    act(opened);
    const [view, seen] = [opened.ref.current!.view()!, camera(opened.container)];
    opened.unmount();
    return { view, seen };
  }
  const zoomedIn = (opened: ReturnType<typeof open>) => {
    fireEvent.wheel(stageOf(opened.container), { deltaY: -90, clientX: 120, clientY: 300 });
    drag(opened.container, 90);
  };
  const farAway = (opened: ReturnType<typeof open>) => drag(opened.container, -300);

  it.each([['zoomed in', zoomedIn], ['far from the word', farAway], ['slid past its edge', ({ container }: ReturnType<typeof open>) => drag(container, 5000, 5000)], ['whole', ({ ref }: ReturnType<typeof open>) => act(() => ref.current!.toggle(WORD))]])('shows the same picture at once: %s', (_, how) => {
    const { view, seen } = left(how);
    const onViewChange = vi.fn();
    const { container, ref } = open({ openAt: view, onViewChange });
    expect(camera(container)).toEqual(seen);
    expect(onViewChange.mock.calls).toEqual([[{ whole: view.whole, single: false }]]);
    act(() => ref.current!.follow(WORD, 'choose'));
    expect(camera(container)).toEqual(seen);
    expect(stageOf(container).style.transition).toBe('none');
  });

  it('follows the cursor again from the first move of the player', () => {
    const { view, seen } = left(farAway);
    const { container, ref } = open({ openAt: view });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    act(() => ref.current!.follow({ ...WORD, at: 6 }, 'write'));
    expect(camera(container)).not.toEqual(seen);
  });

  it.each([[{ width: 844, height: 250 }], [{ width: 300, height: 300 }], [{ width: 1400, height: 1000 }]])('keeps the grid sound in another frame, %o', (other) => {
    const { view } = left(zoomedIn);
    size = other;
    const { container } = open({ openAt: view });
    const { scale, x, y } = camera(container);
    for (const [at, length, frame] of [[x, 896 * scale, other.width], [y, 716 * scale, other.height]] as const) {
      if (length <= frame) expect(at + length / 2).toBeCloseTo(frame / 2, 0);
      else expect([at <= 0.5, at + length >= frame - 0.5]).toEqual([true, true]);
    }
  });

  it.each([
    ['the button', ({ ref }: ReturnType<typeof open>) => ref.current!.toggle(WORD)],
    ['a press that comes without a pointer', ({ ref }: ReturnType<typeof open>) => void ref.current!.approach(100, 100)],
  ])('keeps a zoom made by %s when the window changes size', (name, zoom) => {
    const { view } = left(name === 'the button' ? zoomedIn : ({ ref }) => act(() => ref.current!.toggle(WORD)));
    const onViewChange = vi.fn();
    const opened = open({ openAt: view, onViewChange });
    act(() => zoom(opened));
    size = { width: 380, height: 500 };
    opened.update({ padBottom: 1 });
    expect(onViewChange).toHaveBeenLastCalledWith(expect.objectContaining({ whole: !view.whole }));
  });

  it('is back on the whole grid after a rotation', () => {
    const { view } = left(({ ref }) => act(() => ref.current!.toggle(WORD)));
    size = { width: 500, height: 400 };
    const onViewChange = vi.fn();
    open({ openAt: view, onViewChange });
    expect(onViewChange).toHaveBeenLastCalledWith(expect.objectContaining({ whole: true }));
  });
});

import { createRef } from 'react';
import { render, act, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { PanZoom, type PanZoomHandle, type PanZoomProps } from '@/ui/play/PanZoom';
import type { Board, Word } from '@/ui/play/camera';

// 896 by 716 px: too wide for the 400 px frame to be readable as a whole.
const BOARD: Board = { columns: 15, rows: 12, cell: 56, stride: 60 };
const WORD: Word = { across: true, line: 6, from: 5, to: 8, at: 5, clue: { row: 6, col: 4 } };
const WHOLE = 400 / 896;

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
  const { container, rerender } = render(element());
  return { ref, container, update: (more: Partial<PanZoomProps>) => rerender(element(more)) };
}

const drag = (container: HTMLElement, by: number) => {
  const target = stageOf(container);
  fireEvent.pointerDown(target, { pointerId: 1, clientX: 200, clientY: 200 });
  fireEvent.pointerMove(target, { pointerId: 1, clientX: 200 + by, clientY: 200 });
  fireEvent.pointerUp(target, { pointerId: 1, clientX: 200 + by, clientY: 200 });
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
    expect(onViewChange.mock.calls).toEqual([[{ whole: false, single: false, far: false }]]);
  });

  it('opens whole when its cells are readable that way, with no other view', () => {
    size = { width: 1000, height: 800 };
    const onViewChange = vi.fn();
    const { container } = open({ onViewChange });
    expect(camera(container).scale).toBeCloseTo(1000 / 896);
    expect(onViewChange.mock.calls).toEqual([[{ whole: true, single: true, far: false }]]);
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
    expect(camera(container).scale).toBeCloseTo(500 / 896);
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

describe('PanZoom, clue text', () => {
  it('is too small on the whole view, where a press comes close to that point', () => {
    const onViewChange = vi.fn();
    const { ref, container } = open({ onViewChange });
    const far = () => onViewChange.mock.lastCall![0].far;
    expect(far()).toBe(false);
    expect(ref.current!.approach(10, 10)).toBe(false);
    act(() => ref.current!.toggle(WORD));
    expect(far()).toBe(true);
    act(() => expect(ref.current!.approach(200, 250)).toBe(true));
    expect(far()).toBe(false);
    expect(camera(container).scale).toBe(1);
  });
});

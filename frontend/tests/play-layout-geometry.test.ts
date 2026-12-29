import { describe, expect, it } from 'vitest';
import { boardGeometry } from '@/ui/components/grid/playLayout';
import { boardSize, crisp, wholeScale, type Frame } from '@/ui/play/camera';

const SCREENS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.33, 1.5, 1.75, 2, 2.2, 2.625, 2.75, 3, 3.5];
const isWhole = (n: number) => Math.abs(n - Math.round(n)) < 1e-6;

describe('the cells of the grid on a screen', () => {
  it.each(SCREENS)('fall on whole pixels of the screen at %s pixels per px', (dpr) => {
    const { cell, gap, stride, edge } = boardGeometry(dpr);
    expect(isWhole(cell * dpr)).toBe(true);
    expect(isWhole(gap * dpr)).toBe(true);
    expect(isWhole(edge * dpr)).toBe(true);
    expect(edge).toBeLessThanOrEqual(gap);
    expect(gap * dpr).toBeGreaterThanOrEqual(1);
    expect(stride).toBeCloseTo(cell + gap);
    expect(Math.abs(cell - 56)).toBeLessThanOrEqual(0.5 / dpr + 1e-9);
  });

  it.each(SCREENS)('stay a whole number of pixels apart at any scale, at %s pixels per px', (dpr) => {
    const board = { columns: 15, rows: 12, ...boardGeometry(dpr) };
    for (const scale of [0.31, 0.44, 0.87, 1, 1.13, 2.4]) {
      const drawn = crisp(scale, board);
      expect(isWhole(drawn * board.stride * dpr)).toBe(true);
      expect(Math.abs(drawn - scale) * board.stride * dpr).toBeLessThanOrEqual(0.5 + 1e-9);
    }
    expect(crisp(1, board)).toBe(1);
  });

  it.each(SCREENS)('fill the room as a whole, never past half the margin, at %s pixels per px', (dpr) => {
    const board = { columns: 15, rows: 12, ...boardGeometry(dpr) };
    for (let width = 320; width <= 1400; width += 7) {
      const frame: Frame = { width, height: 700, side: 8, top: 6, bottom: 6 };
      const scale = wholeScale(frame, board);
      const { width: w, height: h } = boardSize(board);
      const exact = Math.min((width - 16) / w, 688 / h);
      expect(isWhole(scale * board.stride * dpr)).toBe(true);
      expect(w * scale).toBeLessThanOrEqual(width - 8 + 1e-6);
      expect(h * scale).toBeLessThanOrEqual(694 + 1e-6);
      expect((exact - scale) * board.stride * dpr).toBeLessThan(1);
    }
  });
});

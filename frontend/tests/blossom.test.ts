import { describe, expect, it } from 'vitest';
import { BLOSSOM } from '@/design-system';

type Point = readonly [x: number, y: number];
const points = (d: string): Point[] => {
  const all = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
  return all.flatMap((x, i) => (i % 2 ? [] : [[x, all[i + 1]!] as const]));
};
const turned = ([x, y]: Point, fifths: number): Point => {
  const angle = (fifths * 2 * Math.PI) / 5;
  return [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)];
};
// The paths are written to a tenth.
const has = (all: readonly Point[], [x, y]: Point) => all.some(([a, b]) => Math.hypot(a - x, b - y) < 0.16);

describe('the cherry flower', () => {
  it('has five petals alike', () => {
    for (const d of [BLOSSOM.outline, BLOSSOM.folds]) {
      const all = points(d);
      expect(all.every((point) => has(all, turned(point, 1)))).toBe(true);
    }
    expect(BLOSSOM.stamens.match(/M/g)).toHaveLength(5);
  });

  it('is cut in one line, so that it can be a hole as well', () => {
    expect(BLOSSOM.outline.match(/M/g)).toHaveLength(1);
  });

  it('has the same petal, with its notch, alone as in the whole flower', () => {
    const [all, tip] = [points(BLOSSOM.outline), points(BLOSSOM.petal).filter(([, y]) => y <= -7)];
    expect(tip).toContainEqual([0, -9.6]);
    for (const point of tip) for (let petal = 0; petal < 5; petal += 1) expect(has(all, turned(point, petal))).toBe(true);
  });
});

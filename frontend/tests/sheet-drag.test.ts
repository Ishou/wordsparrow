import { describe, expect, it } from 'vitest';
import { follow, letsGo, speed } from '@/ui/page/sheetDrag';

describe('follow', () => {
  it('goes down with the finger', () => {
    expect(follow(0)).toBe(0);
    expect(follow(137)).toBe(137);
  });

  it('resists a pull upwards, and never opens a gap under the sheet', () => {
    expect(follow(-30)).toBe(-5);
    expect(follow(-2000)).toBe(-24);
  });
});

describe('speed', () => {
  it('is measured on the last moments only', () => {
    expect(speed([{ y: 0, at: 0 }, { y: 10, at: 500 }, { y: 60, at: 550 }])).toBe(1);
  });

  it('is nil after a finger that stopped before letting go', () => {
    expect(speed([{ y: 0, at: 0 }, { y: 90, at: 60 }, { y: 90, at: 400 }])).toBe(0);
  });

  it('is nil without a movement', () => {
    expect(speed([])).toBe(0);
    expect(speed([{ y: 10, at: 5 }])).toBe(0);
    expect(speed([{ y: 0, at: 5 }, { y: 40, at: 5 }])).toBe(0);
  });
});

describe('letsGo', () => {
  it('closes past a third of the height, however slowly', () => {
    expect(letsGo({ pulled: 141, height: 400, speed: 0 })).toBe(true);
    expect(letsGo({ pulled: 139, height: 400, speed: 0 })).toBe(false);
  });

  it('closes on a flick, however short', () => {
    expect(letsGo({ pulled: 30, height: 400, speed: 0.6 })).toBe(true);
    expect(letsGo({ pulled: 30, height: 400, speed: 0.4 })).toBe(false);
  });

  it('takes a trembling finger for a press', () => {
    expect(letsGo({ pulled: 8, height: 400, speed: 2 })).toBe(false);
  });

  it('stays when the finger goes back up, even far down', () => {
    expect(letsGo({ pulled: 200, height: 400, speed: -0.6 })).toBe(false);
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import { fitClues, keepClueFitted } from '@/design-system/components/DefCell/fitClues';

// jsdom has no layout: text is modelled as `ratio` px of height per px of font size.
let serial = 0;

function clue(ratio: number, log: string[] = [], text = `clue ${(serial += 1)}`): HTMLSpanElement {
  const box = document.createElement('div');
  const span = document.createElement('span');
  span.textContent = text;
  box.append(span);
  document.body.append(box);
  Object.defineProperties(box, { clientWidth: { value: 60 }, clientHeight: { value: 40 } });
  Object.defineProperties(span, {
    scrollWidth: { get: () => 0 },
    scrollHeight: {
      get: () => {
        log.push('layout');
        return parseFloat(span.style.fontSize) * ratio;
      },
    },
  });
  const style = span.style;
  Object.defineProperty(span, 'style', {
    value: new Proxy(style, {
      get: (target, key) => {
        const value = Reflect.get(target, key) as unknown;
        return typeof value === 'function' ? value.bind(target) : value;
      },
      set: (target, key, value) => {
        if (key === 'fontSize') log.push('write');
        return Reflect.set(target, key, value);
      },
    }),
  });
  return span;
}

describe('fitClues', () => {
  afterEach(() => document.body.replaceChildren());

  it('gives each clue the largest size that fits its own cell', () => {
    const long = clue(4);
    const short = clue(2);
    const tiny = clue(1);
    fitClues([long, short, tiny]);
    expect(parseFloat(long.style.fontSize)).toBeCloseTo(10.1, 1);
    expect(parseFloat(short.style.fontSize)).toBeCloseTo(20.2, 1);
    expect(parseFloat(tiny.style.fontSize)).toBeCloseTo(23.9, 1);
  });

  it('measures nothing for a clue it already fitted to the same cell', () => {
    fitClues([clue(4, [], 'Petit bois')]);
    const log: string[] = [];
    const again = clue(4, log, 'Petit bois');
    fitClues([again]);
    expect(parseFloat(again.style.fontSize)).toBeCloseTo(10.1, 1);
    expect(log).toEqual(['write']);
  });

  it('needs the same number of layouts for one clue as for a whole grid', () => {
    const layoutPasses = (count: number): number => {
      const log: string[] = [];
      fitClues(Array.from({ length: count }, (_, i) => clue(1 + (i % 5), log)));
      return log.filter((step, i) => step === 'layout' && log[i - 1] === 'write').length;
    };
    expect(layoutPasses(70)).toBe(layoutPasses(1));
  });

  it('fits a mounted clue before the next paint and leaves an unmounted one alone', async () => {
    const kept = clue(2);
    const dropped = clue(2);
    keepClueFitted(kept);
    keepClueFitted(dropped)();
    await Promise.resolve();
    expect(parseFloat(kept.style.fontSize)).toBeCloseTo(20.2, 1);
    expect(dropped.style.fontSize).toBe('');
  });
});

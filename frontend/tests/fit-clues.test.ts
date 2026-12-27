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
    scrollWidth: { configurable: true, get: () => 0 },
    scrollHeight: {
      configurable: true,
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
    expect(parseFloat(long.style.fontSize)).toBe(10);
    expect(parseFloat(short.style.fontSize)).toBe(20.25);
    expect(parseFloat(tiny.style.fontSize)).toBe(24);
  });

  it('measures nothing for a clue it already fitted to the same cell', () => {
    fitClues([clue(4, [], 'Petit bois')]);
    const log: string[] = [];
    const again = clue(4, log, 'Petit bois');
    fitClues([again]);
    expect(parseFloat(again.style.fontSize)).toBe(10);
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

  it('uses few distinct sizes across a grid, since each new one is slow to draw', () => {
    const clues = Array.from({ length: 200 }, (_, i) => clue(1.7 + i / 40));
    fitClues(clues);
    expect(clues.every((span) => (parseFloat(span.style.fontSize) * 4) % 1 === 0)).toBe(true);
  });

  describe('two clues in one cell', () => {
    // 100px of cell, shared by the halves as the CSS does; no padding.
    function splitCell(topRatio: number, bottomRatio: number, log: string[] = []) {
      const cell = document.createElement('div');
      cell.dataset.defcell = 'split';
      const share = () => parseFloat(cell.style.getPropertyValue('--top-share') || '0.5');
      const half = (ratio: number, height: () => number) => {
        const box = document.createElement('div');
        const span = document.createElement('span');
        span.textContent = `half ${(serial += 1)}`;
        box.append(span);
        cell.append(box);
        Object.defineProperties(box, { clientWidth: { value: 60 }, clientHeight: { get: height } });
        Object.defineProperties(span, {
          scrollWidth: { configurable: true, get: () => 0 },
          scrollHeight: {
            get: () => {
              log.push('layout');
              return parseFloat(span.style.fontSize) * ratio;
            },
          },
        });
        return { span, size: () => parseFloat(span.style.fontSize), overflows: () => span.scrollHeight > height() + 0.5 };
      };
      const top = half(topRatio, () => 100 * share());
      const bottom = half(bottomRatio, () => 100 * (1 - share()));
      document.body.append(cell);
      return { share, top, bottom };
    }

    it('gives the longer clue more than half of the cell', () => {
      const { share, top, bottom } = splitCell(5, 2);
      fitClues([top.span, bottom.span]);
      expect(share()).toBeGreaterThan(0.5);
      expect(top.size()).toBeGreaterThan(10);
      expect(top.overflows() || bottom.overflows()).toBe(false);
    });

    it('leaves the divider in the middle when both clues are about as long', () => {
      const { share, top, bottom } = splitCell(4, 3.6);
      fitClues([top.span, bottom.span]);
      expect(share()).toBe(0.5);
    });

    it('leaves the divider in the middle when the smaller clue is on one line', () => {
      const { share, top, bottom } = splitCell(1.04, 0.5);
      [top, bottom].forEach(({ span }, i) => {
        const widest = i === 0 ? 12 : 24;
        Object.defineProperty(span, 'scrollWidth', { get: () => (parseFloat(span.style.fontSize) > widest ? 61 : 0) });
      });
      fitClues([top.span, bottom.span]);
      expect([share(), top.size()]).toEqual([0.5, 12]);
    });

    it('keeps enough room for the arrow of the shorter clue', () => {
      const { share, top, bottom } = splitCell(0.5, 12);
      fitClues([top.span, bottom.span]);
      expect(share()).toBeCloseTo(0.35);
    });

    it('comes to the same split again without measuring text', () => {
      const log: string[] = [];
      const { share, top, bottom } = splitCell(5, 2, log);
      fitClues([top.span, bottom.span]);
      const before = [share(), top.size(), bottom.size()];
      log.length = 0;
      fitClues([top.span]);
      expect([share(), top.size(), bottom.size()]).toEqual(before);
      expect(log).toEqual([]);
    });
  });

  it('fits a mounted clue before the next paint and leaves an unmounted one alone', async () => {
    const kept = clue(2);
    const dropped = clue(2);
    keepClueFitted(kept);
    keepClueFitted(dropped)();
    await Promise.resolve();
    expect(parseFloat(kept.style.fontSize)).toBe(20.25);
    expect(dropped.style.fontSize).toBe('');
  });
});

describe('line breaks', () => {
  const realRects = Range.prototype.getClientRects;
  afterEach(() => {
    Range.prototype.getClientRects = realRects;
    document.body.replaceChildren();
  });

  // Greedy wrapping of 0.5em letters in a 60px wide cell, as `fitClues` sees it through ranges.
  function wrapped(text: string): HTMLSpanElement {
    const span = clue(0, [], text);
    const lineOf = (offset: number): number => {
      const perLine = Math.floor(60 / (parseFloat(span.style.fontSize) * 0.5));
      let line = 0;
      let used = 0;
      for (const { 0: word, index } of text.matchAll(/\S+/g)) {
        if (used > 0 && used + 1 + word.length > perLine) {
          line += 1;
          used = 0;
        }
        used += (used > 0 ? 1 : 0) + word.length;
        if (offset < index + word.length) return line + (offset - index >= perLine ? 1 : 0);
      }
      return line;
    };
    Object.defineProperty(span, 'scrollHeight', {
      configurable: true,
      get: () => (lineOf(text.length - 1) + 1) * parseFloat(span.style.fontSize) * 0.5,
    });
    Range.prototype.getClientRects = function rects(this: Range) {
      return [{ top: lineOf(this.startOffset) }, { top: lineOf(this.endOffset - 1) }] as unknown as DOMRectList;
    };
    return span;
  }

  it('makes a clue a little smaller to keep « à » next to another word', () => {
    const span = wrapped('Donné à Jacob');
    fitClues([span]);
    // 7 letters a line hold « à Jacob », 6 would leave « à » alone.
    expect(parseFloat(span.style.fontSize)).toBe(17);
  });

  it('makes a clue a little smaller rather than cut a word', () => {
    const span = wrapped('Banc blanc rond puanteur');
    fitClues([span]);
    expect(parseFloat(span.style.fontSize)).toBe(15);
  });

  it('keeps the size when tidier lines would cost too much of it', () => {
    const span = wrapped('Extraordinairement');
    fitClues([span]);
    expect(parseFloat(span.style.fontSize)).toBe(24);
  });
});

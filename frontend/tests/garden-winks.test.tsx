import { act, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LivingGarden } from '@/ui/paper-look/LivingGarden';
import { forgetAnimations, recordAnimations } from './fixtures/animations';

const MIDDLE = [300, 150] as const;

afterEach(() => {
  vi.useRealTimers();
  forgetAnimations();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, 'elementsFromPoint');
});

/** jsdom lays nothing out: the spot is a box of 200 × 100 px at (200, 100), and `over` lies on the whole of it. */
function show(spot: 'house' | 'stream', { over = <p data-over>Mardi</p>, reduced = false }: { over?: ReactNode; reduced?: boolean } = {}) {
  const played = recordAnimations({ reduced });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return ((this as SVGElement).dataset.spot === spot ? { left: 200, top: 100, width: 200, height: 100 } : { left: -9, top: -9, width: 0, height: 0 }) as DOMRect;
  });
  const { container } = render(<><LivingGarden view="phone" />{over}</>);
  const target = container.querySelector('[data-over]')!;
  const under = vi.fn<(x: number) => Element[]>(() => [target, container]);
  Object.assign(document, { elementsFromPoint: under });
  const press = ([clientX, clientY]: readonly [number, number] = MIDDLE) => {
    for (const type of ['pointerdown', 'pointerup']) act(() => { target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX, clientY })); });
  };
  const moving = () => [...container.querySelectorAll<SVGElement>('[data-move]')].map(({ dataset }) => dataset.move);
  return { container, played, press, moving, under, target };
}

describe('a touch on the garden', () => {
  it.each([
    { what: 'the family comes out of the house', spot: 'house', parts: ['glow', 'left', 'right', 'parent', 'elder', 'younger'] },
    { what: 'the bird drifts by on the stream', spot: 'stream', parts: ['boat', 'rock'] },
  ] as const)('$what, once at a time, and leaves nothing behind', async ({ spot, parts }) => {
    const { container, played, press, moving } = show(spot);
    const before = container.innerHTML;
    press();
    expect(moving()).toEqual(parts);
    press();
    expect(played).toHaveLength(parts.length);
    await act(async () => played.forEach(({ finish }) => finish()));
    expect(container.innerHTML).toBe(before);
  });

  it.each(['house', 'stream'] as const)('shows a still picture of the %s with less motion, then puts it away', (spot) => {
    vi.useFakeTimers();
    const { container, played, press, moving } = show(spot, { reduced: true });
    const before = container.innerHTML;
    press();
    expect(moving()).not.toEqual([]);
    expect(played).toEqual([]);
    act(() => { vi.runAllTimers(); });
    expect(container.innerHTML).toBe(before);
  });

  it.each([
    { where: 'beside it', over: undefined, at: [199, 150] },
    { where: 'on a button over it', over: <button type="button"><span data-over>Jouer</span></button>, at: MIDDLE },
    { where: 'on a card over it', over: <p data-over style={{ backgroundColor: 'white' }}>Lundi</p>, at: MIDDLE },
    { where: 'on the bird', over: <span data-bird data-over />, at: MIDDLE },
  ] as const)('is not answered $where', ({ over, at }) => {
    const { press, moving } = show('house', { over });
    press(at);
    expect(moving()).toEqual([]);
  });

  it('is not answered right beside a button', () => {
    const { container, press, moving, under, target } = show('house');
    const button = document.createElement('button');
    container.append(button);
    under.mockImplementation((x) => (x < MIDDLE[0] ? [button, container] : [target, container]));
    press();
    expect(moving()).toEqual([]);
  });
});

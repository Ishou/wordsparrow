import { act, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SkyBody } from '@/ui/home/SkyBody';
import { forgetAnimations, recordAnimations } from './fixtures/animations';

const MIDDLE = [265, 165] as const;

afterEach(() => {
  delete document.documentElement.dataset.ambiance;
  forgetAnimations();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, 'elementsFromPoint');
});

/** jsdom lays nothing out: the body is a square of 130 px, and `over` lies on the whole of it. */
function show(over: ReactNode = <p data-over>Mardi</p>, reduced = false) {
  document.documentElement.dataset.ambiance = 'nuit';
  const played = recordAnimations({ reduced });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 200, top: 100, width: 130 } as DOMRect);
  const { container, unmount } = render(<><SkyBody className="" />{over}</>);
  const target = container.querySelector('[data-over]')!;
  Object.assign(document, { elementsFromPoint: () => [target, container] });
  const send = (type: string, [clientX, clientY]: readonly [number, number]) => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY });
    act(() => { (target.isConnected ? target : document).dispatchEvent(event); });
    return event.defaultPrevented;
  };
  const press = (from: readonly [number, number], to = from) => [send('pointerdown', from), send('pointerup', to)];
  return { container, played, press, unmount };
}

describe('a touch on the sun or the moon', () => {
  it('is answered once at a time, and leaves nothing behind', async () => {
    const { container, played, press } = show();
    const before = container.innerHTML;
    expect(press(MIDDLE)).toEqual([false, false]);
    const parts = container.querySelectorAll('[data-wink]').length;
    expect(played).toHaveLength(parts);
    expect(container.innerHTML).not.toBe(before);
    press(MIDDLE);
    expect(played).toHaveLength(parts);
    await act(async () => played.forEach(({ finish }) => finish()));
    expect(container.innerHTML).toBe(before);
    press(MIDDLE);
    expect(played).toHaveLength(2 * parts);
  });

  it.each([
    { where: 'beside the drawing', over: undefined, at: [200, 100] },
    { where: 'on a button over it', over: <button type="button"><span data-over>Jouer</span></button>, at: MIDDLE },
    { where: 'on a card over it', over: <p data-over style={{ backgroundColor: 'white' }}>Lundi</p>, at: MIDDLE },
  ] as const)('is not answered $where', ({ over, at }) => {
    const { played, press } = show(over);
    press(at);
    expect(played).toEqual([]);
  });

  it('is not answered when the finger moves on, whichever end is on it', () => {
    const { played, press } = show();
    press(MIDDLE, [MIDDLE[0] + 20, MIDDLE[1]]);
    press([20, 20], MIDDLE);
    expect(played).toEqual([]);
  });

  it('is not answered while a dialog leaves the page out of reach', () => {
    const { played, press } = show();
    Object.assign(document, { elementsFromPoint: () => [document.documentElement] });
    press(MIDDLE);
    expect(played).toEqual([]);
  });

  it('is not answered with less motion', () => {
    const { played, press } = show(undefined, true);
    press(MIDDLE);
    expect(played).toEqual([]);
  });

  it('is not answered once the page is left', () => {
    const { played, press, unmount } = show();
    unmount();
    press(MIDDLE);
    expect(played).toEqual([]);
  });
});

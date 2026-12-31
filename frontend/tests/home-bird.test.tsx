import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HomeBird } from '@/ui/home/HomeBird';

const root = document.documentElement;

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  delete root.dataset.theme;
  delete root.dataset.motion;
});

function touchable() {
  const { container, unmount } = render(<HomeBird />);
  const bird = container.querySelector('[data-bird]')!;
  return {
    touch: () => fireEvent.pointerUp(bird),
    wait: (ms: number) => act(() => void vi.advanceTimersByTime(ms)),
    pose: () => bird.querySelector('[data-pose]')!.getAttribute('data-pose'),
    hops: () => bird.firstElementChild!.hasAttribute('class'),
    // The name React listens to where the browser, here jsdom, has no style `animation`.
    land: () => fireEvent(bird, new Event('webkitAnimationEnd', { bubbles: true })),
    unmount,
  };
}

it('hops by day, and does not wake the bird of the night', () => {
  root.dataset.theme = 'light';
  const bird = touchable();
  bird.touch();
  expect(bird.hops()).toBe(true);
  expect(bird.pose()).toBe('sleeping');
  bird.land();
  expect(bird.hops()).toBe(false);
});

it('opens one eye at night, looks aside and falls asleep again, without a hop', () => {
  root.dataset.theme = 'dark';
  const bird = touchable();
  expect(bird.pose()).toBe('sleeping');
  bird.touch();
  expect([bird.pose(), bird.hops()]).toEqual(['peeking', false]);
  bird.wait(700);
  expect(bird.pose()).toBe('glancing');
  bird.touch();
  bird.wait(700);
  expect(bird.pose()).toBe('sleeping');
  bird.touch();
  expect(bird.pose()).toBe('peeking');
  bird.unmount();
  expect(vi.getTimerCount()).toBe(0);
});

it('keeps the open eye still where motion is reduced', () => {
  root.dataset.theme = 'dark';
  root.dataset.motion = 'reduced';
  const bird = touchable();
  bird.touch();
  bird.wait(700);
  expect(bird.pose()).toBe('peeking');
  bird.wait(700);
  expect(bird.pose()).toBe('sleeping');
});

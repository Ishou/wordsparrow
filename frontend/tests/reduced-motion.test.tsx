import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { localStorageReducedMotion as preference } from '@/infrastructure/session/localStorageReducedMotion';
import { reducedMotion } from '@/ui/lib/motion';
import { MotionRow } from '@/ui/player/MotionRow';
import { expectAxeClean } from '@/test/a11y';

const KEY = 'wordsparrow.reducedMotion';
const root = document.documentElement;
const html = readFileSync(resolve(__dirname, '../index.html'), 'utf8');
const prePaint = [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('script:not([src])')].map((node) => node.textContent).find((text) => text.includes(KEY)) ?? '';

/** A device whose own setting the test can change. */
function device(wantsLess: boolean) {
  const listeners = new Set<() => void>();
  const media = { matches: wantsLess, addEventListener: (_: string, f: () => void) => listeners.add(f), removeEventListener: (_: string, f: () => void) => listeners.delete(f) };
  vi.stubGlobal('matchMedia', () => media);
  return (next: boolean) => act(() => {
    media.matches = next;
    listeners.forEach((listener) => listener());
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  delete root.dataset.motion;
});

describe('less motion', () => {
  it.each([
    [false, undefined, false], [true, undefined, true],
    [false, true, true], [true, true, true],
    [false, false, false], [true, false, false],
  ])('device: %s, choice of the player: %s → %s, on this visit and the next', (byDevice, chosen, less) => {
    device(byDevice);
    if (chosen !== undefined) preference.set(chosen);
    expect(reducedMotion()).toBe(less);
    delete root.dataset.motion;
    window.eval(prePaint);
    expect(reducedMotion()).toBe(less);
  });

  it('applies even where it cannot be kept', () => {
    device(false);
    const refuse = () => { throw new Error('localStorage disabled'); };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse);
    expect(() => window.eval(prePaint)).not.toThrow();
    expect(root.dataset.motion).toBeUndefined();
    preference.set(true);
    expect(reducedMotion()).toBe(true);
  });

  it('is asked in one place only, so that the choice of the player counts everywhere', () => {
    const src = resolve(__dirname, '../src');
    const asking = readdirSync(src, { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.(tsx?|css)$/.test(file) && readFileSync(resolve(src, file), 'utf8').includes('(prefers-reduced-motion'));
    expect(asking).toEqual(['ui/lib/motion.ts']);
  });
});

describe('MotionRow', () => {
  const shown = () => screen.getByRole<HTMLInputElement>('switch', { name: 'Réduire les animations' }).checked;
  const press = () => fireEvent.click(screen.getByRole('switch'));

  it('follows the device, live, until the player chooses', async () => {
    const change = device(true);
    const { container } = render(<MotionRow store={preference} />);
    expect(shown()).toBe(true);
    change(false);
    expect(shown()).toBe(false);
    expect(localStorage.getItem(KEY)).toBeNull();
    await expectAxeClean(container);
  });

  it.each([true, false])('keeps the choice of the player in both directions, whatever the device then asks (first: %s)', async (byDevice) => {
    const change = device(byDevice);
    render(<MotionRow store={preference} />);
    press();
    await waitFor(() => expect(shown()).toBe(!byDevice));
    expect(reducedMotion()).toBe(!byDevice);
    change(!byDevice);
    change(byDevice);
    expect(shown()).toBe(!byDevice);
    press();
    await waitFor(() => expect(shown()).toBe(byDevice));
    expect([root.dataset.motion, localStorage.getItem(KEY)]).toEqual(byDevice ? ['reduced', 'on'] : ['full', 'off']);
  });
});

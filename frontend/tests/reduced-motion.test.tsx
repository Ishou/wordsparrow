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
  it.each([[false, false, false], [false, true, true], [true, false, true], [true, true, true]])('device: %s, player: %s → %s', (byDevice, byPlayer, less) => {
    device(byDevice);
    preference.set(byPlayer);
    expect(reducedMotion()).toBe(less);
    expect(preference.load()).toBe(byPlayer);
  });

  it('is there before the app starts, on the next visit', () => {
    device(false);
    window.eval(prePaint);
    expect(reducedMotion()).toBe(false);
    preference.set(true);
    delete root.dataset.motion;
    window.eval(prePaint);
    expect(reducedMotion()).toBe(true);
  });

  it('applies even where it cannot be kept', () => {
    device(false);
    const refuse = () => { throw new Error('localStorage disabled'); };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse);
    expect(() => window.eval(prePaint)).not.toThrow();
    expect(preference.load()).toBe(false);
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
  const toggle = () => screen.getByRole<HTMLInputElement>('switch', { name: 'Réduire les animations' });

  it('applies the choice at once, and keeps it', async () => {
    device(false);
    render(<MotionRow store={preference} />);
    expect([toggle().checked, toggle().disabled]).toEqual([false, false]);
    fireEvent.click(toggle());
    await waitFor(() => expect(root.dataset.motion).toBe('reduced'));
    expect([toggle().checked, localStorage.getItem(KEY)]).toEqual([true, 'on']);
    fireEvent.click(toggle());
    await waitFor(() => expect(root.dataset.motion).toBeUndefined());
  });

  it('shows what the device already asks for, and gives the hand back when it no longer does', async () => {
    const change = device(true);
    const { container } = render(<MotionRow store={preference} />);
    expect([toggle().checked, toggle().disabled]).toEqual([true, true]);
    expect(screen.getByText('Ton appareil le demande déjà')).toBeTruthy();
    await expectAxeClean(container);
    change(false);
    expect([toggle().checked, toggle().disabled]).toEqual([false, false]);
    expect(screen.queryByText('Ton appareil le demande déjà')).toBeNull();
  });
});

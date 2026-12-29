import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localStorageHome } from '@/infrastructure/session/localStorageHome';
import { joinArrival, useArrivalEnd, useBloom } from '@/ui/home/homeMoments';

const html = readFileSync(resolve(__dirname, '../index.html'), 'utf8');
const scripts = [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('script:not([src])')];
const script = scripts.find((node) => node.textContent.includes('wordsparrow.arrival'))?.textContent ?? '';
const root = document.documentElement;

/** Loads a page of the site; true when it comes in with its flourish. */
function load(path = '/', wantsLess = false): boolean {
  delete root.dataset.arrival;
  window.history.replaceState(null, '', path);
  vi.stubGlobal('matchMedia', () => ({ matches: wantsLess }));
  window.eval(script);
  return 'arrival' in root.dataset;
}

beforeEach(() => { vi.useFakeTimers({ now: new Date('2026-05-11T10:00:00') }); });
afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
  delete root.dataset.arrival;
  document.body.replaceChildren();
});

describe('the flourish of the home', () => {
  it('plays once a day', () => {
    expect(load()).toBe(true);
    expect(load()).toBe(false);
    vi.setSystemTime(new Date('2026-05-12T00:01:00'));
    expect(load()).toBe(true);
  });

  it('belongs to the home, and leaves it its turn', () => {
    expect(load('/grilles')).toBe(false);
    expect(load()).toBe(true);
  });

  it('is not for a player who wants less motion', () => {
    expect(load('/', true)).toBe(false);
  });

  it('is not for a player who chose less motion here', () => {
    root.dataset.motion = 'reduced';
    expect(load()).toBe(false);
    root.dataset.motion = 'full';
    expect(load('/', true)).toBe(true);
    delete root.dataset.motion;
  });

  it('never plays where it could not be remembered', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => { throw new Error('blocked'); });
    expect(load()).toBe(false);
  });

  it('goes on from where the prerendered page is, and ends with it', async () => {
    document.body.innerHTML = '<svg data-bird></svg>';
    Object.assign(document, { getAnimations: () => [{ animationName: 'wsBirdIn', currentTime: 250, finished: Promise.resolve() }] });
    load();
    joinArrival();
    expect(root.style.getPropertyValue('--arrived-for')).toBe('250ms');
    renderHook(() => useArrivalEnd());
    await vi.advanceTimersByTimeAsync(100);
    expect('arrival' in root.dataset).toBe(false);
    Reflect.deleteProperty(document, 'getAnimations');
  });

  it('does not start again when the prerendered one is over', () => {
    document.body.innerHTML = '<svg data-bird></svg>';
    load();
    joinArrival();
    expect(parseInt(root.style.getPropertyValue('--arrived-for'), 10)).toBeGreaterThan(1_200);
  });
});

describe('the flower of today', () => {
  const TODAY = '2026-05-11';
  const home = (today?: boolean) => renderHook((now?: boolean) => useBloom(now, TODAY, localStorageHome), { initialProps: today });

  it('opens on the first home after the grid is finished, and never again that day', () => {
    home(false).unmount();
    const first = home(true);
    expect(first.result.current).toBe(true);
    first.unmount();
    expect(home(true).result.current).toBe(false);
  });

  it('waits for the grid of the day to be known', () => {
    const { result, rerender } = home();
    expect(result.current).toBe(false);
    act(() => rerender(true));
    expect(result.current).toBe(true);
  });

  it('stays still when the grid gets finished elsewhere while the home is open', () => {
    const { result, rerender } = home(false);
    rerender(true);
    expect(result.current).toBe(false);
  });

  it('leaves the stage to the flourish', () => {
    root.dataset.arrival = '';
    expect(home(true).result.current).toBe(false);
  });
});

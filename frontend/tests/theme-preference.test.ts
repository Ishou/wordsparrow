import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyThemePreference,
  loadThemePreference,
  refreshThemeOnReturn,
  saveThemePreference,
} from '@/infrastructure/session/localStorageTheme';

const KEY = 'wordsparrow.theme';
const FORMER_KEY = 'bliss.theme';
const root = document.documentElement;
const themeColor = () => document.querySelector('meta[name="theme-color"]')?.getAttribute('content');
const shown = () => ({ ambience: root.dataset.ambiance, theme: root.dataset.theme, bar: themeColor() });

function setHour(hour: number): void {
  vi.setSystemTime(new Date(2026, 5, 15, hour, 30));
}

function installThrowingStorage(): void {
  const blocked = () => {
    throw new Error('localStorage disabled');
  };
  vi.spyOn(window.localStorage, 'getItem').mockImplementation(blocked);
  vi.spyOn(window.localStorage, 'setItem').mockImplementation(blocked);
}

describe('localStorageTheme', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    window.localStorage.clear();
    document.head.insertAdjacentHTML('beforeend', '<meta name="theme-color" content="" />');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
    document.querySelector('meta[name="theme-color"]')?.remove();
    delete root.dataset.theme;
    delete root.dataset.ambiance;
  });

  it.each([
    [null, 'heure'],
    ['auto', 'heure'],
    ['toString', 'heure'],
    ['sombre', 'nuit'],
    ['clair', 'apresMidi'],
    ['heure', 'heure'],
    ['matin', 'matin'],
    ['soir', 'soir'],
    ['nuit', 'nuit'],
  ])('reads a stored %s as %s', (stored, expected) => {
    if (stored !== null) window.localStorage.setItem(KEY, stored);
    expect(loadThemePreference()).toBe(expected);
  });

  it('survives blocked storage', () => {
    installThrowingStorage();
    expect(loadThemePreference()).toBe('heure');
    expect(() => saveThemePreference('nuit')).not.toThrow();
  });

  it('keeps a choice saved under the former key until a new one is made', () => {
    window.localStorage.setItem(FORMER_KEY, 'sombre');
    expect(loadThemePreference()).toBe('nuit');
    saveThemePreference('soir');
    expect(window.localStorage.getItem(KEY)).toBe('soir');
    expect(loadThemePreference()).toBe('soir');
  });

  it.each([
    [8, 'matin', 'light', '#FBE3C4'],
    [14, 'apresMidi', 'light', '#8CC1E8'],
    [20, 'soir', 'light', '#E79C6E'],
    [23, 'nuit', 'dark', '#1F3550'],
  ])('follows the device hour at %i:30', (hour, ambience, theme, bar) => {
    setHour(hour);
    applyThemePreference('heure');
    expect(shown()).toEqual({ ambience, theme, bar });
  });

  it('keeps a fixed ambience whatever the hour', () => {
    setHour(14);
    applyThemePreference('nuit');
    expect(shown()).toEqual({ ambience: 'nuit', theme: 'dark', bar: '#1F3550' });
  });

  it('gives the same result before first paint as at run time', () => {
    const html = readFileSync(resolve(__dirname, '../index.html'), 'utf8');
    const page = new DOMParser().parseFromString(html, 'text/html');
    const script = page.querySelector('script:not([src])')?.textContent ?? '';
    expect(script).not.toBe('');
    expect(html.indexOf('name="theme-color"')).toBeLessThan(html.indexOf('<script>'));
    const values = ['', 'auto', 'toString', 'clair', 'sombre', 'heure', 'matin', 'apresMidi', 'soir', 'nuit'];
    const cases = [
      ...values.map((stored) => ({ stored, former: '' })),
      { stored: null, former: 'sombre' },
      { stored: null, former: 'clair' },
      { stored: 'soir', former: 'sombre' },
    ];
    for (const { stored, former } of cases) {
      window.localStorage.clear();
      window.localStorage.setItem(FORMER_KEY, former);
      if (stored !== null) window.localStorage.setItem(KEY, stored);
      for (let hour = 0; hour < 24; hour += 1) {
        setHour(hour);
        applyThemePreference(loadThemePreference());
        const expected = shown();
        delete root.dataset.theme;
        delete root.dataset.ambiance;
        window.eval(script);
        expect(shown(), `${stored ?? former} at ${hour}`).toEqual(expected);
      }
    }
  });

  it('catches up on return to the tab, but never over an open grid', () => {
    refreshThemeOnReturn();
    const comeBackAt = (hour: number, path: string) => {
      window.history.replaceState(null, '', path);
      setHour(hour);
      document.dispatchEvent(new Event('visibilitychange'));
      return root.dataset.ambiance;
    };
    expect(comeBackAt(20, '/grilles')).toBe('soir');
    expect(comeBackAt(23, '/play')).toBe('soir');
    expect(comeBackAt(23, '/lobby/abc')).toBe('soir');
    expect(comeBackAt(23, '/')).toBe('nuit');
  });
});

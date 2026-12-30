import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DisplaySetting } from '@/application/session/DisplayStore';
import { localStorageDisplay as store } from '@/infrastructure/session/localStorageDisplay';
import { GameMenu } from '@/ui/play/GameMenu';
import { DisplayRow } from '@/ui/player/DisplayRow';
import { KeysTiles } from '@/ui/player/KeysTiles';
import { expectAxeClean } from '@/test/a11y';

const root = document.documentElement;
const html = readFileSync(resolve(__dirname, '../index.html'), 'utf8');
const prePaint = [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('script:not([src])')].map((node) => node.textContent).find((text) => text.includes('wordsparrow.strongContrast')) ?? '';

const SETTINGS: ReadonlyArray<{ readonly setting: Exclude<DisplaySetting, 'thumbKeys'>; readonly name: string; readonly key: string; readonly attribute: string; readonly on: string; readonly off: string }> = [
  { setting: 'strongContrast', name: 'Contraste renforcé', key: 'wordsparrow.strongContrast', attribute: 'contrast', on: 'strong', off: 'normal' },
  { setting: 'largeText', name: 'Grands caractères', key: 'wordsparrow.largeText', attribute: 'text', on: 'large', off: 'normal' },
];

/** A device that asks for more contrast or not, and can change its mind. */
function device(contrast: boolean) {
  const listeners = new Set<() => void>();
  const media = { matches: contrast, addEventListener: (_: string, f: () => void) => listeners.add(f), removeEventListener: (_: string, f: () => void) => listeners.delete(f) };
  vi.stubGlobal('matchMedia', () => media);
  return (next: boolean) => act(() => {
    media.matches = next;
    listeners.forEach((listener) => listener());
  });
}

const shown = () => screen.getByRole<HTMLInputElement>('switch').checked;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  for (const { attribute } of SETTINGS) delete root.dataset[attribute];
  delete root.dataset.keys;
});

describe.each(SETTINGS)('$name', ({ setting, name, key, attribute, on, off }) => {
  it.each([true, false])('is kept, and set again before the first paint of the next visit (%s)', (chosen) => {
    store.set(setting, chosen);
    expect([root.dataset[attribute], localStorage.getItem(key)]).toEqual(chosen ? [on, 'on'] : [off, 'off']);
    delete root.dataset[attribute];
    window.eval(prePaint);
    expect(root.dataset[attribute]).toBe(chosen ? on : off);
  });

  it('leaves the page as it is until the player chooses, whatever is stored by mistake', () => {
    window.eval(prePaint);
    expect(root.dataset[attribute]).toBeUndefined();
    localStorage.setItem(key, 'toString');
    window.eval(prePaint);
    expect(root.dataset[attribute]).toBeUndefined();
  });

  it('applies even where it cannot be kept', () => {
    const refuse = () => { throw new Error('localStorage disabled'); };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse);
    expect(() => window.eval(prePaint)).not.toThrow();
    store.set(setting, true);
    expect(root.dataset[attribute]).toBe(on);
  });

  it('is one line to press, in the settings and in the menu of a grid', async () => {
    const { container, unmount } = render(<DisplayRow store={store} setting={setting} />);
    expect(shown()).toBe(false);
    fireEvent.click(screen.getByRole('switch', { name }));
    await waitFor(() => expect(shown()).toBe(true));
    await expectAxeClean(container);
    unmount();
    render(<GameMenu displayStore={store} onCard />);
    fireEvent.click(screen.getByRole('button', { name: 'Options de la grille' }));
    const row = await screen.findByRole<HTMLInputElement>('switch', { name });
    expect(row.checked).toBe(true);
    fireEvent.click(row);
    await waitFor(() => expect(root.dataset[attribute]).toBe(off));
  });
});

it('the contrast follows the device, live, until the player chooses', async () => {
  const change = device(true);
  render(<DisplayRow store={store} setting="strongContrast" />);
  expect(shown()).toBe(true);
  change(false);
  expect(shown()).toBe(false);
  expect(localStorage.getItem('wordsparrow.strongContrast')).toBeNull();
  change(true);
  fireEvent.click(screen.getByRole('switch'));
  await waitFor(() => expect(shown()).toBe(false));
  change(false);
  change(true);
  expect(shown()).toBe(false);
});

describe('Clavier', () => {
  it('goes at the bottom until the player puts it under their thumbs, now and on the next visit', async () => {
    const { container } = render(<KeysTiles store={store} />);
    const [bottom, thumbs] = [screen.getByRole('radio', { name: 'En bas' }), screen.getByRole('radio', { name: 'Sous les pouces' })];
    expect(screen.getByRole('radiogroup', { name: 'Clavier' })).toContainElement(thumbs);
    expect(bottom).toBeChecked();
    fireEvent.click(thumbs);
    expect(thumbs).toBeChecked();
    expect([root.dataset.keys, localStorage.getItem('wordsparrow.thumbKeys')]).toEqual(['thumbs', 'on']);
    delete root.dataset.keys;
    window.eval(prePaint);
    expect(root.dataset.keys).toBe('thumbs');
    fireEvent.click(bottom);
    expect(root.dataset.keys).toBe('bottom');
    await expectAxeClean(container);
  });

  it.each([[true, 1], [false, 0]])('stands in the menu of a grid on a tablet alone (%s)', async (tablet, count) => {
    device(tablet);
    render(<GameMenu displayStore={store} onCard />);
    fireEvent.click(screen.getByRole('button', { name: 'Options de la grille' }));
    await screen.findByRole('switch', { name: 'Grands caractères' });
    expect(screen.queryAllByRole('radiogroup', { name: 'Clavier' })).toHaveLength(count);
  });
});

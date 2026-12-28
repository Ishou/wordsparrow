import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { takeEarlyPress } from '@/infrastructure/earlyPress';

const html = readFileSync(resolve(__dirname, '../index.html'), 'utf8');
const scripts = [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('script:not([src])')];
const script = scripts.find((node) => node.textContent.includes('data-early'))!.textContent;

const PAGE = '<a id="skip" href="#main-content">Aller</a><main id="main-content" tabindex="-1"><p>Texte</p><button data-early="new-game">Nouvelle partie</button><button data-early="account">Compte</button></main>';
const root = document.createElement('div');
const live = vi.fn();
const press = (name: string) => root.querySelector<HTMLElement>(`[data-early="${name}"]`)!.click();
const isBusy = (name: string) => root.querySelector(`[data-early="${name}"]`)!.getAttribute('aria-busy') === 'true';

/** What React does to the prerendered page: other nodes, with handlers. */
function start(page = PAGE) {
  const replay = takeEarlyPress(root);
  root.innerHTML = page;
  root.querySelectorAll<HTMLElement>('[data-early]').forEach((control) => control.addEventListener('click', () => live(control.dataset.early)));
  return replay;
}

describe('a press before the app has started', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    live.mockClear();
    window.history.replaceState(null, '', '/grilles/multijoueur');
    document.body.replaceChildren(root);
    root.innerHTML = PAGE;
    window.eval(script);
  });
  afterEach(() => {
    takeEarlyPress(root)();
    vi.useRealTimers();
  });

  it('shows as taken, then reaches the same control once', () => {
    press('new-game');
    press('new-game');
    expect(isBusy('new-game')).toBe(true);
    const replay = start();
    expect(live).not.toHaveBeenCalled();
    replay();
    replay();
    expect(live.mock.calls).toEqual([['new-game']]);
    expect(document.activeElement).toBe(root.querySelector('[data-early="new-game"]'));
  });

  it('gives way to the next one', () => {
    press('new-game');
    press('account');
    expect(isBusy('new-game')).toBe(false);
    start()();
    expect(live.mock.calls).toEqual([['account']]);
  });

  it('is forgotten after a click anywhere else', () => {
    press('new-game');
    root.querySelector('p')!.click();
    expect(isBusy('new-game')).toBe(false);
    start()();
    expect(live).not.toHaveBeenCalled();
  });

  it('is forgotten once the player has pressed something in the app', () => {
    press('new-game');
    const replay = start();
    press('account');
    replay();
    expect(live.mock.calls).toEqual([['account']]);
  });

  it('is forgotten after ten seconds, and no longer shows as taken', () => {
    press('new-game');
    vi.advanceTimersByTime(10_000);
    expect(isBusy('new-game')).toBe(false);
    start()();
    expect(live).not.toHaveBeenCalled();
  });

  it('counts the wait for the session in those ten seconds', () => {
    press('new-game');
    vi.advanceTimersByTime(9_000);
    const replay = start();
    vi.advanceTimersByTime(2_000);
    replay();
    expect(live).not.toHaveBeenCalled();
  });

  it('is forgotten when the real page lacks the control, or is another page', () => {
    press('account');
    start('<button data-early="new-game">Nouvelle partie</button>')();
    expect(live).not.toHaveBeenCalled();

    root.innerHTML = PAGE;
    window.eval(script);
    press('new-game');
    const replay = start();
    window.history.replaceState(null, '', '/');
    replay();
    expect(live).not.toHaveBeenCalled();
  });

  it('leaves the presses in the started app alone', () => {
    start()();
    press('new-game');
    expect(isBusy('new-game')).toBe(false);
    expect(live).toHaveBeenCalledOnce();
  });

  it('gives the content its focus back after the skip link, unless the player has moved on', () => {
    root.querySelector<HTMLElement>('main')!.focus();
    start()();
    expect(document.activeElement).toBe(root.querySelector('main'));

    const replay = start();
    root.querySelector<HTMLElement>('#skip')!.focus();
    replay();
    expect(document.activeElement).toBe(root.querySelector('#skip'));
  });
});

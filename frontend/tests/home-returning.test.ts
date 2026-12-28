import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localStorageHome } from '@/infrastructure/session/localStorageHome';

const html = readFileSync(resolve(__dirname, '../index.html'), 'utf8');
const scripts = [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('script:not([src])')];
const script = scripts.find((node) => node.textContent.includes('returning'))?.textContent ?? '';
const held = () => 'returning' in document.documentElement.dataset;

function open(path: string, key?: string, value = '{}') {
  window.history.replaceState(null, '', path);
  if (key) window.localStorage.setItem(key, value);
  window.eval(script);
}

describe('entry script for a returning player', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
    delete document.documentElement.dataset.returning;
  });

  it.each(['bliss.solo.grid.s-1.g-1', 'bliss.solo.entries.s-1', 'bliss.solo.sync.s-1'])('holds the page back when the device has %s', (key) => {
    open('/', key);
    expect(held()).toBe(true);
  });

  it('holds the page back for a known account, not for a known guest', () => {
    window.localStorage.setItem('wordsparrow.signedInAs', '');
    open('/');
    expect(held()).toBe(false);
    window.localStorage.setItem('wordsparrow.signedInAs', 'Mésange');
    open('/');
    expect(held()).toBe(true);
  });

  it('holds the page back for a guest who played a shared game', () => {
    localStorageHome.remember({ playedTogether: true });
    open('/');
    expect(held()).toBe(true);
  });

  it.each(['{}', 'null', '{', '{"dailies":[]}'])('leaves the page alone when the kept home is %s', (kept) => {
    open('/', 'wordsparrow.home', kept);
    expect(held()).toBe(false);
  });

  it('leaves a newcomer and the other pages alone', () => {
    open('/', 'bliss.session.id');
    expect(held()).toBe(false);
    open('/grilles', 'bliss.solo.grid.s-1.g-1');
    expect(held()).toBe(false);
  });

  it('shows the page anyway when the app is slow to start', () => {
    open('/', 'bliss.solo.grid.s-1.g-1');
    vi.advanceTimersByTime(4000);
    expect(held()).toBe(false);
  });

  it('shows the page at once when the app fails to load, not when another script does', () => {
    const fail = (type: string) => document.head.appendChild(Object.assign(document.createElement('script'), { type })).dispatchEvent(new Event('error'));
    open('/', 'bliss.solo.grid.s-1.g-1');
    fail('text/javascript');
    expect(held()).toBe(true);
    fail('module');
    expect(held()).toBe(false);
  });

  it('shows the page when storage is blocked', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => { throw new Error('blocked'); });
    open('/');
    expect(held()).toBe(false);
  });
});

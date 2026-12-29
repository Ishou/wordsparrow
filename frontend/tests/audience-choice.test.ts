import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { audienceAllowed, browserRefusesAudience, loadAudience, saveAudience } from '@/infrastructure/analytics/localStorageAudience';

const browserSays = (value: string | null) => vi.stubGlobal('navigator', { doNotTrack: value });

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  saveAudience(true);
});

test('counts until the player objects, and keeps their choice', () => {
  expect(loadAudience()).toBe(true);
  saveAudience(false);
  expect(loadAudience()).toBe(false);
  expect(audienceAllowed()).toBe(false);
  expect(localStorage.getItem('wordsparrow.audience')).toBe('off');
});

test('stores nothing for a player who never objected', () => {
  saveAudience(true);
  expect(localStorage.getItem('wordsparrow.audience')).toBeNull();
});

test('still holds for the page when the browser refuses to store it', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('refused'); });
  saveAudience(false);
  expect(audienceAllowed()).toBe(false);
});

test.each([['1', true], ['yes', true], ['0', false], ['unspecified', false], [null, false]])('with Do Not Track at %s, refused is %s', (value, refused) => {
  browserSays(value);
  expect(browserRefusesAudience()).toBe(refused);
  expect(audienceAllowed()).toBe(!refused);
});

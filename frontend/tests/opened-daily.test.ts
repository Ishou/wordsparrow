import { afterEach, describe, expect, it } from 'vitest';
import type { Puzzle } from '@/domain';
import { addressOfThisPage, dayLeftOpen, keepOpenedDaily } from '@/ui/play/openedDaily';
import { createInMemorySoloEntriesStore } from './fixtures/inMemorySoloEntriesStore';

const opened = { date: '2026-06-10', id: 'grid', letters: 2 };
const store = (letters: number, locked = 0) => {
  const solo = createInMemorySoloEntriesStore();
  for (let column = 0; column < letters; column += 1) solo.save('grid', 0, column, 'A');
  for (let column = 0; column < locked; column += 1) solo.lockCell('grid', 0, column);
  return solo;
};

describe('dayLeftOpen', () => {
  it.each([
    ['a grid begun the day before', opened, store(1), '2026-06-11', '2026-06-10'],
    ['every letter written, not yet found right', opened, store(2, 1), '2026-06-11', '2026-06-10'],
    ['the same day', opened, store(1), '2026-06-10', undefined],
    ['a grid without a letter', opened, store(0), '2026-06-11', undefined],
    ['a finished grid', opened, store(2, 2), '2026-06-11', undefined],
    ['nothing kept', undefined, store(1), '2026-06-11', undefined],
  ])('%s', (_what, kept, solo, today, expected) => {
    expect(dayLeftOpen(kept, solo, today)).toBe(expected);
  });
});

describe('the day of the grid on the screen', () => {
  const daily = (id: string, gridNumber: number | null) => ({ id, gridNumber, cells: [{ kind: 'letter' }, { kind: 'definition' }] }) as unknown as Puzzle;
  const kept = () => (window.history.state as { openedDaily?: object } | null)?.openedDaily;
  const at = (path: string) => window.history.pushState({}, '', path);
  afterEach(() => at('/'));

  it.each([
    ['the server’s, whatever the clock of the device', 161, '2026-06-10'],
    ['the first one', 1, '2026-01-01'],
    ['the device’s, when the server gives none', null, '2030-01-01'],
  ])('is %s', (_whose, gridNumber, date) => {
    at('/play');
    keepOpenedDaily(daily('a', gridNumber), '2030-01-01');
    expect(kept()).toEqual({ date, id: 'a', letters: 1 });
  });

  it('stays the same past midnight, and changes with the grid', () => {
    at('/play');
    keepOpenedDaily(daily('a', null), '2026-06-10');
    keepOpenedDaily(daily('a', null), '2026-06-11');
    expect(kept()).toMatchObject({ date: '2026-06-10' });
    keepOpenedDaily(daily('b', null), '2026-06-11');
    expect(kept()).toMatchObject({ date: '2026-06-11', id: 'b' });
  });

  it.each([
    ['/play', '/play?date=2026-06-10'],
    ['/play?date=2026-06-01', '/play?date=2026-06-01'],
    ['/play?grille=x', '/play?grille=x'],
    ['/compte', '/compte'],
  ])('is part of the address to come back to: %s', (path, address) => {
    at(path);
    keepOpenedDaily(daily('a', 161), '2026-06-11');
    expect(addressOfThisPage()).toBe(address);
  });
});

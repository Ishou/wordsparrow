import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countDaysPlayed, trackGroupGridStarted, trackSoloGridFinished, trackSoloGridResumed, trackSoloGridStarted } from '@/application/analytics';
import { eraseDaysPlayed, localDay, localStorageDaysPlayed } from '@/infrastructure/analytics/localStorageAudience';

const KEY = 'wordsparrow.audience.days';
const grid = { width: 11, height: 9 };
const kept = () => JSON.parse(localStorage.getItem(KEY) ?? 'null') as unknown;

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  eraseDaysPlayed();
});

/** One load of the site on that day. */
function visit(day: string, allowed = () => true) {
  const trackEvent = vi.fn();
  const analytics = countDaysPlayed({ trackEvent }, { store: localStorageDaysPlayed, today: () => day, allowed });
  return { analytics, days: () => trackEvent.mock.calls.filter(([, action]) => action === 'day_played:v1').map(([, , name]) => name as string), all: trackEvent.mock.calls };
}

describe('countDaysPlayed', () => {
  it('sends the first start of a day, alone or together, and only that one', () => {
    const { analytics, days, all } = visit('2026-12-29');
    trackSoloGridStarted(analytics, grid);
    trackGroupGridStarted(analytics, grid, 'race');
    expect(days()).toEqual(['days=1']);
    expect(all.map(([, action]) => action)).toEqual(['grid_started:v1', 'day_played:v1', 'grid_started:v1']);

    const later = visit('2026-12-29');
    trackSoloGridStarted(later.analytics, grid);
    expect(later.days()).toEqual([]);
  });

  it('says nothing of a resume or a finish', () => {
    const { analytics, days } = visit('2026-12-29');
    trackSoloGridResumed(analytics, grid);
    trackSoloGridFinished(analytics, grid, 60);
    expect(days()).toEqual([]);
    expect(kept()).toBeNull();
  });

  it('counts the days out of the last fourteen, then says 4+', () => {
    const sent = ['2026-12-01', '2026-12-02', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'].map((day) => {
      const { analytics, days } = visit(day);
      trackSoloGridStarted(analytics, grid);
      return days()[0];
    });
    expect(sent).toEqual(['days=1', 'days=2', 'days=3', 'days=3', 'days=3', 'days=4+', 'days=4+']);
    expect(kept()).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']);
  });

  it('drops the days too old as soon as the site opens, even without a game', () => {
    localStorage.setItem(KEY, JSON.stringify(['2026-12-01', '2026-12-20']));
    visit('2026-12-29');
    expect(kept()).toEqual(['2026-12-20']);
    visit('2027-02-01');
    expect(kept()).toBeNull();
  });

  it.each(['not json', '{"a":1}', '["2026-99-99", 3, "VALUE"]', '["2030-01-01"]'])('starts over from a stored value it cannot read: %s', (stored) => {
    localStorage.setItem(KEY, stored);
    const { analytics, days } = visit('2026-12-29');
    trackSoloGridStarted(analytics, grid);
    expect(days()).toEqual(['days=1']);
    expect(kept()).toEqual(['2026-12-29']);
  });

  it('keeps nothing for a player who objects, and erases what was there', () => {
    localStorage.setItem(KEY, JSON.stringify(['2026-12-28']));
    const { analytics, days } = visit('2026-12-29', () => false);
    trackSoloGridStarted(analytics, grid);
    expect(days()).toEqual([]);
    expect(kept()).toBeNull();
  });

  it('still sends a day once when the browser refuses to store it', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('refused'); });
    const { analytics, days } = visit('2026-12-29');
    trackSoloGridStarted(analytics, grid);
    trackSoloGridStarted(analytics, grid);
    expect(days()).toEqual(['days=1']);
  });

  it('starts again from nothing when another tab has erased the days', () => {
    const { analytics } = visit('2026-12-28');
    trackSoloGridStarted(analytics, grid);
    localStorage.clear();
    const { analytics: next, days } = visit('2026-12-29');
    trackSoloGridStarted(next, grid);
    expect(days()).toEqual(['days=1']);
  });
});

it('localDay is the day on the clock of the player', () => {
  expect(localDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  expect(localDay(new Date(2026, 11, 29, 0, 1))).toBe('2026-12-29');
});

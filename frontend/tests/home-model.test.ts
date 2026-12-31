import { describe, expect, it } from 'vitest';
import type { CustomPuzzleSummary, DailySummary } from '@/application';
import { deriveDayInfos } from '@/ui/v2/dailyCalendarModel';
import {
  dayTitle,
  gridTitle,
  deriveAction,
  deriveCatchUp,
  deriveReceived,
  deriveStarted,
  deriveToday,
  deriveWeek,
  minutesUntilNextGrid,
  type StartedGrid,
} from '@/ui/home/homeModel';

const TODAY = '2026-09-26';
const daily = (date: string): DailySummary => ({ id: date, date, gridNumber: 1, difficulty: null, totalLetterCells: 10 });
const infosOf = (filled: Record<string, number>, { locked = {}, subscriber = false }: { locked?: Record<string, number>; subscriber?: boolean } = {}) =>
  deriveDayInfos(
    Object.keys(filled).map(daily),
    (id) => ({ filled: filled[id], locked: locked[id] ?? 0 }),
    TODAY,
    !subscriber,
  );
const custom = (id: string, createdAt: string): CustomPuzzleSummary => ({ id, width: 11, height: 13, confirmWords: true, totalLetterCells: 20, createdAt });
const never = () => null;

describe('dayTitle', () => {
  it('names the weekday and the day', () => {
    expect(dayTitle('2026-09-26')).toBe('Samedi 26');
    expect(dayTitle('2026-11-01')).toBe('Dimanche 1er');
  });

  it('gives a past grid its month, and none to the grid of the day', () => {
    expect(gridTitle('2026-11-05', '2026-11-06')).toBe('Jeudi 5 novembre');
    expect(gridTitle('2026-11-01', '2026-12-31')).toBe('Dimanche 1er novembre');
    expect(gridTitle('2026-11-05', '2026-11-05')).toBe('Jeudi 5');
  });
});

describe('deriveWeek', () => {
  it('lists the seven days ending today, across a month change, with their progress', () => {
    const infos = deriveDayInfos(['2026-10-02', '2026-10-01', '2026-09-30'].map(daily),
      (id) => ({ '2026-10-02': { filled: 0, locked: 0 }, '2026-10-01': { filled: 4, locked: 0 } })[id] ?? { filled: 10, locked: 10 }, '2026-10-02', true);
    const week = deriveWeek(infos, '2026-10-02');
    expect(week.map((d) => `${d.letter}${d.num}`)).toEqual(['S26', 'D27', 'L28', 'M29', 'M30', 'J1', 'V2']);
    expect(week.slice(3).map(({ status, pct, available, today }) => [status, pct, available, today])).toEqual([
      ['none', 0, false, false],
      ['solved', 100, true, false],
      ['started', 40, true, false],
      ['none', 0, true, true],
    ]);
    expect(week[6].label).toBe('Vendredi 2 octobre');
  });
});

describe('a grid with help', () => {
  it('is a bud once finished, and only started before', () => {
    const infos = deriveDayInfos(['2026-10-01', '2026-09-30'].map(daily), (id) => ({ filled: 10, locked: id === '2026-09-30' ? 10 : 4, helped: true }), '2026-10-02', true);
    expect(deriveWeek(infos, '2026-10-02').slice(4, 6).map(({ status }) => status)).toEqual(['helped', 'started']);
  });
});

describe('deriveToday', () => {
  it('tells untouched, started and solved apart', () => {
    expect(deriveToday(10, { locked: 0, filled: 0 }, 5)).toEqual({ status: 'none' });
    expect(deriveToday(10, { locked: 0, filled: 10 }, 5)).toEqual({ status: 'started', pct: 100, seconds: 5 });
    expect(deriveToday(10, { locked: 10, filled: 10 }, 754)).toEqual({ status: 'solved', seconds: 754 });
    expect(deriveToday(10, { locked: 10, filled: 10 }, 0)).toEqual({ status: 'solved', seconds: null });
  });
});

describe('deriveReceived', () => {
  it('lists the grids of others that have a letter and are not finished', () => {
    const received = ['begun', 'empty', 'done'].map((id) => ({ id, width: 11, height: 9, total: 40 }));
    const progress = { begun: { locked: 0, filled: 10 }, empty: { locked: 0, filled: 0 }, done: { locked: 40, filled: 40 } };
    expect(deriveReceived(received, (id) => progress[id as keyof typeof progress], () => 7)).toEqual([
      { kind: 'received', puzzleId: 'begun', title: '11 × 9', pct: 25, at: 7, playedAt: 7 },
    ]);
    expect(deriveReceived([{ ...received[0]!, paper: 12 }], () => ({ locked: 0, filled: 10 }), () => 7)).toMatchObject([{ kind: 'received', paper: 12 }]);
  });
});

describe('deriveStarted', () => {
  const infos = infosOf({ [TODAY]: 3, '2026-09-24': 5, '2026-09-20': 2, '2026-09-19': 10, '2026-09-18': 0 }, { locked: { '2026-09-19': 10 } });

  it('mixes daily and custom grids by date, today included, without the finished ones', () => {
    const customs = [
      { grid: custom('c1', '2026-09-22T10:00:00Z'), filled: 5, locked: 0 },
      { grid: custom('c2', '2026-09-23T10:00:00Z'), filled: 20, locked: 20 },
    ];
    expect(deriveStarted(infos.values(), customs, TODAY, never)).toEqual([
      { at: Date.parse(TODAY), kind: 'daily', date: TODAY, today: true, title: 'Samedi 26', pct: 30 },
      { at: Date.parse('2026-09-24'), kind: 'daily', date: '2026-09-24', title: 'Jeudi 24', pct: 50 },
      { at: Date.parse('2026-09-22T10:00:00Z'), kind: 'custom', puzzleId: 'c1', title: '11 × 13', pct: 25 },
      { at: Date.parse('2026-09-20'), kind: 'daily', date: '2026-09-20', title: 'Dimanche 20', pct: 20 },
    ]);
  });

  it('puts the last played grid first when its time is known', () => {
    const played = (id: string) => (id === '2026-09-20' ? Date.parse('2026-09-25T08:00:00Z') : null);
    expect(deriveStarted(infos.values(), [], TODAY, played).map((g) => g.title)).toEqual(['Samedi 26', 'Dimanche 20', 'Jeudi 24']);
  });
});

describe('deriveCatchUp', () => {
  const filled = { [TODAY]: 0, '2026-09-10': 0, '2026-09-25': 0, '2026-09-24': 1, '2026-09-19': 0, '2026-09-18': 0 };

  it('never offers a date kept for subscribers to a free player', () => {
    expect(deriveCatchUp(infosOf(filled).values(), TODAY)).toEqual([
      { date: '2026-09-25', title: 'Vendredi 25' },
      { date: '2026-09-19', title: 'Samedi 19' },
    ]);
  });

  it('offers the whole archive to a subscriber', () => {
    expect(deriveCatchUp(infosOf(filled, { subscriber: true }).values(), TODAY).map((g) => g.date)).toEqual(['2026-09-25', '2026-09-19', '2026-09-18', '2026-09-10']);
  });
});

describe('deriveAction', () => {
  const other: StartedGrid = { kind: 'custom', puzzleId: 'c1', title: '11 × 11', pct: 5 };

  it('keeps today first, then falls back on the first unfinished grid', () => {
    expect(deriveAction({ status: 'none' }, [other])).toEqual({ kind: 'play' });
    expect(deriveAction({ status: 'started', pct: 5, seconds: null }, [other])).toEqual({ kind: 'resume' });
    expect(deriveAction({ status: 'solved', seconds: 60 }, [other])).toEqual({ kind: 'finish-other', grid: other });
    expect(deriveAction({ status: 'unavailable' }, [other])).toEqual({ kind: 'finish-other', grid: other });
    expect(deriveAction({ status: 'solved', seconds: 60 }, [])).toEqual({ kind: 'none' });
    expect(deriveAction({ status: 'loading' }, [other])).toEqual({ kind: 'none' });
    expect(deriveAction({ status: 'error' }, [other])).toEqual({ kind: 'none' });
  });
});

describe('minutesUntilNextGrid', () => {
  it('counts down to midnight UTC', () => {
    expect(minutesUntilNextGrid(new Date('2026-09-26T15:47:30Z'))).toBe(493);
    expect(minutesUntilNextGrid(new Date('2026-09-26T00:00:00Z'))).toBe(1440);
    expect(minutesUntilNextGrid(new Date('2026-09-26T23:59:59Z'))).toBe(1);
  });
});

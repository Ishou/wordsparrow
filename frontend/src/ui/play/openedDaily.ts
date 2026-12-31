import type { Puzzle } from '@/domain';
import { isoUtcDate } from '@/ui/v2/dailyCalendarModel';
import { progressOf, type SoloEntriesStore } from '@/application/solo/SoloEntriesStore';

interface OpenedDaily {
  readonly date: string;
  readonly id: string;
  readonly letters: number;
}

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** The grid `/play` showed as the one of the day, kept by the browser with this entry when it loads the page again. */
    openedDaily?: OpenedDaily;
  }
}

// The server numbers its dailies from this day (`DailyPuzzleSelector`).
const FIRST_DAILY = Date.UTC(2026, 0, 1);
const DAY_MS = 86_400_000;

const stateOfEntry = () => window.history.state as { readonly openedDaily?: OpenedDaily } | null;

/** Kept once per grid: midnight must not change the day it stands for. The server's own day wins over a device whose clock is wrong. */
export function keepOpenedDaily({ id, cells, gridNumber }: Puzzle, deviceDay: string): void {
  const state = stateOfEntry();
  if (state?.openedDaily?.id === id) return;
  const date = gridNumber ? isoUtcDate(new Date(FIRST_DAILY + (gridNumber - 1) * DAY_MS)) : deviceDay;
  const openedDaily: OpenedDaily = { date, id, letters: cells.filter(({ kind }) => kind === 'letter').length };
  window.history.replaceState({ ...state, openedDaily }, '');
}

/** The address that finds this very page again, on any day. */
export function addressOfThisPage(): string {
  const { pathname, search } = window.location;
  const opened = pathname === '/play' && !/[?&](date|grille)=/.test(search) ? stateOfEntry()?.openedDaily : undefined;
  return opened ? `${pathname}?date=${opened.date}` : pathname + search;
}

/** The past day this entry was left on, if its grid is begun and not finished. */
export function dayLeftOpen(opened: OpenedDaily | undefined, store: SoloEntriesStore, today: string): string | undefined {
  if (!opened || opened.date === today) return undefined;
  const { filled, locked } = progressOf(store, opened.id);
  return filled > 0 && locked < opened.letters ? opened.date : undefined;
}

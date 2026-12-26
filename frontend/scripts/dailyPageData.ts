// Reads the published dailies from the public grid API for the prerender and the sitemap (ADR-0124).
import type { paths } from '../src/infrastructure/api/grid/client.ts';
import { DAILY_PAGES_FROM, isPublishedDay, shiftIsoDate } from '../src/ui/seo/dailyPages.ts';

const ATTEMPTS = 3;
const RETRY_DELAY_MS = 2_000;

type DailyListPage = paths['/v1/puzzles/daily/list']['get']['responses'][200]['content']['application/json'];

export interface DailyPagesOptions {
  // Unset on preview builds: no daily page is built.
  readonly apiUrl: string | undefined;
  readonly from?: string;
  readonly today?: string;
  readonly fetchFn?: typeof fetch;
  readonly retryDelayMs?: number;
}

export async function fetchJson(url: string, fetchFn: typeof fetch = fetch, retryDelayMs = RETRY_DELAY_MS): Promise<string> {
  let reason = '';
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      const response = await fetchFn(url, { headers: { accept: 'application/json' } });
      if (response.ok) return await response.text();
      reason = `HTTP ${response.status}`;
    } catch (cause) {
      reason = (cause as Error).message;
    }
    if (attempt < ATTEMPTS) await new Promise((done) => setTimeout(done, retryDelayMs));
  }
  throw new Error(`[daily-pages] ${url}: ${reason}`);
}

/** Dates that get a page, newest first. */
export async function publishedDays(options: DailyPagesOptions): Promise<ReadonlyArray<string>> {
  const { apiUrl, from = DAILY_PAGES_FROM, today = new Date().toISOString().slice(0, 10) } = options;
  if (!apiUrl || today < from) return [];
  const days = new Set<string>();
  let to = today;
  for (;;) {
    const body = await fetchJson(`${apiUrl}/v1/puzzles/daily/list?from=${from}&to=${to}`, options.fetchFn, options.retryDelayMs);
    const page = JSON.parse(body) as DailyListPage;
    for (const { date } of page.items) if (isPublishedDay(date, today, from)) days.add(date);
    const oldest = page.items.at(-1)?.date;
    if (!page.hasMore || oldest === undefined || oldest <= from) break;
    to = shiftIsoDate(oldest, -1);
  }
  return [...days].sort().reverse();
}

export function fetchDailyPuzzle(apiUrl: string, date: string): Promise<string> {
  return fetchJson(`${apiUrl}/v1/puzzles/daily?date=${date}`);
}

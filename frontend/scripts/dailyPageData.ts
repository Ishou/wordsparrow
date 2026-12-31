// Reads the published dailies from the public grid API for the prerender and the sitemap (ADR-0124).
import type { DailySummary } from '../src/application/puzzle/PuzzleRepository.ts';
import { createHttpPuzzleRepository } from '../src/infrastructure/api/grid/HttpPuzzleRepository.ts';
import { DAILY_PAGES_FROM, isPublishedDay, shiftIsoDate } from '../src/ui/seo/dailyPages.ts';

const ATTEMPTS = 3;
const RETRY_DELAY_MS = 2_000;

export interface DailyPagesOptions {
  // Unset on preview builds: no daily page is built.
  readonly apiUrl: string | undefined;
  readonly from?: string;
  readonly today?: string;
  readonly fetchFn?: typeof fetch;
  readonly retryDelayMs?: number;
}

function withRetry(fetchFn: typeof fetch = fetch, retryDelayMs = RETRY_DELAY_MS): typeof fetch {
  return async (input, init) => {
    let reason = '';
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      const result = await fetchFn(input, init).catch((cause: Error) => cause);
      if (result instanceof Response && result.ok) return result;
      reason = result instanceof Response ? `HTTP ${result.status}` : result.message;
      if (attempt < ATTEMPTS) await new Promise((done) => setTimeout(done, retryDelayMs));
    }
    throw new Error(`[daily-pages] ${input instanceof Request ? input.url : input}: ${reason}`);
  };
}

/** The dailies that get a page, newest first. */
export async function publishedDailies(options: DailyPagesOptions): Promise<ReadonlyArray<DailySummary>> {
  const { apiUrl, from = DAILY_PAGES_FROM, today = new Date().toISOString().slice(0, 10) } = options;
  if (!apiUrl || today < from) return [];
  const repository = createHttpPuzzleRepository({ baseUrl: apiUrl, fetch: withRetry(options.fetchFn, options.retryDelayMs) });
  const days = new Map<string, DailySummary>();
  let to = today;
  for (;;) {
    const page = await repository.listDailySummaries({ from, to });
    for (const daily of page.items) if (isPublishedDay(daily.date, today, from)) days.set(daily.date, daily);
    const oldest = page.items.at(-1)?.date;
    if (!page.hasMore || oldest === undefined || oldest <= from) break;
    to = shiftIsoDate(oldest, -1);
  }
  if (days.size === 0) throw new Error(`[daily-pages] ${apiUrl}: no day listed between ${from} and ${today}`);
  return [...days.values()].sort((a, b) => b.date.localeCompare(a.date));
}

export async function publishedDays(options: DailyPagesOptions): Promise<ReadonlyArray<string>> {
  return (await publishedDailies(options)).map(({ date }) => date);
}

export async function fetchDailyPuzzle(apiUrl: string, date: string): Promise<string> {
  return (await withRetry()(`${apiUrl}/v1/puzzles/daily?date=${date}`)).text();
}

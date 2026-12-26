// Reads the published dailies from the public grid API for the prerender and the sitemap (ADR-0124).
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

// Wraps a `fetch` with the worker-cold-start retry budget both daily-page reads need.
function withRetry(fetchFn: typeof fetch, retryDelayMs: number): typeof fetch {
  return async (input, init) => {
    let reason = '';
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      try {
        const response = await fetchFn(input, init);
        if (response.ok) return response;
        reason = `HTTP ${response.status}`;
      } catch (cause) {
        reason = (cause as Error).message;
      }
      if (attempt < ATTEMPTS) await new Promise((done) => setTimeout(done, retryDelayMs));
    }
    throw new Error(reason);
  };
}

export async function fetchJson(url: string, fetchFn: typeof fetch = fetch, retryDelayMs = RETRY_DELAY_MS): Promise<string> {
  try {
    const response = await withRetry(fetchFn, retryDelayMs)(url, { headers: { accept: 'application/json' } });
    return await response.text();
  } catch (cause) {
    throw new Error(`[daily-pages] ${url}: ${(cause as Error).message}`, { cause });
  }
}

/** Dates that get a page, newest first. */
export async function publishedDays(options: DailyPagesOptions): Promise<ReadonlyArray<string>> {
  const { apiUrl, from = DAILY_PAGES_FROM, today = new Date().toISOString().slice(0, 10) } = options;
  if (!apiUrl || today < from) return [];
  const repository = createHttpPuzzleRepository({
    baseUrl: apiUrl,
    fetch: withRetry(options.fetchFn ?? fetch, options.retryDelayMs ?? RETRY_DELAY_MS),
  });
  const days = new Set<string>();
  let to = today;
  for (;;) {
    const page = await repository.listDailySummaries({ from, to });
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

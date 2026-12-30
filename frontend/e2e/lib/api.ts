import type { Page } from '@playwright/test';

/** What the mocked API answers instead of its default. */
export interface Answer {
  readonly method?: 'get' | 'post' | 'patch' | 'delete';
  readonly path: string;
  readonly status?: number;
  readonly body?: unknown;
  /** Waits that long, then leaves the answer to the mocked API's own handler for this path. */
  readonly lateMs?: number;
  /** Never answers, to hold the page in its loading state. */
  readonly pending?: true;
  /** Answers in force once this one was given, the page loaded again included, e.g. a session that ends with a sign-out. */
  readonly then?: ReadonlyArray<Answer>;
}

interface Msw {
  readonly worker: { use(...handlers: unknown[]): void };
  readonly http: Record<string, (path: string, resolver: () => unknown) => unknown>;
  readonly HttpResponse: new (body: string | null, init: ResponseInit) => unknown;
}

/** Replaces answers of the mocked API before the page asks anything; `page.route` never sees what the mock worker answers. */
export async function answerWith(page: Page, answers: ReadonlyArray<Answer>): Promise<void> {
  await page.addInitScript((list) => {
    const w = window as unknown as { __msw__?: Msw; __mswReady__?: Promise<void>; __answer__?: (some: ReadonlyArray<Answer>) => void };
    w.__mswReady__ = new Promise<void>((ready) => {
      const install = () => {
        if (!w.__msw__) return void setTimeout(install, 10);
        const { worker, http, HttpResponse } = w.__msw__;
        const use = (some: ReadonlyArray<Answer>) =>
          worker.use(...some.map((answer) => http[answer.method ?? 'get'](`*${answer.path}`, async () => {
            if (answer.pending) return new Promise(() => {});
            if (answer.lateMs) await new Promise((next) => setTimeout(next, answer.lateMs));
            if (answer.then) sessionStorage.setItem('e2e.then', JSON.stringify(answer.then));
            if (answer.then) use(answer.then);
            // Neither given: the real handler answers as usual, just delayed by lateMs above.
            if (answer.status === undefined && answer.body === undefined) return;
            const status = answer.status ?? 200;
            return new HttpResponse(status === 204 ? null : JSON.stringify(answer.body ?? {}), { status, headers: { 'content-type': status < 400 ? 'application/json' : 'application/problem+json' } });
          })));
        w.__answer__ = use;
        use([...JSON.parse(sessionStorage.getItem('e2e.then') ?? '[]') as Answer[], ...list]);
        ready();
      };
      install();
    });
  }, answers);
}

/** Changes answers while the page is open; `answerWith` comes first. */
export async function answerNow(page: Page, answers: ReadonlyArray<Answer>): Promise<void> {
  await page.evaluate((list) => (window as unknown as { __answer__: (some: ReadonlyArray<Answer>) => void }).__answer__(list), answers);
}

export const PLAYER = { userId: '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b', displayName: 'Mésange 12' };

const problem = (status: number, title: string) => ({ status, body: { type: 'about:blank', title, status } });

export const GUEST: ReadonlyArray<Answer> = ['/v1/auth/whoami', '/v1/users/me'].map((path) => ({ path, ...problem(401, 'unauthenticated') }));

export function signedIn({ displayName = PLAYER.displayName, capabilities = ['hint'] }: { readonly displayName?: string; readonly capabilities?: ReadonlyArray<string> } = {}): ReadonlyArray<Answer> {
  const player = { ...PLAYER, displayName, capabilities };
  return [
    { path: '/v1/auth/whoami', body: player },
    { path: '/v1/users/me', body: { id: player.userId, displayName, email: 'mesange@exemple.fr', capabilities, createdAt: '2026-05-01T10:00:00.000Z', providers: [{ provider: 'google', linkedAt: '2026-05-17T10:00:00.000Z' }] } },
  ];
}

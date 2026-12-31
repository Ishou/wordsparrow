# ADR-0124: One indexable page per daily grid

## Status

Accepted (amended by ADR-0135: the API serves the solution of past dailies; these pages still never show it; amended 2026-12-31: one page lists them)

## Context

Search engines can index eight WordSparrow pages, most of them legal or help
pages. Past dailies open at `/play?date=…`, whose canonical URL is always
`/play`, so no past grid can be found through search. The grids are the only
content that grows every day.

The frontend is a set of static files (ADR-0090) prerendered at build time
(ADR-0053). It deploys on merge, not every day.

## Decision

- Each daily gets a page at `/mots-fleches/<YYYY-MM-DD>`: its number, size and
  difficulty, its clues with the length of each answer, and a link to play it.
  **Answers never appear**; the public API does not serve them.
- Pages start at `DAILY_PAGES_FROM` (2027-01-03), the first date generated
  entirely under the current clue rules. Earlier grids are not published.
- The production build reads the dailies from the public grid API, prerenders
  one file per day and adds it to the sitemap. Preview builds skip this step.
- If the API cannot be read, the build fails and the previous deployment stays
  up. Publishing without the pages would remove them from the index.
- `deploy-frontend` also runs every day after the daily job, so the new grid's
  page exists that morning.
- A date without a published page renders for a visitor but carries `noindex`.

### Considered

- **Making `/play?date=…` indexable.** One static file serves every date, so all
  of them would share one title and an empty body.
- **Rendering at the edge.** Pages would always be fresh, but the assets-only
  Worker would become a server to run and monitor.
- **Publishing the answers.** Many searches ask for them, but they spoil the
  grid and compete with playing it.

## Consequences

- One new page per day, with its own text, linked to the previous and next day and to the list below.
- Clue text becomes easy to crawl. The public API already serves it; the corpus
  and its answers stay private (ADR-0097).
- A production deploy now depends on the grid API being up.
- Build time grows by about a second per page. Revisit prerendering past
  roughly 300 pages.
- A regenerated or corrected daily is refreshed at the next deploy.

## Addendum (2026-12-31): one page lists them

Only the sitemap and their neighbours led to these pages. A crawler that follows
the links of the site never reached them.

- **`/mots-fleches` lists every day that has a page**, newest first and by month,
  with its number and difficulty. The production build prerenders it with the real
  links, from the same reading of the API as the pages, and adds it to the sitemap.
- **Two plain links lead to it**, one among the small links at the foot of the home,
  one under the calendar of `/grilles`. Both are in the prerendered HTML; the second is
  seen once the calendar has its height, so that it never moves. Neither names a date.
- **Everything opens by itself on `DAILY_PAGES_FROM`.** Until then the links are
  absent and the page is `noindex`, out of the sitemap. No change to the code is
  needed that day, only the daily deployment.
- **A server that is away never turns into `noindex`**: the list then says that it
  cannot be read. From the first day on, a list without any day fails the build.
- The breadcrumb of a day goes through this page, no longer through the calendar.
- It gives no size: the list of the API has none, and reading each grid for it would
  cost one request per day listed.

Considered: **putting the links in the calendar itself.** Its days open the grid to
play, it is drawn for the player who looks at it, and its prerendered HTML holds no
day. **The latest days on the home**: they would be out of date as soon as a
deployment is late, and the home would change its design.

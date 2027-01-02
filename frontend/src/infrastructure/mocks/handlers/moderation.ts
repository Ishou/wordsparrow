import { http, HttpResponse } from 'msw';
import type { components } from '@/infrastructure/api/grid/types';

type Reported = components['schemas']['ReportedPuzzle'];
type Moderated = components['schemas']['ModeratedPuzzle'];
type Grid = Moderated & { readonly reports?: Reported['reports']; readonly lastReportedAt?: string; readonly removedAt?: string };

const DAY = 86_400_000;
const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const entries = (...pairs: ReadonlyArray<readonly [string, string]>) => pairs.map(([word, clue]) => ({ word, clue }));

export const REPORTED_EXAMPLE = '0190e3a4-7a2c-7c9e-8f13-0000000000a1';
export const REMOVED_EXAMPLE = '0190e3a4-7a2c-7c9e-8f13-0000000000a2';

const examples = (): Grid[] => [
  {
    id: REPORTED_EXAMPLE, name: 'Les perles du bureau', authorName: 'Dominique', createdAt: inDays(-3), lastReportedAt: inDays(-0.1),
    entries: entries(['Retard', 'Sa spécialité'], ['Café', 'Son seul travail'], ['Sieste', 'Sa réunion préférée'], ['Ragot', 'Il en vit'], ['Agrafeuse', 'Elle a disparu en mars'], ['Lundi', 'Il ne le connaît pas']),
    reports: [{ reason: 'private_person', count: 2 }, { reason: 'insult', count: 1 }],
  },
  { id: REMOVED_EXAMPLE, authorName: 'Camille', createdAt: inDays(-12), removedAt: inDays(-4), keptUntil: inDays(26), entries: entries(['Licorne', 'Corne au front'], ['Dragon', 'Il crache du feu']) },
];

/** The maintainer's routes over grids of their own, so that each test starts from the examples. */
export function moderationHandlers(seed: Grid[] = examples()) {
  const grids = new Map(seed.map((grid) => [grid.id, grid]));
  const change = (next: (grid: Grid) => Grid | undefined) => ({ params }: { params: { puzzleId?: string | readonly string[] } }) => {
    const grid = grids.get(String(params.puzzleId));
    if (!grid) return HttpResponse.json({ type: 'https://bliss.example/errors/puzzle-not-found', title: 'x', status: 404 }, { status: 404 });
    const changed = next(grid);
    if (changed) grids.set(grid.id, changed);
    else grids.delete(grid.id);
    return new HttpResponse(null, { status: 204 });
  };
  const list = (kept: (grid: Grid) => boolean) => () => HttpResponse.json({ items: [...grids.values()].filter(kept).map((grid) => ({ ...grid, entries: undefined })), nextCursor: null });
  const route = '*/v1/moderation/puzzles/:puzzleId';
  return [
    http.get('*/v1/moderation/puzzles', list(({ reports, removedAt }) => !removedAt && !!reports?.length)),
    http.get('*/v1/moderation/removed-puzzles', list(({ removedAt }) => !!removedAt)),
    http.get(route, ({ params }) => {
      const grid = grids.get(String(params.puzzleId));
      if (!grid) return HttpResponse.json({ type: 'https://bliss.example/errors/puzzle-not-found', title: 'x', status: 404 }, { status: 404 });
      const { id, authorName, name, entries, createdAt, keptUntil } = grid;
      return HttpResponse.json({ id, authorName, name, entries, createdAt, keptUntil } satisfies Moderated);
    }),
    http.delete(route, change((grid) => ({ ...grid, reports: [], removedAt: inDays(0), keptUntil: inDays(30) }))),
    http.post(`${route}/restore`, change((grid) => ({ ...grid, removedAt: undefined, keptUntil: undefined }))),
    http.delete(`${route}/text`, change(() => undefined)),
    http.delete(`${route}/reports`, change((grid) => ({ ...grid, reports: [] }))),
  ];
}

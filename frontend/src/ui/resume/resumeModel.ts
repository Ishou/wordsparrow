import { sortGames, type ListedGame } from '@/ui/grids/gamesModel';
import type { ResumeGrid } from '@/ui/home/homeModel';

/** Something the player began: a grid of their own, or a game with others. */
export type ResumeEntry<G extends ListedGame = ListedGame> = { /** It was there when the page opened, and is no longer. */ readonly gone?: true } & (
  | { readonly kind: 'grid'; readonly key: string; readonly at: number; readonly grid: ResumeGrid }
  | { readonly kind: 'game'; readonly key: string; readonly at: number; readonly game: G }
);

const lastTime = (iso: string): number => Date.parse(iso) || 0;

export const keyOfGrid = (grid: ResumeGrid): string => (grid.kind === 'daily' ? grid.date : grid.puzzleId);

/** Grids and games together, last played first, whoever played last. */
export function resumeEntries<G extends ListedGame>(started: ReadonlyArray<ResumeGrid>, games: ReadonlyArray<G>): ReadonlyArray<ResumeEntry<G>> {
  return [
    ...started.map((grid): ResumeEntry<G> => ({ kind: 'grid', key: keyOfGrid(grid), at: grid.at ?? 0, grid })),
    ...games.map((game): ResumeEntry<G> => ({ kind: 'game', key: game.id, at: lastTime(game.lastActivityAt), game })),
  ].sort((a, b) => b.at - a.at);
}

/** What was drawn and is no longer to be resumed: as it is now when that is known, otherwise gone. Its place stays, since the next line would come under the finger. */
export function leftBehind<G extends ListedGame>(drawn: ReadonlyArray<ResumeEntry<G>>, found: ReadonlyArray<ResumeEntry<G>>, grids: ReadonlyArray<ResumeGrid>, games: ReadonlyArray<G>): ReadonlyArray<ResumeEntry<G>> {
  const there = new Set(found.map(({ key }) => key));
  const now = new Map(resumeEntries(grids, sortGames(games, new Date()).finished).map((entry) => [entry.key, entry]));
  return drawn.filter(({ key }) => !there.has(key)).map((entry) => now.get(entry.key) ?? { ...entry, gone: true });
}

/** Stands in the order for games that have not answered. */
const GAMES_PLACE = 'games';

/** The order on screen once these are there: nothing changes place, what is new goes to the end, before the days never opened; a game takes the place held for them first. */
export function heldOrder(held: ReadonlyArray<string>, entries: ReadonlyArray<ResumeEntry>, gamesMissing = false): ReadonlyArray<string> {
  const known = new Set(held);
  const added = entries.filter(({ key }) => !known.has(key));
  const keys = added.map(({ key }) => key);
  if (held.length === 0 && gamesMissing) {
    const before = added[0] && !isMissed(added[0]) ? 1 : 0;
    return [...keys.slice(0, before), GAMES_PLACE, ...keys.slice(before)];
  }
  const first = gamesMissing || !known.has(GAMES_PLACE) ? undefined : added.find(({ kind }) => kind === 'game')?.key;
  const kept = gamesMissing ? held : held.flatMap((key) => (key !== GAMES_PLACE ? [key] : first ? [first] : []));
  if (added.length === 0) return kept.length === held.length ? held : kept;
  const missed = new Set(entries.filter(isMissed).map(({ key }) => key));
  const at = kept.findIndex((key) => missed.has(key));
  const late = keys.filter((key) => key !== first);
  if (at < 0) return [...kept, ...late];
  return [...kept.slice(0, at), ...late.filter((key) => !missed.has(key)), ...kept.slice(at), ...late.filter((key) => missed.has(key))];
}

/** How many entries stand before the place held for the games; null without one. */
export function gamesPlace(held: ReadonlyArray<string>, entries: ReadonlyArray<Pick<ResumeEntry, 'key'>>): number | null {
  const at = held.indexOf(GAMES_PLACE);
  const before = new Set(held.slice(0, at));
  return at < 0 ? null : entries.filter(({ key }) => before.has(key)).length;
}

/** A day that was never opened, offered to catch up on. */
export const isMissed = (entry: ResumeEntry): boolean => entry.kind === 'grid' && entry.grid.kind === 'daily' && entry.grid.pct === 0;

/** Entries in the order held; one that comes back finds its place again. */
export function inOrder<T extends { readonly key: string }>(entries: ReadonlyArray<T>, held: ReadonlyArray<string>): ReadonlyArray<T> {
  const place = new Map(held.map((key, i) => [key, i]));
  return [...entries].sort((a, b) => (place.get(a.key) ?? Infinity) - (place.get(b.key) ?? Infinity));
}

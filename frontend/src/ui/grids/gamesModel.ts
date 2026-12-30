import type { LobbySummary } from '@/application/game';
import { t } from '@/ui/i18n';

const DAY_MS = 86_400_000;
const WEEKDAY = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric' });
const DAY_MONTH = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' });
const SHORT_DAY_MONTH = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });

const dayStart = (date: Date): number => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** "aujourd’hui", "hier", "lundi 21" within the week, then "28 juin". */
export function gameDay(iso: string, now: Date, short = false): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const days = Math.round((dayStart(now) - dayStart(date)) / DAY_MS);
  if (days <= 0) return t('grids.games.today');
  if (days === 1) return t('grids.games.yesterday');
  return (days < 7 ? WEEKDAY : short ? SHORT_DAY_MONTH : DAY_MONTH).format(date);
}

export function gameName(game: LobbySummary): string {
  if (game.title) return game.title;
  // Absent from an older server: unknown, not empty.
  if (!game.players) return t('grids.games.untitled', { count: game.playerCount });
  const others = game.players.filter(({ self }) => !self).map(({ pseudonym }) => pseudonym);
  if (others.length === 0) return t('grids.games.alone');
  if (others.length > 3) return t('grids.games.withMore', { names: others.slice(0, 2).join(', '), count: others.length - 2 });
  return t('grids.games.with', { names: others.length === 1 ? others[0] : `${others.slice(0, -1).join(', ')} et ${others.at(-1)}` });
}

/** The same in one short line, over the grid. */
export function playingWith(others: ReadonlyArray<string>): string {
  if (others.length === 0) return t('grids.games.alone');
  if (others.length > 2) return t('grids.games.withMore', { names: others[0], count: others.length - 1 });
  return t('grids.games.with', { names: others.join(' et ') });
}

/** A game everybody left names nobody; the only player to still list it is its owner. */
export function withOwnerSeated(game: LobbySummary, pseudonym: string): LobbySummary {
  return game.owned && game.players?.length === 0 ? { ...game, players: [{ pseudonym, self: true }] } : game;
}

/** Nothing left to play in it: a won race goes on for who has not finished (ADR-0133 §6). */
const isOver = (game: LobbySummary): boolean => game.state === 'COMPLETED' && !game.stillToFinish;

/** `short` holds on one line of a narrow card: a race, or a game to start, goes without its day. */
export function gameDetail(game: LobbySummary, now: Date, short = false): string {
  const day = gameDay(game.lastActivityAt, now, short);
  const race = game.stillToFinish !== undefined;
  if (isOver(game)) return t(race ? 'grids.games.race.done' : 'grids.games.done', { day });
  if (game.state === 'COMPLETED') return t(short ? 'grids.games.race.wonShort' : 'grids.games.race.won');
  const { solvedCells, totalCells } = game.progress;
  const pct = totalCells > 0 ? Math.round((solvedCells / totalCells) * 100) : 0;
  // Who has given up, or came too late, has no share of their own.
  const played = !race ? `${pct} %` : game.stillToFinish ? `${t('grids.games.race')}, ${pct} %` : t('grids.games.race.going');
  const said = game.state === 'WAITING' ? t('grids.games.waiting') : played;
  if (short && !game.ownerless && (race || game.state === 'WAITING')) return said;
  return [said, game.ownerless ? t('grids.games.ownerless') : day].join(', ');
}

export interface SortedGames {
  readonly current: ReadonlyArray<LobbySummary>;
  readonly finished: ReadonlyArray<LobbySummary>;
}

const KEPT_MS = 7 * DAY_MS;

/** When a finished game leaves the lists; null for one still played. */
export const goesAt = (game: LobbySummary): number | null => (isOver(game) ? Date.parse(game.lastActivityAt) + KEPT_MS : null);

/** Both lists last played first; a finished game leaves after 7 days, though the server keeps an account's (ADR-0055). */
export function sortGames(games: ReadonlyArray<LobbySummary>, now: Date): SortedGames {
  const latest = [...games].sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
  return { current: latest.filter((g) => !isOver(g)), finished: latest.filter((g) => {
    const end = goesAt(g);
    return end !== null && now.getTime() < end;
  }) };
}

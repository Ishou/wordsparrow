import type { CustomPuzzleSummary, DailySummary } from '@/application';
import type { HomeMemory, KeptGame, KeptGameList, KeptGames, KeptHome, KeptReceived, KeptToday } from '@/application/session/HomeMemory';
import { clearPlayed } from './localStoragePlayed';
import { keepForPlayer } from './localStorageSession';

const KEY = 'wordsparrow.home';
const EMPTY: KeptHome = { player: null, subscriber: false, dailies: [], customs: [] };

type Fields = Readonly<Record<string, unknown>>;
const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null;
const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
const isCount = (value: unknown): boolean => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isDaily = (value: unknown): value is DailySummary => isObject(value) && typeof value.id === 'string' && isDay(value.date) && isCount(value.totalLetterCells);
const isCustom = (value: unknown): value is CustomPuzzleSummary =>
  isObject(value) && typeof value.id === 'string' && isCount(value.width) && isCount(value.height) && isCount(value.totalLetterCells) && typeof value.createdAt === 'string' && !Number.isNaN(Date.parse(value.createdAt));
const isReceived = (value: unknown): value is KeptReceived => isObject(value) && typeof value.id === 'string' && isCount(value.width) && isCount(value.height) && isCount(value.total) && (value.paper === undefined || isCount(value.paper));
const isToday = (value: unknown): value is KeptToday => isObject(value) && isDay(value.iso) && typeof value.id === 'string' && isCount(value.total);
const STATES: ReadonlyArray<unknown> = ['WAITING', 'IN_PROGRESS', 'COMPLETED'] satisfies ReadonlyArray<KeptGame['state']>;
const isGame = (value: unknown): value is KeptGame =>
  isObject(value) && typeof value.id === 'string' && STATES.includes(value.state) && isCount(value.playerCount) && typeof value.lastActivityAt === 'string' && isObject(value.progress) && isCount(value.progress.solvedCells) && isCount(value.progress.totalCells)
  && (value.players === undefined || (Array.isArray(value.players) && value.players.every((one) => isObject(one) && (one.seat === undefined || isCount(one.seat)))));
const lastOf = (value: unknown): KeptGameList | undefined =>
  isObject(value) && typeof value.player === 'string' && typeof value.since === 'number' ? { player: value.player, since: value.since, list: listOf(value.list, isGame) } : undefined;
/** An older version kept the height of each row instead of their number. */
function gamesOf(value: unknown): KeptGames | undefined {
  if (!isObject(value)) return undefined;
  if (Array.isArray(value.rows)) return { count: value.rows.length };
  const last = lastOf(value.last);
  return typeof value.count === 'number' && isCount(value.count) ? { count: value.count, ...(value.guess === true && { guess: true }), ...(last && { last }) } : undefined;
}
const listOf = <T>(value: unknown, is: (item: unknown) => item is T): T[] => (Array.isArray(value) ? value.filter(is) : []);

function read(): KeptHome | null {
  try {
    const kept: unknown = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? 'null');
    if (!isObject(kept)) return null;
    const games = gamesOf(kept.games);
    return {
      player: typeof kept.player === 'string' ? kept.player : null,
      subscriber: kept.subscriber === true,
      dailies: listOf(kept.dailies, isDaily),
      customs: listOf(kept.customs, isCustom),
      ...(isToday(kept.today) && { today: kept.today }),
      ...(isDay(kept.bloomed) && { bloomed: kept.bloomed }),
      ...(games && { games }),
      ...(Array.isArray(kept.received) && { received: listOf(kept.received, isReceived) }),
      ...(kept.playedTogether === true && { playedTogether: true }),
    };
  } catch {
    return null;
  }
}

export const localStorageHome: HomeMemory = {
  load: read,
  remember(part) {
    try {
      keepForPlayer(KEY, JSON.stringify({ ...(read() ?? EMPTY), ...part }));
    } catch {
      // Without storage, the home fills up as the lists arrive.
    }
  },
  clear() {
    clearPlayed();
    try {
      globalThis.localStorage?.removeItem(KEY);
    } catch {
      // Nothing was kept.
    }
  },
};

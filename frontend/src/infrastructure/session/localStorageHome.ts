import type { CustomPuzzleSummary, DailySummary } from '@/application';
import type { HomeMemory, KeptGames, KeptHome, KeptToday } from '@/application/session/HomeMemory';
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
const isToday = (value: unknown): value is KeptToday => isObject(value) && isDay(value.iso) && typeof value.id === 'string' && isCount(value.total);
const isGames = (value: unknown): value is KeptGames => isObject(value) && isCount(value.width) && Array.isArray(value.rows) && value.rows.every(isCount) && typeof value.seeAll === 'boolean' && (value.until === undefined || (Array.isArray(value.until) && value.until.every((time) => time === null || isCount(time))));
const listOf = <T>(value: unknown, is: (item: unknown) => item is T): T[] => (Array.isArray(value) ? value.filter(is) : []);

function read(): KeptHome | null {
  try {
    const kept: unknown = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? 'null');
    if (!isObject(kept)) return null;
    return {
      player: typeof kept.player === 'string' ? kept.player : null,
      subscriber: kept.subscriber === true,
      dailies: listOf(kept.dailies, isDaily),
      customs: listOf(kept.customs, isCustom),
      ...(isToday(kept.today) && { today: kept.today }),
      ...(isDay(kept.bloomed) && { bloomed: kept.bloomed }),
      ...(isGames(kept.games) && { games: kept.games }),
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
};

export function clearKeptHome(): void {
  try {
    globalThis.localStorage?.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}

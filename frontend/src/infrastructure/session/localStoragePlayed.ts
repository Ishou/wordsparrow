import { keepForPlayer, pageSession } from './localStorageSession';

/** One for each session, so that a page of an erased player never takes the times of the next one. */
export const playedKey = (): string => `wordsparrow.lastPlayed.${pageSession}`;
const MOST = 60;
const RECENT_MS = 10_000;

function read(): Readonly<Record<string, number>> {
  try {
    const kept: unknown = JSON.parse(globalThis.localStorage?.getItem(playedKey()) ?? 'null');
    if (typeof kept !== 'object' || kept === null || Array.isArray(kept)) return {};
    return Object.fromEntries(Object.entries(kept).filter(([, at]) => Number.isFinite(at)));
  } catch {
    return {};
  }
}

/** A letter that is locked loses its time (ADR-0126): without this, a grid whose last word was right would seem older than it is. */
export function rememberPlayed(puzzleId: string, now: number = Date.now()): void {
  const kept = read();
  const newest = Math.max(0, ...Object.values(kept));
  if (kept[puzzleId] === newest && now - newest < RECENT_MS) return;
  const latest = Object.entries({ ...kept, [puzzleId]: Math.max(now, newest + 1) }).sort(([, a], [, b]) => b - a).slice(0, MOST);
  try {
    keepForPlayer(playedKey(), JSON.stringify(Object.fromEntries(latest)));
  } catch {
    // The times of the letters still tell most of it.
  }
}

export const lastPlayed = (puzzleId: string): number | null => read()[puzzleId] ?? null;

export function clearPlayed(): void {
  try {
    globalThis.localStorage?.removeItem(playedKey());
  } catch {
    // Nothing was kept.
  }
}

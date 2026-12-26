import type { PuzzleRepository } from '@/application';
import type { Puzzle } from '@/domain';

interface CacheEntry {
  readonly promise: Promise<Puzzle | null>;
  expiresAt: number;
}

export interface DedupedPuzzleRepositoryOptions {
  // A published grid only changes on a clue correction or a regeneration, so it can be reused for a while.
  readonly ttlMs?: number;
  // "Not generated yet" must be asked again soon.
  readonly missingTtlMs?: number;
}

// Decorator sharing in-flight/recent fetchDaily promises so the boot-time prime, the prefetches and the route loaders issue one request (ADR-0089).
export function createDedupedPuzzleRepository(
  inner: PuzzleRepository,
  { ttlMs = 10 * 60_000, missingTtlMs = 60_000 }: DedupedPuzzleRepositoryOptions = {},
): PuzzleRepository {
  const cache = new Map<string, CacheEntry>();
  return {
    fetchById: (puzzleId) => inner.fetchById(puzzleId),
    fetchDaily(date?: string): Promise<Puzzle | null> {
      // "Today" is scoped to its UTC day so yesterday's grid never outlives midnight.
      const key = date ?? `today:${new Date().toISOString().slice(0, 10)}`;
      const cached = cache.get(key);
      if (cached && cached.expiresAt > Date.now()) return cached.promise;
      const promise = inner.fetchDaily(date);
      const entry: CacheEntry = { promise, expiresAt: Date.now() + ttlMs };
      cache.set(key, entry);
      promise.then(
        (puzzle) => {
          if (puzzle === null) entry.expiresAt = Math.min(entry.expiresAt, Date.now() + missingTtlMs);
        },
        () => {
          // Never cache failures; identity check keeps a newer entry intact.
          if (cache.get(key) === entry) cache.delete(key);
        },
      );
      return promise;
    },
    listDailySummaries: (opts) => inner.listDailySummaries(opts),
  };
}

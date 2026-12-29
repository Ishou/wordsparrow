import type { AuthoredEntry, Puzzle } from '@/domain';
import { AuthoredPuzzleError, type AuthoredPuzzles, type AuthoredPuzzleSummary } from './AuthoredPuzzles';

const same = (a: readonly AuthoredEntry[], b: readonly AuthoredEntry[]) => a.length === b.length && a.every(({ word, clue }, i) => word.trim() === b[i]?.word.trim() && clue.trim() === b[i]?.clue.trim());

// The server gives a grid up to 35 seconds.
const PATIENCE = { every: 3000, until: 40_000 };
// A device's clock may be far ahead of the server's; too wide shows an older grid of the same words, too narrow makes a second one.
const CLOCK_MS = 24 * 60 * 60_000;

/** Words sent without an answer, and since when. */
interface Lost {
  readonly entries: readonly AuthoredEntry[];
  readonly since: number;
}

/** Asks for a grid, as often as it takes: when the answer is lost, looks for the grid before anyone asks for a second one. */
export function authoredCreation(puzzles: AuthoredPuzzles, { every, until } = PATIENCE) {
  const given = new Set<string>();
  let earlier: ReadonlySet<string> | undefined;
  let reading: Promise<void> = Promise.resolve();
  let lost: readonly Lost[] = [];

  const read = () => puzzles.latest().catch(() => undefined);
  const keepEarlier = (grids: readonly AuthoredPuzzleSummary[] | undefined) => { earlier ??= grids && new Set(grids.map(({ id }) => id)); };

  /** Nothing when the list could not be read, `null` when it does not hold the grid. */
  const find = async ({ entries, since }: Lost) => {
    await reading;
    const grids = await read();
    const isNew = ({ id, createdAt }: AuthoredPuzzleSummary) => !given.has(id) && (earlier ? !earlier.has(id) : Date.parse(createdAt) >= since - CLOCK_MS);
    const made = grids && (grids.find((grid) => isNew(grid) && same(grid.entries, entries)) ?? null);
    keepEarlier(grids);
    return made;
  };
  const lookOut = async (words: Lost, sentAt: number) => {
    for (;;) {
      const made = await find(words);
      if (made || !earlier || Date.now() - sentAt >= until) return made;
      await new Promise((resolve) => { setTimeout(resolve, every); });
    }
  };

  const ask = async (entries: readonly AuthoredEntry[], before: Lost | undefined): Promise<Puzzle | AuthoredPuzzleSummary> => {
    if (before) {
      const already = await find(before);
      if (already) return already;
      if (already === undefined) throw new AuthoredPuzzleError('failed', 'a grid of these words may be there already');
    }
    if (!earlier) reading = read().then(keepEarlier);
    const sentAt = Date.now();
    try {
      return await puzzles.create(entries);
    } catch (error) {
      const refusal = error instanceof AuthoredPuzzleError ? error : undefined;
      const stillMade = before && refusal?.kind === 'already-generating';
      if (refusal && refusal.kind !== 'lost' && !stillMade) throw refusal;
      const words = before ?? { entries, since: sentAt };
      if (!before) lost = [...lost, words];
      const made = await lookOut(words, sentAt);
      if (made) return made;
      throw stillMade ? refusal : new AuthoredPuzzleError('failed', 'no answer while the grid was being made');
    }
  };
  return async (entries: readonly AuthoredEntry[]) => {
    const made = await ask(entries, lost.find((words) => same(words.entries, entries)));
    given.add(made.id);
    lost = lost.filter((words) => !same(words.entries, entries));
    if (lost.length === 0) earlier = undefined;
    return made;
  };
}

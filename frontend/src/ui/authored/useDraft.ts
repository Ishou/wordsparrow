import { useEffect, useMemo, useState } from 'react';
import type { AuthoredDrafts, Draft } from '@/application';
import { entryProblem, type AuthoredEntry, type EntryProblem } from '@/domain';

const EMPTY: AuthoredEntry = { word: '', clue: '' };
const BLANK: Draft = { entries: [], open: EMPTY };
const isBlank = ({ word, clue }: AuthoredEntry) => word.trim() === '' && clue.trim() === '';

/** An earlier pair taken back up: its place, itself as it was, and the half-written pair that waits meanwhile. */
interface Change {
  readonly at: number;
  readonly was: AuthoredEntry;
  readonly aside: AuthoredEntry;
}
interface Writing extends Draft {
  readonly change?: Change;
}

const insert = (list: readonly AuthoredEntry[], entry: AuthoredEntry, at = list.length) => [...list.slice(0, at), entry, ...list.slice(at)];

/** The draft with nothing half changed: an unfinished change gives back the pair as it was. */
function settled({ entries, open, change }: Writing): Draft {
  if (!change) return { entries, open };
  return { entries: insert(entries, entryProblem(open, entries) ? change.was : open, change.at), open: change.aside };
}

const isSame = (a: Draft, b: Draft) => JSON.stringify([a.entries, a.open]) === JSON.stringify([b.entries, b.open]);

/** The pairs of a grid being written, the open one apart; every change is kept in the browser, for this player. */
export function useDraft(drafts: AuthoredDrafts | undefined, player: string) {
  const found = useMemo<Writing>(() => drafts?.load(player) ?? BLANK, [drafts, player]);
  const [changed, setChanged] = useState<{ readonly player: string; readonly writing: Writing }>();
  const writing = changed?.player === player ? changed.writing : found;
  const { entries, open, change } = writing;
  const write = (next: Writing) => {
    setChanged({ player, writing: next });
    drafts?.save(player, settled(next));
  };
  // Each tab saves as it writes, so what is kept is never older than what is shown.
  useEffect(() => drafts?.watch((nothingLeft) => {
    const kept = drafts.load(player) ?? (nothingLeft ? BLANK : undefined);
    if (kept) setChanged((shown) => (isSame(kept, settled(shown?.player === player ? shown.writing : found)) ? shown : { player, writing: kept }));
  }), [drafts, player, found]);

  const problem: EntryProblem | undefined = entryProblem(open, entries);
  const complete = problem === undefined;
  const written = complete ? insert(entries, open, change?.at) : entries;
  const aside = change && !isBlank(change.aside) ? { entry: change.aside, problem: entryProblem(change.aside, written) } : undefined;
  return {
    entries,
    open,
    problem,
    changing: change !== undefined,
    /** Every pair that is complete, the open one and the one waiting aside included. */
    ready: aside && !aside.problem ? insert(written, aside.entry) : written,
    /** What a started pair still lacks, the one waiting aside included. */
    missing: !complete && !isBlank(open) ? problem : aside?.problem,
    write: (part: Partial<AuthoredEntry>) => write({ ...writing, open: { ...open, ...part } }),
    add: () => {
      if (complete) write({ entries: insert(entries, open, change?.at), open: change?.aside ?? EMPTY });
    },
    change: (picked: AuthoredEntry) => {
      const before = change || !complete ? settled(writing) : { entries: insert(entries, open), open: EMPTY };
      const at = before.entries.indexOf(picked);
      if (at >= 0) write({ entries: before.entries.filter((e) => e !== picked), open: picked, change: { at, was: picked, aside: before.open } });
    },
    remove: (gone: AuthoredEntry) => {
      const at = entries.indexOf(gone);
      write({ ...writing, entries: entries.filter((e) => e !== gone), ...(change && at < change.at && { change: { ...change, at: change.at - 1 } }) });
    },
    /** Takes these pairs as the whole grid, one of them opened to be changed. */
    replace: (all: readonly AuthoredEntry[], opened?: AuthoredEntry) => {
      const at = opened ? all.indexOf(opened) : -1;
      write(opened && at >= 0 ? { entries: all.filter((e) => e !== opened), open: opened, change: { at, was: opened, aside: EMPTY } } : { entries: all, open: EMPTY });
    },
  };
}

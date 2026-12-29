import type { AuthoredEntry, Puzzle } from '@/domain';
import { trackAuthoredCreated, type AnalyticsPort } from '../analytics';
import { authoredCreation } from './authoredCreation';
import { AuthoredPuzzleError, type AuthoredDrafts, type AuthoredPuzzleErrorKind, type AuthoredPuzzles, type AuthoredPuzzleSummary } from './AuthoredPuzzles';

type Words = readonly AuthoredEntry[];

export interface MakingState {
  /** Those of the grid being made. */
  readonly words: Words | null;
  readonly made?: Puzzle | AuthoredPuzzleSummary;
  readonly failure: AuthoredPuzzleErrorKind | null;
  /** The words no grid could hold with the others, known until another answer names some. */
  readonly unplaced: Words;
  /** The one the server will not have. */
  readonly refused?: AuthoredEntry;
}

/** The making of one player's grid, which goes on while they look at other pages. */
export interface AuthoredMaking {
  state(): MakingState;
  watch(changed: () => void): () => void;
  /** Some of the words, or all of them: the draft keeps every one until there is a grid. */
  start(words: Words, all?: Words): void;
  /** What went wrong has been said. */
  dismiss(): void;
  /** Whether the grid being made is among these already. */
  isAmong(grids: readonly AuthoredPuzzleSummary[]): boolean;
  /** The page that showed how it ended is left. */
  rest(): void;
}

/** Gives the making of a player's grid; that of the player before is forgotten. */
export type AuthoredMakings = (player: string) => AuthoredMaking;

const IDLE: MakingState = { words: null, failure: null, unplaced: [] };

export function authoredMakings(ports: { readonly puzzles: AuthoredPuzzles; readonly drafts: AuthoredDrafts; readonly analytics: AnalyticsPort }): AuthoredMakings {
  let current: { readonly player: string; readonly making: AuthoredMaking } | undefined;
  return (player) => {
    if (current?.player !== player) current = { player, making: makingOf(player, ports) };
    return current.making;
  };
}

function makingOf(player: string, { puzzles, drafts, analytics }: Parameters<typeof authoredMakings>[0]): AuthoredMaking {
  const create = authoredCreation(puzzles);
  const listeners = new Set<() => void>();
  let state = IDLE;
  const become = (next: MakingState) => {
    state = next;
    for (const changed of listeners) changed();
  };
  const kept = () => JSON.stringify(drafts.load(player));

  const make = async (words: Words, all: Words) => {
    const sent = kept();
    become({ ...state, words, failure: null, refused: undefined });
    let made: Puzzle | AuthoredPuzzleSummary;
    try {
      made = await create(words);
    } catch (error) {
      const { kind, entryIndexes } = error instanceof AuthoredPuzzleError ? error : { kind: 'failed' as const, entryIndexes: [] };
      const pointed = entryIndexes.flatMap((i) => words[i] ?? []);
      const known = { ...state, words: null };
      if (kind === 'refused') become({ ...known, failure: kind, refused: pointed[0] });
      else if (kind !== 'do-not-fit') become({ ...known, failure: kind });
      else if (pointed.length === 0) become({ ...known, failure: 'failed' });
      else become({ ...known, failure: kind, unplaced: all.filter((entry) => pointed.includes(entry) || !words.includes(entry)) });
      return;
    }
    // Another tab may have started the next grid meanwhile.
    if (kept() === sent) drafts.clear(player);
    become(listeners.size > 0 ? { ...IDLE, words, made } : IDLE);
    trackAuthoredCreated(analytics, made);
  };
  return {
    isAmong: (grids) => state.made ? grids.some(({ id }) => id === state.made?.id) : state.words !== null && create.among(grids) !== undefined,
    state: () => state,
    watch: (changed) => {
      listeners.add(changed);
      return () => { listeners.delete(changed); };
    },
    start: (words, all = words) => { if (!state.words) void make(words, all); },
    dismiss: () => become({ ...state, failure: null, refused: undefined }),
    rest: () => { if (state.made || !state.words) become({ ...IDLE, unplaced: state.made ? [] : state.unplaced }); },
  };
}

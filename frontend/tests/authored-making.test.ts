import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthoredPuzzleError, authoredMakings, type AuthoredPuzzleErrorKind, type AuthoredPuzzles } from '@/application';
import type { Puzzle } from '@/domain';
import { localStorageAuthored as drafts } from '@/infrastructure/session/localStorageAuthored';

const ME = 'player-1';
const BLANK = { word: '', clue: '' };
const words = ['Léa', 'Dragon', 'Judo', 'Médor'].map((word) => ({ word, clue: `def ${word}` }));
const grid = { id: 'made', width: 10, height: 8, cells: [] } as unknown as Puzzle;
const refusal = (kind: AuthoredPuzzleErrorKind, ...indexes: number[]) => new AuthoredPuzzleError(kind, 'x', indexes);

function bench() {
  const answers: { answer: (made: Puzzle) => void; refuse: (error: Error) => void }[] = [];
  const create = vi.fn(() => new Promise<Puzzle>((answer, refuse) => { answers.push({ answer, refuse }); }));
  const track = vi.fn();
  const makings = authoredMakings({ puzzles: { create, latest: async () => [] } as unknown as AuthoredPuzzles, drafts, analytics: { trackEvent: track } });
  const settle = async (how: Puzzle | Error) => {
    const last = answers.pop()!;
    if (how instanceof Error) last.refuse(how);
    else last.answer(how);
    await vi.waitFor(() => expect(makings(ME).state().words === null || makings(ME).state().made !== undefined).toBe(true));
  };
  return { makings, create, track, settle };
}

beforeEach(() => drafts.save(ME, { entries: words, open: BLANK }));

describe('a grid being made', () => {
  it('goes on for its player wherever they are, and one press asks once', () => {
    const { makings, create } = bench();
    makings(ME).start(words);
    makings(ME).start(words);
    expect(makings(ME).state().words).toEqual(words);
    expect(create).toHaveBeenCalledOnce();
  });

  it('is forgotten when the player changes', async () => {
    const { makings } = bench();
    makings(ME).start(words);
    expect(makings('player-2').state().words).toBeNull();
    expect(makings(ME).state().words).toBeNull();
  });

  it('is given to the page that waits for it, until that page is left', async () => {
    const { makings, settle } = bench();
    const heard = vi.fn();
    const leave = makings(ME).watch(heard);
    makings(ME).start(words);
    await settle(grid);
    expect(makings(ME).state()).toMatchObject({ words, made: { id: 'made' } });
    expect(heard).toHaveBeenCalledTimes(2);
    leave();
    makings(ME).rest();
    expect(makings(ME).state()).toEqual({ words: null, failure: null, unplaced: [] });
  });

  it('leaves nothing to write again when it was done with nobody waiting', async () => {
    const { makings, settle, track } = bench();
    makings(ME).start(words);
    await settle(grid);
    expect(makings(ME).state()).toEqual({ words: null, failure: null, unplaced: [] });
    expect(drafts.load(ME)).toBeUndefined();
    expect(track).toHaveBeenCalledWith('frontend', 'authored_created:v1', 'gridSize=10x8', undefined);
  });

  it('keeps a draft that changed meanwhile', async () => {
    const { makings, settle } = bench();
    makings(ME).start(words);
    drafts.save(ME, { entries: words.slice(0, 1), open: BLANK });
    await settle(grid);
    expect(drafts.load(ME)?.entries).toHaveLength(1);
  });
});

describe('a grid that could not be made', () => {
  it('tells which of all the words found no place, those already left out included', async () => {
    const { makings, settle } = bench();
    makings(ME).start(words);
    await settle(refusal('do-not-fit', 3));
    expect(makings(ME).state()).toMatchObject({ failure: 'do-not-fit', unplaced: [words[3]] });
    makings(ME).start(words.slice(0, 3), words);
    await settle(refusal('do-not-fit', 0));
    expect(makings(ME).state().unplaced).toEqual([words[0], words[3]]);
    expect(drafts.load(ME)?.entries).toEqual(words);
    makings(ME).start(words);
    await settle(refusal('busy'));
    expect(makings(ME).state()).toMatchObject({ failure: 'busy', unplaced: [words[0], words[3]] });
  });

  it('tells which word was refused, until the page has said it', async () => {
    const { makings, settle } = bench();
    makings(ME).start(words);
    await settle(refusal('refused', 1));
    expect(makings(ME).state()).toMatchObject({ failure: 'refused', refused: words[1] });
    makings(ME).dismiss();
    expect(makings(ME).state()).toMatchObject({ failure: null, refused: undefined });
  });

  it('has failed, no more, when no word is to blame', async () => {
    const { makings, settle } = bench();
    makings(ME).start(words);
    await settle(refusal('do-not-fit'));
    expect(makings(ME).state().failure).toBe('failed');
  });

  it('has been told once the page that showed it is left, but keeps the words that found no place', async () => {
    const { makings, settle } = bench();
    makings(ME).start(words);
    await settle(refusal('do-not-fit', 3));
    expect(makings(ME).state().failure).toBe('do-not-fit');
    makings(ME).rest();
    expect(makings(ME).state()).toEqual({ words: null, failure: null, unplaced: [words[3]] });
  });

  it('is not hidden by a page left before it came', async () => {
    const { makings, settle } = bench();
    makings(ME).start(words);
    makings(ME).rest();
    expect(makings(ME).state().words).toEqual(words);
    await settle(refusal('busy'));
    expect(makings(ME).state().failure).toBe('busy');
  });
});

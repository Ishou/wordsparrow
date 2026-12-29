import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { localStorageAuthored as drafts } from '@/infrastructure/session/localStorageAuthored';
import { useDraft } from '@/ui/authored/useDraft';

const pair = (word: string, clue = `def ${word}`) => ({ word, clue });
const ANA = pair('Ana');
const BOB = pair('Bob');
const EVE = pair('Eve');
const ME = 'player-1';
const write = () => renderHook(() => useDraft(drafts, ME)).result;
const start = (open = pair('', '')) => {
  drafts.save(ME, { entries: [ANA, BOB, EVE], open });
  return write();
};

describe('the draft of a player-made grid', () => {
  beforeEach(() => drafts.clear());

  it('keeps every change in the browser', () => {
    const draft = start();
    act(() => draft.current.write({ word: 'Zoé' }));
    expect(write().current).toMatchObject({ entries: [ANA, BOB, EVE], open: { word: 'Zoé', clue: '' }, missing: 'clue-missing' });
  });

  it('is found again by its author, never by another player of the same browser', () => {
    const draft = start();
    expect(drafts.load('player-2')).toBeUndefined();
    const other = renderHook(() => useDraft(drafts, 'player-2')).result;
    expect(other.current).toMatchObject({ entries: [], open: { word: '', clue: '' } });
    expect(drafts.load(ME)?.entries).toEqual(draft.current.entries);
    drafts.clear('player-2');
    expect(drafts.load(ME)).toBeDefined();
    act(() => other.current.write({ word: 'Zoé' }));
    expect(drafts.load(ME)).toBeUndefined();
    drafts.clear('player-2');
    expect(drafts.load('player-2')).toBeUndefined();
  });

  it('changes with the player, without a word of the one before', () => {
    start();
    const { result, rerender } = renderHook(({ player }) => useDraft(drafts, player), { initialProps: { player: ME } });
    act(() => result.current.write({ word: 'Zoé' }));
    rerender({ player: 'player-2' });
    expect(result.current).toMatchObject({ entries: [], open: { word: '', clue: '' } });
    act(() => result.current.write({ word: 'Léo' }));
    expect(drafts.load('player-2')).toEqual({ entries: [], open: { word: 'Léo', clue: '' } });
  });

  it('empties when the draft was forgotten in another tab', () => {
    const draft = start();
    drafts.clear();
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: 'wordsparrow.authored.draft' })));
    expect(draft.current.entries).toEqual([]);
    act(() => draft.current.write({ word: 'Zoé' }));
    expect(drafts.load(ME)?.entries).toEqual([]);
  });

  it('follows another tab, and keeps a change under way when the news is its own', () => {
    const draft = start();
    const news = () => act(() => void window.dispatchEvent(new StorageEvent('storage', { key: 'wordsparrow.authored.draft' })));
    act(() => draft.current.change(draft.current.entries[1]!));
    news();
    expect(draft.current.changing).toBe(true);
    drafts.save(ME, { entries: [ANA], open: pair('Zo', '') });
    news();
    expect(draft.current).toMatchObject({ entries: [ANA], open: pair('Zo', ''), changing: false });
    drafts.save('player-2', { entries: [], open: pair('', '') });
    news();
    expect(draft.current.entries).toEqual([ANA]);
  });

  it('writes nothing until something changes', () => {
    write();
    expect(drafts.load(ME)).toBeUndefined();
  });

  it('puts a changed pair back in its place, then gives back the one being written', () => {
    const draft = start(pair('Zo', ''));
    act(() => draft.current.change(draft.current.entries[1]!));
    expect(draft.current.open).toEqual(BOB);
    act(() => draft.current.write({ word: 'Bill' }));
    act(() => draft.current.add());
    expect(draft.current.entries.map((e) => e.word)).toEqual(['Ana', 'Bill', 'Eve']);
    expect(draft.current.open).toEqual(pair('Zo', ''));
  });

  it('loses nothing when another pair is opened in the middle of a change', () => {
    const draft = start(pair('Zo', ''));
    act(() => draft.current.change(draft.current.entries[1]!));
    act(() => draft.current.write({ word: '' }));
    act(() => draft.current.change(draft.current.entries[0]!));
    expect(draft.current.open).toEqual(ANA);
    act(() => draft.current.add());
    expect(draft.current.entries).toEqual([ANA, BOB, EVE]);
    expect(draft.current.open).toEqual(pair('Zo', ''));
  });

  it('comes back whole when the page closes in the middle of a change', () => {
    const draft = start(pair('Zo', ''));
    act(() => draft.current.change(draft.current.entries[1]!));
    act(() => draft.current.write({ word: '' }));
    expect(drafts.load(ME)).toEqual({ entries: [ANA, BOB, EVE], open: pair('Zo', '') });
  });

  it('keeps the place of a changed pair when an earlier one goes', () => {
    const draft = start();
    act(() => draft.current.change(draft.current.entries[2]!));
    act(() => draft.current.remove(draft.current.entries[0]!));
    act(() => draft.current.add());
    expect(draft.current.entries).toEqual([BOB, EVE]);
  });

  it('still says what the pair waiting aside misses', () => {
    const draft = start(pair('Zo', ''));
    act(() => draft.current.change(draft.current.entries[1]!));
    expect(draft.current.missing).toBe('clue-missing');
  });

  it('counts the pair waiting aside too, once nothing stands in its way', () => {
    drafts.save(ME, { entries: [ANA, BOB], open: pair('Ana', 'une autre') });
    const draft = write();
    act(() => draft.current.change(draft.current.entries[0]!));
    act(() => draft.current.write({ word: 'Léa' }));
    expect(draft.current.missing).toBeUndefined();
    expect(draft.current.ready.map((e) => e.word)).toEqual(['Léa', 'Bob', 'Ana']);
  });

  it('counts the open pair among the ready ones once it is complete', () => {
    const draft = start();
    act(() => draft.current.write(pair('Zoé')));
    expect(draft.current.ready.map((e) => e.word)).toEqual(['Ana', 'Bob', 'Eve', 'Zoé']);
  });
});

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameClient, GameEvent } from '@/application/game';
import type { Puzzle } from '@/domain';
import type { PlayerId } from '@/domain/game';
import { FOUND_WORDS_MS, useLobbySpeech } from '@/ui/components/lobby/useLobbySpeech';

// SALUT goes across, LEA down from its L, and DOS across further down.
const LETTERS: Record<string, string> = { '1,1': 'S', '1,2': 'A', '1,3': 'L', '1,4': 'U', '1,5': 'T', '2,3': 'E', '3,3': 'A', '5,1': 'D', '5,2': 'O', '5,3': 'S' };
const at = (...keys: string[]) => keys.map((key) => key.split(',').map(Number) as [number, number]).map(([row, column]) => ({ row, column }));
const definition = (row: number, col: number, arrow: 'right' | 'down') => ({ kind: 'definition' as const, position: { row, col }, clues: [{ text: 'x', arrow }] as const });
const puzzle: Puzzle = {
  id: 'p', title: 't', language: 'fr', width: 6, height: 6, hintsAllowed: 0, hintsRemaining: 0,
  cells: [
    definition(1, 0, 'right'), definition(0, 3, 'down'), definition(5, 0, 'right'),
    ...Object.keys(LETTERS).map((key) => { const [row, col] = key.split(',').map(Number) as [number, number]; return { kind: 'letter' as const, position: { row, col }, entry: '' as const }; }),
  ],
};
const SALUT = at('1,1', '1,2', '1,3', '1,4', '1,5');
const DOS = at('5,1', '5,2', '5,3');
const readLetterAt = (row: number, col: number) => LETTERS[`${row},${col}`] ?? '';
const [me, camille, lea] = ['me', 'camille', 'lea'] as unknown as PlayerId[];

function open({ inRace = false, locked = [] as ReturnType<typeof at> } = {}) {
  let tell: (event: GameEvent) => void = () => {};
  const client = { subscribe: (handler: typeof tell) => { tell = handler; return () => {}; } } as unknown as GameClient;
  const heard: string[] = [];
  const names = new Map([[me!, 'Mésange'], [camille!, 'Camille'], [lea!, 'Léa']]);
  const { unmount } = renderHook(() => useLobbySpeech(client, {
    localPlayerId: me!, inRace, puzzle, readLetterAt, announce: (text) => heard.push(text),
    pseudonymByPlayerId: names,
    lockedPositions: locked.map((p) => ({ ...p, lockedBy: lea! })),
  }));
  const event = (e: object) => act(() => tell(e as GameEvent));
  return {
    unmount, event, names,
    found: (lockedBy: PlayerId | undefined, positions: ReturnType<typeof at>) => event({ type: 'wordLocked', positions, lockedBy, lockedAt: '2026-12-31T10:00:00Z' }),
    after: (ms = FOUND_WORDS_MS) => { act(() => { vi.advanceTimersByTime(ms); }); return heard.splice(0); },
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('the words found, for a screen reader', () => {
  it('says who found which whole word, with the letters locked earlier', () => {
    const { found, after } = open({ locked: at('1,3', '2,3', '3,3') });
    found(camille, at('1,1', '1,2', '1,4', '1,5'));
    expect(after()).toEqual(['Camille a trouvé SALUT']);
  });

  it('says two words that one letter completed as two words', () => {
    const { found, after } = open();
    found(camille, [...SALUT, ...at('2,3', '3,3')]);
    expect(after()).toEqual(['Camille a trouvé SALUT et LEA']);
  });

  it('gathers words found in quick succession, without waiting for a pause that never comes', () => {
    const { found, after } = open();
    found(camille, SALUT);
    expect(after(FOUND_WORDS_MS - 100)).toEqual([]);
    found(lea, at('2,3', '3,3'));
    expect(after(100)).toEqual(['Camille a trouvé SALUT. Léa a trouvé LEA']);
    found(camille, DOS);
    expect(after()).toEqual(['Camille a trouvé DOS']);
  });

  it('says the word of the player at once, with what was waiting', () => {
    const { found, after } = open();
    found(me, SALUT);
    expect(after(0)).toEqual(['mot validé : SALUT']);
    found(camille, at('2,3', '3,3'));
    found(me, DOS);
    expect(after(0)).toEqual(['mot validé : DOS. Camille a trouvé LEA']);
    expect(after()).toEqual([]);
  });

  it('says both words of the player', () => {
    const { found, after } = open();
    found(me, [...SALUT, ...at('2,3', '3,3')]);
    expect(after(0)).toEqual(['mots validés : SALUT et LEA']);
  });

  it('says nothing of the others in a race, and still the word of the player', () => {
    const { found, after } = open({ inRace: true });
    found(camille, SALUT);
    expect(after()).toEqual([]);
    found(me, DOS);
    expect(after(0)).toEqual(['mot validé : DOS']);
  });

  it('does not complete a word of the player with the letters of another in a race', () => {
    const { found, after } = open({ inRace: true });
    found(camille, at('1,3'));
    found(me, at('2,3', '3,3'));
    expect(after()).toEqual([]);
  });

  it('still names a player who leaves before their word is said', () => {
    const { found, names, after } = open();
    found(camille, DOS);
    names.delete(camille!);
    expect(after()).toEqual(['Camille a trouvé DOS']);
  });

  it('names nobody when the finder is unknown', () => {
    const { found, after } = open();
    found('gone' as unknown as PlayerId, DOS);
    expect(after()).toEqual(['Un joueur a trouvé DOS']);
  });

  it('keeps the words of one player together', () => {
    const { found, after } = open();
    found(camille, SALUT);
    found(camille, DOS);
    found(camille, at('2,3', '3,3'));
    expect(after()).toEqual(['Camille a trouvé SALUT, DOS et LEA']);
  });

  it('leaves the end of the game, and the page left, their last word', () => {
    const { found, event, after, unmount } = open();
    found(camille, SALUT);
    event({ type: 'gameSolved' });
    expect(after()).toEqual([]);
    found(camille, DOS);
    unmount();
    expect(after()).toEqual([]);
  });
});

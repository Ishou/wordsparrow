import { describe, expect, it } from 'vitest';
import { readPastedLobbyCode } from '@/domain/game/lobbyCode';

describe('readPastedLobbyCode', () => {
  it.each([
    ['https://wordsparrow.io/join/A2B3C4', 'A2B3C4'],
    ['Viens jouer ! wordsparrow.io/join/a2b3c4?x=1', 'A2B3C4'],
    [' a2b 3c4\n', 'A2B3C4'],
    ['A2B-3C4', 'A2B3C4'],
    ['https://wordsparrow.io/lobby/7gQ2xK9p', null],
    ['https://wordsparrow.io/join/A2B', null],
    ['Bonjour tout le monde', null],
    ['A2B', null],
    ['', null],
  ])('reads %j as %j', (raw, code) => {
    expect(readPastedLobbyCode(raw)).toBe(code);
  });
});

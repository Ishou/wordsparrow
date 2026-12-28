import { describe, expect, it } from 'vitest';
import type { Player, PlayerId } from '@/domain/game';
import { foundBy } from '@/ui/play/foundBy';

const players = ['Moi', 'Léa', 'Tom', 'Noé'].map((pseudonym, seat) => ({ playerId: `p${seat}`, sessionId: `s${seat}`, pseudonym, seat }) as unknown as Player);
const by = (...seats: ReadonlyArray<number | undefined>) => foundBy({ locked: seats.map(() => true), seats }, players, 'p0' as PlayerId);

describe('foundBy', () => {
  it('names the one player whose letters make the word', () => {
    expect(by(1, 1, 1)).toEqual({ text: 'Trouvé par Léa', seat: 1 });
    expect(by(0, 0)).toEqual({ text: 'Trouvé par toi', seat: 0 });
  });

  it('names both players of a word that a crossing had begun, « toi » last', () => {
    expect(by(2, 1, 1)).toEqual({ text: 'Trouvé par Léa et Tom' });
    expect(by(0, 0, 1)).toEqual({ text: 'Trouvé par Léa et toi' });
  });

  it('counts the others past two, after the one with the most letters', () => {
    expect(by(2, 1, 1, 0)).toEqual({ text: 'Trouvé par Léa et 2 autres' });
  });

  it('says nothing of a word still open, nor of one with a letter nobody is known for', () => {
    expect(foundBy({ locked: [true, false], seats: [1, undefined] }, players, 'p0' as PlayerId)).toBeUndefined();
    expect(by(1, undefined)).toBeUndefined();
    expect(by(1, 7)).toBeUndefined();
  });
});

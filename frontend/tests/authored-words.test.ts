import { describe, expect, it } from 'vitest';
import { AUTHORED, entryProblem, gridFill, nameLeft, typeClue, typeWord, wordInCells } from '@/domain';

describe('a word in cells', () => {
  it.each([
    ['Léa', 'LEA', []],
    ['Belle-mère', 'BELLEMERE', [5]],
    ['Cœur d’or', 'COEURDOR', [5]],
    ['  aïe ', 'AIE', []],
    ['un  à-un', 'UNAUN', [2, 3]],
  ])('%s', (typed, letters, separators) => {
    expect(wordInCells(typed)).toEqual({ letters, separators });
  });

  it('holds only capitals, whatever is typed', () => {
    const ALPHABET = [...'aZéœÆßñ’\' --7@.☃'];
    for (let n = 0; n < 500; n += 1) {
      const typed = Array.from({ length: n % 24 }, (_, i) => ALPHABET[(n * 31 + i * i * 7 + i * n) % ALPHABET.length]).join('');
      const { word } = typeWord(typed);
      const { letters } = wordInCells(word);
      expect(letters).toMatch(/^[A-Z]*$/);
      expect(letters.length).toBeLessThanOrEqual(AUTHORED.maxLetters);
      expect(typeWord(word)).toEqual({ word, refused: undefined });
    }
  });

  it.each([['noel2', 'noel', 'digit'], ['a@b', 'ab', 'character'], ['Søren', 'Sren', 'character'], ['Ёлка', '', 'character'], ['un   —  deux', 'un deux', undefined], ['aujourd`hui', 'aujourd`hui', undefined], ['anticonstitutionnel', 'anticonstitutio', 'too-long'], ["a''".repeat(11), "a''".repeat(10), undefined]])('leaves out what cannot stand in a grid: %s', (typed, word, refused) => {
    expect(typeWord(typed)).toEqual({ word, refused });
  });
});

describe('a clue being typed', () => {
  it.each([
    ['Chien de Léa 🐶', 'Chien de Léa ', 'clue-character'],
    ['Cœur ❤️', 'Cœur ', 'clue-character'],
    ['Reine du tiramisu', 'Reine du tiramisu', undefined],
    ['e\u0301te\u0301', 'été', undefined],
    ['Son\u200B plat\tfétiche', 'Son plat fétiche', undefined],
    ['a'.repeat(40), 'a'.repeat(30), undefined],
  ])('%s', (typed, clue, refused) => {
    expect(typeClue(typed)).toEqual({ clue, refused });
  });
});

describe('a pair that cannot join the others', () => {
  const others = [{ word: 'Léa', clue: 'La fêtée' }];
  it.each([
    ['', '', 'word-missing'], ['a', 'x', 'word-too-short'], ['lea', 'x', 'same-word'], ['Bob', ' ', 'clue-missing'], ['Bob', 'la fetee !', 'same-clue'], ['Bob', '?', undefined], ['Bob', 'Le chat', undefined],
  ])('%s / %s', (word, clue, problem) => {
    expect(entryProblem({ word, clue }, others)).toBe(problem);
  });
  it('stops at the most a grid takes', () => {
    const full = Array.from({ length: AUTHORED.maxEntries }, (_, i) => ({ word: `A${String.fromCharCode(65 + i)}`, clue: `${i}` }));
    expect(entryProblem({ word: 'Bob', clue: 'x' }, full)).toBe('too-many');
  });
});

describe('the size a grid should need', () => {
  const words = (letters: number) => Array.from({ length: letters / 5 }, () => 'ABCDE');
  it.each([[0, 'small', false], [40, 'small', false], [45, 'medium', false], [60, 'medium', false], [65, 'large', false], [75, 'large', true]] as const)('%i letters', (letters, size, full) => {
    expect(gridFill(words(letters))).toMatchObject({ size, full, letters });
  });
  it('says from 70 letters that some words may not fit', () => {
    expect(gridFill(words(65)).tight).toBe(false);
    expect(gridFill(words(70)).tight).toBe(true);
  });
  it('grows for one long word', () => expect(gridFill(['anniversaires']).size).toBe('large'));
});

describe('the room left in the name of a grid', () => {
  it.each([['', 40], ['  Léa  ', 37], ['Le\u0301a', 37], ['🎂'.repeat(40), 0], ['a '.repeat(21), -1]])('%j leaves %i', (name, left) => {
    expect(nameLeft(name)).toBe(left);
  });
});

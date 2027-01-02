/** A word and its clue, as the author typed them (ADR-0132). */
export interface AuthoredEntry {
  readonly word: string;
  readonly clue: string;
}

export const AUTHORED = { minEntries: 3, maxEntries: 12, minLetters: 2, maxLetters: 15, maxWord: 30, maxClue: 30, maxName: 40 } as const;

/** How many more code points the name of a grid can take, counted as the server does once it has tidied the spaces. */
export const nameLeft = (name: string): number => AUTHORED.maxName - [...name.normalize('NFC').replace(/[\s\p{Z}]+/gu, ' ').trim()].length;

const APOSTROPHE = /['’‘ʼ`´]/;
const BREAKS = /[\s\p{Z}]+/gu;
const DASHES = /[‐-—−]/g;
const LIGATURES: Readonly<Record<string, string>> = { œ: 'oe', Œ: 'OE', æ: 'ae', Æ: 'AE' };

/** What the cells of a word hold, and before which of them a hyphen or a space stands. */
export interface WordInCells {
  readonly letters: string;
  readonly separators: readonly number[];
}

export function wordInCells(typed: string): WordInCells {
  const plain = typed.replace(/[œŒæÆ]/g, (c) => LIGATURES[c] ?? c).toUpperCase().normalize('NFD').replace(/[^A-Z -]/g, '');
  const parts = plain.split(/[ -]+/).filter(Boolean);
  const separators = parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join('').length);
  return { letters: parts.join(''), separators };
}

export type WordRefusal = 'digit' | 'character' | 'too-long';

const standsInAWord = (character: string) => character === ' ' || character === '-' || APOSTROPHE.test(character) || wordInCells(character).letters !== '';

/** Keeps what can stand in a grid; says what was left out, so that the page can. */
export function typeWord(typed: string): { readonly word: string; readonly refused?: WordRefusal } {
  const all = [...typed.normalize('NFC').replace(BREAKS, ' ').replace(DASHES, '-')];
  const word = all.filter(standsInAWord).join('').replace(/([ -])[ -]+/g, '$1').slice(0, AUTHORED.maxWord);
  if (wordInCells(word).letters.length > AUTHORED.maxLetters) return { word: firstLetters(word), refused: 'too-long' };
  const refused = all.every(standsInAWord) ? undefined : /\d/.test(typed) ? 'digit' : 'character';
  return { word, refused };
}

export type ClueRefusal = 'clue-character';

const PICTURES = /\p{Extended_Pictographic}|\p{Regional_Indicator}|[\u{10000}-\u{10FFFF}]/gu;
const UNSEEN = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}\uFE0F]/gu;

/** A clue as its cell can show it: the font of the grid has no emoji, and unseen characters could disguise it. */
export function typeClue(typed: string): { readonly clue: string; readonly refused?: ClueRefusal } {
  const plain = typed.normalize('NFC').replace(BREAKS, ' ').replace(UNSEEN, '');
  const clue = plain.replace(PICTURES, '');
  return { clue: clue.slice(0, AUTHORED.maxClue), refused: clue === plain ? undefined : 'clue-character' };
}

function firstLetters(word: string): string {
  let kept = word;
  while (wordInCells(kept).letters.length > AUTHORED.maxLetters) kept = kept.slice(0, -1);
  return kept;
}

export type EntryProblem = 'word-missing' | 'word-too-short' | 'clue-missing' | 'same-word' | 'same-clue' | 'too-many';

// Two clues that read the same are one, whatever their accents and marks; the server decides on plurals.
const asRead = (clue: string) => clue.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim() || clue.trim();
const sameClue = (a: string, b: string) => asRead(a) === asRead(b);

/** Why a pair cannot join the others yet; nothing when it can. */
export function entryProblem(entry: AuthoredEntry, others: readonly AuthoredEntry[]): EntryProblem | undefined {
  const { letters } = wordInCells(entry.word);
  if (letters.length === 0) return 'word-missing';
  if (letters.length < AUTHORED.minLetters) return 'word-too-short';
  if (others.some(({ word }) => wordInCells(word).letters === letters)) return 'same-word';
  if (entry.clue.trim() === '') return 'clue-missing';
  if (others.some(({ clue }) => sameClue(clue, entry.clue))) return 'same-clue';
  return others.length >= AUTHORED.maxEntries ? 'too-many' : undefined;
}

export type GridFill = 'small' | 'medium' | 'large';
const ROOM: ReadonlyArray<{ readonly size: GridFill; readonly letters: number; readonly longest: number }> = [
  { size: 'small', letters: 40, longest: 9 },
  { size: 'medium', letters: 60, longest: 11 },
  { size: 'large', letters: 75, longest: AUTHORED.maxLetters },
];

// From here on, whether every word finds its place depends on the draw.
const TIGHT_FROM = 70;

/** The grid these words should need, and how much of it they take. An estimate: the server decides. */
export function gridFill(words: readonly string[]): { readonly size: GridFill; readonly room: number; readonly letters: number; readonly full: boolean; readonly tight: boolean } {
  const lengths = words.map((word) => wordInCells(word).letters.length);
  const letters = lengths.reduce((sum, n) => sum + n, 0);
  const longest = Math.max(0, ...lengths);
  const { size, letters: room } = ROOM.find((r) => letters <= r.letters && longest <= r.longest) ?? ROOM[ROOM.length - 1]!;
  return { size, room, letters: Math.min(letters, room), full: size === 'large' && letters >= room, tight: letters >= TIGHT_FROM };
}

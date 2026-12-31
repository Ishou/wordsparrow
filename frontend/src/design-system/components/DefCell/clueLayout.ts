import { CLUE_WIDTHS } from './clueWidths.ts';

// All lengths are for a cell of 56 px, and grow with it.
export const CLUE_CELL_PX = 56;
export const CLUE_LINE_HEIGHT = 1.02;
const ROOM_ACROSS = 50.5;
// Under 10 px, going closer to the edge reads better than smaller letters.
const ROOM_ACROSS_SMALL = 52.6;
const ROOM_DOWN = { whole: 53.2, half: 25.4 } as const;
export const MAX_LINES = 4;

const KEPT_WHOLE = false;
const CUT_ALLOWED = true;
// In order of preference: a word is cut only when the clue does not fit whole at 11 px.
const ATTEMPTS = [
  [13, KEPT_WHOLE],
  [11.5, KEPT_WHOLE],
  [11, KEPT_WHOLE],
  [13, CUT_ALLOWED],
  [11.5, CUT_ALLOWED],
  [10, KEPT_WHOLE],
  [10, CUT_ALLOWED],
  [9, KEPT_WHOLE],
  [9, CUT_ALLOWED],
] as const;
// Beyond any clue of the dictionary: better tiny than cut off.
const SMALLER_STILL = [8, 7, 6, 5];

export interface ClueLayout {
  readonly size: number;
  readonly lines: readonly string[];
}

const widthOf = new Map(Object.entries(CLUE_WIDTHS).flatMap(([width, chars]) => [...chars].map((char) => [char, Number(width) / 1000] as const)));
// A character the font lacks is drawn by another one, so count it wide.
const UNKNOWN_WIDTH = 0.85;

/** Width of each start of a text set in the clue font, as a multiple of its size. */
function widthsUpTo(text: string): readonly number[] {
  const widths = [0];
  for (let i = 0; i < text.length; i += 1) widths.push(widths[i] + (widthOf.get(text[i]) ?? UNKNOWN_WIDTH));
  return widths;
}
const HYPHEN_WIDTH = widthOf.get('-') ?? UNKNOWN_WIDTH;

export const clueWidth = (text: string): number => widthsUpTo(text)[text.length];

const VOWEL = /[aeiouyàâäéèêëîïôöùûüÿœæ]/i;
const INSEPARABLE = /^(?:[bcdfgkptv][lr]|[cpt]h|gn)$/i;
const SHORTEST_CUT_WORD = 6;
const SHORTEST_PIECE = 3;
// Not a spoken syllable: « musi-que » is never cut there.
const MUTE_ENDING = /^[^aeiouyàâäéèêëîïôöùûüÿœæ]+u?es?$/i;
const RUDE_PIECES = new Set(['con', 'cul']);

/** Offsets where a French word may be cut: before the consonant that opens a syllable. */
export function syllableCuts(word: string): readonly number[] {
  const start = Math.max(word.lastIndexOf('’'), word.lastIndexOf('\'')) + 1;
  const letters = word.slice(start).match(/^\p{L}+/u)?.[0] ?? '';
  if (letters.length < SHORTEST_CUT_WORD || letters === letters.toUpperCase()) return [];
  const isVowel = (i: number): boolean => VOWEL.test(letters[i]);
  const cuts: number[] = [];
  for (let vowel = 1; vowel < letters.length; vowel += 1) {
    if (!isVowel(vowel) || isVowel(vowel - 1)) continue;
    const cut = INSEPARABLE.test(letters.slice(vowel - 2, vowel)) ? vowel - 2 : vowel - 1;
    if (cut < SHORTEST_PIECE || letters.length - cut < SHORTEST_PIECE) continue;
    if (RUDE_PIECES.has(letters.slice(0, cut).toLowerCase()) || MUTE_ENDING.test(letters.slice(cut))) continue;
    // A lone x between two vowels belongs to both syllables.
    if (letters[cut].toLowerCase() === 'x' && isVowel(cut - 1)) continue;
    cuts.push(start + cut);
  }
  return cuts;
}

interface Break {
  readonly end: number;
  readonly next: number;
  readonly cutsWord: boolean;
}

function breaksOf(text: string): readonly Break[] {
  const breaks: Break[] = [];
  for (const { 0: word, index } of text.matchAll(/\S+/g)) {
    const detached = /^[?!:;»%]/.test(word) || text.slice(0, index).trimEnd().endsWith('«');
    if (index > 0 && !detached) breaks.push({ end: text.slice(0, index).trimEnd().length, next: index, cutsWord: false });
    let from = index;
    for (const piece of word.split(/(?<=\p{L}-)(?=\p{L})/u)) {
      if (from > index) breaks.push({ end: from, next: from, cutsWord: false });
      for (const cut of syllableCuts(piece)) breaks.push({ end: from + cut, next: from + cut, cutsWord: true });
      from += piece.length;
    }
  }
  return breaks;
}

interface Split {
  readonly lines: readonly string[];
  readonly cuts: number;
  readonly widest: number;
}

const better = (a: Split, b: Split | undefined): boolean =>
  b === undefined ||
  a.cuts < b.cuts ||
  (a.cuts === b.cuts && (a.lines.length < b.lines.length || (a.lines.length === b.lines.length && a.widest < b.widest)));

/** The split with the fewest cut words, then the fewest lines, then the most even ones. */
function bestSplit(text: string, upTo: readonly number[], breaks: readonly Break[], room: number, maxLines: number): Split | undefined {
  let best: Split | undefined;
  const search = (from: number, nextBreak: number, so: Split): void => {
    const last = upTo[text.length] - upTo[from];
    if (last <= room) {
      const done = { lines: [...so.lines, text.slice(from)], cuts: so.cuts, widest: Math.max(so.widest, last) };
      if (better(done, best)) best = done;
    }
    if (so.lines.length + 1 >= maxLines) return;
    for (let i = nextBreak; i < breaks.length; i += 1) {
      const { end, next, cutsWord } = breaks[i];
      const width = upTo[end] - upTo[from] + (cutsWord ? HYPHEN_WIDTH : 0);
      if (width > room) return;
      const line = text.slice(from, end) + (cutsWord ? '-' : '');
      search(next, i + 1, { lines: [...so.lines, line], cuts: so.cuts + Number(cutsWord), widest: Math.max(so.widest, width) });
    }
  };
  search(0, 0, { lines: [], cuts: 0, widest: 0 });
  return best;
}

/** Lines of a clue in a given room, a multiple of the text size; undefined when it does not fit. The printed sheet has sizes of its own (ADR-0136). */
export function clueSplitter(clue: string): (room: number, maxLines: number, cutAllowed: boolean) => Split | undefined {
  const text = clue.trim().replaceAll(/[ \t\n]+/g, ' ');
  const upTo = widthsUpTo(text);
  const breaks = breaksOf(text);
  const whole = breaks.filter(({ cutsWord }) => !cutsWord);
  return (room, maxLines, cutAllowed) => bestSplit(text, upTo, cutAllowed ? breaks : whole, room, maxLines);
}

/** Text size and lines of a clue, alone in its cell or sharing it. */
export function layoutClue(clue: string, box: keyof typeof ROOM_DOWN): ClueLayout {
  const splitClue = clueSplitter(clue);
  const attempts = [...ATTEMPTS, ...SMALLER_STILL.map((size) => [size, CUT_ALLOWED] as const)];
  for (const [size, cutAllowed] of attempts) {
    const maxLines = Math.min(MAX_LINES, Math.floor(ROOM_DOWN[box] / (size * CLUE_LINE_HEIGHT)));
    const split = splitClue((size < 10 ? ROOM_ACROSS_SMALL : ROOM_ACROSS) / size, maxLines, cutAllowed);
    if (split) return { size, lines: split.lines };
  }
  return { size: SMALLER_STILL[SMALLER_STILL.length - 1], lines: [clue.trim()] };
}

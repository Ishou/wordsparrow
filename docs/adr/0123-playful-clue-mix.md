# ADR-0123: Playful clue mix

## Status
Accepted

## Context
Clues are correct but read like a dictionary. Measured against three printed
grids from a daily newspaper (209 clues):

| | Newspaper | Corpus |
|---|---|---|
| Median length | 15 characters | 20 |
| One-word clues | 21 % | 5 % |
| Clues starting with *Il / Elle / On / C'est* | 7 % | 0.5 % |
| Wordplay or idiom (hand-labelled) | about 18 % | near 0 on generated grids |
| Longer than 25 characters | 9 % | 2 % |

None of the printed wordplay carried a `?`. The style guide forbade the pronoun
subject, required the `?`, and capped every clue at 25 characters, so it ruled
out the style we want.

Clues are drawn uniformly among a word's candidates, so 86 playful clues added to
a corpus of 82,000 clued words gave 0.1 playful clue per grid. The 300 most
frequent answers fill about 28 % of a grid, and the first 1,000 nearly half.

## Decision
- **Playful clues are a themed overlay**, `words/themed/playful.csv` in the private
  corpus. The main corpus format does not change, and an older binary ignores the
  file.
- **The filler takes a playful clue first**, up to `width × height / 20` per grid
  (6 at 11×11, 9 at 15×12, 28 at 28×20), about one clue in five. Past the cap it
  falls back to plain clues.
- **Among plain clues it keeps the shorter of two random draws.** Terse clues win
  more often and no clue is excluded.
- **An overlay word keeps its part of speech.** The loader dropped it, and the
  filler ranks a word without one last, which hid every overlay word.
- **Playful clues are authored and reviewed**, never emitted by the generation
  lane. They may use a pronoun subject, need no `?`, and may reach 35 characters.
  Each must rest on a real idiom or second meaning, must not name the link, and
  must not state as certain what is only sometimes true.
- Coverage grows from the most frequent answers down.

## Evidence
Production corpus with 204 playful clues, on-demand path:

| Size | Playful per grid | Share | Mean word length, before → after |
|---|---|---|---|
| 11×11 | 2.9 | 9 % | 5.40 → 5.41 |
| 15×12 | 5.1 | 10 % | 5.13 → 5.14 |
| 28×20 | 21.5 | 12 % | not measured before |

## Consequences
- The share stays below the cap until more frequent answers have a playful clue.
- A word with one playful clue shows it each time until the cap or the clue
  cooldown intervenes, so frequent answers need several.
- The newspaper sample is small, comes from one publisher, and its wordplay was
  labelled by one reader. A magazine grid measured alongside had no wordplay at all:
  the target is a style choice.

## Amendment (2026-12-29): letters taken from a word are not playful clues

### Context
Twenty-two playful clues only pointed at letters inside another word ("the end of
such a word"). All of them sat on two-letter answers, the most common ones in a grid,
and a playful clue is always taken first, under a cap shared with every other playful
clue. A 15×12 grid carried 1.17 of them on average, and 31 % of grids had two or more.

### Decision
- These clues form one genre, so a grid holds **at most one** (ADR-0031, amendment of
  2026-12-29), whatever its size.
- They live in the main corpus, not in the playful overlay, and are drawn like any
  plain clue.
- The label is explicit in the data. Wording is not enough to tell them apart: the edge
  of the sea is a real definition of a coast.

### Consequences
- 0.49 per 15×12 grid on average, and never two.
- Playful clues go from 7.0 to 6.2 per 15×12 grid, further below the target of one in five.

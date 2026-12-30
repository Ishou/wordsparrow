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

## Amendment (2026-12-30): the clues of a word take turns

### Context
A playful clue was taken whenever one was free. In 1,600 simulated dailies it won 93 % of
the draws against a rested plain clue. Among the words seen six times or more in 200 days
that have a playful clue, 61 % of the clues were never shown. Writing one more plain clue
for such a word changed nothing: 17 of them came up 4 times in 200 days, all together.

The maintainer also finds the grids harder than printed ones, and prefers fewer playful
clues.

### Decision
- **A word shows the clue that was shown longest ago**, among its playful and non-themed
  clues. A clue never shown comes first of all.
- **A playful clue only breaks ties.** The cap of `width × height / 20` stays.
- **The calendar is the memory.** The daily generation reads the stored grids of the 90 days
  before and after the date, and counts the days to the nearest one that shows each clue.
  No new table. The rest of 14 to 20 days (ADR-0031) stays a refusal on top of this.
- **Without a calendar, playful and plain clues are drawn alike**, still keeping the shorter
  of two draws. This covers grids made on demand and grids made from a player's own words.
  A session or an account keeps only its short cooldown (ADR-0031), too short to rotate on.
- The target of one playful clue in five is dropped. The share follows from the corpus.

### Consequences
Production corpus, 15×12, 8 chains of 200 consecutive dailies after 30 days of warm-up, same
seeds:

| | Playful first | In turn |
|---|---|---|
| Appearances of the 50 most repeated clues | 339 | 246 |
| Clues seen in the 30 previous days | 8.6 % | 2.0 % |
| Clues never shown, for frequent words with a playful clue | 61 % | 31 % |
| Playful clues per grid | 7.1 | 4.3 |
| Failed grids, or grids without any cooldown | 0 | 0 |
| Median CPU time | 0.13 s | 0.12 s |

Without a calendar:

| Size | Grids | Playful per grid, before → after |
|---|---|---|
| 11×11 | 200 | 4.7 → 1.3 |
| 15×12 | 200 | 8.1 → 2.8 |
| 28×20 | 40 | 28.0 → 14.2 |

- A new clue now lowers repetition: the 17 plain ones above come up 20 times in 200 days
  instead of 4.
- Each generated date reads up to 180 stored grids instead of 40, one query each, offline: a
  forced run of seven days makes about 1,260. One query over the range can replace them if it
  ever counts.
- Past the 14 to 20 days of the refusal, a stored grid that cannot be read is skipped.
- A date served without any cooldown, as a last resort, does not rotate either.
- The rotation knows a clue by its text: one that is reworded counts as never shown.
- A word absent for 90 days still opens with its playful clue.

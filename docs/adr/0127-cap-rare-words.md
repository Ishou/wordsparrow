# ADR-0127: Cap on rare words

## Status
Accepted

## Context
Players find grids discouraging when several answers are words they have never
met. The generator had no notion of it: a 15×12 grid carried 2.65 such words on
average, and up to 6.

The corpus `frequency` column cannot tell them apart. Most clued rows hold a
placeholder, common and rare words alike.

Written frequency from an outside source separates the extremes but not the
middle: household words (*lasagne*, *essorer*, *grommeler*) are as infrequent in
text as technical ones.

## Decision
- **Rarity is a judged list**, `words/rare-lemmas.txt` in the private corpus, one
  accented lemma per line. A listed lemma tags all its forms with the `rare` theme.
- **At most one rare word per grid**, through the existing theme caps. None at all
  would remove letter patterns the filler needs and some of the pleasure of learning.
- **A row that already has a theme keeps it**, and a missing file means no cap.
- **Frequency only shortlists candidates.** `wordfreq` (data CC BY-SA 4.0) was run
  locally to pick the 6,300 least frequent lemmas to read. No value from it is
  stored or shipped. ADR-0058 carries its matrix row.

## Evidence
Production corpus, 60 seeds per setting at 15×12, fill only, no distillation:

| Cap | Rare words per grid | Failures | Mean word length |
|---|---|---|---|
| none | 2.65 | 0 | 4.82 |
| 2 | 1.75 | 0 | 4.84 |
| 1 | 1.10 | 0 | 4.76 |

A count above the cap comes from words that also have an ordinary clue.

## Consequences
- The list reflects one reader's judgement. Correcting it is a one-line edit in the
  corpus, live at the next worker run.
- Words above the shortlist threshold are not covered until someone adds them.
- The cap is the same for every size, so large grids get proportionally fewer.

## Amendments

### A rare word stays rare under a playful clue (2026-12-31)

A listed word that also has a playful clue escaped the cap: its playful clue is chosen first
(ADR-0123) and does not carry the `rare` theme. One daily in four held more than one listed
word.

- **The cap counts the word, not the clue.** A word with a `rare` clue and no ordinary one is
  rare whichever of its clues is shown. It uses the `rare` place on top of the place of any
  theme that its clue has.
- **A word that also has an ordinary clue is not rare**, as before.
- **The list grows from 763 to 998 lemmas**, after the most placed long words were read. Words
  that printed grids use often were left out.

Production corpus, 200 dailies at 15×12 with the daily cooldown, all filled:

| | Rare words per grid | Grids with more than one | Most in a grid | Median CPU | p95 |
|---|---|---|---|---|---|
| 763 lemmas, before | 1.25 | 52 | 4 | 311 ms | 1.6 s |
| 763 lemmas, after | 0.97 | 6 | 2 | 248 ms | 1.5 s |
| 998 lemmas, before | 1.34 | 61 | 3 | 285 ms | 1.8 s |
| 998 lemmas, after | 0.99 | 6 | 2 | 264 ms | 2.1 s |

The grids still above one hold a listed word that the corpus also tags as an abbreviation or
an acronym: a row that already has a theme keeps it.

On demand, with both changes, 11×11 fills all 200 grids as before. At 28×20, 12 library fills
in 60 failed against 8, and the median went from 2.9 to 3.6 s; the sample is too small to tell
this from chance.

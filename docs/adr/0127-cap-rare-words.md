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

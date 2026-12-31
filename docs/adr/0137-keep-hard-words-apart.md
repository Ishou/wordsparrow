# ADR-0137: Keep hard words apart

## Status
Accepted. Extends ADR-0127.

## Context
Crossings are what make an unknown word findable. ADR-0127 caps the rarest words,
but a grid holds about three words that many players may not know or not find, and in
42% of the dailies two of them crossed: each needed the other. A second trap is a
letter between two clue cells, which no crossing word gives. One daily in two had a
hard word with such a letter.

A few words are out of reach for nearly everybody. One rare word per grid still let
one of them into a daily now and then.

## Decision
Two more judged lists in the private corpus, one accented lemma per line, matched
against the lemma of each row, or its surface when it has none. So a list touches one meaning and leaves its homographs.

- **`words/never-daily-lemmas.txt`**: its rows carry the `obscure` theme, over any other
  theme they have. Dailies cap it at 0. Elsewhere such a word counts as rare.
- **`words/hard-lemmas.txt`**: a surface is hard when every clued row behind it is listed
  there or in `rare-lemmas.txt`. In a library fill of 400 cells or fewer, two hard words
  never cross, and a hard word never holds a letter between two clue cells. The
  edges of the grid are exempt: the top row and the left column alternate clues and letters
  by design, and a letter of the last row or column has a single clue cell beside it.
- **A missing file means no rule**, as for `rare-lemmas.txt`.

**What gives way when a grid cannot be filled**, in this order:

1. The layout: three are tried with every rule, nine for a daily (amendment below).
2. On the last, together: hard words apart, the cap on plurals, the ban on long
   conjugations (ADR-0117).
3. The layout library: a layout is distilled on the spot, without those three rules.
4. The clue cooldown (ADR-0117).

`layout_library_filled` says with `rules_lifted` when step 2 was needed. If all four steps
fail, the worker tries the day again, then reports `daily_generation_exhausted`, as before.

The cap on rare words and the ban on obscure ones never give way in a daily.

## Alternatives
- **Fewer letters between two clue cells in every layout.** Only 13 of the 49 layouts (before the eight added below) at
  15×12 hold five or fewer, and the shapes would repeat.
- **Rejecting a finished grid that breaks the rule.** The search would start again from
  nothing. Narrowing the crossing words as soon as a hard word is placed costs nothing
  measurable.
- **Listing surfaces.** A list of forms would ban the everyday homograph as well.

## Evidence
200 dailies at 15×12 with the clue cooldown, same corpus. The last row adds the eight layouts
below:

| | Dailies where hard words cross | Hard words per grid | Hard words with a letter between two clue cells, per grid | Median CPU | p95 | Slowest |
|---|---|---|---|---|---|---|
| no hard list, 49 layouts | 42% | 3.27 | 0.50 | 0.29 s | 1.9 s | 2.5 s |
| hard list, 49 layouts | 1.5% | 2.54 | 0.01 | 0.38 s | 1.9 s | 2.9 s |
| hard list, 57 layouts | 2.5% | 2.48 | 0.03 | 0.30 s | 1.9 s | 2.4 s |

All days filled and none broke the cooldown. About one fill in twenty needed step 2, which is
where the crossings left come from. An earlier run of the same size had one day at 50 s, when
no layout filled and one was distilled; that also happened before the rule, up to 92 s. The
daily job has 90 minutes. On demand at 11×11, 300 grids filled with and without the list,
median 0.27 s against 0.24 s.

**Eight more layouts at 15×12**, mined and refined with the usual tools (ADR-0117) and kept
because they hold at most five letters between two clue cells. That makes 21 of 57 instead of
13 of 49, so a hard word has more places to go. None shares more than 58% of its inner clue
cells with another layout.

## Consequences
- The lists are one reader's judgement. Correcting one is a one-line edit in the corpus.
- A wrong lemma in the corpus now has a visible effect: it can keep a common word out.
- Grids above 400 cells keep hard words where they fall.

## Amendment (2026-12-31): more layouts for a daily

Two of the first six dailies made under this rule took the last layout, against one in twenty in the
bench. An attempt stops after 1.5 s of wall time, so a slow or cold machine loses more of them. The
bench now starts a fresh process every six days, with the real neighbors' clues as cooldown, and shortens
the limit to stand for a slower machine (180 days per row):

| Machine speed | Rules lifted, 4 layouts | 6 layouts | 10 layouts | Slowest day at 10, in time of that machine |
|---|---|---|---|---|
| as the bench | 1.7% | 0% | 0% | 5 s |
| half | 12.8% | 0.6% | 0% | 12 s |
| a quarter | 27.2% | 12.2% | 3.3% | 18 s |

The first day after a start is the worst: 17 in 30 at a quarter of the speed with four layouts.
**A daily now tries ten layouts**, the tenth without the rules. On demand keeps four, because a
player waits. A longer limit per attempt was not chosen: it also lengthens the attempts
that cannot succeed.

## Amendment (2026-12-31): fourteen more layouts

Fourteen layouts at 15×12, again with at most five letters between two clue cells: 35 of 71 now.
None shares more than 58% of its inner clue cells with another. Twelve others were left out for their
looks: clue cells that touch in several places, a staircase of four, or no clue cell in the top right corner.

200 dailies per row, ten attempts, a fresh process every six days:

| | Rules lifted | Same, at half speed | Hard words per grid | Median | p95 | Slowest |
|---|---|---|---|---|---|---|
| 57 layouts | 0 | 1 day | 2.42 | 0.7 s | 3.0 s | 5.1 s |
| 71 layouts | 0 | 2 days | 2.60 | 0.8 s | 2.6 s | 4.3 s |
| only the 35, none twice in 21 days | 0 | 0 | 2.68 | 0.8 s | 2.9 s | 5.7 s |

At full speed hard words never cross and never hold a letter between two clue cells, in any row. The gain is in shapes, and for
the other words: a grid from the 35 has 3.8 such letters on average, one from the 71 has 6.1.

Layouts are drawn at random, so on 27% of the days the shape is one of the previous 20 days,
sometimes the day before. Drawing dailies only from the 35, minus the shapes of the last 20 days, still fills
every day. The next amendment does it.

## Amendment (2026-12-31): a daily does not repeat a recent shape

A daily leaves out every shape that a daily within 20 days before or after shows. Among the others, the layouts with
at most five trapped letters (between two clue cells) are tried first, and the rest complete the ten attempts,
so no word rule is lifted before nine unseen shapes were tried. When every shape was seen, it draws from all of them.

The shapes are read from the clue cells of the stored grids already loaded for the clue cooldown, so nothing new
is stored. On demand still draws from every layout.

The real job on 200 days in a row, stored in memory: all filled, the word rules never lifted, no
shape back before 21 days, 3.9 trapped letters per grid instead of 6.1. Median fill 0.7 s, p95 3.0 s, slowest
7.7 s.

A day remade between two full sides has only three to six layouts of the first kind left. Without the others to complete
them, the rules were lifted on 5 of 160 such days; with them, on none, and no shape came back within 20 days.
In another run of 40, one day filled no layout at all and was distilled in 149 s without the clue cooldown.

The library must keep more than 20 layouts with few trapped letters; a test asks for 30.

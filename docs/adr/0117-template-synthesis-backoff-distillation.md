# ADR-0117: Template Synthesis + Backoff Distillation for Long-Word-Rich Grids

## Status
Proposed

## Context
The ADR-0039 generator produces grids by seeding a black-cell layout, then
filling it with a CSP, then **perturbing** (adding black cells) whenever a
sparse seed fails to fill within budget. That perturbation loop is load-bearing
for fillability but it *densifies* and *clusters* the layout — converging on
~24–26% black with a ~25–37% two-letter-word share. Published French *mots
fléchés* are airier (~18%) and longer-worded (mean ~5.3, few 2-letter words).

A long investigation (in-session, on the real production corpus) established:

- **Word count is a layout property, not a fill-order one.** MRV/LCV fill is
  length-agnostic; "place long words first" cannot change which lengths exist.
  Confirmed by measurement and by the ADR-0015→0039 history (greedy word-first
  construction and deterministic slot-plans were both abandoned for exactly this
  reason). ADR-0114-era best-of-N-by-coverage is near the *ceiling of the
  stochastic seeder*, not a fundamental limit.
- **Forcing long structure backfires.** Raising anchor counts / adding vertical
  anchors (built and measured) yields *fewer* long words and slower generation —
  the ADR-0095 densification trap, now confirmed on both axes.
- **A real magazine template fills from our corpus with zero perturbation**, and
  fills in **unlimited distinct ways** (30/30 sampled solutions distinct; ~12
  distinct words per slot). So a single fillable template is an inexhaustible
  puzzle source; a small library gives large variety.
- **We can synthesize professional-quality templates at any size.** A
  build-checked "spread" constructor (anti-clustered blacks, run-length capped)
  produces valid templates matching the magazine profile (≈18% black, mean word
  length ≈6, <13% two-letter). Generalizing to any grid size required a
  **structural lexicon** (padded to cover every length via `Lexicon(maxLen=…)`)
  so the corpus-length constraint never nulls the mid-construction build check —
  only genuine structural validity gates placement.
- **The binding limit is the corpus, not the generator.** Synthesized rich
  templates fill only where the vocabulary supports the crossings. Measured on
  the real corpus, **backoff distillation** (start from a dense fillable grid,
  remove black cells one at a time keeping only removals that *still fill*)
  reaches a **fillable 22×15 frontier of ~18.5% black / mean 5.16 / 12%
  two-letter** — essentially magazine quality. The residual gap to the ideal is
  specific missing short forms (bare 3-letter inflections like MET/LUE/SEL/…),
  addressed by ADR-0117's companion corpus enrichment.

## Decision
Adopt a **template-first** generation path alongside the ADR-0039 generator:

1. **`TemplateSynthesizer`** (`grid:domain`) — builds valid, airy, run-capped
   black-cell templates for any size, build-checked throughout against a
   structural (all-length-padded) lexicon. No perturbation, no geometric
   fallback.
2. **Backoff distillation** — given a dense fillable grid, greedily whiten black
   cells, keeping a removal only if the board still fills (real corpus). Yields
   the airiest fillable template at a given size. Runs offline.
3. **Template library** — mine fillable templates offline (rejection-sample /
   distill), store them; at request time pick a library template and fill it
   (best-of-N-by-coverage on top). Because one template fills unlimited ways, a
   small library (tens of shapes) suffices.
4. **Corpus enrichment** — admit the common bare short (3-letter) inflected forms
   the fill starves for; they are dropped today by inflection admission.

Rollout is **daily-path first** (latency-tolerant, offline mining), then a
library for the on-demand path.

## Consequences
- Daily grids become airier and longer-worded (magazine-like) without the
  densification trap, at the cost of an offline mining/distillation step.
- The library decouples expensive fillability search (offline, once per shape)
  from request-time fill (cheap, unlimited variety per shape).
- Adds a structural-lexicon construction technique reusable elsewhere.
- Fill quality at larger sizes tracks corpus richness — enrichment is now a
  first-class lever with a measurable target (the backoff-frontier gap).

## Rejected (measured, not speculative)
- **Fill-order "long words first"** — cannot change word count (slots are
  pre-fixed); proven irrelevant.
- **More/vertical anchoring** — densifies, fewer long words (both axes measured).
- **Greedy word-first construction** — the pre-ADR-0015 generator; abandoned for
  structural-validity and commit-before-fillable failure (ADR-0015/0039).
- **Structural-only distillation** (ADR-0095 `LayoutDistiller`) — thinned without
  a fill check, produced unfillable boards. Backoff distillation differs by
  fill-checking *every* removal.

## Amendment (2026-12-23): side-by-side blacks are removed first

Backoff distillation tries black cells in order of how many side-by-side pairs
they form, not in scan order. Pairs inside the grid weigh more than pairs
touching the outer rows and columns, and the order is recomputed after every
attempt.

Four published grids average 0.1 interior pairs and 0.9 edge pairs per 100
cells. In scan order, distilled grids matched them at the edges but left
0.9–1.5 pairs per 100 cells inside. Those interior blacks were structurally
removable, but the board no longer filled: earlier removals of isolated blacks
had used up the fill slack.

Measured on identical seeds and the production corpus, without cooldown:

| Size (grids) | Order | Interior pairs /100 | Edge pairs /100 | Black | Mean length | 2-letter | Mean time |
|---|---|---|---|---|---|---|---|
| 15×12 (20) | scan | 1.14 | 1.03 | 18.3% | 5.44 | 14.2% | 37 s |
| 15×12 (20) | pairs first | 0.11 | 1.11 | 18.2% | 5.33 | 17.0% | 49 s |
| 12×15 (8) | scan | 1.46 | 0.83 | 17.7% | 5.47 | 12.3% | 36 s |
| 12×15 (8) | pairs first | 0.28 | 0.62 | 17.5% | 5.33 | 15.8% | 36 s |
| 22×15 (5) | scan | 1.45 | 0.73 | 18.7% | 5.23 | 15.2% | 110 s |
| 22×15 (5) | pairs first | 0.42 | 0.67 | 18.5% | 5.10 | 16.6% | 107 s |

The cost is about 0.1 letters of mean length and 1–4 points of two-letter
share. The fill check, the structural gate and the local-optimum guarantee are
unchanged. The on-demand generator does not distil and is unaffected.

Moving one black of a surviving pair to a nearby cell removed every interior
pair on 10 grids at 15×12, but took about 60% longer; rejected for now.

## Amendment (2026-12-24): the on-demand library ships with the code

The on-demand path fills a mined layout at request time. Layouts live in
`grid/infrastructure/src/main/resources/layouts/<W>x<H>.txt`; they hold no
words, so ADR-0097 does not apply. A request picks a random layout, tries up to
three others when it does not fill, then falls back to the dense generator.
Clue cooldown applies unchanged.

**A distilled layout does not fill in unlimited ways.** Distillation stops at the
edge of what fills, where few solutions remain: 20 fills of one 9×9 layout used
25 different words in total. The miner (`LayoutMiner`,
`grid-worker --mine-layouts`) therefore:

1. keeps a removal only if four fills succeed and at least 70% of their words
   differ;
2. then walks back from the last removal to the first layout where at least 19
   of 20 fresh fills succeed and two fills share at most 25% of their words on
   average and never more than half.

**The fill opens on random words.** The solver scores candidate words and takes
the best, so on a fixed layout it nearly always opens on the same word and the
rest follows. The library path takes its first 10 words at random instead
(`randomOpenings`). On the same layouts, pairs of fills sharing over half their
words went from 20.5% to 1.1% (11×11), 32.9% to 0.6% (15×12) and 13.5% to 0.2%
(28×20). Daily generation keeps scored openings.

**Sizes.** 11×11, 15×12 and 28×20 only. 5×5 has a single valid layout, 7×7
distils to one shape, and at 9×9 the dense best-of-16 generator is airier and
longer-worded than the library.

Measured on the production corpus, 12 to 150 grids per row:

| Size | Path | Black | Mean length | ≤3 letters | Median time |
|---|---|---|---|---|---|
| 11×11 | dense best-of-16 | 20.2% | 4.97 | 35% | 249 ms |
| 11×11 | library (37 layouts) | 18.7% | 5.34 | 21% | 15 ms |
| 15×12 | dense best-of-16 | 20.8% | 4.95 | 34% | 432 ms |
| 15×12 | library (52 layouts) | 19.7% | 5.09 | 31% | 43 ms |
| 28×20 | dense best-of-16 | 23.5% | 4.30 | 46% | 2,972 ms |
| 28×20 | library (53 layouts) | 21.3% | 4.47 | 44% | 238 ms |

Two games on random library layouts share 1–14% of their words, the same range
as the dense path; at most 0.01% of pairs share more than half.

Layouts are mined against one corpus version. If later corpus changes make a
layout unfillable, the fallback covers it; `event=layout_library_exhausted`
reports it, and the remedy is to mine again.

Rejected: a stock of finished grids. It needs a table, a refill job and a
drained-stock path, and it cannot honour a session's clue cooldown.

## Amendment (2026-12-24): zigzags are removed before pairs

A zigzag is three blacks touching at the corners where the chain turns back, like
`<` or `V`, ignoring row 0 and column 0. Four printed grids hold 0, 0, 0 and 2.
Distilled grids held about four each: the removal order only saw side-by-side
blacks, so corner chains stayed.

- Distillation now tries blacks that belong to a zigzag first, then side-by-side
  pairs, then the rest.
- The miner refuses a layout with more than one zigzag per 200 cells, the rate of
  the busiest printed grid.
- The three on-demand libraries are mined again under these rules; the few earlier
  layouts that satisfy them stay. Layouts with
  more side-by-side touches than the bulk of their size (over 3 at 15×12, 16 at
  28×20) were left out by hand.

Daily path, identical seeds, production corpus, 12 grids per row:

| 15×12 | Zigzags per grid | Interior pairs per grid | Black | Mean length | ≤3 letters | Mean time |
|---|---|---|---|---|---|---|
| pairs first | 3.83 | 0.00 | 17.9% | 5.49 | 26.6% | 16.6 s |
| zigzags first | 0.25 | 0.25 | 17.4% | 5.42 | 28.8% | 16.1 s |

At 22×15, three grids per side went from 2, 3 and 7 zigzags to 0, 1 and 3; mean length
went from 5.42 to 5.27 and mean time from 23 s to 40 s. Three grids are too few to
separate the last two from seed noise.

On-demand libraries, 8 to 15 fills per layout, each capped at 1.5 s:

| Size | Library | Layouts | Zigzags per grid | Side-by-side touches | Mean length | ≤3 letters | Failed fills | Median fill |
|---|---|---|---|---|---|---|---|---|
| 11×11 | previous | 37 | 3.30 | 0.0 | 5.40 | 21% | 1.3% | 25 ms |
| 11×11 | new | 42 | 0.12 | 0.2 | 5.43 | 20% | 1.4% | 54 ms |
| 15×12 | previous | 52 | 4.44 | 1.4 | 5.12 | 31% | 1.8% | 52 ms |
| 15×12 | new | 51 | 0.22 | 1.3 | 5.02 | 35% | 1.0% | 63 ms |
| 28×20 | previous | 53 | 7.32 | 11.1 | 4.49 | 43% | 8.3% | 316 ms |
| 28×20 | new | 33 | 0.39 | 10.8 | 4.43 | 45% | 4.9% | 306 ms |

Failure rates and times include two layouts that failed 3 and 4 fills of 15 and were
then dropped.

A failed fill moves on to another layout, up to four. At 28×20 distillation still
runs out of slack before it clears the side-by-side blacks; doubling the mining
budget did not change that.

## Amendment (2026-12-25): mined layouts are refined by moving blacks

Distillation only whitens blacks, and most side-by-side blacks cannot be whitened:
the board stops filling. Moving one of them up to three cells away often keeps the
board fillable.

`grid-worker --refine-layouts` takes the mined layouts and searches from each one.
It picks a black, preferring those that touch another, then drops or moves it when
that lowers a flaw score and three quick fills succeed. The score weighs zigzags,
interior pairs, edge pairs, blacks and two-letter runs, in that order. The lowest
score that passes the miner's admission check replaces the layout; otherwise the
layout stays. Row 0 and column 0 never change.

Layouts that failed too many fills, or kept more than four interior pairs, were left
out by hand.

| Size | Library | Layouts | Interior pairs | Other pairs | Two-letter words | Black | Failed fills | Median fill |
|---|---|---|---|---|---|---|---|---|
| 11×11 | mined | 42 | 0.2 | 1.2 | 8.0% | 18.4% | 1.0% | 57 ms |
| 11×11 | refined | 39 | 0.0 | 0.0 | 3.2% | 17.6% | 1.2% | 45 ms |
| 15×12 | mined | 51 | 0.7 | 2.6 | 17.5% | 19.2% | 0.8% | 71 ms |
| 15×12 | refined | 47 | 0.1 | 0.4 | 9.7% | 18.2% | 0.9% | 76 ms |
| 28×20 | mined | 33 | 9.1 | 7.3 | 26.3% | 21.3% | 6.4% | 327 ms |
| 28×20 | refined | 30 | 0.2 | 0.6 | 16.5% | 19.6% | 1.8% | 206 ms |

Four printed grids hold 0, 0, 0 and 1 interior pairs and 10% to 15% two-letter words.

The daily path distils a fresh layout for each date and does not use this step.

Rejected: a larger mining budget, which did not clear the pairs, and a higher pair
weight in the removal order, which only changes which blacks are tried first.

### Word length in the flaw score (2026-12-25)

A score that only counts touching blacks and two-letter words buys them back by
cutting long words short. On twelve 15×12 daily layouts it took words of six letters
or more from 46% to 41%. The score now also charges a little for three-letter words
and credits each word of six letters or more. The same libraries, refined again:

| Size | Score | Interior pairs | Other pairs | 2 letters | 3 letters | 6+ letters | Mean length | Failed fills | Median fill |
|---|---|---|---|---|---|---|---|---|---|
| 11×11 | touches only | 0.0 | 0.0 | 3.2% | 19.4% | 29.6% | 5.46 | 1.2% | 45 ms |
| 11×11 | with length | 0.0 | 0.0 | 4.6% | 19.5% | 35.3% | 5.48 | 1.9% | 65 ms |
| 15×12 | touches only | 0.1 | 0.4 | 9.7% | 20.3% | 37.5% | 5.22 | 0.9% | 76 ms |
| 15×12 | with length | 0.1 | 0.1 | 9.1% | 17.4% | 44.3% | 5.37 | 1.2% | 86 ms |
| 28×20 | touches only | 0.2 | 0.6 | 16.6% | 21.8% | 29.6% | 4.67 | 1.8% | 206 ms |
| 28×20 | with length | 0.0 | 0.4 | 16.0% | 21.1% | 31.9% | 4.74 | 3.3% | 249 ms |

The fill columns were measured before the three least reliable layouts, two at 11×11
and one at 28×20, went back to their touches-only version.

### Dailies fill from the library (2026-12-25)

Refined layouts match distilled ones on word length and have far fewer touching
blacks, so the daily pre-generation now fills a library layout, picked by the date's
seed. It distils a layout only when four library layouts in a row do not fill. A
22×15 library joins the other three for Sundays (ADR-0118).

Layout shapes, per grid:

| Size | Source | Layouts | Interior pairs | Other pairs | Zigzags | 2–3 letters | 6+ letters | Mean length |
|---|---|---|---|---|---|---|---|---|
| 15×12 | distilled | 12 | 0.6 | 2.2 | 0.5 | 27.4% | 46.4% | 5.48 |
| 15×12 | library | 47 | 0.1 | 0.1 | 0.0 | 26.5% | 44.3% | 5.37 |
| 22×15 | distilled | 9 | 5.0 | 4.0 | 2.0 | 25.7% | 40.2% | 5.34 |
| 22×15 | library | 43 | 0.2 | 0.4 | 0.2 | 31.9% | 41.7% | 5.05 |

Consecutive days under the clue recurrence window (ADR-0031), production corpus:

| Size | Source | Days | Unfilled | Cooldown fallbacks | Answers used 3+ times | Median time |
|---|---|---|---|---|---|---|
| 15×12 | distilled | 20 | 0 | 0 | 32 | 16 s |
| 15×12 | library | 20 | 0 | 0 | 16 | 0.2 s |
| 15×12 | library | 60 | 0 | 0 | 133 | 0.1 s |
| 22×15 | library | 40 | 0 | 0 | 218 | 0.2 s |

A layout can come back within a few weeks, with other words and clues. Sunday grids
carry more two- and three-letter words than before, the price of separating their
blacks. `GRID_DAILY_DISTILL` still selects this path; off, dailies stay dense.

### Long conjugated verbs are held back (2026-12-25)

Three printed grids hold one such verb among 75 answers of six letters or more.
Library fills held 15% to 19%, mostly futures, conditionals and imperfects. The solver
already tries nouns first, but it fills the slot with the fewest candidates next, and
those candidates are often all verbs.

The library path now removes long conjugations (`isLongConjugation`) from the candidate
words. Base forms, participles and present singulars in -e stay. The last of the four
layout attempts uses every word, so a corpus or cooldown that needs them still fills.
Layout mining, refinement and the dense generator are unchanged.

Production corpus; the last two rows walk consecutive days, barring the clues of the
previous seven:

| Size | Grids before / after | Long answers conjugated | Mean length | Unfilled | Median fill | p95 |
|---|---|---|---|---|---|---|
| 11×11 | 150 / 150 | 19.0% → 0.2% | 5.48 → 5.47 | 0 → 0 | 52 → 166 ms | 0.3 → 0.8 s |
| 15×12 | 150 / 150 | 17.5% → 0.1% | 5.37 → 5.37 | 0 → 0 | 86 → 175 ms | 0.5 → 1.1 s |
| 28×20 | 40 / 30 | 15.4% → 0.0% | 4.76 → 4.75 | 0 → 0 | 198 → 470 ms | 1.1 → 2.3 s |
| 15×12, days | 60 / 60 | 19.2% → 0.0% | 5.43 → 5.42 | 0 → 0 | 83 → 180 ms | 0.6 → 1.3 s |
| 22×15, days | 40 / 30 | 15.4% → 0.0% | 5.06 → 5.04 | 0 → 0 | 159 → 311 ms | 1.1 → 1.4 s |

The share of distinct answers does not move. Times come from a shared four-core machine
running two or three of these measurements at once.

### Rare letters get a small bonus (2026-12-25)

Printed grids hold a rare letter (J, K, Q, W, X, Y, Z) in 1.3% of crossed cells, measured
on a handful of grids. Library fills held 0.6% to 0.9%, because value ordering favours the
word that leaves its neighbours the most candidates.

`BitmaskCsp.orderValues` now multiplies that score by 1 + 0.6 per rare letter. Word class
still comes first, and a much easier crossing still wins. The bonus applies to every fill,
not only the library path.

| Size | Grids | Rare in crossed cells | Rare in all cells | Unfilled | Median fill | p95 |
|---|---|---|---|---|---|---|
| 11×11 | 200 | 0.69% → 0.76% | 1.11% → 1.23% | 0 → 0 | 53 → 57 ms | 0.4 → 0.5 s |
| 15×12 | 150 | 0.61% → 0.91% | 1.02% → 1.46% | 0 → 0 | 63 → 68 ms | 0.4 → 0.4 s |
| 22×15 | 50 | 0.83% → 1.27% | 1.29% → 1.70% | 0 → 0 | 86 → 164 ms | 1.1 → 0.8 s |
| 28×20 | 25 | 0.88% → 1.78% | 1.35% → 2.24% | 0 → 0 | 165 → 245 ms | 1.2 → 1.0 s |

Repetition of answers between grids and the share of nouns do not move. A bonus of 1.0 put
22×15 above print (1.57%); 0.3 left 11×11 unchanged. Times come from a shared four-core
machine running three of these measurements at once.

### Every letter cell belongs to a word (2026-12-25)

A black moved next to the skeleton can seal off the letter between two edge blacks. That
letter sits in no word, so it has no clue and the player sees a hole. The structural check
did not look for it: 134 of the 159 refined layouts had at least one, and so did 53 of 60
grids filled at 15×12.

`SlotRegistry.build` now rejects such a layout, which covers mining, refinement, the dense
generator and fills. A test reads the shipped layouts for the same defect. The libraries were
rebuilt from the mined layouts under this rule. Layouts that failed more than a quarter of
their fills or kept many touching blacks were left out. Shapes, per grid; fills are the
layout's own, without the move to another layout:

| Size | Layouts | Interior pairs | Other pairs | 2 letters | 3 letters | 6+ letters | Mean length | Failed fills | Median fill |
|---|---|---|---|---|---|---|---|---|---|
| 11×11 | 40 | 0.0 | 0.1 | 7.6% | 16.5% | 43.9% | 5.57 | 3.0% | 94 ms |
| 15×12 | 49 | 0.1 | 0.4 | 13.6% | 15.3% | 46.0% | 5.34 | 1.5% | 90 ms |
| 22×15 | 30 | 0.6 | 2.2 | 16.4% | 17.9% | 38.3% | 4.98 | 1.5% | 98 ms |
| 28×20 | 30 | 2.8 | 4.8 | 24.8% | 18.8% | 29.6% | 4.52 | 4.7% | 222 ms |

Two-letter words and touching blacks come back a little, mostly at 28×20: some of the
earlier gains relied on the sealed cells. On 520 grids filled through the library path, none
had a hole and none went unfilled.

`TemplateSynthesizer`, used by tests only, relied on the same defect at widths of 18 and up.
It now varies where it cuts a long run.

### 28×20 is refined a second time (2026-12-25)

A second refinement of two minutes per layout separates most of the touching blacks left at
28×20, but half of its results fail too many fills. The library keeps a result that fails at
most a quarter of 20 fills, and otherwise the layout it started from.

| 28×20 | Layouts | Interior pairs | Other pairs | 2 letters | 3 letters | 6+ letters | Mean length | Failed fills |
|---|---|---|---|---|---|---|---|---|
| refined once | 30 | 2.8 | 4.8 | 24.8% | 18.8% | 29.6% | 4.52 | 4.7% |
| refined twice | 30 | 1.2 | 3.8 | 22.4% | 18.5% | 32.7% | 4.66 | 11.2% |

A failed fill moves on to another layout, so 150 grids out of 150 filled through the library
path, in 223 ms at the median and 2.1 s at most. Taking every second refinement would bring
interior pairs to 0.2, but 27% of fills would fail.

### Infinitives are tried with the adjectives (2026-12-29)

Value ordering ranked words as nouns, adjectives, then everything else. Infinitives sat in
the last group with conjugated forms and abbreviations. Yet an infinitive is a dictionary
form with a plain clue, and its -ER or -IR ending is something a solver can guess.

`BitmaskCsp.orderValues` now ranks infinitives with adjectives. Nouns still come first, and
recently seen answers still come last. `isInfinitive` checks the ending as well as the
lemma, because a verb row without a lemma has its own text as lemma.

Shares are of answers of three letters or more. 11×11 and 15×12 walk consecutive days with
the daily clue cooldown; 22×15 and 28×20 run without one:

| Size | Grids | Infinitives | Nouns | Adjectives | Participles | Conjugated | Median CPU | p95 |
|---|---|---|---|---|---|---|---|---|
| 11×11 | 200 | 4.0% → 5.4% | 67.6% → 67.3% | 7.2% → 7.9% | 9.4% → 8.4% | 5.8% → 5.8% | 110 → 96 ms | 0.7 → 0.5 s |
| 15×12 | 500 | 3.6% → 4.4% | 69.6% → 69.3% | 7.4% → 7.2% | 9.0% → 8.6% | 5.7% → 5.7% | 90 → 100 ms | 0.7 → 0.7 s |
| 22×15 | 120 | 2.6% → 4.4% | 74.2% → 74.1% | 6.1% → 6.1% | 7.7% → 6.5% | 5.1% → 5.0% | 174 → 209 ms | 0.9 → 0.9 s |
| 28×20 | 120 | 2.4% → 3.5% | 76.7% → 76.6% | 5.7% → 5.6% | 5.9% → 5.4% | 5.1% → 4.8% | 519 → 445 ms | 3.1 → 2.6 s |

Every grid filled, before and after. Mean length and clue cells do not move (15×12: 5.34 →
5.33 letters, 32.3 → 32.3 cells). Infinitives mostly replace participles.

### Plurals are capped (2026-12-31)

Our grids feel harder than printed ones. Among answers of four letters or more, 20 % are
nouns or adjectives in the plural, against 12 % in four printed grids. Many read oddly,
those of abstract nouns above all.

- **At most one plural per 45 cells, rounded up**: 3 at 11×11, 4 at 15×12, 8 at 22×15. Only
  library fills count them, and only from four letters (`isPlural`): shorter plurals are
  fillers that no grid does without.
- **Plurals are tried last**, with conjugated forms: in library fills, in the dense generator
  and around a player's own words.
- **The cap has three exceptions.** The last of the four layout attempts has none, as for long
  conjugations, so a resisting corpus or cooldown still fills. The dense generator, which
  makes the sizes without a library, has the order alone. Refilling a distilled layout has
  neither cap nor order.
- **Past 400 cells there is neither cap nor order.** At 28×20 either rule takes the median from 2.3 s to
  4 s, and 17 or 18 library fills in 60 fail instead of 10.
- **Grids made from a player's own words have no cap** (ADR-0132). Those words are pinned
  before the search, so none is counted or refused. The words around them follow the order.

A plural is a noun or adjective that differs from its lemma and ends in -S or -X, read from
the part of speech and the lemma of the corpus. A surface with several readings follows the
row the loader puts first.

Production corpus. Dailies walk 100 consecutive days, twice, with the daily cooldown.
On-demand grids refuse the clues of the previous eight grids, four from 5×5 to 9×9:

| | Grids | Plurals per grid | Share of 4+ letters | Unfilled | Median CPU | p95 |
|---|---|---|---|---|---|---|
| 15×12, dailies | 200 | 7.1 → 3.4 | 19.7 % → 9.3 % | 0 → 0 | 161 → 311 ms | 1.4 → 1.6 s |
| 5×5, on demand | 200 | 1.2 → 0.3 | 14.9 % → 4.3 % | 0 → 0 | 1 → 1 ms | 4 → 2 ms |
| 7×7, on demand | 200 | 2.0 → 1.4 | 20.5 % → 14.6 % | 0 → 0 | 8 → 9 ms | 13 → 14 ms |
| 9×9, on demand | 200 | 2.9 → 1.4 | 21.3 % → 10.1 % | 7 → 5 | 19 → 15 ms | 58 → 47 ms |
| 11×11, on demand | 300 | 4.7 → 2.4 | 18.8 % → 9.4 % | 0 → 0 | 115 → 194 ms | 0.7 → 1.2 s |
| 15×12, on demand | 300 | 7.5 → 3.3 | 20.8 % → 9.2 % | 0 → 0 | 114 → 195 ms | 0.7 → 1.1 s |
| 22×15, on demand | 150 | 13.5 → 6.7 | 20.6 % → 10.2 % | 0 → 1 | 286 → 360 ms | 1.4 → 2.5 s |

At 7×7 the order alone leaves more plurals than print. At 22×15, a size that players are not
offered, fills are slower and one failed.

Plural participles are verbs in the corpus, so they are not counted. They hardly take the
place of the plurals: 2.1 % → 2.8 % of the same answers in the dailies, 0.75 → 1 per grid.

Clue cells and mean length do not move. An unfilled grid is one failed call, which the use
case follows with others, as before. On 25 lists of eight plurals, every author's grid was
built, with all its words, in the same time (1.0 s at the median).

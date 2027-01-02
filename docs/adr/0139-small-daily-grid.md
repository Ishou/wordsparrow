# ADR-0139: A small daily grid

## Status
Accepted. Builds on ADR-0042, ADR-0081, ADR-0089, ADR-0110, ADR-0117, ADR-0135 and ADR-0137.
Amended 2027-01-02: §2, the name players read is « la mini ».

## Context
A group of friends needs one short grid a day, the same for everybody, that each member
can finish on a phone (#2430). The daily of 15×12 (ADR-0118) takes too long for that, and
it does not change. Players without a group get the small one too.

Given: 6 columns by 8 rows, free, no account, no hard word, beside the large daily.

What the code does today:

- A daily is a row of `puzzles` with a `puzzle_date`. No key says one row per date: the
  latest row wins (`SELECT_CURRENT_FOR_DATE_SQL`), since a replaced daily is added beside
  the former one (ADR-0081).
- `puzzle_date IS NULL` means a solo grid. Blocking a word deletes those
  (`PostgresBlocklistBackfill`, ADR-0110).
- Playing, checking and correcting go by `puzzle_id`, whatever the date.

## Decision

### 1. Same table, a column of its own
`puzzles` gains a nullable `small_daily_date` with an index like the one of `puzzle_date`.
A row never has both dates, and a `CHECK` says so. The latest row of a date wins, as for the large one.

The migration only adds. Every existing query filters on `puzzle_date`, so the large daily,
its list, its solution and its pages cannot meet a small grid, even from a version of the
server that does not know the column.

`PostgresPuzzleRepository` reads one column or the other, chosen when it is built. The use
cases that take a `PuzzleRepository` serve both dailies, and a repository says which daily it holds: the
small path refuses one that holds the large.

**A job that starts before the column exists** still makes the large dailies. The small ones fail, and the
next night makes them. A corrections run stops at a blocked word, which stays pending for the next run.

### 2. Addresses of its own

| | |
|---|---|
| `GET /v1/puzzles/small-daily?date=` | The `Puzzle` of that UTC day, today when there is no date |
| `GET /v1/puzzles/small-daily/solution?date=` | Its letters, once the day is over: the rules and the answers of ADR-0135 §6 |

- **A future date is a 404**, decided on the server's date before any grid is read. Members
  of a group start the same grid on the same day.
- **Title** « La mini du jour » (amended 2027-01-02, before the first grid was made). Players read « la mini »
  everywhere, never « la petite »; the code keeps `small-daily`. **No `gridNumber`**: the date names it. Two counts side
  by side would be confused, and a number can be added later, since it follows from the date.
- **Difficulty** is `facile`.
- **`/v1/puzzles/daily/list` stays large only.** Released clients draw one grid per date.
  A list of the small ones comes with a screen that needs it.
- Free and without an account, like the large one. Everything keyed by `puzzleId` works as is.

### 3. No copy at the edge
Without a cookie the answer is `public, no-cache` with an `ETag` of its own, computed the
same way as the large daily's (`dailyEtagOf`: id plus clue-content hash), which changes with
the grid and with its clues. With one it is `private, no-store`. Nothing is
kept at the edge, so nothing has to be purged when a grid is replaced or a clue corrected.
The cost is a request to the server for each visit, answered by one indexed read.

The service worker adds the day to its key only for `/v1/puzzles/daily` (`swCache.ts`). The site does
the same for the new address before it uses it.

### 4. The nightly job makes both
`--ensure-dailies` makes the seven days of the large daily, then the small ones. Neither
stops the other, and the job fails if either does. The small one logs a summary of its own, with its own
alert: the alert of the large one counts clean summaries, and would take one for the other.

The small one is made **four days ahead, today included**. The large ones are then known three days further,
which the next rule needs. Two nights in a row can fail before a day is missing.

### 5. Clues

- Between small dailies: the rule of the large ones, 14 to 20 days (ADR-0031).
- Between the two: **no clue in common from three days before to three days after**. The small one gives way,
  because the large one never reads it.
- A large daily that is replaced later may take a clue of the small one beside it.

### 6. No hard word
`hard-lemmas.txt` and `rare-lemmas.txt` (ADR-0137) decide. Their words leave the candidates of every slot
before the search, on every attempt, and a word never shows a rare or obscure sense.

**What gives way when a grid cannot be filled**, in this order:

1. The layout: ten are tried, the tenth without the cap on plurals and the ban on long conjugations.
2. The days a clue rests, here only. The one shown longest ago is taken first.
3. Nothing else. No layout is distilled on the spot, and no hard word comes back: the job fails and
   tries again the next night.

A day without a small grid would be worse than one harder word. That choice does not come up: without
the clue rule, 2,000 grids out of 2,000 were filled. A step that lifts the rule would never run,
and would hide a broken word list.

### 7. Corrections and blocked words
- **A corrected clue** is patched in a small daily as in any grid. The job matches the payload, not the date.
- **A blocked word** has the small daily of that date made again, like a large one. The deletion of solo grids
  spares them.
- The counts shown before an action add small dailies to the dailies.
- **There is no replacement by hand.** `--regenerate-dailies` is for the large daily only. Blocked words and the
  nightly job cover the needs of a trial.

**Operating rule.** A corrections job that does not know the small daily takes it for a solo grid, and deletes
it when it holds a blocked word. So the job that knows it is released before the one that makes small dailies.
Once small dailies are stored, the corrections job is paused before any rollback past that release.

### 8. Thirty-three layouts
The miner (ADR-0117) keeps the airiest layout, and at this size that is nearly always the same
one. So every layout was listed instead: no two clue cells that touch, even by a corner; no letter
between two clue cells; at most three clue cells inside the top row and the left column, which have
only one valid pattern.
177 remain with at most five words of two letters. 145 pass the admission of the miner, without hard words.
The library keeps 33 with at most three such words, each at least two clue cells different from any other.

The miner does not change, and the listing is not kept as a tool: it was run once, and the rules above are
enough to run it again. A layout comes back after 20 days at least (ADR-0137).

## Evidence
The nightly job on 120 days in a row, both dailies, stored in memory, with the production corpus:

| | Small dailies |
|---|---|
| Days filled | 120 of 120 |
| Time per grid | median 2 ms, p95 84 ms, slowest 445 ms |
| Words per grid | 14.9, mean length 4.8 |
| Words of two letters | 15.5 %, 2.3 per grid |
| Hard words, by the corpus lists | 0 (0.53 per grid when they are only kept apart) |
| Hard words, by an estimate from word frequency | 1.17 per grid |
| Pairs of days that share more than half of their words | 0 of 7,140; at most 15 % |
| Clues shared with the large one within three days | 0 |
| Same layout within 20 days | 0 |

No grid lifted a word rule or repeated a clue. A second run over 120 other days gave the same figures, with
1.0 by the estimate. There, 70 days made again between full neighbours all filled, in 474 ms at most.

The estimate does not move with the lists, because it measures something else: names of places and artists, dishes and
everyday words that are seldom written count as hard. The lists are judged word by word, so they are the
rule. What they miss is corrected there, in one line.

## Alternatives considered
- **A `kind` column beside `puzzle_date`.** Tidier, but every existing query would need the filter, and a
  server of the previous version would serve the small grid as the large one.
- **A table of its own.** Hints, corrections, blocked words and reading by id would each need a second path.
- **`?size=small` on the address of the daily.** A server that does not know it would answer with the large grid.
- **Seven days ahead.** The large dailies that follow would be unknown, and a clue could come back the next day.
- **No small grid rather than a repeated clue.** Nobody would notice the clue.

## Consequences
- Easier: a group can name a grid by its date alone.
- Harder: whatever selects `puzzle_date IS NULL` has to think of the small daily.
- Different: two dailies a day, and two alerts on the nightly job.
- All the layouts share their top row and left column. The variety is in the inner clue cells and in the words.
- Order of delivery: contract, layouts, generator, column, storage and blocked words, then, in a later release,
  job and routes, then alert, then site. Each step is invisible to players until the site asks for the small daily.

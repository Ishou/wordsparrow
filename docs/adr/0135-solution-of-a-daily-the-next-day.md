# ADR-0135: The solution of a daily grid, the next day

## Status

Accepted (amends ADR-0076 and ADR-0124: the solution of a past daily may leave the
server; builds on ADR-0080, ADR-0089, ADR-0099 and ADR-0129)

## Context

Someone without an account who is stuck on the daily grid has no way out:
« Vérifier » needs an account (ADR-0099), and the site never shows an answer.
They leave with nothing. A newspaper prints the solution in the next issue.

What exists today:

- The server keeps the letters. A browser learns that a full grid is right, that
  a letter is right (with an account), or a word it paid a hint for.
- A grid is finished when all its letters are locked, on the device first
  (ADR-0126). An unfinished grid stays « à finir ».
- Today's grid, the last seven days and any grid already started are free; the
  older ones belong to the subscription (ADR-0080).
- The day changes at midnight UTC, for the grid, the calendar and the edge cache.

## Decision

### 1. Every past daily has a readable solution

Not only yesterday's. The site offers it **on the grid itself, to whoever can open
that grid**: a free player for seven days and on every grid they started, a
subscriber on all of them. The archive therefore keeps its one rule, and the
solution adds none: it is not a second thing to sell or to lock.

The solution is the same for everyone and needs no session.

Dailies only. Custom grids, grids made from a player's words and games together
have no date, so the address cannot name them.

### 2. It opens at midnight UTC, with the next grid

That is 1 a.m. in Paris in winter and 2 a.m. in summer. The server's clock decides;
a wrong clock on the device only gets a refusal, shown as « La solution arrive
demain ». It opens even if the next grid is late: the promise is about a day.

### 3. Nobody sees it by accident

- Midnight changes nothing on an open grid. The button comes when the grid is
  opened, or when the page comes back into view, never under a finger.
- A press opens a sheet that asks « Voir la solution ? », with « Voir la solution »
  and « Continuer ma grille ». The letters are requested after the second press,
  never ahead: until then they are not in the page.
- No address opens a grid with its solution showing, so no link can spoil one.

### 4. Looking changes nothing in the player's grid

The solution appears on the same board, read-only, in place of the keys two
buttons: today's grid, or the one a finished grid would offer, and « Revenir à ma
grille ». The player's right letters stay as they are; the
missing and wrong ones take the right letter with a look of their own, never told
by colour alone, and a screen reader hears which are which (ADR-0050).

- **Letters and marks:** none is written, locked or sent to the account.
- **Timer:** it stops while the solution is shown, and goes on afterwards.
- **Finished or not:** the grid stays unfinished and its day does not flower. If
  the player then fills it in, it counts as finished: there is no ranking and no
  streak to protect, and a newspaper reader does the same.
- **Audience:** `frontend:solution_viewed:v1`, once per visit, with the size of the
  grid only. A grid finished after that, in the same visit, does not send
  `grid_finished`. Nothing is stored for that.

### 5. Where it is

**In the place of « Vérifier ».** A guest who opens a past daily finds « Solution »
where « Vérifier » stands on today's: the one piece of help a grid offers, in the
header on a phone and on the game card on a computer. A guest cannot use
« Vérifier » anyway. A signed-in player keeps « Vérifier » there and finds « Voir la
solution » in the menu of the grid. A finished grid offers neither.

**The promise is made where the player is stuck.** On today's grid, the sheet that a
guest gets when pressing « Vérifier » gains one line: « La solution arrive demain. »

**The way back already exists.** The next day the home page shows the unfinished grid
among the grids to finish; its card says « Solution disponible ». No new card, page or
notification.

Alternative kept in reserve: a card « La solution d'hier » on the home page. It is
seen by more people, but it takes room from today's grid, speaks to those who never
opened yesterday's, and tempts those who are still finishing it.

### 6. The contract

`GET /v1/puzzles/daily/solution?date=YYYY-MM-DD`, without a session.

| Request | Answer | `Cache-Control` |
|---|---|---|
| Past date with a grid | `200`: `puzzleId`, `date`, every letter cell | `public, no-cache`, with an `ETag` |
| Today, a future date, a date without a grid | the same `404` for all | `no-store` |
| Missing or malformed date | `400` | `no-store` |

- For today and later, the server answers **from the date alone, before reading any
  grid**. The answer does not tell whether that grid exists yet.
- The date resolves to the current grid of that day (ADR-0081), so a grid replaced to
  remove a word (ADR-0110) never shows the former one. A client shows a solution only
  on the grid with the same `puzzleId`; otherwise it offers to open the new grid.
- The `ETag` is the `puzzleId`: a correction under the same id changes clues, never
  letters (ADR-0108).
- No edge rule and no `s-maxage`. Few people press, and a cache is one more place
  where a mistake around midnight would last.
- The other answers are unchanged: the puzzle documents still never carry a letter.

## Threat model

| Threat | Answer |
|---|---|
| Letters of today's or a coming grid | §6: refused on the server's date, whatever the session or the device's clock; tests cover the second before and after midnight |
| Which coming grids exist | one `404`, the same body, no grid read |
| A refusal kept after midnight, or a solution kept too early | refusals are `no-store`; a solution never changes from open to closed |
| Subscribers replaying old grids | accepted: a solo grid has no ranking, so only their own game is spoiled |
| Games together and races | each one gets a grid of its own, never a daily, so none has a public solution. A daily is never to be offered in a game that counts without coming back to this ADR |
| Search engines | the solution has no page and no address in the site; the answer carries `X-Robots-Tag: noindex`; the pages of ADR-0124 keep showing no answer |
| Copying clues | accepted for published dailies; the corpus stays private (ADR-0097) |

## Alternatives considered

- **Yesterday's solution only, as in print.** A player who comes back after a
  weekend is stuck again, and « any grid you started » would stop short of its end.
- **A window of seven days, or an account beyond it.** It would fail a guest on a
  grid the site still lets them play.
- **Subscribers only for the older ones.** A guest would be refused on a grid they
  started and may still play.
- **Midnight in Paris, or on the device.** Paris would show yesterday's grid as past
  for an hour or two without its solution; the device's clock can be changed.
- **The letters inside the puzzle document once it is past.** One request fewer, but
  they would sit in every page and cache before anyone asks.
- **By `puzzleId`.** It would still serve the letters of a grid that was replaced, and
  need a check that the id is a daily's.
- **Remembering that the solution was seen.** One more thing to sync and explain, for
  a mark nobody else sees.
- **Filling in the player's grid.** It would show as finished and erase their letters.

## Consequences

- Easier: a guest always has a way out, and a reason to come back.
- Harder: « the server never sends a full solution » becomes « never before the day
  is over ». A new route that reads letters is checked against this rule.
- Different: a guest no longer finds the offer of an account behind « Vérifier » on
  past grids, only on today's.
- Order of delivery: contract, server, then site. The line promising the solution
  ships with the button, never before.

## Addendum (2026-12-30): a letter, a word or the whole grid

Most stuck players want one letter, not the end of the game. On a past daily, everyone
finds a light bulb, « Révéler », beside « Vérifier ». It replaces the « Solution » button
of §5, the entry in the menu, and the first sheet of §3.

**« Vérifier » is free there too.** Wherever letters can be revealed, it compares the grid
with the solution in the browser: no account, no wait between two checks. A wait makes no
sense beside a free reveal. Right letters lock and wrong ones are shown, as today. Today's
daily keeps `POST /v1/puzzles/{id}/verify`, its account and its 30 minutes (ADR-0099).

**Three choices, in one sheet.** « Une lettre », « Ce mot », « Toute la grille ».

| Choice | What it does |
|---|---|
| Une lettre | the cell in hand if it is empty or wrong, else the first such cell of its word |
| Ce mot | every empty or wrong cell of the word in hand |
| Toute la grille | §3 and §4 as they stand: a second press, read-only, nothing written |

- **A letter and a word are written at once**, without a second question. They lock, and
  keep the look of a letter of the solution, so that players always know which are theirs.
- **The next letter takes one press.** Once « Une lettre » has been chosen, the bulb gives
  a letter each time during that visit; the sheet stays in the menu of the grid.
- **They stay.** The marks are kept with the letters, on the device and on the account
  (`revealed`, an added field of ADR-0126's payload). An older version of the site keeps
  the letters and drops the marks.
- **A screen reader hears** the letter and its place in the word.

**A flower or a bud.** A letter or a word is never refused: the whole grid is one choice
away anyway. Help only decides what a finished grid earns, by one rule for every solo grid
that offers it:

| The player | Finished, the grid |
|---|---|
| found it alone | is in flower and counts: average time, shared text |
| took a letter or a word, or saw the whole solution | stays a closed bud: it leaves « À finir » and counts as finished, without average time or sharing |

- **« Vérifier » is not help.** It gives no letter.
- **One mark**, `helped`, kept with the progress like `revealed`. It is set by the first
  letter or word given, or the first view of the solution, even one copied by hand.
  Between two devices, one mark is enough.
- **« Recommencer » keeps it.** Otherwise: see the solution, start over, copy, flower.
- **The bud has a shape of its own**, in the week, the month and the end screen, and its
  own words for a screen reader. Colour alone would not tell it from a flower.
- **The sheet says it once**, in one line, as long as the grid has had no help.
- Grids finished before this rule keep their flower: the hints of ADR-0076, now switched
  off, are not counted as help. A device that still runs an older version of the site
  drops the mark when it saves, and the grid may then flower. Accepted: the only thing at
  stake is the player's own drawing.

**The letters.** The browser receives the whole solution at the first check or reveal and
shows only what was asked. That is acceptable here, where the solution is open to all.

**Audience.** `frontend:solution_viewed:v1` also says which `part` was shown (`letter`,
`word` or `grid`), once each per visit. `grid_finished` is sent for a flower only, never
for a bud.

Alternatives considered:

- **« Révéler » in the place of « Vérifier ».** Fewer buttons, but whoever only wants to
  know where they went wrong would have to take letters.
- **Refusing letters from half of the grid on.** Absurd beside « Toute la grille ».
- **A flower for every finished grid.** Simpler, but two presses would give one for any
  past day, and flowers would mean nothing.
- **A flower up to half of the letters revealed** (first version of this addendum). Half
  a grid given is not a grid found, and the whole solution could still be copied.
- **Not locking a revealed letter.** It is right: erasing it by mistake helps nobody.

# ADR-0132: Grids made from a player's own words

## Status

Accepted (amends ADR-0108 and ADR-0110 for these grids; builds on ADR-0128)

## Context

A subscriber wants to give people they choose a grid that holds their own words
and clues (issue #1836). Doing it by hand takes hours: most people give up
before the end. A trial shows that the generator can start from imposed words:
ten ordinary words fit on a 15×12 grid, usually in under two seconds of one
core. What limits it is the number of letters, about 40 on 10×10, 60 on 12×12
and 75 on 15×12.

These are the first grids whose text comes from a player. Three facts follow:

- Corpus maintenance rewrites and deletes stored grids. Blocking a word deletes
  every undated grid that holds it, and correcting a clue patches every grid
  that carries it (ADR-0108, ADR-0110). Neither may touch someone's own grid.
- A player can write a private person's name, or an insult.
- Whoever opens the link has not asked for this text and may have no account.

## Decision

### 1. The author gives words and clues, the site does the rest

From 3 to 12 entries, each a word of 2 to 15 letters and a clue of at most 30
characters. Accents are folded, apostrophes dropped, hyphens and spaces kept as
separators, digits refused.

The author picks no size: the server tries 10×10, 12×12, then 15×12 and keeps the
first that holds **every** word. When none does, it stores nothing and names the
words that did not fit. A word is never left out silently.

The author's words need not be in the corpus and skip the blocklist. The words
the site adds follow every rule of a generated grid.

Drafts stay in the author's browser. Nothing is sent before they ask for the
grid. A stored grid never changes: correcting a typo makes a new grid.

**Amendment 2027-01-02.** The words, the clues and the cells never change, but a
grid can carry a name, like « Les 60 ans de Maman ». It is given once the grid is
made, so that one path serves to name, rename and unname, for older grids too.
Without a name nothing changes, and nothing asks for one. A grid made again from
the same words starts without a name.

A name holds at most 40 code points. Accents are composed, spaces reduced to one,
emoji accepted. Characters that are invisible or change the writing direction are
dropped, except those that hold an emoji together, and so are accents piled up on
one letter. Nothing left means no name.

### 2. It is a kind of puzzle of its own

`POST /v1/puzzles/authored` requires a session holding `grilles:generate`. The
server mints the id and stores, beside the grid, the owner and their display name
at that moment. `GET /v1/puzzles/authored` lists the caller's own and
`DELETE /v1/puzzles/authored/{id}` erases one; both ask for a session only, so
they survive the end of the subscription.

**Amendment 2027-01-02.** `PUT /v1/puzzles/authored/{id}/name` asks for a session
only, like the deletion. An erased or removed grid cannot be named: 404.

### 3. The link is the key

`GET /v1/puzzles/{id}` serves the grid to anyone who has its id, with the
author's display name and never the owner's id. No list, sitemap or search shows
it, and its page asks not to be indexed. It stays playable after the author's
subscription ends.

Its players get what an undated grid gives today: `/validate` for all, `/verify`
with an account. `check-word` stays closed: answers never travel (ADR-0076).

**Amendment 2026-12-29.** Whoever plays can tell the author's words from those
the site added. The grid names the clues of the author's words, by the ids they
already have in the same answer, and never the words themselves. They are worked
out at each read by comparing the letters and the clue of each placed word with
the stored entries: a clue alone is not enough, as the site may give the same one
to another word. Grids already stored are covered without a migration.

**Amendment 2027-01-02.** The answer also carries the name of the grid. The page
of the link shows it before playing, always with the author's display name.

### 4. Anyone can report, the maintainer can remove

`POST /v1/puzzles/{id}/report` takes a reason and no free text, without an
account. It answers the same whether the grid exists or not. A report raises an
operational alert that carries the grid's id and none of its text.

With `admin:signalements`, the maintainer lists reported grids, reads them, and
removes one or dismisses its reports. A removed grid loses its text at once; its
id then answers 410, so the page can say that it was removed. Deleting by the
author ends the same way.

**Amendment 2026-12-29.** The maintainer can also read and remove a grid by its
id without a report in the application: a complaint can arrive by e-mail. Only
reported grids are listed, so there is no way to browse the others.

**Amendment 2027-01-02.** The maintainer reads the name with the words and clues.
A name that breaks the rules removes the whole grid.

**Amendment 2027-01-02.** A removal can be undone for 30 days. Its effect on
everyone else is immediate and unchanged: the link answers 410, and no route
open to players serves the text or keeps a report on the grid. Only the
maintainer, with `admin:signalements`, can then:

- list the removed grids, each with the date its text goes;
- read one;
- put it back: its link works again;
- erase it at once, as they can any grid, for a serious case or when the person
  concerned asks.

After 30 days the grid counts as erased: it can be neither read nor put back,
even if the nightly job that deletes the text has not run yet. Removing a grid
again does not move that date. The author deleting a removed grid erases it at
once.

Removing still deletes the reports. The reason is lost with them; this is
accepted, as the maintainer has judged and can read the text again. A grid that
is put back starts without reports, and a new one raises the alert again.

### 5. Corpus maintenance leaves these grids alone

Blocklist and clue corrections, their previews and the listing of clues skip
them. Authors' words and clues never reach the corpus, a training set or a log.

**Amendment 2026-12-29.** They are stored in a table of their own, so no
maintenance query on `puzzles` can meet them; only the read by id joins the two.

**Amendment 2027-01-02.** The text of a removed grid moves to a second table and
its first row is blanked as for an erasure. What reads the first table, a server
of the previous version included, therefore cannot serve it. Grids removed
before this change were erased and stay so.

### 6. Erasure

Deleting the account erases its grids, like the custom grids of ADR-0128 §4: the
links then answer 410 or 404 without a name.

**Amendment 2026-12-29.** The deletion event leaves just before the account does,
so a grid being built at that moment can be stored after a first erasure. grid
therefore erases twice, custom grids included: when the event arrives, then again
once it is two minutes old. A failed erasure is tried again within the same five
deliveries, further apart each time.

**Amendment 2027-01-02.** The name of a grid is part of its text: it is erased with
it, never kept on an erased grid, and never reaches the corpus or a log. The
audience measure learns whether a grid that is sent has a name, never the name.

**Amendment 2027-01-02.** Deleting the account erases its removed grids at once
too. A nightly job deletes the texts removed more than 30 days ago. It can run
again without harm, and logs how many went, never which words.

## Threat model

- **Assets.** The dignity of people named in a grid; the author's private words;
  the paid capability; generation CPU.
- **Actors.** A subscriber writing abuse; a stranger with a link; a free caller
  using the API directly; someone flooding reports.

| Attack | Control |
|---|---|
| Create without subscribing | `grilles:generate` read from the verified session; unreachable identity means refusal |
| Find grids that were not shared | Random ids minted by the server; no public list; not indexed |
| Learn who owns a grid | Only the display name is served |
| Script in a word or clue | Words reduced to letters; clues are length-bounded, stripped of control characters and rendered as text |
| Pass a clue off as the site's | The page names its author and offers the report |
| Exhaust CPU | One generation at a time per account, a time budget for each, 20 stored grids per day per account |
| Flood the reports | Rate limit per address; one open report line per grid, with a count |
| Remove a grid by reporting it | A report changes nothing by itself |
| List or delete another author's grids | Owner compared with the session, else 404 |

**Amendment 2026-12-29.** A server also runs at most two searches at once for
players' accounts, custom grids (ADR-0128) included; grids for multiplayer games
are not counted. A third waits up to 10 seconds for a place, then gets a 503
`generation-busy` with `Retry-After`.

One generation at a time per account holds on each server, not across replicas.
What bounds an account across them is the limit of 20 stored grids per day,
counted in the database. Open reports keep one line per grid and reason.

**Amendment 2027-01-02.** The name of a grid adds:

| Attack | Control |
|---|---|
| Name another author's grid, or learn that it exists | Owner compared with the session, same 404 as an unknown id |
| Script, hidden text or reversed writing in a name | Length-bounded, such characters dropped by the server, rendered as text |
| Pass a grid off as the site's, or someone else's, through its name | The page always names its author beside it |
| Change a name once the maintainer has read it | The maintainer reads the current one, and the grid can be reported again |
| Leave a name behind an erased grid | The database refuses a name on an erased row |

**Accepted.** A link can be passed on by whoever receives it. Offensive text is
visible to them until it is removed: there is no filter, because it would refuse
ordinary names and miss real insults. A display name can imitate another one, as
in multiplayer.

**Amendment 2026-12-29.** Whoever has the link learns which of the words the
author chose. This is accepted, because it is the purpose: no letter is given,
only the place of the clues.

**Amendment 2027-01-02.** Removal keeps a text that someone may have complained
about. What bounds it:

| Attack or mistake | Control |
|---|---|
| Open a removed grid from its link, or through any other player route | The text is no longer in the table these routes read |
| Read or put back a removed grid without the right | `admin:signalements` checked by the server on each route, else 403 |
| Keep a complaint's text for ever | 30 days from the removal, then refused and deleted; erased at once on request |
| Bring back a grid its author or their account deleted | Erasure covers the removed text too |
| Learn from the answer that a grid was removed rather than deleted | The same 410 for both |

**Accepted.** For 30 days the maintainer can read a text that nobody else can.
An erased text stays in the database backups until they expire, as
`docs/privacy/retention-schedule.md` says.

## Alternatives considered

- **Best effort: build the grid and list the words left out.** Cheaper, but the
  missing word is the one the author cared about.
- **Letting the author pick the size.** One more choice whose right answer the
  server can compute.
- **Placing words into the existing layout library.** Tried: every word fitted in
  one run out of 21.
- **Reusing `custom_puzzles`.** Its grids belong to one player and allow word
  confirmation; these are played by others.
- **A flag on the stored grid.** Every read would have to check it, and a server
  of the previous version, which does not know it, would serve the grid again.
- **Keeping removed grids without a limit.** It would serve nobody, least of all
  the person a grid is about.
- **Drafts on the server.** They would store private text nobody has shared yet.

## Consequences

- Solo gains a third kind of grid. Code that lists or repairs grids must say what
  it does with it.
- The maintainer becomes the moderator of text written by players.
- 30 characters is tight for a school lesson. Two clues often share a cell, so
  the limit protects legibility on a phone.
- Composing a whole grid by hand stays possible later: it would store the same
  kind of puzzle.
- Nobody has yet been seen writing ten clues. Creation, opening and completion
  are counted from the first day to learn whether authors reach the end.

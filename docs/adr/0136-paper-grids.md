# ADR-0136: Paper grids, a number and a file each

## Status

Accepted (builds on ADR-0090, ADR-0097, ADR-0126, ADR-0131 and ADR-0135)

## Context

A printed grid may be kept for months. Whoever takes it out again must find the
very same grid on the site, without an account, however late they come, and an
address short enough to type. The solution is not on the sheet: the site gives it.

The address of a day does not hold for that. A stored daily changes in three
ways: a regeneration, the nightly blocklist scrub (ADR-0110) and the correction
of a clue, which rewrites the text in place. What the calendar opens, and to
whom, follows rules of its own (ADR-0080), and a sheet must not depend on them.

ADR-0097 took the corpus out of the public repository to close **bulk** access to
the clues. A solution kept beside a grid must not reopen it.

## Decision

### 1. A paper grid has its own number, address and name

The sheet says « Grille n° 12 » and never a day. `/papier` asks for the number,
`/papier/12` opens the grid at once, and the QR code leads there with the name of
the place (`?de=`, ADR-0131). A typed address counts under `papier`, a reserved
name; a reload, or a page opened from the site, counts nothing. On the site the
grid is « Grille papier n° 12 ». It never becomes part of the calendar.

An unknown number gets a clear sentence, a way to correct it, and today's grid.

### 2. One file per number, shipped with the site

`frontend/public/grilles-papier/<n>.json` holds the grid and its letters, copied
once from a published past daily. Nothing on the server reads or rewrites it.
A number is never used for another grid: sheets already printed carry it.

The words are those of the daily, but clues may be rewritten in the file before
printing, for people who have never seen the site. A report on a rewritten clue
arrives without its word, since the daily does not have that clue.

The browser fetches the file when the grid is opened. It is not in the code nor
in the offline precache, so other pages do not grow. Opening a paper grid takes
the network; the letters written stay on the device in between.

### 3. The copy has an id of its own

Progress, the flowers of the calendar and the grids to resume are all found by
puzzle id (ADR-0114). With the id of the daily, playing the sheet would fill in
that day, under its date. A new id keeps the two apart without any exception in
the calendar. Someone who has already played that day therefore starts the sheet
afresh.

The server does not know this id, so the browser checks the finished grid against
the file. The id of the daily stays in the file for one use: a report on a clue
must lead the maintainer to it.

### 4. Help as on a past daily

« Révéler » and « Vérifier » work as in ADR-0135, without account or wait. The
letters are in a public file, which gives nothing away: only a day that is over is
copied, and its solution is public from the next day on. Any help makes the
finished grid a bud. Once finished, or once the solution was seen, the grid
offers today's.

### 5. One published grid per sheet, never the corpus

What ADR-0097 closes stays closed. A file holds the few dozen clues of one grid
that was already published. A command makes one file at a time, from the public
API only: it has no access to the corpus. It refuses today's grid and any later
one, and a number already taken. A test refuses more than **30** files.

### 6. When to move to the server

A table of its own beside `authored_puzzles`, read by number, replaces the files
as soon as one of these is true:

- a thirty-first sheet is wanted;
- a sheet must appear without a deploy, or be made by someone who does not deploy;
- a sheet must carry a grid that was never published.

The addresses stay the same. The copy must not be an undated row of `puzzles`:
corpus maintenance deletes those when a word is blocked.

## Threat model

- **Assets.** The corpus; the solution of a grid still running.
- **Actors.** Anyone reading the public repository or the site.

| Attack | Control |
|---|---|
| Collect the corpus from the files | 30 files at most, one published grid each, enforced by a test (§5) |
| Read the solution of today's grid | The command refuses a day that is not over; so does the public API it reads (ADR-0135) |
| Enumerate the numbers | Accepted: they are public pages, given to whoever holds a sheet |
| Choose what a page loads through its address | The number is 1 to 4 digits, checked before any request |

## Consequences

- No schema, migration or server change; a sheet costs one commit and one deploy.
- A word blocked later stays in the file, as it stays on paper. If it must go,
  the file is removed: its number answers as unknown and is no longer offered
  among the grids to resume.
- A grid's clues are readable in the public repository, solution included.
- Progress made on a sheet follows the account to other devices, but only the
  device where it was opened offers to resume it, as for received grids (ADR-0132).

### Alternatives considered

- **A list of protected days.** Every path that rewrites a daily, then the rules
  of the calendar on the server, would need an exception, in two contexts.
- **A copy in the database now.** A contract, a migration, two routes and a
  command, for a handful of grids that never change (§6).
- **Files in the code.** The bundler would put each one in the offline precache.

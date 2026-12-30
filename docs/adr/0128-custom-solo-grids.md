# ADR-0128: Custom solo grids for subscribers

## Status

Accepted (amends ADR-0076 §9, ADR-0084 §2 and ADR-0099 for custom grids only;
delivers the generation half of ADR-0080)

## Context

The subscription promises fresh grids on demand (ADR-0080). Identity already
grants `grilles:generate`; nothing reads it, and solo offers no way to ask for a
grid.

Two existing facts shape the design:

- **Anyone can generate a grid today.** `GET /v1/puzzles/{id}` generates and
  stores a grid for any unknown id, with no session. Only `game-api` relies on
  it. A subscriber check on a new endpoint would be cosmetic while this stays.
- **Solo has no word-by-word confirmation, on purpose.** ADR-0084 keeps the
  per-word oracle internal because a browser could brute-force the daily's
  answers with it. That reasons about a shared grid. A custom grid belongs to one
  player and enters no ranking: probing it only spoils their own game.

## Decision

### 1. A custom grid is its own kind of puzzle

`POST /v1/puzzles/custom` takes a width, a height (5 to 28, as in multiplayer)
and whether words are confirmed. It requires a session holding
`grilles:generate`. The server mints the id and stores the owner and the
confirmation choice beside the grid. The choice is fixed for that grid.

Both are read back from the server, so a grid reopens with its setting on any
device. Letters travel through the existing progress sync, keyed by puzzle id
(ADR-0114, ADR-0126).

`GET /v1/puzzles/custom` lists the caller's own custom grids. It asks for a
session, not for the capability: a started grid stays playable once the
subscription ends (ADR-0080).

The clue cooldown of ADR-0031 gains a third kind of bucket for these grids, keyed
by the owner's user id, so one custom grid does not repeat the clues of the last.
The session and daily buckets are unchanged. This bucket shares `ClueCooldownRepository`'s
bare `bucketId: UUID` with the session bucket, so it inherits the same
unauthenticated-collision exposure as the daily sentinel — see Threat model.

### 2. Word confirmation is served only for a custom grid that asked for it

`POST /v1/puzzles/{id}/check-word` answers one bit, `correct`, for the cells of
one complete word. The server serves it only when **all** of these hold:

- the puzzle is a custom grid;
- it was created with confirmation on;
- the caller's session is its owner.

Every other case answers the same 404, so a daily id and an unknown id look
alike. The internal `validate-word` and its two controls (ADR-0084 §3) are
unchanged, as is the binary `/validate`.

A custom grid without confirmation keeps `/verify` and its 30-minute cooldown.

### 3. Reading an unknown id no longer generates a grid

`GET /v1/puzzles/{id}` generates only for a caller presenting the service token
that `game-api` already holds. Without it, an unknown id is a 404. Existing
grids stay readable by id.

`game-api` sends the token first; grid starts requiring it in a later release.
In the other order, multiplayer games could not start.

### 4. Account deletion removes the owner's custom grids

Unlike a daily, a custom grid is tied to one account, so it goes with it.
Their clue-cooldown bucket (§1) goes too.

## Threat model

- **Assets.** The daily's answers; the paid capability; generation CPU.
- **Actors.** A free or signed-out caller using the API directly; a signed-in
  player probing a daily; a subscriber hammering generation.

| Attack | Control |
|---|---|
| Generate without subscribing, through the new endpoint | `grilles:generate` read from the verified session; absent or unreachable identity means refusal |
| Generate without subscribing, through `GET` on a random id | §3: service token required |
| Probe a daily or archived grid word by word | §2: only a custom grid created with confirmation is served, checked on the stored row, never on a request field |
| Turn a daily into a custom grid | The server mints the id; no endpoint changes a stored puzzle's kind, owner or setting |
| Probe or list someone else's custom grid | Owner compared with the session on each call |
| Exhaust CPU or database connections with parallel generations | One generation at a time per user on each server; a second is refused at once with a 429, before it takes a connection |
| Cross-site request | Same cookie and CORS posture as `/verify` (ADR-0048) |

**Accepted.** An owner can brute-force their own confirmed grid. Capability reads
may be stale for the length of the session cache, so a just-ended subscription
can still create a grid during that window. Multiplayer rules are unchanged. A
caller who knows another account's user id can present it as `X-Session-Id` on
the existing unauthenticated puzzle-generation path and pollute that account's
custom-grid clue-cooldown bucket (§1): ADR-0031's route-layer guard rejects only
the `DAILY_SCOPE_ID` sentinel, not an arbitrary user id, because
`ClueCooldownRepository` has no notion of bucket "kind." The blast radius is
repeated clues on that one account's own custom grids — no data exposed, and
the session and daily buckets are untouched.

## Alternatives considered

- **A multiplayer game with one player.** It carries a lobby, a join code, scores
  and a live connection that solo does not need, and it would bypass the solo
  progress, assist and win screens.
- **Confirming words in the browser.** It would send the answers to the client,
  which ADR-0076 rules out.
- **A flag on the check request instead of a stored setting.** A caller could set
  it on a daily.

## Consequences

- The paid promise becomes true, and is enforced by the server.
- Solo gains a second kind of grid. Code that assumes every solo grid has a date
  must handle one that has none.
- Custom grids accumulate in the database, about 361 dailies' worth per year for
  a player who starts one a day. No purge is planned.
- Starting a multiplayer game now depends on the shared service token; a token
  drift already raises an alert.

## Amendment — help on a custom grid (2026-12-30)

The owner of a custom grid gets the same help as on a past daily (ADR-0135):
« Vérifier », and revealing a letter, the current word or the whole grid. Help is
never refused and never makes the player wait: nobody else plays this grid, so its
answers spoil only the owner's own game.

**What a finished grid earns** follows the one rule of the ADR-0135 addendum: found alone,
it flowers; with any letter revealed or its solution seen, it is finished and leaves
« À finir » as a closed bud.

**One read is enough.** `GET /v1/puzzles/custom/{puzzleId}/solution` returns every
letter cell, in the shape of a past daily's solution without its date. The page
derives the four actions from it and asks for it only once the player presses one.

- **Who.** The session must be the grid's owner. As for `check-word` (§2), the
  subscription is not asked for: a started grid stays playable once it ends, and its
  help stays with it. The choice of confirming words as they are filled changes
  nothing here either.
- **Refusals.** Without a session, the same 401 for every id. With one, the same 404
  for a grid of another account, a daily, a grid of a game together, a grid made from
  a player's words (ADR-0132) and an unknown id.
- **Caches.** Every answer, refusals included, is `private, no-store`.

`/verify`, `/hints` and `check-word` are unchanged. « Vérifier » on a custom grid
compares with this solution, so it needs neither `/verify` nor its 30 minutes. The
grid document still carries no letter (ADR-0076).

**A custom grid is nobody else's grid.** The server mints its id and builds a new grid
for it. A daily is always inserted under an id of its own and no code gives a date to
a stored grid. `game-api` mints a new id for each game and takes none from a player,
so a game together or a race cannot be played on a custom grid.

**Threat model.**

| Threat | Control |
|---|---|
| Read the letters of a daily to come, a game or a race | Only an id with an owner row is served, checked on the stored row before the grid is read |
| Read another account's grid | Owner compared with the session on each call; the refusal is that of an unknown id |
| Letters left on a shared computer | `private, no-store`; the offline cache of the site keeps no such answer |
| Another site asking with the player's cookie | Same cookie and CORS posture as `check-word` (ADR-0048) |

A solution read does not change the grid: letters, locks and the end of the game stay
with the page, as before (ADR-0126).

**Not chosen.** A route for each action: four contracts for letters the owner may read
anyway. The letters inside the grid document: anyone with the id can read that one.
Widening `/v1/puzzles/daily/solution`: it is public, cacheable, and answers from a
date.

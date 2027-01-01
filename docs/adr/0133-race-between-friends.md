# ADR-0133: A race between friends

## Status

Accepted (amends ADR-0084, ADR-0098 and ADR-0113 for races; builds on ADR-0018
and ADR-0130)

## Context

A shared game has one grid that everybody fills together. Friends also want to
play against each other (issue #2085): everybody gets the same grid, everybody
starts together, and the first to finish wins.

The lobby already gives the invitation, the roster, the common start and the
next game. What is missing is a grid per player, and a way to follow the others
without seeing what they write.

Out of scope: races between strangers, ratings, races played at different times.

## Decision

### 1. A mode of the lobby, not another kind of game

A lobby is `TOGETHER` or `RACE`. The host chooses while it is waiting, with the
`setMode` frame. The mode stays for the next games, until the host changes it
back in the waiting room. Existing lobbies are `TOGETHER`, and for them nothing
changes.

### 2. One private grid per player

Letters, locked cells, rank, finish time, name and seat live in `race_grids`, one
row per lobby, puzzle and player, created when the player enters the race. A racer
is a player who has a row. The `Lobby` aggregate never holds the letters of a race,
so nothing built from it can show them.

- `cellUpdated`, `wordLocked`, `wordRejected`, `cursorBumped` and `gameSolved` go
  to the connections of the player concerned only: those that joined as that
  `PlayerId`, with proof (§7). The session id a client names decides nothing.
- `lobbyState` is built for its recipient, with their own grid in the fields used
  today.
- A private grid travels only over a connection that has joined. Over REST, and in
  the `lobbyState` sent before `joinLobby`, `entries` and `lockedPositions` are
  empty.
- `cellUpdate` may name its puzzle; without it, the letter goes to the current grid.
  A letter meant for another puzzle, typed before the host started again, is dropped
  without a word.
- Presence says who is there, typing or idle, never where: its position is null.

### 3. What everybody sees

One frame, `raceState`, replaced whole each time: for each racer, the name and the
seat (thus the colour), the percentage, the rank, the finish time and whether they
are still playing; and when the next race starts. Snapshots carry the same.

It is sent after every change of what it says, a new name, a sign-in, a sign-out, a
departure and an erasure included, and always after the frame of the event itself:
`gameStarted` then `raceState`, `gameSolved` then `raceState`. A rank in it means
that the race is won; the others get no other frame for the win.

For one lobby, `raceState` and `lobbyState` are built and sent one at a time, from
the state read just before sending: an older one never arrives after a newer one.

The percentage counts **locked letters**, thus right words only. A grid that is
full but wrong is not at 100 %.

### 4. Finishing

A player finishes when every letter of their grid is locked. The server gives the
ranks one by one, under the lobby's lock, and stamps the time then: no ties. The
lobby counts the ranks it has given, so erasing a player's data neither frees
a rank nor shifts another.

The first to finish wins, and the lobby becomes `COMPLETED`. The others may go on
to the end of their own grid. `game.completedAt` is the time of the win; a player's
own time is in the standings.

Nobody enters a race once it is won, so the standings never exceed the eight seats
of the lobby, even when a seat is freed and taken again.

### 5. Arriving, leaving, starting again

A player is **present** while connected, or when lost for less than the 30 seconds
of grace of today.

- Before the win, a late player gets the whole grid, on the common clock. After
  it, they wait for the next race.
- Leaving gives up the seat. A racer who had not finished disappears from the
  standings with their grid; one who had finished stays there until the next race
  starts, or until the host goes back to the waiting room, so that everybody learns
  who won. Losing the connection gives up nothing. A racer whom the host removes
  disappears, finished or not (ADR-0029, amendment 2026-12-30).
- A player left alone finishes alone: nobody wins by default.
- Everybody starts together after 3, 2, 1: `startedAt` is 3 seconds after
  `gameStarted` is sent, and the browser hides the clues until then. It counts the 3
  seconds from the receipt of `gameStarted`, never from the device's clock. A letter
  that arrives before is dropped. Shared games start at once.
- Every start (first, next, automatic) needs two present players who have proved who
  they are (§7).
- The next race starts by itself after a countdown of 10 seconds, which does not
  begin at the win (ADR-0113) but once the race is won and **nobody present is still
  playing**. It needs the same two players as any start. What begins it is a
  finish, a departure, or an absence that passes 30 seconds; never someone joining
  or coming back: then the host starts. While the host is away nobody else could, so
  the return of a second player begins it too, and a start that fails is tried until
  the host is back. A countdown under way is not begun again.
  It stops when an unfinished racer comes back, or when the race no longer has
  those two players or a host.
- The host may start, or go back to the waiting room, as soon as someone has won.
  Both end the race of those still playing, so the screen names them first.
- A race without a host goes on and can be claimed (ADR-0098), won or not. It never
  starts the next one by itself.

There are no hints and no « Vérifier », as in a shared game.

### 6. Lists and retention

A won race is `COMPLETED`, but for a player who has not finished it stays among
the games to finish. The list says so for its reader (`stillToFinish`), with their
own progress.

The cleanup keeps its delays and gains one rule: **a letter accepted in a race is
activity of the lobby**, as it is in a shared game. The delay of a finished lobby
therefore runs from the last letter written by anyone, never from the win, and a
race someone is still playing is not erased.

### 7. Identity

In a race, a player proves who they are: with the cookie of an account (ADR-0066),
or with the secret of a guest session (ADR-0130). The first secret a session gives
counts as its proof.

- A row in `race_grids` exists only for a player who has proved it. A seat without
  proof does not race.
- A guest's row exists only while the secret of their session is remembered. On
  sign-out, a session without a remembered secret keeps the seat, without proof and
  without a row. A secret is not forgotten while a race row uses its session.
- A player who proves it later is a late player: a row before the win, the next race
  after it.
- Joining a race or writing a letter in it without proof is refused with
  `session-secret-mismatch`. That is what a client too old to send the proof gets,
  never another player's grid.

Signing in, signing out and changing name update the player's row with their seat,
in the same transaction, and also once they have left. When this gives one player
two rows in a race, the finished one is kept, the best rank first; if neither is
finished, the one with more locked letters. It never makes the move fail. Deleting
an account or erasing a guest session deletes the rows: that player disappears from
the standings, finished or not.

### 8. Measuring

The browser's `grid_started` and `grid_finished` carry `mode="race"`; the second
is sent for the player's own finish. No new identifier.

## Threat model

| Threat | Answer |
|---|---|
| Reading an opponent's letters | they are stored apart, and sent to their player only |
| Following their cursor | presence has no position in a race |
| Taking an opponent's identity | §7: letters never follow a name without proof. Playing under a friend's name is accepted between friends |
| Claiming a win | rank and time come from the server, from cells it has locked itself |
| Trying letters until a word locks | accepted between friends: the check is what locks a word. To be reopened before strangers ever race |
| Looking answers up, or getting help | accepted: friends know who they invite |
| Letters in a log | no log of `game` carries one: when `grid` refuses a word check, `game` logs the status and the problem type, never the answer's body |

## Consequences

- Easier: invitation, roster, start and next game are those of today, and a player's
  grid arrives in fields the site can already draw.
- Harder: `game-api` must know which player each connection belongs to before it
  sends. A new frame must say whether it is private in a race.
- Different: `COMPLETED` means "won", no longer "nobody plays", in a race.
- `game-api` has one replica, and a deployment starts the new server before the old
  one stops (ADR-0134): it cuts every connection for a few seconds. Grids and ranks
  are stored and the clock goes on for everybody. A countdown under way is lost: the
  host starts the next race. A player who has not come back 30 seconds after the first
  one is absent, and that absence counts like any other, so the others are not left
  waiting for them.
- A tab older than races still works with the fields it knows. If it reconnects to a
  race that is won, it shows the results, even to a player who has not finished;
  never another player's letters.
- Order of delivery: the server first, the choice in the waiting room last, shown
  only when the server sends `mode`. Going back to a server without races, once
  some exist, would open them as shared games with an empty grid.

## Alternatives considered

- **One lobby per player, tied together.** No private grid to add, but the
  invitation, start, host and next game would all have to be kept in step.
- **The race's grids inside `Lobby`.** One table less, but every snapshot, present
  and future, would have to remember to remove the letters.
- **Hiding letters in the browser.** They would still have been sent.

## Amendment 2026-12-29 — giving up, and the next race at any time

### Problem

A race ends when someone wins. If everybody is stuck before that, nothing ends it.

### Decision

1. **Giving up.** A racer who has not finished may give up, before or after the win,
   with the `giveUp` frame. It is final for this race: their grid no longer changes,
   and they are no longer playing. They keep their seat, see the standings, and race
   again in the next one. They are never shown the solution. The standings say
   `gaveUp`.
2. **Playing** now means: has not finished, has not given up, and is present.
3. **The countdown of §5** begins once nobody present is still playing, won or not.
   Giving up may begin it, like a finish, a departure or an absence. It stops when
   somebody present is playing again, a late player before the win included.
4. **A race without a winner is not a new state.** The lobby stays `IN_PROGRESS`:
   `COMPLETED` still means that someone has won, with a rank 1 and the time of the win.
   The screen reads it so: `IN_PROGRESS`, no rank, and nobody playing. A racer who
   comes back before the next race may still finish, and win.
5. **The host may start the next race, or go back to the waiting room, at any time.**
   Before the win, both end everybody's race without a winner, and the screen asks the
   same question first. Starting still needs two present players who have proved who
   they are.
6. **Naming the race.** `giveUp`, `rematch` and `returnToSalon` name the puzzle they
   end. Before the win, the host's two frames are refused with `invalid-state` without
   the current one, so a second click never ends the race that has just begun.
   `giveUp` for another puzzle is dropped, like a letter (§2).

What follows from the rules above:

- Giving up needs the proof of §7, as a letter does, and is activity of the lobby.
- Someone who gives up and then leaves has no row any more, like any racer who has not
  finished; so there are never more than eight. Back before the win, they are a late
  player with an empty grid.
- When one player has two rows (§7), the finished one is kept, else one not given up,
  else the one with more locked letters.
- If the winner's data is erased, nobody has rank 1 any more, but the race stays won:
  the page says so without a name.
- `stillToFinish` is false for a player who has given up.
- Until someone wins, the race counts as an active game of its host (ADR-0098).
- No new frame for the others: `raceState` says it all. Nothing is measured.
- Storage: one column added to `race_grids`, which the previous version ignores.

## Amendment 2027-01-01 — seeing a finished race grid again

A player who finished their own grid can open it again from the result (ADR-0113,
amendment of the same day), and it stays on screen through the 3 seconds and the
start of the next race. A player who gave up or has not finished never gets this
action: it would show them nothing but their own unfinished letters, and the
solution is never shown.

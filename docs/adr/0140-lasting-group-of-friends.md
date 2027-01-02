# ADR-0140: A lasting group of friends

## Status

Accepted (amended 2027-01-02: a valid cookie wins over a guest's headers when a
browser sends both; a count and a flame that belong to the group)

## Context

Friends who play WordSparrow together share nothing between two games (#2430). A
group with a name shows them, each day, who has finished the same small grid, so
that they can talk about it where they already talk, without spoiling it.

This is a trial of two weeks with one group. The design is the smallest one that
keeps its promises. The small daily grid itself is ADR-0139.

## Decision

### 1. `game/` owns the groups

It already knows both kinds of players a group is made of: an account through its
cookie (`HttpCookieVerifier`, ADR-0066) and a guest through the secret of their
session (`SessionSecrets`, ADR-0130). It hears of deleted and renamed accounts
(`UserEventSubscribers`, ADR-0049), erases guests, and moves a guest's seats to
the account at sign-in (`LobbyRebindRoute`).

A group is an aggregate of its own, not a lobby that lasts: a lobby ends, has a
grid and eight seats, and its snapshot carries letters (ADR-0133 §2).

### 2. The group

- **Name.** Required, at most 40 code points, tidied like the name of a grid
  (ADR-0132 §1): one line, nothing invisible, no reversed writing.
- **Members.** At most 20 in a group, and 10 groups for a player, in each of
  which they are a member of their own. The ten close creating and joining only:
  signing in may bring a player above, so that no group is lost.
- **Creating** takes an account, so that the group is not lost with a phone. It is
  free.
- **The creator** can rename the group, change its code and remove a member. Every
  member sees the code, to pass it on.
- **Joining** takes the code, by link or typed, and no account. A guest gives a
  name; an account joins under its display name. The page shows the name of the
  group and asks before joining (ADR-0051, amendment 2027-01-01). Joining twice
  keeps one line and takes the guest's current name.
- **Leaving** is open to everyone at any time. The last one out ends the group.
- **Removing a member** also changes the code, in the same write, as in a game
  (ADR-0029, amendment 2026-12-30).

### 3. What becomes of a member

| Event | Effect |
|---|---|
| The creator leaves or deletes the account | The group goes on without a creator, and each member can still leave. Nobody is given the role (ADR-0098) |
| Another member deletes the account | Their line and their days go with it |
| A guest signs in | Their place passes to the account, in every group. If the account was there already, one line remains, with the days of both |
| An account signs out | Nothing moves: its groups wait for it and no longer show on that device |
| An account uses another device | Same member, same groups |
| A guest changes device or clears the browser | They join again with the link; the creator removes the former line |
| A member has neither opened a group nor finished a small grid for 12 months | The line is deleted, without a word to the others |

### 4. A finished small grid

- The browser says it: `PUT /v1/small-daily/{date}/finish`, with the time shown
  at the end. `game` does not ask `grid` and receives no letter: `grid` is
  stateless and has no identity of its own to validate a finish against.
- The date is that of the grid, not of the moment: a grid begun before midnight
  counts for its own day. The server takes today and yesterday, on its own UTC
  clock, which is when the daily changes (ADR-0135 §2).
- It is kept with each of the player's memberships, never elsewhere. One call
  serves all their groups; for a player without a group, nothing is stored.
- Someone who finished **before** joining appears too: the browser says it again
  after joining. Saying it twice changes nothing, and the first time stays.
- **Finished with help** counts as finished. The browser then sends no time, since
  the site shows none for such a grid (ADR-0135), and the group does not say why.

### 5. What members see

- The members, in the order they joined, and for today and yesterday **who has
  finished**, in that same order.
- **Times** only for a day the reader has finished too, with or without help. Until
  then the server leaves them out.
- Never a letter, a clock time, or the progress of a grid under way.
- Nobody is shown as absent or late. The answer says nothing about the others: no
  last visit, no « not yet », no count of missed days. No text on the site may say
  it either.
- No rank: the order never follows the times.

### 6. The contract

REST only. The site reads the groups when the page opens and when it comes back
into view; no WebSocket frame.

| Route | Who |
|---|---|
| `GET /v1/groups`: all the caller's groups, complete | member |
| `POST /v1/groups` | account |
| `POST /v1/groups/invitation`: name of the group, and whether it is full | whoever has the code |
| `POST /v1/groups/join` | whoever has the code |
| `PATCH /v1/groups/{groupId}`: name | creator |
| `POST /v1/groups/{groupId}/code` | creator |
| `DELETE /v1/groups/{groupId}/members/{memberId}` | that member, creator |
| `PUT /v1/small-daily/{date}/finish` | anyone |

A guest names their session in `X-Session-Id` and proves it with
`X-Session-Secret`, both required. A browser may send both identities at once.
*(Amended 2027-01-02: the cookie wins when it is valid — see the amendment below.)*
The code travels in bodies, and neither it nor a
session id in an address of the API. Ids of groups and members are random, not
UUID v7 (ADR-0003 §6), since a v7 says when it was made.

### 7. Storage and retention

`friend_groups`, `friend_group_members`, and `friend_group_finishes` (member, day,
time if any). The last two go with the line above them (`ON DELETE CASCADE`).

- **A finished day** is kept until the end of the next one.
- **A member** is kept until they leave, are removed, delete their account, erase
  their session, or have neither opened a group nor finished a small grid for 12
  months. Only for this, the date of the last visit is stored; no answer carries it.
- **A group** is kept while it has a member.
- **The secret of a guest** is not forgotten while a group uses it: the database
  refuses it (ADR-0130 §5).

Deleting the account erases by the event of ADR-0049, and the refusal of a deleted
account covers groups. Access and portability are answered by hand, from the
address in the privacy notice, as for the rest. The rows of the retention schedule
come with the routes. The privacy page is read by the maintainer and online before
a screen offers groups.

### 8. Offensive names

A group is private, so there is no public list and no button to report. The
contact address of the site takes complaints, and an offensive name is replaced by
hand after one. The creator can rename the group, and remove a member, whose name
goes with them.

### 9. Later, not built

- **Taking the role of creator** in a group that has none.
- **Renaming a group as the maintainer**, by its id, without seeing its members.
- **Starting a game from the group.** Groups and lobbies are in the same context,
  and a member answers to the same identity as a seat.
- **A Discord app.** Membership is one kind of player among two; a third kind and
  another way in can be added to the contract without changing the first two.

## Threat model

Assets: who is in a group, the days and times of its members, their names.

| Threat | Answer |
|---|---|
| Reading a group from outside | Only a proved member gets it. Unknown group and group of others: one 404 |
| Guessing a code | 10 characters out of 31 drawn by a secure generator, about 8 × 10¹⁴ codes, and a limit of requests per address at the edge |
| A link forwarded to a stranger | It shows the name of the group and whether it is full, and nothing of its members. Whoever joins has a line that every member sees. The creator removes it, which also changes the code |
| A removed member coming back | The old code opens nothing, and the new one is not sent to them |
| Acting for another member | The cookie or the secret decides, never an id in the request. Members know each other by an id of the group alone; neither account id nor session id is sent |
| Passing for a friend by name | A name opens nothing, and each member has a line of their own |
| Learning times before finishing | The server sends the times of a day only once the reader's own finish is recorded for it, as their browser declares it (§4) |
| Learning letters | None is received, stored or sent |
| Recording for another day, or much later | Today and yesterday only, on the server's clock; the first time stays |
| Counting a finish twice | One finish for a member and a day, counted in the same write that records it, alone on the group |
| Telling from the count or the flame who finished, or who did not | Both belong to the group. Nothing stored with them, and no answer, ties them to a member |
| Flooding | 20 members in a group, and no creating or joining beyond 10 groups, checked when they are written; creating takes an account |
| Script or hidden text in a name | The name of a group and the one a guest gives are bounded and tidied by the server; every name is rendered as text |
| Names or codes in a log | Logs carry ids and counts only |
| A deleted account coming back through a request under way | The write is refused (ADR-0049, amendment 2026-12-30) |
| An account signed out elsewhere | Creating and joining ask `identity` again, past the short cache of `HttpCookieVerifier` |

## Consequences

- Easier: a reason to come back each day that asks nothing of those who do not.
- Harder: a guest's secret may now live as long as a group; the cleanup of
  ADR-0130 must know every table that uses one.
- Different: `game` stores something about a grid that is not one of its games. It
  knows the date only, never the grid.
- Order of delivery: contract, server, privacy page, then the screens.

## Alternatives considered

- **A new bounded context.** Cleaner if groups grow; today it would copy the
  guests' proof, the cookie, the account events and the erasure.
- **`identity`.** It knows no guest, and a guest is a full member.
- **Reading the finish from the synced progress** (ADR-0075). It exists for accounts
  only, and `identity` does not look inside it.
- **Checking the grid with `grid`.** The letters would travel once more, to prove
  something to friends.
- **An event from `grid`.** `grid` does not know that a solo grid is finished.
- **One finish per player, in a table of its own.** One more erasure and one more
  cleanup to keep right; with the membership, both come for free.
- **Passing the role of creator to the eldest member.** Nobody asked them.
- **A longer history.** A calendar of the others' days is what a reproach is made
  of. *(Amended 2027-01-02: the group keeps a count and a flame, and no past day — see
  the amendment below.)*

## Amendment 2027-01-02 — a valid cookie wins over a guest's headers

A browser may send both identities at once: a session cookie, attached on its own,
and a guest's `X-Session-Id`/`X-Session-Secret`, if the frontend still holds them
from before sign-in. The cookie wins when it is valid, and the guest's headers
count only without a valid one, so that somebody who has signed in acts as their
account, not as the guest they used to be.

## Amendment 2027-01-02 — a memory that belongs to the group

A group may look back on what it has done, and never on what one of its members has.
It remembers two things.

- **The count** of all the small grids its members have finished since it exists. It
  only goes up: a member who leaves, is removed or deletes the account takes nothing
  from it.
- **The flame**: the number of days in a row on which **at least one** member finished
  the grid of that day. It is alive while the last such day is today or yesterday
  (UTC). Otherwise it is 0, and the site says nothing of a loss, nor of who kept it or
  did not.

**What counts.** A finish counts once for a member and a day, as it is first recorded.
Saying it again, or from another device of the same account, adds nothing; neither does
a sign-in that merges two places. Somebody who joins and says today's finish again
counts for that group too. Each of a player's groups has its own count and flame.

**Yesterday's grid** finished after midnight counts for yesterday, even when somebody
has already finished today's: two days ago, then today, then yesterday is an unbroken
run.

**What is kept**, on the line of the group: the count, the last day on which somebody
finished, the length of the run that ends there, and the length of the one that stopped
two days before it, which yesterday's grid can still join to it. No list of past days,
no name, no member. It goes with the group (§7).

**The contract.** `minisFinished` and `daysInARow` in every group of `GET /v1/groups`,
always present; 0 for a flame that is out. Neither comes with a date or a member.

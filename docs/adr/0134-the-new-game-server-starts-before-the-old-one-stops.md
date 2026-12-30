# ADR-0134: The new game server starts before the old one stops

## Status

Accepted (amends ADR-0018 §3 on state and replacement, and the replacement described
in the consequences of ADR-0133)

## Context

A deploy of `game` stops the server, then starts the next (`Recreate`). Between the
two nobody serves. Over 22 deploys, the time from the order to a ready server had a
median of 33 s (28 to 42 s), 21 s of which is the start-up. Games under way are cut
for about that long. `Recreate` was chosen when lobbies
lived in memory. They are in Postgres now, and every change to a lobby or a race
locks its row (`SELECT … FOR UPDATE`), so two servers may write to one game.

Some state still lives in one process: who is connected, who gets each message, the
30 s before a player counts as absent, and the countdown to the next race.

## Decision

**The deployment becomes `RollingUpdate` with `maxSurge: 1` and `maxUnavailable: 0`.
`replicas` stays 1.** This is an overlap of a few seconds at each deploy, not a
second server.

1. The new server migrates the schema, then answers its readiness probe. The old one
   serves everybody meanwhile.
2. Kubernetes sends new connections to both, then stops the old one.
3. The old server closes every connection at once with code 1012, and answers 503 to
   new ones. Clients come back by themselves: the first try is immediate, and one that
   still reaches the old server tries again about half a second later.

There is no `preStop` pause: it would lengthen step 2, the only moment when two
servers hold players.

### What each server may decide

- **The old one declares nobody absent** once told to stop: neither for connections it
  closes itself, nor for a grace begun before. The player may already be on the new
  server, which it cannot see.
- **The new one waits 30 s for the players of a game that was under way.** It knows
  that a game comes from the former server when the last activity is no later than one
  minute after its own first connection. Its start-up time cannot tell: people go on
  playing on the old server after the new one has started.
- **The new one shows everybody the lobby each time a player joins**, during that same
  minute. Whoever came over first thus gets what the others still wrote on the old one.
- **Each closes the connections of a deleted account that it holds**, whichever of the
  two handles the event.

### Migrations

The old server runs on the new schema for the length of the overlap, and again after
a rollback. **Every `game` migration must leave the version in production working**:
add first, remove in a later deploy. Breaking this rule breaks games during a normal
deploy.

A migration that needs a lock on a whole table waits for the old server's transactions,
and the old server's next queries on that table wait behind it. Such a migration sets a
short `lock_timeout`: it then fails, the new server exits, and Kubernetes tries again.

### When the new server does not start

The old one stays: `maxUnavailable: 0` forbids stopping it before the new one is ready.
The workflow waits 5 minutes, records the diagnostics, then runs `helm rollback`. The
old pod still matches the revision restored, so only the new pod should go, and players
should see nothing. This covers a bad image, a failed migration, a missing secret and a
node with no room.

**It does not cover a server that fails after it was ready.** The old pod is gone by
then. Nobody serves until Kubernetes has restarted the container, or until a rollback
has started another server: about the cut of a `Recreate` deploy, and longer if it
crashes again. A server that answers its probe but misbehaves needs a rollback by hand,
which is an overlap too.

### Room for two pods

One game pod requests 100m of CPU and 256 MiB, and may use 512 MiB. A node must have
that request free to accept the second pod, and up to 512 MiB of memory really free
while it starts. Without the first, the new pod stays `Pending` and the old server goes
on. Without the second, the kernel may kill a process on the node. The two pods need
not share a node.

The requests of a `game` deploy fit. The logs of the deploy of 2026-12-29 23:50 UTC show the first new pods
of identity, survey, billing and grid scheduled within 18 s, on three workers, before
any of their old pods could stop: 1280 MiB of requests above the usual. If the five
contexts deploy together and the room is short, the new `game` pod waits and the old
server goes on. The memory really used is on the SigNoz dashboard « Cluster / Host
Health ».

The database must also accept a second pool of 10 connections.

## Evidence

**No rollout ran with real containers or traffic.** The rollout and the rollback were
rehearsed with simulated nodes and pods (second table). The trials with players ran two
real game server processes on one loaded machine, over one Postgres 16 and NATS, behind a TCP proxy that
sends new connections to both for 1 s, then to the old one for another 0.5 s after it is
told to stop. Times run from that order to stop.

| Trial | Result |
|---|---|
| Shared game, two browsers typing, 12 handovers | back after 0.4 to 2.3 s; no message shown; 137 of 137 letters stored under the right player; same grid on both screens |
| Last letter typed during a handover | the game ends 1.9 to 2.7 s later |
| Shared game, one player goes over first while the other still writes | without the rule above, those letters are missing from the first player's screen; with it, they are there |
| Race, three WebSocket clients writing, 10 handovers | back after 0.5 to 2.2 s; no error |
| The letters of that race, 5 of the handovers | 240 of 240 stored 8 s after the last one; in 3 runs the newest 1 to 4 of a player were still waiting for their answer when typing ended |
| The same race 35 s later, 5 of the handovers | all three still racing |
| Race where the others gave up and the host never comes back | see below |
| Deleted account, 16 connections spread over the two servers | all 16 closed; 8 of 16 when only the server handling the event closes its own |
| New server without a database | it exits after 6 s; the player on the old one stays connected and served |
| This server on a schema one migration ahead | it starts |

The race where the host never comes back shows why the 30 s rule is needed. With the
start-up time as the limit, the countdown began 2.0 s after the stop: a player slow to
come back lost their race. With the rule above it began after 30.4 to 30.9 s (3 runs).

The rehearsal ran the API server and controllers of k3s v1.35.3+k3s1, nodes and pods
simulated by kwok, and Helm v4.2.1 with the production values and the workflow's
`--wait=legacy`, with shorter timeouts. It ran twice: on a release first installed with
client-side apply, then with server-side apply. Both gave the same results.

| Rehearsal | Result |
|---|---|
| `Recreate` to `RollingUpdate` | accepted; the old pod is told to stop only once the new one is ready |
| New pod never ready, or no node with room for it | Helm fails at its timeout, the old pod is untouched, the rollback succeeds |
| Back to `Recreate` with the former chart | accepted; `rollingUpdate` goes away by itself |

Still deduced from the chart and documented behaviour: what ingress-nginx does, the
delay before new connections leave the old pod (simulated by the proxy), the start-up
probe, and the memory of the real nodes. The race in the first table was played by
WebSocket clients, which send unanswered letters again when they return, as the site does.

On 2026-12-30, with two servers and the site built from main at 61b4535b, two browsers
typing in a shared game, then in a race, came back 0.3 to 1.3 s after the order to stop
over 8 handovers, with 220 of 220 letters stored, both seats kept and the clock right.

## Consequences

- A deploy cuts a game for 0.4 to 2.3 s in the trials, instead of about 33 s. The
  start-up time no longer counts, unless the server crashes.
- For the second or so when players are split between two servers, they do not see each
  other's letters. The letters are stored, and each arrival on the new server shows them
  to everybody there. If their writer never comes over, the others see them at the next
  arrival or at their own next reconnection.
- A countdown under way is lost with the old server, as today: the host starts the
  next race. So is the automatic next game of a shared game.
- A grid still being fetched after 3 s is lost with the old server. The button is free
  again and the host presses it once more.
- An account event that fails for good during the overlap may be written twice to the
  dead-letter stream: both servers listen for that failure.
- Going back is reverting the chart commit. The code works with both strategies.
- **More than one replica stays forbidden**: messages do not cross between servers.

### Order of delivery

1. The clean close, and with it the commits of the three rules of the new server: the
   30 s, the lobby shown to everybody, the deleted accounts. A `Recreate` deploy.
2. The chart, alone. Its own deploy is the first overlap, so the server in production
   must already close cleanly.

Without the commit of the 30 s rule, an overlap can end a race for a player slow to come
back (see the evidence).

## Alternatives considered

- **Keep `Recreate` and start faster.** Worth doing, but the whole start-up is still
  a cut, and a failed start still leaves nobody serving.
- **Several servers sharing messages** (ADR-0018, future work). It would remove the
  split second and survive the loss of a node. It needs shared presence and timers,
  for a game that one server carries easily.
- **`minReadySeconds`, to keep the old pod 10 to 15 s more.** It would cover a crash in
  those seconds only. The new pod receives connections as soon as it is ready, so players
  would be split between two servers for as long, without seeing each other's letters, at
  every deploy. Rejected.
- **Wait for a quiet moment to deploy.** It delays fixes and never ends while somebody
  plays.

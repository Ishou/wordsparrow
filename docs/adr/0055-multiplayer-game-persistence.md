# ADR-0055: Multiplayer game persistence (Postgres adapter, GC matrix, RGPD erasure cascade)

## Status

Accepted — 2026-05-11

## Context

ADR-0018 introduced the `game` bounded context (lobbies, players,
WebSocket realtime, last-write-wins cell entries) and explicitly
deferred durable persistence to "Wave D+". That deferral has run its
course:

- The only `LobbyRepository` adapter today is `InMemoryLobbyRepository`.
  Every `game-api` restart wipes every lobby. The port already promises
  "a Postgres adapter when it lands" in its KDoc.
- Users want to fill one large grid across several sessions ("start
  tonight, come back tomorrow"). The current 30-minute WAITING TTL on
  `LobbyGarbageCollector` and the absence of any IN_PROGRESS or
  COMPLETED retention rule make multi-day play impossible even on a
  single, never-restarted process.
- The frontend already has a stable identifier for "the same browser":
  `bliss.session.id` in `localStorage` — a UUID v7 minted on first
  visit (ADR-0021 chose UUID v7 for session identifiers; the frontend
  writes it via `getOrCreateSessionId`). This `SessionId` is
  sufficient to reattach a returning player to their lobbies. OAuth
  remains explicitly out of scope.
- Persisting lobby state in Postgres turns the existing "Effacer mes
  données" flow into a real GDPR Article 17 obligation. The current
  grid-api `DELETE /v1/sessions/{sessionId}` deletes
  `puzzle_hint_usage` rows; game-api needs the equivalent surface, with
  cascade semantics that do not destroy other players' state.

## Decision

### a. Postgres adapter for game-api

`game/infrastructure` gains `PostgresLobbyRepository`, implementing the
existing `LobbyRepository` port (including the `mutate(id, mutator)`
contract whose `null` return atomically deletes — preserved). Stack
mirrors grid-api's `PostgresPuzzleRepository`: HikariCP for
the pool, raw JDBC for queries (no JPA, no Exposed), Flyway for
migrations under `game/infrastructure/src/main/resources/db/migration/`,
Testcontainers Postgres for the contract tests. Schema is a single
forward-only migration introducing `lobbies`, `lobby_players`,
`lobby_cell_entries`, with `ON DELETE CASCADE` on the children. The
`lobbies.id` column is `TEXT` to carry the base58 nanoid format from
ADR-0020.

### b. `BlissDatabase` is copied into game/, not shared

The grid context already ships a `BlissDatabase` helper (Hikari pool
lifecycle + Flyway invocation + structured logging). The natural urge
is to extract a shared `infra-common` module and reuse it.

We reject that. Konsist's `InfrastructureArchitectureTest` enforces
"no cross-context imports" (ADR-0001 §1). Reusing `BlissDatabase` from
`grid/infrastructure` inside `game/infrastructure` would require
`com.bliss.game.infrastructure.*` to import `com.bliss.grid.*`, which
the rule forbids. Creating a third module (`infra-common`) to host it
would force a Konsist allowance we do not want to grant — once we open
that door, future "small shared helper" PRs will widen it.

The class is ~50 lines, depends only on HikariCP + Flyway, and is
stable (no churn since it landed). Duplication is the chosen
trade-off. If the two copies diverge, each copy is the canonical
answer for its own context. This is recorded as a risk in the
Consequences section.

### c. Garbage-collector relaxation matrix

`LobbyGarbageCollector` is broadened from "evict WAITING after 30 min"
to a per-state matrix:

| State        | TTL              | Notes                                                          |
|--------------|------------------|----------------------------------------------------------------|
| IN_PROGRESS  | never evicted    | Players can return any time; this is the whole point of the change. |
| WAITING      | 24 hours         | Long enough for an owner to share a join code overnight; replaces today's 30 min. |
| COMPLETED    | 7 days (anon-only) | Leaves a window for players to review the finished puzzle. **Amendment 2026-07-03**: a lobby where any seat carries a `userId` is exempt — signed-in players keep their finished games indefinitely (their cross-device "Mes parties" per ADR-0066 would otherwise silently lose history); erasure remains available via the RGPD cascade and account deletion. Anon-only games keep the 7-day TTL as the storage backstop. |

Implementation lives in `LobbyGarbageCollector`; the port gains
`findIdleCompleted(cutoff)` alongside the existing `findIdleWaiting`,
and both in-memory and Postgres adapters implement it. TTLs are
constructor-injected so tests do not have to wait wall-clock time. The
cutover sequencing is documented in the rollout plan §12.

### d. Query path: `sessionId → lobbyIds`

The `LobbyRepository` port gains:

```kotlin
suspend fun findBySessionId(sessionId: SessionId): List<Lobby>
```

It returns every lobby the session is or was a member of, in **every
lifecycle state** (WAITING, IN_PROGRESS, COMPLETED), ordered by
`lastActivityAt` descending. WAITING and COMPLETED are included so a
returning player can resume a not-yet-started game or review a
finished one — the matrix in (c) keeps both around long enough to be
useful. The Postgres adapter implements this as a single
`lobbies JOIN lobby_players ON lobby_id` query, indexed via
`lobby_players(session_id)`.

A new REST surface `GET /v1/sessions/{sessionId}/lobbies` exposes this
on game-api. The "My games" card on Accueil consumes it. No
pagination — see Consequences.

### e. OAuth migration path

When OAuth lands, `SessionId` becomes a deterministic projection of
`userId`, e.g. `SessionId(uuidv5(namespace = BLISS_USER, name = userId))`.
The database schema does **not** change. The `lobby_players.session_id`
column, the `lobby_cell_entries.written_by_session_id` column, and the
`lobbies.owner_session_id` column continue to mean "the identity of
this player as far as game-api can tell". Only the identity adapter
(the thing that resolves an HTTP request to a `SessionId`) changes,
from "read `localStorage`" to "resolve OAuth subject → deterministic
UUID". No data migration. No orphaned rows.

This is the central reason the schema is keyed by `SessionId` rather
than by a future `UserId` — keeping today's anonymous identifier in
the same column shape that tomorrow's authenticated identifier will
project into.

### f. RGPD erasure cascade — three rules

Persisting lobbies in Postgres turns "Effacer mes données" into a real
Article 17 obligation. game-api gains `DELETE /v1/sessions/{sessionId}`
mirroring grid-api's existing surface. The frontend Erase button calls
both grid-api and game-api and treats either failure as a hard error
(no "data erased" toast if half the cascade failed).

Per lobby that the erased `sessionId` is a member of, exactly one of
three rules applies. They are applied transactionally per lobby (one
`SELECT … FOR UPDATE` over every affected lobby in the Postgres
adapter; the per-lobby `ReentrantLock` in the in-memory adapter):

1. **Erased user owns the lobby and is the sole player.** The `lobbies`
   row is `DELETE`d. `ON DELETE CASCADE` removes the matching
   `lobby_players` and `lobby_cell_entries` rows automatically. No
   manual cleanup pass.
2. **Erased user owns the lobby with at least one remaining player.**
   Ownership is transferred to the **earliest-joined remaining
   player** (`ORDER BY joined_at ASC LIMIT 1` excluding the erased
   session). The erased user's `lobby_players` row is removed. Their
   `lobby_cell_entries` rows are anonymised: `written_by_session_id`
   set to `NULL` on Postgres, or to a zero-UUID sentinel in the
   in-memory adapter (the DTO mapper aligns the two). **Cell letters
   themselves are kept** — removing them would render the puzzle
   incoherent for the remaining players, which is a worse outcome than
   severing attribution.
3. **Erased user is a non-owner player.** The `lobby_players` row is
   removed and the `lobby_cell_entries` rows are anonymised as in
   Rule 2. `ownerSessionId` is unchanged.

The endpoint returns aggregate counts (`deletedLobbies`,
`transferredLobbies`, `removedPlayerships`, `anonymisedEntries`) and
always responds 200, even when no rows were affected — disclosing
presence is itself a leak, matching grid-api `SessionRoute.kt`'s
posture. Erasure is idempotent: re-running yields all zeros.

This is the **only** path in the codebase that transfers lobby
ownership. The regular `LeaveLobbyUseCase` deliberately does **not**
transfer ownership on owner-leave (see the rollout plan §10): the
owner is expected to come back tomorrow via "My games", and
prematurely promoting a replacement would make returning users
second-class citizens in their own lobby. Erasure is the opposite
case: the user is gone permanently, and leaving a "dead owner"
attached to a multi-player lobby would lock the remaining players out
of every owner-gated action (start, kick, change settings). Hence the
transfer.

## Consequences

**Easier.**

- Multi-day games are possible. The original user need ("start tonight,
  finish tomorrow") becomes the default path.
- Lobby state is durable across `game-api` rollouts. Today every
  rolling restart is silent data loss; after this change it is a
  no-op.
- Real Article 17 compliance for game-api state. The privacy notice
  already commits to erasure; today's in-memory store made that vacuous
  for lobbies, and this ADR makes it operational.
- A returning player can find their games without bookmarking a URL or
  remembering a 6-character join code, via the "My games" card.

**Harder / new costs.**

- One more Flyway migration set to maintain. Standard cost.
- `BlissDatabase` is duplicated between `grid/infrastructure` and
  `game/infrastructure`. Documented in §b above. If a third context
  appears, that is the trigger to re-evaluate `infra-common`; until
  then, two copies is the lower-friction answer.
- **Orphan owner edge case.** A user can clear `localStorage` without
  ever pressing "Effacer mes données". Their `SessionId` is then
  unreachable but `ownerSessionId` rows in `lobbies` still point at
  it. Players can keep playing; only owner-gated actions are
  unavailable on those lobbies. The rollout plan §10 documents the
  trade-off in `LeaveLobbyUseCase`'s KDoc. OAuth makes this edge case
  disappear because identity will be server-recoverable.
- **Backup-window residue.** CNPG backup retention will keep deleted
  lobby rows in cold storage beyond the erasure call, exactly as the
  privacy notice already discloses for `puzzle_hint_usage`. No new
  disclosure required.
- **Anonymised attribution shape divergence between adapters.** The
  Postgres adapter uses SQL `NULL` on `written_by_session_id`; the
  in-memory adapter uses a zero-UUID sentinel because
  `CellEntry.sessionId` is non-nullable today. The DTO mapper papers
  over the difference. If a future UI needs to render "erased user"
  distinctly from "real user", we promote `CellEntry.sessionId` to
  `SessionId?` in the domain — explicitly out of scope here.

**Out of scope (deliberate non-goals).**

- **Manual ownership transfer** between two living users. Erasure is
  the only ownership-mutation path; leave is not. If a "promote
  player" use case becomes necessary, it gets its own ADR.
- **Pagination** on `GET /v1/sessions/{sessionId}/lobbies`. A single
  anonymous session naturally caps at a handful of lobbies; cursor
  pagination is a future change only if real usage proves it
  necessary.
- **OAuth identity adapter.** The schema is shaped to accept it (§e);
  the implementation is a separate ADR when that work begins.

## Amendment 2026-05-12 — exclude WAITING lobbies from listing

The original design (§d) returned lobbies in all lifecycle states.
Field feedback showed this conflated "salons d'attente" with
"parties": un-started lobbies appeared in "Mes parties" and produced
confusing 404 errors when the WAITING TTL evicted them between fetch
and click. The listing now returns only IN_PROGRESS and COMPLETED.
WAITING lobbies remain joinable via direct URL / invite code. The GC
matrix in §c is unchanged; only the read projection narrows.

## Amendment 2026-05-13 — split CNPG cluster into its own Helm chart

The original cutover (§a) packaged the CNPG `Cluster` CRD inside the
api Helm chart at `game/api/deploy/chart/templates/postgres-cluster.yaml`.
That coupling produced a destructive loop on the very first prod
deploy: a fresh 3-instance CNPG cluster on Hetzner volumes bootstraps
in 5-10 min, longer than the api chart's `helm upgrade --wait
--timeout 5m`. Every failed api deploy auto-rolled-back to the
pre-cutover revision, which deleted the Cluster CRD, forcing the
next deploy to re-bootstrap from scratch. Four consecutive timeouts
were observed on 2026-05-12.

A first attempt (PR #403) annotated the Cluster with
`helm.sh/resource-policy: keep` to survive rollback. That annotation
only applies to `helm uninstall`, not `helm rollback`, so the loop
continued.

Resolution — split the chart in two:

- `game/api/deploy/db-chart/` — chart name `bliss-game-api-pg`,
  installed as Helm release `wordsparrow-game-api-pg` (matrix entry
  `db-release-name` in the CD workflow). Owns the CNPG `Cluster` CRD
  and its backup configuration. Install-once-update-rarely; the deploy
  workflow runs `helm upgrade --install` idempotently on every push,
  but the diff is empty in the steady state. The CNPG-managed Secret
  (`<release>-app`) and Service (`<release>-rw`) names line up with
  the api chart's `database.clusterName` value.
- `game/api/deploy/chart/` (Helm release `wordsparrow-game-api`)
  owns the api Deployment, Service, Ingress. It references the
  cluster's `<clusterName>-app` Secret for `DATABASE_URL` and
  hits `<clusterName>-rw` from a `wait-for-postgres` initContainer.
  The Cluster CRD is gone from this chart.
- The CD workflow (`.github/workflows/deploy-api-k8s.yml`) deploys
  the db chart first, then `kubectl wait --for=jsonpath
  '{.status.phase}'='Cluster in healthy state' ... --timeout=15m`,
  then the api chart. First-bootstrap pays the 15 m up front;
  steady-state deploys stay tight at 5 m.

Bounded-context separation is preserved: the db chart is part of
the game/ tree. Grid's chart is **not** split in this amendment —
its CNPG cluster has been live and healthy since the original
cutover, so the same destructive loop has never bitten it. Splitting
grid's chart is a follow-up.

## Amendment 2026-05-13 — listing includes owner-only memberships

The original §d query joined `lobby_players` only:

```sql
SELECT l.id FROM lobbies l
JOIN lobby_players lp ON lp.lobby_id = l.id
WHERE lp.session_id = ?
  AND l.state IN ('IN_PROGRESS', 'COMPLETED')
ORDER BY l.last_activity_at DESC
```

Combined with the leave-grace coroutine that removes the owner from
`lobby_players` after their WS disconnect, this meant an owner who
refreshed mid-game lost their lobby from "Mes parties" until a
co-player rejoined. The `Lobby` domain invariant at `Lobby.kt:108-111`
already documents that the owner may be absent from `players` after
they leave, with `ownerSessionId` preserved precisely so they can
return via "My-games" — but the query never honored it.

The query now keeps a lobby in the listing for its owner regardless
of `lobby_players` membership:

```sql
SELECT l.id FROM lobbies l
WHERE (l.owner_session_id = ?
       OR EXISTS (SELECT 1 FROM lobby_players lp
                  WHERE lp.lobby_id = l.id AND lp.session_id = ?))
  AND l.state IN ('IN_PROGRESS', 'COMPLETED')
ORDER BY l.last_activity_at DESC
```

The `LobbySummaryDto` returned by the listing endpoint already
carries `code`, so the owner re-joins via the new-joiner branch of
`JoinLobbyUseCase` (which adds them back to `lobby_players`); no
additional owner-bypass in the join path is required. `EXISTS`
avoids row duplication when the session is both the owner and
present in `lobby_players`.

## Amendment 2026-05-13 — owner re-entry via backend bypass, not frontend code-stash

The previous amendment ("listing includes owner-only memberships") stated that
`LobbySummaryDto.code` is already present on the wire, so the owner could
re-join via the existing code-check path without a new backend branch — the
frontend "Mes parties" CTA simply needed to call
`lobbyJoinCodeStash.stash(lobby.id, lobby.code)` before navigating.

PR #416 takes the backend-bypass approach instead:

- A new `lobby.isOwner(sessionId)` branch in `JoinLobbyUseCase` runs before
  the code check and re-adds the owner to `players` without consulting the
  code. Auth is `ownerSessionId == sessionId` — identical posture to the
  existing member-reconnect bypass (`lobby.hasJoined(sessionId)`).

**Why the backend over the frontend:**

1. `MyLobbiesSection` is a pure-presentational component; injecting an impure
   `lobbyJoinCodeStash` callback couples it to session context and breaks that
   contract.
2. If the code has been rotated since the owner left, the frontend-stash
   approach silently uses a stale code and locks the owner out. The backend
   bypass is rotation-safe.
3. The auth surface is unchanged: an outsider whose session id does not match
   `ownerSessionId` still hits the code-check path and earns `WrongCode`.

## Amendment 2026-07-07 — RGPD rule 2 vacates instead of transfers; GC gains an ownerless sweep (ADR-0098)

ADR-0098 (multiplayer ownership as a claimable lease) makes ownership something
a user holds until they finish a game or **explicitly** relinquish it, and lets
a relinquished game be *claimed* by any present player. Two parts of this ADR
change as a consequence.

**RGPD cascade rule 2 → vacate.** §f rule 2 previously *transferred* ownership to
the earliest-joined remaining player. Under ADR-0098 the free-tier quota counts
games by `owner_user_id`, so a transfer would conscript an unconsenting player
into ownership and could push a free player over their one-active-game limit
involuntarily. Rule 2 now **vacates** ownership instead:

- `owner_user_id` is set to `NULL` — the lobby becomes *ownerless* and drops out
  of every user's quota and "Mes parties".
- `owner_session_id` is anonymised to the same zero-UUID sentinel §f already uses
  for `written_by_session_id`, so **no erased identifier remains** on the row.
  (This is strictly cleaner than the old transfer, which left a *real* other
  user's id as owner.)
- The erased user's playership is removed and their cell entries anonymised,
  exactly as before. Cell letters are kept.
- Any remaining player may then *claim* the lobby (ADR-0098) to restore
  owner-gated actions. `EraseSessionResult.transferredLobbies` is renamed
  `vacatedLobbies` (or kept with vacate semantics — reviewer's call; the wire
  count is documented either way).

Rules 1 (sole owner → delete) and 3 (non-owner → drop playership) are unchanged.
The "only path that transfers ownership" statement (lines 162-171) is superseded:
after ADR-0098 there is no ownership *transfer* at all — erasure vacates, and a
living user reclaims by explicit claim.

**GC matrix gains a fourth row.** The §c matrix gains:

| State (ownerless)                    | TTL             | Notes                                                                 |
|--------------------------------------|-----------------|-----------------------------------------------------------------------|
| non-terminal & `owner_user_id IS NULL` | 7 days          | Relinquished or RGPD-vacated games idle beyond 7d are evicted. Keyed on `last_activity_at`. Prevents ownerless games (incl. abandoned `IN_PROGRESS`) accumulating. **Owned** `IN_PROGRESS` remains never-evicted-by-idle. |

The port gains `findIdleOwnerless(cutoff)` alongside `findIdleWaiting` /
`findIdleCompleted`; both adapters implement it.

## Amendment 2026-07-08 — destroy ownerless-and-empty lobbies immediately (ADR-0098)

The 2026-07-07 amendment added a 7-day ownerless GC sweep as the backstop for
relinquished / RGPD-vacated games. That sweep is keyed on idleness, so a lobby
that becomes both **ownerless** (`owner_user_id IS NULL`) **and empty**
(`players` map empty) would otherwise linger for up to 7 days as a ghost that
nobody owns or is playing. This amendment tightens the invariant:

> `ownerUserId == null && players.isEmpty()` ⇒ the lobby does not exist.

The destroy fires at **every transition** that can produce that state,
regardless of how it is reached, via the shared domain predicate
`Lobby.isDefunct()`:

- **Explicit relinquish** by the sole player (WS Quitter frame and REST
  `DELETE .../ownership`): nulls `owner_user_id` and drops the caller's seat →
  ownerless + empty → deleted. The 200 body / WS outcome carries the terminal
  ownerless snapshot; a follow-up `findById` returns null.
- **Last player leaving** an already-ownerless (host-less) lobby
  (`LeaveLobbyUseCase`): deleted.
- **RGPD `eraseSession`** whose vacate/removal empties an already-ownerless
  lobby: deleted (rule 1 already covered owner + sole-player; this extends the
  cascade-delete to a non-owner erasing the last seat of an ownerless lobby).

Explicitly **not** destroyed: an **owned** lobby that is merely empty because
the owner disconnected (`owner_user_id` stays set — sticky, ADR-0066; they
return via "Mes parties"), and an **ownerless** lobby that still has players
(host-less but claimable). The 7-day ownerless sweep remains as the backstop
for ownerless lobbies that stay *populated* then go idle.

Mechanics: use cases and repository methods that already go through
`repo.mutate` return `null` from the mutator on `isDefunct()` (the mutate
contract's atomic-delete hook); the Postgres direct-UPDATE relinquish paths and
both `eraseSession` adapters issue an explicit cascade `DELETE`.

## Amendment 2026-07-09 — IN_PROGRESS gains a 30-day inactivity TTL (immortal-ghost gap)

The original §c matrix set IN_PROGRESS to **never evicted** ("players can
return any time"). Under sticky ownership (ADR-0066) that combines with a
failure mode: a host who disconnects mid-game and never returns leaves a
permanent, unclaimable ghost. The 2026-07-07 ownerless sweep only reaps
`owner_user_id IS NULL` lobbies (7d); an **owned** abandoned IN_PROGRESS lobby
matches none of the WAITING / COMPLETED / OWNERLESS queries, so no sweep ever
reaps it. It sits in Postgres forever, counting against the owner's active-game
quota (ADR-0098) with no path to release it.

The matrix row changes:

| State        | TTL                        | Notes                                                                 |
|--------------|----------------------------|-----------------------------------------------------------------------|
| IN_PROGRESS  | 30 days of **inactivity**  | Keyed on `last_activity_at`, not creation age. An actively-played game keeps touching `last_activity_at` (every state-changing use case stamps it) and never expires; only a game with zero activity for 30 days is evicted. Closes the abandoned-owned-in-progress immortal-ghost gap under sticky ownership. |

Because the 7-day ownerless sweep (2026-07-07) already reaps ownerless
IN_PROGRESS lobbies well before 30d, only **owned** ghosts remain by 30d; the
query does not special-case ownership — `WHERE state = 'IN_PROGRESS' AND
last_activity_at <= cutoff`. The port gains `findIdleInProgress(cutoff)`
alongside `findIdleWaiting` / `findIdleCompleted` / `findIdleOwnerless`; both
adapters implement it, and `LobbyGarbageCollector` re-validates state inside
`mutate` so a game resumed between the scan and the eviction is not deleted.
The TTL is constructor-injected (`inProgressTtl`, default 30d).

## Amendment 2026-12-28 — a started game keeps its seats

### Problem the original decision missed

The reconnect grace (ADR-0018 §5) frees a seat 30 s after its last socket
closes, in every state. That suits a waiting room. In a started game it
contradicts "players can return any time":

- a player who is not the owner loses the game from their list as soon as they
  close it, and needs the code to come back;
- the list of the others no longer names them, and a game everybody closed names
  nobody.

### Decision

1. The grace frees a seat only while the lobby is WAITING. Once the game has
   started, a seat is freed by an explicit leave, by erasure or with the lobby.
2. `presence` lists every connected player, with null positions when no cell is
   focused, as `PresenceEntry` already specifies. A seat missing from it belongs
   to a player who is away.
3. A player who takes back a seat they kept is announced with `presenceUpdated`,
   since `playerJoined` would describe a new seat.

The retention matrix is unchanged.

### Consequences

- A player who is away without having left counts towards the 8 seats. The
  alternative, reusing the seat of an absent guest, would drop a real player from
  a game meant to be played over several days.
- An ownerless game whose last player only disconnects waits for the 7-day sweep
  instead of being deleted at once.

### Threat model (membership change — CLAUDE.md)

- **Denial of service:** someone holding the code can hold seats for as long as
  the game lasts, where they had to stay connected before. The code is shared by
  the host with people they invite, and the host can start another game.
- **Spoofing / elevation of privilege:** a kept seat is taken back under the same
  identity as before (ADR-0066 (e)); no new way in.
- **Information disclosure:** co-players keep seeing a pseudonym they already saw.

### Supersession

Supersedes the 30-second rule of ADR-0018 §5 for started games.

## Amendment 2026-12-30 — erasure covers the words found and the games left

**Words found.** Rules 2 and 3 of §f also take the player off the words they found:
`lockedBy` is dropped from those cells of `game_payload`. A cell without it already
reads as found by the reserved player (ADR-0086), so neither the schema nor the
contract changes. The cells stay found.

**Games left.** Leaving a game is not an erasure: the letters and the words found
keep their author, for the others. So erasure also covers the lobbies that the
session has left and that still name it: its letters and words are anonymised, and
a lobby that no account owns stops naming it as last host (ADR-0098 §3). Nothing
else changes there. In every lobby concerned, the words are those of the session
and of the proven account, unless that account still holds another seat there.

**An account deleted** (ADR-0049) likewise loses the words it found in the games it
has left. Where it still holds a seat, the seat stays under another name. It owns no
lobby afterwards: those it owned are released, and those where nobody else has a seat
are deleted (ADR-0098 amendment 2026-12-30).

**A word being checked** is credited when it is stored, under the lock of the lobby:
to the seat its finder holds then, to nobody if their session was erased or their
account deleted meanwhile (ADR-0049 amendment 2026-12-30).

**The cleanup** of §c compares the state, the owner, the seats and the date, and reads no
game: one that no longer reads is deleted when its time comes, like the others. Its steps
do not depend on each other, and a lobby whose deletion fails does not stop the next.

**A seat held by an account** still needs the cookie of that account (ADR-0066 (g)).
The seat is read under the lock of the lobby; if another account holds it, the
lobby is left as it is.

Threat model: the caller proves the session, and the account if any, as for any
erasure (ADR-0130, ADR-0066), and only loses the authorship of what they did.

## Amendment 2026-12-31 — a waiting room keeps its seats too

### Problem the amendment of 2026-12-28 left

Before the start, the grace still freed a seat 30 s after its last connection closed.
On a phone, a host creates a game and leaves the browser to send the link: their seat
goes, whoever arrives sees a room without a host and takes their place and colour, and
a guest who puts the phone down needs the code to come back.

### Decision

1. One rule in every state: a seat is freed by an explicit leave, by the host's removal
   (ADR-0029), by erasure or with the lobby. A lost connection frees none.
2. In a waiting room, a player without a connection for 30 s is **absent**, the same
   delay as in a race (ADR-0133). `Player.absent` says so in the lobby snapshot, sent
   again to everybody when somebody becomes absent and when they come back.
3. Nothing waits for an absent player. A shared game may start without them, and they
   find it on their return. A race needs two players present, gives the others
   their grid only when they come back, and its end does not wait for them.
4. The first minute of a server (ADR-0134) reports nobody absent: the players are still
   coming over. Whoever has not come by then is.

### Alternatives considered

- **A longer delay, 10 to 15 minutes, for guests only.** Two rules and a timer that a
  restart forgets, to clear a list that the host can already clear.
- **Keep the host's seat alone.** The guest who puts the phone down is the same case.

### Consequences

- An absent player counts towards the 8 seats until they leave or the host removes
  them, as in a started game. Somebody who arrives from two browsers without an account
  shows as two players.
- The one active game of a host (ADR-0083) does not change: it already followed the
  owner, not their seat.
- A waiting room whose guests are all away lasts the 24 h of the matrix above, instead
  of going at once when it has no owner.

### Threat model (membership change — CLAUDE.md)

- **Denial of service:** as for a started game, a seat may be held without staying
  connected. The host removes the player, and the code changes with it.
- **Spoofing / elevation of privilege:** a kept seat is taken back under the same
  identity as before (ADR-0066 (e)); no new way in.
- **Information disclosure:** the snapshot tells whether a player of a waiting room is
  connected, as it already does in a started game.

### Supersession

Supersedes the 30-second rule of ADR-0018 §5 for waiting rooms, and point 4 of
ADR-0066 (e).

## References

- [ADR-0001 — Parallel-agent development workflow](./0001-parallel-agent-development-workflow.md)
  (§3 schemas-first gate, §4 the 400-line PR cap this ADR fits inside,
  §6 reviewer rules, §7 ADR-before-implementation).
- [ADR-0003 — Cross-language API contract](./0003-cross-language-api-contract.md)
  (RFC 7807 problem envelopes for the new endpoints; explicit
  required/nullable rules the OpenAPI for PR #1 will follow).
- [ADR-0009 — Self-managed k8s deployment](./0009-self-managed-k8s-deployment.md)
  (CNPG is the cluster Postgres operator; the existing pattern this
  ADR reuses).
- [ADR-0018 — Game bounded context and realtime](./0018-game-bounded-context-and-realtime.md)
  (the "persistence deferred to Wave D+" statement this ADR closes).
- [ADR-0020 — LobbyId base58 nanoid](./0020-lobby-id-base58-nanoid.md)
  (`lobbies.id` is `TEXT`, base58 nanoid, not a UUID).
- [ADR-0021 — UUID v7 session id generation](./0021-uuidv7-session-id-generation.md)
  (the anonymous `SessionId` this schema is keyed by, and the column
  shape OAuth will later project into).
- Rollout plan that this ADR shapes (out-of-repo): see §10 of that
  plan for the leave-no-transfer rationale, §11 for the RGPD cascade,
  and §12 for the GC matrix and cutover sequencing.
- Privacy docs updated by PR #11 of the rollout (the three-rule
  cascade is mirrored verbatim into user-facing language):
  - [`docs/privacy/privacy-notice.md`](../privacy/privacy-notice.md)
  - [`docs/privacy/retention-schedule.md`](../privacy/retention-schedule.md)

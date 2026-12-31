# ADR-0029: Owner-rotated lobby join code

## Status

Accepted (amended 2026-12-30: the lobby snapshot carries the code for a seated player; the host
removes a player, which amends ADR-0133 §5 for them)

## Context

ADR-0051 made the WebSocket `joinLobby` frame code-gated and minted the
lobby's join `code` once at create-time. A leak of that single code
(streamer reads it aloud, viewer screenshots the WaitingRoom, screen
share captures the chip) currently leaves the owner with one option:
abandon the lobby and create a fresh one. That kicks every legitimate
player and breaks any in-flight share link.

The product wants the multiplayer flow usable on streams.
ADR-0051 Threat model → Information disclosure explicitly carries a
residual "members who
have already joined keep their access" risk, but the worse story today
is the **non-member** who learns the code from the stream and then
joins indefinitely until the lobby is torn down. Today there is no
remediation short of a full restart.

The user's framing during planning:

- *"I like the code rotation thing, let's plan that."* — preference for
  in-place rotation over re-creation.
- *"Already-joined players should not get kicked."* — preserve the live
  game / waiting room as members experienced it.

The manifesto's *Threat Modeling Before Building* requires a model for
authn / authz changes. ADR-0051's threat model is updated by reference:
this ADR adds a *mitigation* for one of its residual risks rather than
introducing a new attack surface.

## Decision

Add an owner-only `rotateCode` operation that mints a fresh
`LobbyCode` for an existing lobby in place, broadcasting the new value
to all currently-connected sessions via the existing `lobbyState`
snapshot frame. The lobby's identity (`LobbyId`), membership, and game
state are unchanged; only the join authority is replaced.

Concretely:

1. **New `RotateCodePayload` (client→server)**: `{ "type": "rotateCode" }`.
   No body — the WebSocket session is already bound to a `sessionId` (the
   `joinLobby` step), so owner identity is implicit.

2. **`LobbyStatePayload` gains a required `code` field.** *(Replaced by the amendment of
   2026-12-30: optional, there for a seated player.)* Currently the
   snapshot does not carry the join code (the frontend preserves it
   from the prior reducer state), which works at create-time but
   leaves no way to deliver a *changed* code over the wire. Making
   `code` first-class on the snapshot is one field, one source of
   truth, no split-brain between two delivery channels. The frontend
   reducer simplifies to `code: event.code` rather than preserving.

3. **`RotateLobbyCodeUseCase`** in `:game:application`:
   - read lobby; reject `LobbyNotFound` if missing.
   - reject `NotOwner` if `sessionId` is not the owner.
   - mint a fresh `LobbyCode` via the existing collision-retry
     helper (lifted out of `CreateLobbyUseCase` to a package-private
     `mintUniqueCode` so both call sites share one implementation).
   - mutate the lobby in place; emit a new `LobbyEvent.CodeRotated`
     that the route translates into a refreshed `lobbyState` broadcast
     (same posture as `GridConfigChanged` per the wire-mapping note in
     `LobbyEvent.kt`).

4. **Reconnects unaffected.** `JoinLobbyUseCase`'s reconnect branch
   (`lobby.hasJoined(sessionId) -> lobby.touched(...)`) keys on
   `sessionId` and never reads `code`. Already-joined players stay
   joined across rotations; refresh / tab-recovery still works without
   re-supplying the code.

5. **`code` is never on a URL.** ADR-0051's URL design stays — the
   only share affordance is `/join/$code`, which redirects to
   `/lobby/$lobbyId` with `replace: true`. After rotation, the
   "Copier le lien" button copies a fresh `/join/$NEWCODE` URL; the
   pre-rotation share URL is invalidated by the same gate that
   ADR-0051 already enforces.

6. **Frontend "Régénérer le code" button** in the WaitingRoom, owner-only,
   adjacent to the readonly PIN slots. Brief `aria-busy` round-trip
   state during the WS dispatch. UX copy ("Le code actuel ne fonctionnera
   plus") sets honest expectations per the threat model below.

## Consequences

### Easier

- Streamer can mint a fresh code in-place after a leak without
  recreating the lobby; legitimate players keep their seats. The hostile
  "abandon and re-create" remediation goes away.
- The `lobbyState` snapshot now carries every wire-relevant lobby
  field. Future "lobby fields changed" work (renaming, capacity,
  difficulty knobs once they land) reuses the same snapshot path
  rather than each adding a bespoke event frame.
- The Phase A asyncapi follow-up (`code` was deliberately omitted from
  the snapshot in PR #273) closes here.

### Harder

- **Information disclosure** (residual, unchanged shape): a viewer who
  has *already joined* before rotation still sees the new code in
  their `lobbyState`. Rotation does not expel attackers who got in;
  it only invalidates pending share-links / unjoined viewers / the
  pre-rotation URL. Documented on the button tooltip so owners do not
  conclude rotation is a "kick" affordance.
- *(Replaced by the amendment of 2026-12-30: the snapshot carries `code` for a seated
  player.)* The lobby snapshot now leaks `code` to every subscribed socket. This
  is acceptable: every subscribed socket is already a member (the
  code-gate per ADR-0051 admits no one else), and members already had
  access via `Lobby` REST anyway (see Threat model → Information disclosure below).

### Different

- Frontend lobby-route reducer's `case 'lobbyState'` becomes
  `code: event.code` rather than `code: current.lobby.code`. The
  preservation comment introduced in PR #273's reducer goes away.
- One `LobbyEvent.CodeRotated` is emitted per rotation; the route maps
  it to `null` (no dedicated frame) and re-broadcasts the snapshot,
  matching how `GridConfigChanged` already works.

## Threat model (STRIDE-lite)

Per the manifesto's *Threat Modeling Before Building*. Categories with
no delta from ADR-0051 are noted for completeness.

### Spoofing — *attacker rotates the code without owning the lobby*

`RotateLobbyCodeUseCase` checks `lobby.isOwner(sessionId)` both before
the mint and re-checks inside the `repo.mutate` lambda (the
canonical TOCTOU posture documented in `SetGridConfig` /
`LeaveLobby` use cases). A non-owner caller receives `UseCaseError.NotOwner`
and the lobby is not mutated.

**Mitigated.**

### Tampering — *attacker submits a chosen code via the rotateCode frame*

The frame carries no payload (`{ "type": "rotateCode" }`). The new code
is server-minted via `LobbyCode.generate()` which already passes
property-based generator tests (`LobbyCodeTest`). The client cannot
inject, suggest, or constrain the value.

**Mitigated.**

### Repudiation

Out of scope, same as ADR-0051. Rotation is logged at the analytics
sink (`AnalyticsEvent.LobbyCodeRotated`); no audit trail beyond that.

**No delta.**

### Information disclosure — *attacker reads the lobby state with a stale code*

Two cases:

1. *Pre-rotation member, unchanged*: see "Different" above. A member
   who joined under the old code keeps their seat and learns the new
   code from `lobbyState`. Rotation does not address this and is not
   marketed as doing so.
2. *Non-member with the old code*: blocked by the existing ADR-0051
   `wrong-code` gate. Pasting the pre-rotation `/join/$OLDCODE` URL
   resolves the lobby snapshot via REST (no change there) but the WS
   join is rejected. This is the case rotation actually mitigates.

**Mitigated** for the non-member case; **residual** for the
already-joined-member case (called out in UX copy).

### Denial of service

Rotation is O(1) on the in-memory store + a bounded mint retry
(`MAX_CODE_MINT_ATTEMPTS = 8`). Owner-only gate eliminates the broad
attack surface; only the lobby owner can dispatch the frame, and an
owner who spams rotation merely inconveniences themselves and the
people they invited. Not worth a rate-limit in v1; revisit if
telemetry shows abuse.

**Mitigated.**

### Elevation of privilege

Rotation does not transfer ownership. The owner stays the same player
across the rotation; the only thing that changes is the bytes of the
join code.

**Not applicable.**

## Notes

- The "streamer-mode toggle" alluded to during ADR-0051's planning
  (hide *Copier le lien* entirely behind a per-session preference)
  remains out of scope. It is additive UI on top of this ADR and does
  not change the wire contract.
- `LobbyCode.generate()` is unchanged; the generator's keyspace
  (`32^6 ≈ 1.07B`) and bounded retry semantics are documented in the
  domain class's KDoc and not duplicated here.
- The MSW preview mode mirrors the rotation handler so review deploys
  exercise the wire path end-to-end without a real backend.

## Amendment 2026-12-30 — the lobby snapshot carries the code for a seated player

The code is for the players of a lobby to pass on. `lobbyState` carries it for a
connection whose player holds a seat in the state that the frame is built from, and
leaves it out otherwise. Over REST, the answers to `createLobby`, `claimLobbyOwnership` and
`getLobbyByCode` carry it, and so do the lists of a player's own games.

A site already open accepts a lobby without a code. The links that the site makes are
`/join/<code>`, and a seated player comes back without a code (ADR-0027): neither changes.

## Amendment 2026-12-30 — the host removes a player

### Problem

Somebody may hold a seat that is not theirs: a stranger who came in through a link that
got around, or a friend who came in twice, from a phone and a computer. Changing the code
removes nobody, and starting another game loses the grid under way (issue #2284).

### Decision

**One removal frees one seat and changes the code, always.** No case is told apart:
neither a stranger from a double entry, nor the waiting room from a game or a race.

1. **Who.** The host, proved as for `rotateCode`, with the `removePlayer` frame, which
   names a `playerId`. Their own seat is refused with `invalid-state`, so the host always
   keeps one. When that player has no seat any more, the code changes all the same.
2. **One write.** The seat goes and the new code comes under the same lock. Whoever held
   the seat comes back only as anybody else does, with the new code. If a player passes it
   on to them, they come in: nothing remembers a removal.
3. **The removed player does not receive the new code**, since `lobbyState` carries it for
   seated players (amendment above), and the game leaves their list.
4. **A joined connection without a seat is closed.** Each server compares the
   connections it holds with the stored seats each time it sends the lobby. It sends `seatGone`
   to those left without one, then `wrong-code`, then closes, and drops what they still send.
   The site comes back once each time, with the identity it has then and without a code, as a reload
   does. If that is refused, it says that the player is no longer in this game, without a
   reason, and offers the home or a code to type. A site that does not know `seatGone` ignores
   it and stops at `wrong-code`, as it does for a seat lost. The stored seat alone decides, so
   three other connections get the same answer:
   - a tab left open by somebody who has left of their own accord;
   - a tab opened as a guest, whose seat has become an account's from another tab: a seat held
     by an account answers to that account only. Coming back finds the account's seat again, and
     its player counts as present for the 30 s it may take (ADR-0055);
   - the other device of an account that signs out where it joined last: the seat stays with
     the device signed out, as a guest's. The other one needs the code.
5. **The others lose nothing.** Seat, colour and place in the grid stay. They receive
   `playerLeft`, then `lobbyState` with the new code.
6. **In a shared game**, letters and words stay, and the words keep the player who found
   them, as when somebody leaves.
7. **In a race**, the removed player leaves the standings with their grid, finished or
   not. Ranks given do not move, and a race won stays won, as after an erasure
   (ADR-0133 §4). For the countdown a removal is a departure (ADR-0133 §5).

### Two servers during a deploy

The seats and the code are in Postgres, so a removal holds on both servers at once
(ADR-0134): a letter from somebody without a seat is refused, a return asks for the new
code, and no frame shows it to them. The connection itself closes at the next `lobbyState` of
the server that holds it. During its first minute the new server sends one at each arrival, and
at the end of that minute it compares all its connections once. No message crosses between
servers.

### Nothing new is stored

No list of removed players, no reason, no date: the retention schedule does not change.
The count that issue #2284 asks for leaves from the host's browser, like every audience event
(ADR-0131), and says nothing about who was removed.

### Threat model

| Threat | Answer |
|---|---|
| Somebody else than the host removes a player | the host is checked under the lobby's lock, with the proof of the other host-only frames |
| The removed player learns the new code | the stored seat decides, for each connection and each frame |
| They come back by reconnecting, from another tab, or after a restart | the seat is gone from the store, and a new one needs the new code |
| A join with the old code crosses the removal | both take the lobby's lock: it comes first and is removed with the seat, or second and is refused |
| The host removes players at will | accepted: the host already decides when the game starts and ends |

### Accepted limits

- Without a host present, nobody can remove a player.
- Links already sent stop working for everybody. The site tells the host.
- A friend who came in twice and loses one seat sees the new code from the other.
- Two removals of the same player, from two tabs of the host, change the code twice: a link
  copied in between no longer works.

### Alternatives considered

- **Remember who was removed and refuse them.** It would store something about a person, and
  keep out a friend invited again.
- **Remove without changing the code, for a double entry.** The host would have to choose
  between two buttons and get it right.
- **Tell the other server by NATS**, as for a deleted account (ADR-0134). The connection
  would close at once instead of within the minute, for a player who can already neither write nor
  read the code. Not worth a message between servers.

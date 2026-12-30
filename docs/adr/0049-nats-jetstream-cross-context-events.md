# ADR-0049: Lightweight cross-context eventing via NATS JetStream

## Status

Accepted

## Context

Phase 6 of the OAuth2 identity work needs cross-context user events. When a
user deletes their account on identity-api, game-api must anonymize their
lobby seats (GDPR Art. 17 — no identifying trace). When a user renames their
display name, game-api must refresh the cached pseudonym on their active
lobby seats. Grid-api will add similar consumers in 6b for hint history.

The current `UserDeletedBroadcaster` port has an in-memory adapter only;
production needs a real transport. The Phase 6c spec evaluated three options:

1. **Cluster-internal HTTP fan-out** — identity-api POSTs to game-api's
   ClusterIP service. Simple, no new infrastructure. Trade-offs:
   - Producer must know the topology (which consumers exist + their service
     names + paths).
   - Best-effort by construction (HTTP retries are crude); GDPR-grade
     delivery needs synchronous-or-abort, which couples publisher to
     consumer availability.
   - Multi-subscriber fan-out (when grid-api joins) means N round-trips per
     event.

2. **Postgres LISTEN/NOTIFY** — rejected because identity-api + game-api
   don't share a Postgres instance (game-api is in-memory per ADR-0018 §3).

3. **NATS JetStream** — cluster-internal message broker with stream
   persistence. Producers publish to subjects; consumers subscribe with
   explicit-ack semantics. JetStream persists the stream (file storage,
   age-based retention) so transient consumer downtime is recoverable.

## Decision

Stand up NATS Server 2.10 with JetStream in the `wordsparrow` namespace.
Single replica (alpha; upgrade to 3 when the cluster grows). ClusterIP
service, no Ingress, no LoadBalancer. PVC for JetStream stream data.

One stream `WORDSPARROW_USER_EVENTS` covering subjects
`wordsparrow.user.>`. Retention `MaxAge=7d`, storage `file`, replicas `1`,
discard policy `old`.

Producers (identity-api today; future contexts later) publish to subjects.
Consumers (game-api today, grid-api in Phase 6b) subscribe with explicit
acknowledgment. NATS auth: anonymous publish/subscribe within the cluster
network; `NetworkPolicy` (defense-in-depth) restricts which service
accounts can reach the NATS service.

GDPR-critical events (`user.deleted`) use **publish with ack required**:
the producer blocks on the JetStream ack before declaring success. If the
ack times out, the originating use case rolls back. JetStream's persistence
covers consumer downtime — once acked, the event WILL be delivered even
if every consumer is down at publish time.

Best-effort events (`user.renamed`) use **publish without ack**: the
producer returns immediately. JetStream still persists; transient consumer
downtime is recovered on reconnect.

The Kotlin client is `io.nats:jnats:2.20.6` (latest 2.20.x as of
2026-05-18). Pinning the minor line so renovate/Dependabot can bump the
patch without an ADR amendment.

### Durable consumers

| Durable name | Subject | Owner |
| --- | --- | --- |
| `game-api-user-deleted` | `wordsparrow.user.deleted` | game-api |
| `game-api-user-renamed` | `wordsparrow.user.renamed` | game-api |
| `grid-user-deleted` | `wordsparrow.user.deleted` | grid-api |

## Consequences

**Easier:**
- New consumer contexts (Phase 6b grid-api) subscribe without producer
  changes. Decoupling.
- Durable retry semantics out of the box (vs hand-rolled retry on HTTP).
- Consumer downtime tolerated — events queue, redelivery on reconnect.
- One transport for every future cross-context event (session revocation,
  user creation, etc.).

**Harder:**
- New infrastructure piece to operate. Monitoring NATS health, stream
  storage, consumer lag — all new ops surface. The Prometheus exporter
  sidecar + consumer-lag PrometheusRule + DLQ stream now ship in the
  chart (`metricsExporter.enabled`, `dlq.enabled`, `alerts.enabled` —
  all on in `values-prod.yaml`). Consumer-side advisory→DLQ republisher
  is a follow-up.
- Auth model is "anonymous on the cluster network" for alpha. Production
  hardening: per-service NATS accounts + JWT signing. Deferred.
- Stream replicas = 1; NATS pod outage = events queued until restart. Not
  a problem for alpha (no SLO yet); upgrade to 3 replicas when traffic
  warrants.
- Adds the `io.nats:jnats:2.20.6` dependency to identity-api and game-api
  (~3MB JAR each).

**Different:**
- Publisher/consumer authority lives in NATS topology (NetworkPolicy +
  subject naming), NOT in HTTP cookie / token / shared-secret. Different
  threat model — anyone with cluster-pod-network access can publish or
  consume. The defense is the kubernetes network boundary, not the
  application layer.

## Amendment 2026-12-29: the listening api owns its durable; one replica listens

### Context
A push durable without a deliver group accepts one listener, so an api with two
replicas that binds once at boot can end a rolling update with none. A durable
provisioned outside the api can also be missing when the api binds.

NATS (checked on server 2.10.29 and 2.14.0, jnats 2.25.3) accepts a deliver
group added to an existing durable, then stops delivering to it: interest stays
registered under the old group. A deliver subject cannot change while a listener
is bound.

### Decision
A consumer whose handler gains nothing from parallel replicas follows this shape
(billing's `UserDeletedConsumer` is the reference):

- **The api creates its durable** with an idempotent `addOrUpdateConsumer`, at
  boot and every 30 seconds. No bootstrap Job.
- **One replica listens, the others stand by.** On each pass a replica without a
  subscription binds unless the durable reports `push_bound`. Failures log an
  `event=..._consumer_unavailable` error and are retried.
- **No deliver group**, and never one added to a live durable; a consumer that
  needs one takes a new durable name.
- **The deliver policy is `all`**, so a new durable replays the stream's
  retention. Two replicas can briefly both bind. Handlers must be idempotent.
- **Retries back off** through `nakWithDelay`; a plain `nak` spends every attempt
  within milliseconds.

Consumers that already use a deliver group (`game`, `grid`) keep it.

| Durable name | Subject | Owner |
| --- | --- | --- |
| `billing-api-user-deleted` | `wordsparrow.user.deleted` | billing-api |
| `identity-api-subscription-changed` | `wordsparrow.user.subscription-changed` | identity-api |
| `survey-api-user-deleted` | `wordsparrow.user.deleted` | survey-api (since 2026-12-30) |

### Consequences
- A rolling update pauses consumption for at most 30 seconds; events wait in the
  stream.
- A consumer provisioned by a Job moves to this shape without renaming its durable.

## Amendment 2026-12-30: game refuses a deleted account

### Context
identity announces a deletion, then removes the account and its sessions. Requests may
be under way on any `game` server while the event is handled by one of them (ADR-0134).

### Decision
Once `game` has handled `user.deleted`, nothing in it writes that account again.

- **A table, `refused_accounts`**, holds the account's id and the date. The row is
  committed first, in a transaction of its own, then the seats are given up.
- **It is read where the account would be written**: under the lock of the lobby, by the
  transaction that gives a seat or the ownership to an account the lobby did not name
  (join, sign-in, creation). The write is refused. A word found by such an account is
  kept, and names nobody. The other writes need a seat, which the account has lost.
- **The two wait for each other** on an advisory lock per account, shared for whoever
  asks and exclusive for whoever adds the row: a seat is either refused, or stored in
  time to be given up with the others.
- **A refusal lasts one hour**, then the cleanup of ADR-0055 forgets it. That is longer
  than an identity answer is kept (30 seconds) and than identity takes to remove the
  account, and short enough for a deletion that identity could not finish.

A list in the memory of each server was the alternative: it needs no table, but a server
that starts, or that misses the message, would not have it, and it cannot be read in the
transaction that writes. The table is one row per deletion, read only when an account
gets a new place.

### Consequences
- A deleted account that asks for a lobby gets the 401 of a signed-out caller; one that
  asks for a seat is answered as somebody who has neither a seat nor the code.
- Each server that hears of the deletion drops what identity told it about the account,
  then tells its open pages the same before it closes them. A page comes back after a
  close, whatever its code, and stops at that answer: no new code or frame is needed.
- `docs/privacy/retention-schedule.md` has the new row.

Threat model: nobody gains access. The id comes from the event, never from a request, and
the only effect is a refusal, for an hour, to that account. The table names an account for
that hour, without a name, an address or a session.

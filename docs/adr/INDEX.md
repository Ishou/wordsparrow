# ADR Path Registry

> **Purpose.** Map source-tree paths to the ADRs that govern them, so any
> agent (human or AI) editing those paths knows which decisions are binding
> *before* writing code. Skip this and you ship the next recurrence of an
> already-decided incident (see the 2026-05-26 5th-CORS bug — ADR-0048 was
> canonical, the survey-api scaffolding agent never read it).
>
> **How to use.** Run `scripts/adr-context.sh <path>...` — it greps this
> file for matching globs and emits the bodies of the matching ADRs to
> stdout. Inline that output into the implementer prompt at dispatch time
> (the dispatch skill does this automatically). For one-off edits, read
> the ADRs in full before touching the file.
>
> **How to maintain.** This file is a registry, not a memo. Every new ADR
> with operational bite goes here in the same PR that adds the ADR; CI's
> `registry-coherence` workflow fails any PR that touches `docs/adr/NNNN-*.md`
> without updating this file. Globs are bash-style (`*` does not cross `/`,
> `**` does). One ADR can appear under multiple globs.

## Format

```
<ADR-id>  <path glob>                              <one-line rule reminder>
```

Lines are matched literally by `scripts/adr-context.sh`. Keep the glob
column aligned for grep-ability; the one-liner is for humans skimming this
file, not for the helper script.

## Registry

```
ADR-0001  .claude/skills/dispatch/**               Parallel-agent workflow: branch naming, cap, §6a review/fix cycle
ADR-0001  docs/superpowers/plans/**                Orchestration procedures follow ADR-0001 §2-§7
ADR-0001  docs/superpowers/specs/**                Specs precede plans; both follow ADR-0001 §3
ADR-0003  */api/openapi.yaml                       Schema-first contract; merge schema-only PRs first
ADR-0003  */api/asyncapi.yaml                      Same as openapi but for event channels (ADR-0019)
ADR-0003  frontend/src/infrastructure/api/**/types.ts  Generated; never hand-edit (drift gate)
ADR-0007  */api/src/**/config/*.kt                 Runtime config from env vars; fail-fast at boot
# ADR-0007: §4 DNS-only / no-orange-cloud posture amended by ADR-0089 — narrowed to WS hosts (game); api+auth are Cloudflare-proxied
ADR-0009  */api/deploy/**                          Self-managed k3s on Hetzner; each context keeps its helm charts beside its api
ADR-0009  infra/platform/**                        Self-managed k3s on Hetzner; the umbrella chart of the cluster add-ons
ADR-0009  .github/workflows/deploy-api-k8s.yml     Deploy pattern: configure-in-cluster, not push-from-CI
ADR-0010  terraform/**                             OpenTofu remote state on Hetzner
ADR-0011  terraform/k8s/**                         k8s subtree provisioned by OpenTofu
ADR-0013  */worker/src/**                          Batch worker pattern (words/clues)
ADR-0016  frontend/src/ui/play/PanZoom.tsx        The zoom stays inside the grid; the page itself never blocks the browser's own (WCAG 1.4.4). Written here: react-zoom-pan-pinch is gone
ADR-0018  game/**                                  Game bounded context: HTTP + WebSocket
ADR-0019  */api/asyncapi.yaml                      AsyncAPI 2.6, not 3.x
ADR-0025  frontend/src/**/analytics/**             Matomo + RGPD posture
ADR-0026  frontend/**/sw.*                         PWA offline cache via Workbox; injectManifest hand-authored SW owns precache + navigateFallback denylist + NetworkFirst (2026-07-11 amendment)
ADR-0026  frontend/src/infrastructure/pwa.*         PWA transparent update — look for a version on every return to the app; switch before the first touch, on a screen change or while hidden, never during play or while the page unloads (2026-12-26 amendment); with a grid or the countdown of a race on screen, only while hidden, on a screen change that leaves it or after an hour untouched; a load of the page finds the place in the grid again, kept in `sessionStorage` (2026-12-30 amendment)
ADR-0026  frontend/index.html                      Inline recovery: reload, a bounded number of times, when the stylesheet or entry script is missing during a deploy (2026-12-28 amendment)
ADR-0027  infra/observability/**                   SigNoz on ClickHouse
ADR-0038  infra/observability/**                   k8s-infra subchart for per-pod/node metrics; OTLP exporter preset pins
ADR-0030  infra/observability/templates/oauth2-proxy.yaml   oauth2-proxy htpasswd-only; session cookie for SigNoz SPA; no OIDC
ADR-0030  infra/observability/values.yaml                   oauth2Proxy.image.tag pin (v7.15.3); Renovate keeps current
ADR-0031  grid/domain/src/**/generation/ClueCooldown*       Clue cooldown ports/policy: per-session seq TTL; the daily bucket is retired for a calendar window (2026-07-19 amendment)
ADR-0031  grid/domain/src/**/generation/WordAcceptor.kt     One clue per grid, no fallback, compared by WordClue.readingKey (2026-12-26 amendment)
ADR-0031  grid/domain/src/**/generation/WordAcceptor.kt     At most one answer per clue genre in a grid, whatever the wording or the size (2026-12-29 amendment)
ADR-0031  grid/domain/src/**/generation/Lexicon.kt          A clue several words share is refused in a slot whose crossings do not tell them apart (2027-01-02 amendment)
ADR-0031  grid/domain/src/**/generation/WordAcceptor.kt     Takes that refusal from the slot, per clue (2027-01-02 amendment)
ADR-0031  grid/infrastructure/**/CsvWordRepository.kt      Genres come from the private words/clue-genres.csv, applied to the main corpus and every overlay
ADR-0031  grid/domain/src/**/generation/BitmaskCsp.kt       Recently seen answers are tried last, never refused (2026-12-26 amendment)
ADR-0031  grid/application/src/**/puzzle/DailyClueRecurrence.kt  Daily clue recurrence: forbid stored-neighbor pairs within a random 14..20-day window (2026-07-19 amendment, widened on 2026-12-29)
ADR-0031  grid/application/src/**/puzzle/EnsureUpcomingDailiesUseCase.kt  Daily pre-gen sources the recurrence window from stored neighbor grids, not the DAILY_SCOPE_ID counter (2026-07-19 amendment)
ADR-0031  grid/application/src/**/puzzle/LoadOrGeneratePuzzleUseCase.kt   Per-session clue cooldown on GET puzzle: seq TTL bucket keyed by X-Session-Id; regenerates without the cooldown when it blocks every fill
ADR-0032  .github/workflows/external-watch.yml     Outside-in watch every 15 min (scripts/external-watch.sh): site, API health, one uncached DB read, certificates under 14 days; a failed run e-mails the maintainer (2026-12-29 amendment)
ADR-0033  frontend/src/**/otel/**                  Frontend OTel public ingest; emits traceparent/tracestate
ADR-0033  frontend/src/infrastructure/api/**       Browser SDK adds traceparent to sampled cross-origin fetches only (preflight cost)
ADR-0034  */api/src/**/Module.kt                   CORS: allowHeaders { true } (wildcard predicate)
ADR-0039  grid/domain/src/main/kotlin/com/bliss/grid/domain/generation/**  Bitmask-CSP generator: black-cell layout invariants — functional blacks, no 3-run/clamp, and white-cell connectivity (canPlaceBlack Check 6: a placement must not split white into a disconnected pocket / closed block). Interlocking is half-checked: canPlaceBlack Check 1 rejects a neighbour only if it is orphaned on BOTH axes, allowing single-axis (sandwiched) cells; GridValidator.uncrossedCells flags only cells in no word (2026-07-01 amendment, generator-side follow-up)
ADR-0039  grid/domain/src/main/kotlin/com/bliss/grid/domain/validation/**  Interlocking is half-checked: GridValidator.uncrossedCells / GridViolation.UncrossedCell flag only cells in no word (2026-07-01 amendment); dead-end words must be >= 5 letters: GridValidator.DEAD_END_MIN_LEN / GridViolation.ShortDeadEnd, enforced by canPlaceBlack Check 7 and a SlotRegistry.build rejection (2026-07-03 amendment)
ADR-0042  */worker/src/**/pre*generation/**        Daily puzzle pre-gen worker (k8s CronJob)
ADR-0042  grid/application/src/**/puzzle/EnsureUpcomingDailiesUseCase.kt  Daily pre-gen use case: sequential rolling-window walk, seed iteration per date (clue recurrence lives in the ADR-0031 amendment)
ADR-0044  identity/**                              Identity bounded context for player OIDC
ADR-0044  */api/src/**/persistence/*Database.kt    CNPG libpq URI → toJdbcUrl(); never pass raw uri to Hikari
ADR-0044  */api/src/**/SessionMiddleware.kt        Session cookie verification via identity-api
ADR-0045  identity/**                              Player-identity data minimization (RGPD) — SUPERSEDED by ADR-0082 for OAuth scope + email retention (rest of stance holds)
ADR-0046  identity/api/build.gradle.kts            Nimbus JOSE JWT pinned dependency
ADR-0047  identity/api/src/**/token/**            Token endpoint exchange threat model
ADR-0048  */api/src/**/Module.kt                   CORS wildcard for credentialed contexts (mirrors identity)
ADR-0048  */api/src/test/**/CorsTest.kt            Mandatory CORS regression test (traceparent/tracestate)
ADR-0048  */api/src/test/**/architecture/CorsWildcardArchitectureTest.kt  Konsist guard: credentialed-CORS wildcard predicate
ADR-0049  */api/src/**/nats/**                     JetStream cross-context events (must start before Ktor serves)
ADR-0049  */infrastructure/src/**/nats/**          JetStream consumer pattern
ADR-0049  */infrastructure/src/**/nats/*Consumer.kt  2026-12-29 amendment: the api creates its durable and retries the bind; one replica listens; never add a deliver group to a live durable; survey's user-deleted follows since 2026-12-30
ADR-0049  game/infrastructure/**/persistence/PostgresRefusedAccounts.kt  2026-12-30 amendment: once user.deleted is handled, no seat, lobby or word is given to the account; asked under the lobby lock, by a transaction that shares the account's lock; forgotten after an hour
ADR-0049  game/api/**/WebSocketRevocationBroadcasterAdapter.kt  2026-12-30 amendment: drops what identity said of a deleted account, then answers its pages as somebody without a seat, and closes them
ADR-0049  game/domain/src/main/kotlin/com/bliss/game/domain/SeatMoves.kt  2026-12-30 amendment: withoutDeleted says which accounts a write newly names, and refuses or unnames the deleted ones
ADR-0050  frontend/**                              A11y baseline: WCAG AA, axe-core via Playwright
ADR-0050  frontend/src/ui/components/grid/useGridSpeech.ts  What the grid says: clue, length, letters; each letter and its place; « mot complet », never whether it is right; one polite message, the last one
ADR-0050  frontend/src/ui/components/lobby/useLobbySpeech.ts  Who found which whole word in a shared game; the others' words gathered for 1.5 s, the player's own at once, nobody else's in a race
ADR-0050  frontend/src/design-system/components/Cell/**  Forced colours: each state of a cell keeps a line or a fill in the system colours
ADR-0050  frontend/src/design-system/components/DefCell/**  Forced colours: clue cells filled the other way round, the clue in hand in `Highlight`
ADR-0050  .github/workflows/frontend-e2e.yml       Browser tests (axe scans included) in Chromium on the built site; no retry; not a required check yet
ADR-0051  frontend/src/ui/routes/join.$code.tsx    The link of a game shows who is in it and takes a seat only when the button is pressed; straight in for a seated player or a code just typed (2027-01-01 amendment)
ADR-0053  frontend/src/**/prerender/**             Build-time SEO prerender
ADR-0053  frontend/src/sw.ts                       SW navigateFallbackDenylist for post-Workbox flat prerendered routes (moved from vite.config.ts by ADR-0026 2026-07-11 injectManifest amendment)
ADR-0054  frontend/src/ui/**                       Page-shell primitive
ADR-0054  frontend/src/ui/v2/AppShell.tsx          Amendment 2026-07-09: one AppShell primitive (flow/overlay); document-scroll-lock invariant (html/body/#root height:100% overflow:hidden, one scroll container/screen, safe-area insets at shell edges)
ADR-0029  game/api/asyncapi.yaml                  2026-12-30 amendment: `lobbyState.code` for a player who holds a seat
ADR-0029  game/api/openapi.yaml                   2026-12-30 amendment: `code` in the answers of createLobby, claimLobbyOwnership and getLobbyByCode
ADR-0029  game/domain/**/Lobby.kt                    2026-12-30 amendment: `isSeated` decides who receives the code
ADR-0029  game/api/**/LobbyRooms.kt               2026-12-30 amendment: the snapshot carries the code for a seated player, read from the same state
ADR-0029  game/api/**/mapper/LobbyResponseMapper.kt  2026-12-30 amendment: the caller says whether the answer carries the code
ADR-0029  game/api/asyncapi.yaml                  2026-12-30 amendment: `removePlayer` always changes the code; `seatGone`, then `wrong-code`, before the close
ADR-0029  game/domain/**                          2026-12-30 amendment: a removal takes the seat and changes the code in one write; a racer leaves the standings, finished or not
ADR-0029  game/application/**/usecases/RemovePlayerUseCase.kt  2026-12-30 amendment: host-only, checked under the lock, never the host; the code changes even if the seat is already gone
ADR-0029  game/api/**/LobbyRooms.kt               2026-12-30 amendment: each time the lobby is sent, a joined connection without a stored seat gets `seatGone` and is closed; the new server checks all once after the handover minute; a seat held by an account answers to that account only, and its player stays present for 30 s while a guest tab comes back
ADR-0029  frontend/src/ui/components/lobby/useLobbyConnection.ts  2026-12-30 amendment: after `seatGone` the site comes back once each time, then says that the player is no longer in the game
ADR-0055  game/**/persistence/**                   Multiplayer game persistence
ADR-0055  game/infrastructure/src/main/kotlin/com/bliss/game/infrastructure/persistence/PostgresLobbyRepository.kt   2026-12-30 amendment: eraseSession also drops `lockedBy` from the words found, and covers the lobbies the session has left (letters, words, last-host mark); the seat is read under the lock
ADR-0055  game/domain/src/main/kotlin/com/bliss/game/domain/SeatMoves.kt   2026-12-30 amendment: a deleted account also leaves the words of the games it left, updated without being read
ADR-0055  game/application/src/main/kotlin/com/bliss/game/application/usecases/LobbyGarbageCollector.kt   GC matrix: WAITING 24h, COMPLETED 7d anon-only (2026-07-03 amendment: authed seat exempts), IN_PROGRESS 30d inactivity (2026-07-09 amendment: IdleLobbies.IN_PROGRESS closes owned immortal-ghost gap under sticky ownership); 2026-12-30 amendment: the cleanup reads no game (findIdle/deleteIdle), and its steps are independent
ADR-0055  game/application/src/main/kotlin/com/bliss/game/application/usecases/LobbyUseCases.kt   2026-07-08 amendment: destroy ownerless+empty lobbies immediately (Lobby.isDefunct) on relinquish/leave/erase, not at the 7d GC
ADR-0055  game/application/src/main/kotlin/com/bliss/game/application/usecases/LobbyUseCases.kt   2026-12-30 amendment: the finder of a word is settled under the lock, when the word is stored
ADR-0055  game/api/src/main/kotlin/com/bliss/game/api/routes/LobbyWebSocketRoute.kt   2026-12-28 and 2026-12-31 amendments: a lost connection never frees a seat, in a waiting room as in a started game
ADR-0055  game/api/src/main/kotlin/com/bliss/game/api/LobbyRooms.kt   2026-12-31 amendment: a player of a waiting room without a connection for 30 s is absent, and the snapshot says so
ADR-0055  game/api/src/main/kotlin/com/bliss/game/api/SessionManager.kt   2026-12-28 amendment: presence lists every connected player, null positions without a focused cell
ADR-0056  survey/**                                Survey bounded context (RLHF clue rating; pairwise comparison task pulled from v2 deferral)
# ADR-0056: addition 2026-12-30 (pair ratings of a deleted account) — unlinked like `ratings` on user.deleted: user_id + latency_ms NULL, created_at to the month
# ADR-0056: addition 2026-12-30 (proposed clues a player asked to delete) — deleted with every rating on them; a text the corpus already had stays
ADR-0057  modal_jobs/**                            Cloud-GPU finetune lane (Modal); "second lane / training-only" framing amended by ADR-0087 (sole lane, generation included)
ADR-0058  data/external/**                         Licensed-data posture (commercial intent); per-source verdict matrix
ADR-0058  data/dbnary/**                           DBnary SA-acceptance + distribution discipline
ADR-0058  scripts/clue_generation/**               Training/filter paths must classify per ADR-0058 matrix
ADR-0058  scripts/eval/**                          Same — eval paths that feed training must classify
ADR-0058  modal_jobs/**                            Training/inference on Modal must classify per ADR-0058 (incl. the Command-R base model)
# ADR-0058: amendment 2026-07-05 (license-audit correction) — Grammalecte/Dicollecte lexicon data reclassified GPL 3.0 → MPL-2.0, redistribute forbidden → permitted (with NOTICE.md attribution); Lexique3 label corrected CC BY-NC-SA 4.0 → CC BY-SA 4.0 (no NC clause upstream), `forbidden` verdict retained pending maintainer confirmation since the NC-clause rationale no longer holds. No new binding paths — corrections land in the matrix above.
# ADR-0058: amendment 2026-07-23 (new SA source) — Démonette-2 (Démonext, CC BY-SA 4.0) added to the verdict matrix in the same SA class as DBnary (training permitted via SA-acceptance, redistribute forbidden). Distinct from the retired v1.2 (CC BY-NC-SA, forbidden). Adopted by ADR-0119; binding paths registered under that ADR above.
ADR-0059  survey/**/persistence/**                 Campaign lifecycle: campaigns table, partial-unique open invariant
ADR-0059  survey/**/usecases/SubmitRatingUseCase.kt           Locked arm + campaign_id stamping
ADR-0059  survey/**/usecases/SubmitPairRatingUseCase.kt       Locked arm + campaign_id stamping
ADR-0059  survey/**/usecases/UndoActionUseCase.kt             Undo grace-window (campaign-open + 8 s close grace); grace is sole gate
ADR-0059  survey/api/openapi.yaml                  /v1/campaign/current + 423 on rating POSTs
ADR-0059  frontend/src/ui/components/sondage/**    LockBanner + useCampaignStatus + disabled cards
ADR-0059  scripts/survey/backfill_campaigns.py     Historical campaign attribution from Modal logs
ADR-0060  identity/**                              Identity user roles + UserRoleChanged event
# ADR-0060: amendment 2026-06-29 (resolved guest|player|maintainer taxonomy) — guest is resolved at the edge (no session), NOT a stored role; player/maintainer stored unchanged (no migration, no UserRoleChanged wire change); whoami + /v1/users/me gain a `role` field (player|maintainer), whoami still 401s anonymous (consumers map no-session→guest); assignment surface unchanged (bootstrap-Job only). No new binding paths — changes land under identity/** above
# ADR-0060: amendment 2026-06-30 (identity is the authorization authority — owns capabilities) — identity consumes billing's SubscriptionChanged, maps (role+subscription)→capabilities; whoami + /v1/users/me gain a `capabilities` array + a capability-change event; consumers gate on capabilities+userId only (never billing). billing:subscribe is role-derived (maintainer, test phase); subscription-derived feature caps deferred with offer. No new binding paths — changes land under identity/** above
ADR-0061  survey/**/persistence/V11__*.sql          V11 migrate: drop survey_word_meta, collapse categorie (48→18 classes), add per-rating target_categories/target_sense/is_multisense/sub_tags
ADR-0061  survey/**/text/GlossNormalizer.kt        Soft normalization rules for autocomplete + inventory dedup
ADR-0061  survey/api/openapi.yaml                  GET /v1/lemma-meta/{mot} aggregates prior ratings; PUT /v1/lemma-meta removed; RatingRequest carries target_categories/target_sense/is_multisense/sub_tags; write path admits any authenticated rater (maintainer wins on resolution)
ADR-0061  frontend/src/ui/components/sondage/**    Category multi-select (19 classes) + single sense gloss + is_multisense flag + sub-tag chips; difficulté default = 3
ADR-0062  survey/**/model/Pos.kt                   Lemma-anchored taxonomy: verbe_conjugue removed; verbs are verbe_infinitif, conjugation is grid-time
ADR-0062  survey/api/openapi.yaml                  Pos enum drops verbe_conjugue / VERBE_CONJUGUE
ADR-0062  scripts/clue_generation/pipeline_v2/run_pipeline.py    POS allowlist drops verbe_conjugue (generation is lemma-only)
ADR-0062  modal_jobs/04_generate_command_r.py      POS phrasing map drops verbe_conjugue
ADR-0062  frontend/src/infrastructure/api/survey/types.ts    Pos enum regenerated without verbe_conjugue / VERBE_CONJUGUE
ADR-0062  frontend/src/application/survey/types.ts           Hand-maintained Pos type drops verbe_conjugue
ADR-0062  frontend/src/ui/components/sondage/labels.ts       POS label map drops verbe_conjugue entry
ADR-0063  scripts/clue_generation/*judge*          Learned clue-quality judge: CamemBERT-probe shadow pre-filter at filter_8 ahead of human rating; human stays reward signal
ADR-0063  scripts/clue_generation/pipeline_v2/judge.py  Learned CamemBERT probe judge — DEMOTED to shadow only (AUROC 0.73, never gates); score + log
ADR-0063  scripts/clue_generation/pipeline_v2/llm_judge.py  Committed Opus-as-judge ship gate: GOOD/BORDERLINE/BAD verdict; GOOD-only ships, BORDERLINE→curated-review, BAD→drop; batch not inline
ADR-0063  scripts/clue_generation/pipeline_v2/calibration_fixture.csv  8 cited maintainer rulings + round11 sample with expected verdicts; live-calibration proof of the rubric
ADR-0063  scripts/clue_generation/pipeline_v2/run_pipeline.py  apply_ship_gate + --ship-gate flag wire the Opus judge after deterministic filter_1..10
ADR-0064  frontend/lighthouserc.cjs                Lighthouse perf/best-practices/SEO assertions; a11y category disabled (axe canonical per ADR-0050)
ADR-0064  .github/workflows/lighthouse.yml         Lighthouse perf baseline workflow; workflow_run on Deploy Frontend; audits the Cloudflare Pages preview URL or wordsparrow.io
ADR-0064  .github/workflows/deploy-frontend.yml    Emits lighthouse-handoff artifact consumed by lighthouse.yml
ADR-0065  .github/workflows/build-and-push-image.yml  Trivy image-CVE scan (CRITICAL-only, SARIF)
ADR-0065  .github/workflows/trivy-config.yml       Trivy IaC misconfig scan (infra/, terraform/, Dockerfiles)
ADR-0065  .github/workflows/codeql.yml             SAST coverage extends to javascript-typescript
ADR-0065  .github/workflows/dependency-review.yml  License deny-list (GPL-2.0/GPL-3.0/AGPL-3.0 all variants) extending ADR-0058 to deps
ADR-0066  game/api/openapi.yaml                    Cross-device "Mes parties": new GET /v1/users/me/lobbies (cookie-authed, user-scoped); /v1/sessions/{sessionId}/lobbies retained for anon
ADR-0066  frontend/src/ui/routes/accueil.tsx       Accueil loader picks listLobbiesForUser when auth.status === 'authed'; falls back to session-scoped listMyLobbies otherwise
ADR-0066  frontend/src/application/game/LobbyClient.ts   LobbyClient port gains listMyLobbiesForUser() alongside listMyLobbies(sessionId)
# ADR-0066: status flipped to Accepted — schema-first step 1 (GET /v1/users/me/lobbies) shipped in game/api/openapi.yaml. No new binding paths; existing entries above already cover it.
ADR-0066  game/application/**/usecases/LobbyUseCases.kt   Amendment 2026-07-05 (b): JoinLobbyUseCase gains owner/member rejoin arms keyed on server-verified userId (owner-rebind of ownerSessionId) before the code check
ADR-0066  game/api/src/main/kotlin/com/bliss/game/api/routes/LobbyWebSocketRoute.kt   Amendment 2026-07-05 (b): dispatchJoin threads the socket's connect-time server-verified userId into joinLobby (never from the client frame)
ADR-0066  game/infrastructure/**/db/migration/V3__lobbies_owner_user_id.sql   Amendment 2026-07-05 owner-visibility parity: nullable owner_user_id on lobbies (set once at create, never overwritten); findByUserId gains owner arm mirroring findBySessionId; expand-and-contract (supersedes §3 "No data migration")
ADR-0066  game/application/**/usecases/LobbyUseCases.kt   Amendment 2026-07-09 (c): JoinLobbyUseCase's fresh-join arm stamps the server-verified userId onto the seat so a seated authed co-player sees (and can claim) an explicitly-relinquished game from /grilles; anon joins still pass null
ADR-0066  game/application/**/usecases/LobbyUseCases.kt   Amendment 2026-07-14 (d): JoinLobbyUseCase seats an authed join under the connect-time verified WhoAmI.displayName (never the client frame), mirroring REST-create; anon joins keep the client pseudonym
ADR-0066  game/api/src/main/kotlin/com/bliss/game/api/routes/LobbyWebSocketRoute.kt   Amendment 2026-07-14 (d): the WS route threads the verified WhoAmI.displayName into joinLobby so an authed seat shows the account name, not the client-sent guest pseudonym
ADR-0066  frontend/src/ui/routes/lobby.$lobbyId.tsx   Amendment 2026-07-14 (d): withLocalPlayer's rejoin fallback uses auth.whoami.displayName for authed users so the local pseudonym never flashes the guest name during the snapshot gap
ADR-0066  game/domain/src/main/kotlin/com/bliss/game/domain/Identifiers.kt   Amendment 2026-07-23 (e): new PlayerId identity (= userId when authed, else sessionId); derived at the WS edge from the server-verified userId, never a client frame
ADR-0066  game/domain/src/main/kotlin/com/bliss/game/domain/Lobby.kt   Amendment 2026-07-23 (e): Lobby.players re-keyed Map<PlayerId, Player>; GameSession.lockedPositions re-keyed Map<Position, PlayerId>; anon PlayerId == sessionId
ADR-0066  game/application/**/usecases/LobbyUseCases.kt   Amendment 2026-07-23 (e): JoinLobbyUseCase upserts idempotently by PlayerId (deletes the (b) seat-move); UpdateCellUseCase attributes locks to PlayerId; rebind re-keys roster + locks
ADR-0066  game/api/src/main/kotlin/com/bliss/game/api/routes/LobbyWebSocketRoute.kt   Amendment 2026-07-23 (e): edge derives PlayerId = verifiedUserId ?: sessionId; reconnect grace removes a player only when no live socket remains for its PlayerId; kick targets PlayerId
ADR-0066  game/api/asyncapi.yaml                    Amendment 2026-07-23 (e): PlayerId on Player/playerJoined/playerLeft/playerRenamed; lockedBy SessionId -> PlayerId (amends the ADR-0086 lockedBy binding)
ADR-0066  game/api/openapi.yaml                     Amendment 2026-07-23 (e): mirror the asyncapi lockedBy PlayerId retype on GET /v1/lobbies/{id} GameSession.lockedPositions
ADR-0066  game/infrastructure/**/db/migration/V4__lobby_players_player_id.sql   Amendment 2026-07-23 (e): expand-and-contract — lobby_players identity is coalesce(user_id, session_id); no row-dedup backfill (DELETE+INSERT full-rewrite); game_payload lockedBy read forward-compatibly
ADR-0066  frontend/src/application/game/playerScores.ts   Amendment 2026-07-23 (e): tallyValidatedLetters groups by PlayerId; roster/"you"/board-tint keyed on PlayerId; transport stays sessionId (no playerId-keyed self-echo suppression)
ADR-0066  game/domain/src/main/kotlin/com/bliss/game/domain/Lobby.kt   Amendment 2026-12-28 (f): isCurrentOwner — an account-owned lobby answers to its account only, on any device; the session counts only for a seated owner without an account
ADR-0066  game/application/**/usecases/LobbyUseCases.kt   Amendment 2026-12-28 (f): every owner command and the re-entry without a code take the server-verified userId
ADR-0066  game/api/src/main/kotlin/com/bliss/game/api/routes/SessionsRoute.kt   Amendment 2026-12-28 (g): the session list and erasure cover guest seats; an account's seats need its verified cookie
ADR-0066  game/infrastructure/src/main/kotlin/com/bliss/game/infrastructure/persistence/PostgresLobbyRepository.kt   Amendment 2026-12-28 (g): findBySessionId and eraseSession leave account-held lobbies and seats out unless the caller's userId matches
ADR-0066  game/domain/src/main/kotlin/com/bliss/game/domain/SeatMoves.kt   Amendment 2026-12-30 (h): a session holds one seat of a lobby; heldOnlyBy gives another account's seat a session that no browser holds, and it is the last host no more
ADR-0066  game/api/src/main/kotlin/com/bliss/game/api/routes/LobbyWebSocketRoute.kt   Amendment 2026-12-30 (h): an account that joins from a session with a guest seat takes that seat first, in that lobby alone; everybody gets the snapshot when a seat changes hands or device
ADR-0067  infra/tools-upgrade-sources.yaml           Superseded by ADR-0068; see ADR-0068 row
ADR-0068  scripts/breaking-bump/**                   Deterministic core of the breaking-bump pipeline (routing, schema, identity)
ADR-0068  .github/workflows/breaking-bump-*.yml      Breaking-bump dispatcher + pipeline + tests workflows; implementer forks `chore/claude-<dep>-v<to>`
ADR-0068  .github/breaking-bump/prompts/**           Per-agent prompts (A/B/C/D + ai-gate); versioned, not inline in YAML
ADR-0068  infra/tools-upgrade-sources.yaml           Source registry now governed by 0068 (reactive override; keep verified entries)
# ADR-0068: amendment 2026-06-13 (B'/amend-loop + monotonicity guard); no new binding paths — existing entries above cover all W2 implementation paths
# ADR-0068: amendment 2026-06-13 (prompt-injection threat model + structural hardening); no new binding paths — guards land under scripts/breaking-bump/**, prompts/**, workflows above
# ADR-0068: amendment 2026-06-13 (deterministic agent-d finalize + PR-exists gate); no new binding paths — finalize step lands in the breaking-bump workflow + agent-d prompt above
# ADR-0068: amendment 2026-06-13 (plan = AI execution contract; scope.files manifest + workflow-sensitivity split); no new binding paths — plan/gate/prompt changes land under scripts/breaking-bump/** + prompts/** above
# ADR-0068: amendment 2026-06-14 (broaden allowlist by dep-type; renovate.json stamps dep-type:<type> labels, allowlist.yaml gains types:); no new binding paths — changes land under scripts/breaking-bump/** + the dispatch workflow above (renovate.json governed repo-wide)
# ADR-0068: amendment 2026-06-14 (auto-merge of ai-gate-cleared minor/patch bumps; breaking-bump-automerge.yml + automerge.py, excludes .github/workflows/-touching bumps); no new binding paths — changes land under scripts/breaking-bump/** + breaking-bump-*.yml above
ADR-0069  scripts/issues/**                          Issue-driven dev: IssueTracker port/CLI; status = adapter-native board column (GitHub Projects v2 built-in `Status` field); `needs_input` human-decision gate (addendum 2026-06-14); priority = labels
ADR-0069  .claude/skills/issue-dev/**                Issue-driven workflow commands (/launch /capture /spec /refine /backlog) call the CLI
ADR-0069  .github/workflows/issues-tests.yml         IssueTracker port unit tests (pytest) gate
ADR-0069  .github/workflows/issue-dev-chatops.yml    Comment-driven ChatOps agents (/respec /correct /answer /replan /correct-plan); each step is a thin "read the prompt file and follow it" pointer
ADR-0069  .github/issue-dev/prompts/**               Versioned ChatOps agent prompts: shared `_contract.md` (draft-file → check --file → post-once via --body-file; binding directive; hard rules) + per-agent deltas
# ADR-0069: amendment 2026-06-14 (two-gate lifecycle: + plan_review + planned states; spec gate AND plan gate) — no new binding paths; changes land under scripts/issues/** above
# ADR-0069: amendment 2026-06-18 (steering authority: chatops agents apply maintainer CONTEXT/CORRECTION/ANSWER as a binding directive — fully, even against their own prior — with injection-safety rescoped to ignoring embedded meta-commands; corrections may ripple; + self-verification before finalize) — changes land in issue-dev-chatops.yml above
# ADR-0069: amendment 2026-06-18 (deterministic posting + prompt factoring: agents compose a DRAFT FILE, validate via `check --file`/`check-plan --file`, and post EXACTLY ONCE via `update-body`/`comment --body-file` — no agent improvisation, no scratch/duplicate comments; prompts extracted to versioned files with a shared _contract.md) — changes land in cli.py (--body-file, --file), .github/issue-dev/prompts/**, and the pointer steps above
ADR-0070  infra/platform/templates/cnpg-volume-gc-cronjob.yaml  Token-free GC of orphaned hcloud volumes: flip long-Released Retain PVs to Delete so the CSI reclaims them
ADR-0071  frontend/pnpm-workspace.yaml               24h install cooldown (minimumReleaseAge) + day-1 CVE escape hatch (minimumReleaseAgeExclude)
ADR-0071  renovate.json                              Renovate cooldown aligned to pnpm (minimumReleaseAge 1d + strict); vulnerabilityAlerts overrides it to 0 for security PRs
ADR-0072  frontend/src/design-system/**              WordSparrow design system v2 (jade/sakura/khaki); standalone module, app-isolated via eslint-boundaries; atoms → composites
ADR-0072  frontend/panda.config.ts                   v2 token set (`ws.*`) added namespaced, coexisting with ADR-0043's current tokens (no edits to existing tokens)
ADR-0072  frontend/src/ui/routes/design-system.tsx   Dev-only gallery route rendering every v2 component + variant (no Storybook); also the design-sync synth-entry surface
ADR-0072  frontend/src/main.tsx                       §3 render-gate: defers ReactDOM.render until Nunito loads (or 800 ms cap); UI fonts use font-display: block, Fredoka wordmark uses swap
# ADR-0072: amendment 2026-06-27 (§3 font-loading strategy): font-display: block + render-gate in main.tsx amends ADR-0008 rejected verdict for block; binding paths above cover implementation
# ADR-0072: supersedes ADR-0043 for palette + typography (visual identity); ADR-0043's light-only theme + semantic-token-layering decisions still apply. Migration of the live app to v2 is a tracked follow-up (now ADR-0074).
ADR-0073  grid/api/openapi.yaml                      GET /v1/words/sample (minLen/maxLen/count) → SampleWord{clue,answer}; count + length-range capped server-side; random teaser pool, NOT the daily answer key
ADR-0073  grid/api/src/**/Module.kt                  Sample handler reads the resident CsvWordRepository (Module.kt:192); findByLength per L, dedupe by Word.lemma, plaintext answer (teaser validates client-side)
ADR-0073  frontend/src/application/grid/**            Home-teaser consumer of /v1/words/sample (W4)
ADR-0073  frontend/src/infrastructure/api/grid/types.ts  Generated SampleWord type (drift gate)
# ADR-0073: cross-references ADR-0058 — {clue, answer} over Hunspell-fr surface + LLM clue is clear under the matrix; widening to SA/NC-derived fields or beyond the dev teaser is gated on a per-source review (condition recorded in the ADR).
ADR-0074  frontend/src/ui/router.ts                  v1→v2 cutover: drop the /v2 prefix (v2 routes → root), delete v1 routes, redirect renamed v1 paths (preserve search params); multiplayer flag still gates lobby/join
ADR-0074  frontend/src/ui/routes/**                  Promote-to-root: ex-v2 routes lose their /v2 prefix and register at root; v1 route files deleted; renamed v1 paths (/grille→/play, /accueil→/, /privacy→/confidentialite) redirect
# ADR-0074: production cutover from the v1 forest design to the v2 jade/sakura design. v2 promoted to root (NOT kept under /v2), v1 removed. Contribuer fully gated now, un-gated for the maintainer in a follow-up (needs a whoami role).
ADR-0075  identity/api/openapi.yaml                  Cross-device solo progress sync: cookie-authed user-scoped /v1/users/me/progress (batch GET) + /v1/users/me/progress/{puzzleId} (GET/PUT); payload is an opaque SoloStore blob (no grid $ref); 409 optimistic-concurrency, 413 over 64 KiB cap; client-side semantic merge
ADR-0075  identity/infrastructure/**                 V6__puzzle_progress table (user_id FK→users ON DELETE CASCADE, puzzle_id, payload JSONB, updated_at, PK (user_id, puzzle_id)); opaque per-puzzle blob, server never parses it (Wave 2)
ADR-0075  frontend/src/infrastructure/session/**     Solo-progress sync layer over localStorageSolo: batch-pull + client-side semantic merge on authed load, debounced push, onAuthed anon carry-over (Wave 3)
# ADR-0075: amendment 2026-06-28 (concrete resource-bound values: 64 KiB payload cap → 413, 60 writes/60-second window rate limit → 429, 500-puzzle count cap → 403); no new binding paths — controls land in identity/api/** above
ADR-0076  grid/api/openapi.yaml                      Server-verified teaser answers: SampleWord gains answerLength + opaque token (HMAC-SHA256(serverKey, normalize(answer)), base64url); answer deprecated+optional (expand-and-contract). POST /v1/words/sample/verify {token, guess} → SampleVerifyResult{correct}, constant-time compare; no plaintext answer/reveal going forward
ADR-0076  grid/api/src/**/Module.kt                  Sample handler mints token + answerLength; verify handler recomputes HMAC over normalized guess and constant-time-compares to token; serverKey injected as a k8s Secret (Wave 2)
ADR-0076  frontend/src/infrastructure/api/grid/types.ts  Generated SampleWord (answerLength, token) + SampleVerifyResult types (drift gate)
# ADR-0076: supersedes-in-part ADR-0073 §3 (plaintext teaser answer) — leak surfaced post-v2-cutover (ADR-0074); deterministic-token dictionary-mapping risk accepted over per-session salting (throwaway public-corpus teaser); leak fully closes at the contract wave (answer removed)
# ADR-0076: amendment 2026-06-30 (puzzle hint carve-out + binary validate) — §7: hints endpoint is the one sanctioned exception to the answers-off-the-wire posture (budgeted, opt-in, separate from daily key); §8: whole-word reveal accepted shape (one credit per word, replaces per-letter); §9: ValidatePuzzleResult is a binary oracle (solved only, no positional data). No new binding paths — schema changes land in grid/api/openapi.yaml above.
ADR-0077  grid/api/src/**/Module.kt                  Credentialed CORS for the session-authed hint endpoint: allowCredentials true; revert headers from allowHeaders { true } to explicit allowHeader(Content-Type, X-Request-Id, traceparent, tracestate); host allowlist UNCHANGED (Wave 2). Triggers ADR-0034 Follow-up #2; mirrors ADR-0048 posture with an explicit list, not the wildcard predicate
ADR-0077  grid/api/src/test/**/CorsTest.kt           Assert credentialed config: origin echo + Access-Control-Allow-Credentials true + explicit header set (Wave 2)
ADR-0077  survey/api/src/test/**/architecture/CorsWildcardArchitectureTest.kt  Update to exempt grid's deliberate explicit-list posture from the "credentialed CORS must use wildcard predicate" rule (Wave 2)
ADR-0077  frontend/src/infrastructure/api/grid/client.ts  Send credentials: 'include' only on the authed hint POST; public puzzle GET/sample/validate stay uncredentialed so CDN-cacheable fetches keep their cache key (Wave 2)
# ADR-0077: threat model — SameSite=Lax (SessionCookies.kt:30) + mandatory JSON-preflight mitigate cross-site CSRF on /hints; no explicit CSRF token (low-value, budget-idempotent reveal). Wave-2 confirmations: grid-api prod host must be a wordsparrow.io subdomain for the cookie to be in-scope
ADR-0078  billing/**                                 New billing bounded context: subscription entitlement foundation; hexagonal, no cross-context imports; anti-corruption BillingProviderPort (Mollie initial adapter)
ADR-0078  billing/api/openapi.yaml                   Edges: POST /checkout-session (session-derived userId), POST /webhook (authenticate every callback — signature or re-fetch-by-id), GET /entitlement
ADR-0078  billing/api/asyncapi.yaml                  EntitlementChanged on wordsparrow.user.entitlement-changed; event-driven cache, server-side enforcement (mirrors ADR-0060)
ADR-0078  billing/**/usecases/HandleUserDeleted.kt   Deletion-cancellation invariant: pending_cancellation → durable JetStream consumer → idempotent cancel → never lose externalRef before confirmed cancel
ADR-0078  billing/worker/**                          Reconciliation CronJob: cancels at the provider only what our own row or a user.deleted event records as ended, reports the rest as billing_mismatch (2026-12-29 amendment)
ADR-0078  billing/api/deploy/**                      Billing chart: Deployment + CronJob + NetworkPolicy-guarded NATS subject + provider API-key/webhook-secret as k8s Secrets
# ADR-0078: no card data (PCI SAQ A) — hosted checkout only; provider is system-of-record for PII/invoices; our projection is opaque refs + entitlement, erasable on GDPR deletion (statutory retention lives at the provider). EURL-is-merchant ⇒ direct PSP, not Merchant-of-Record. Deferred: pricing/offer, Play/Apple adapters
# ADR-0078: amendment 2026-06-29 (rollout phasing) — ships dark in provider TEST mode (Mollie test_ key), subscription flow gated to a maintainer user-id allowlist (BILLING_ALLOWED_USER_IDS, mirrors ADR-0060); promotion to GA = swap to live key + lift allowlist, both reversible flag/secret flips, no code change. No new binding paths — gate + config land under billing/** above
# ADR-0078: amendment 2026-06-30 (capabilities move to identity) — billing knows only userId+subscriptions, NEVER capabilities: emits SubscriptionChanged(userId,tier,status) (renamed from EntitlementChanged) on wordsparrow.user.subscription-changed; GET /v1/entitlement → GET /v1/subscription; Capability/capabilitiesFor removed from billing/domain. Test-phase gate becomes the billing:subscribe capability (identity-granted, maintainer in test) checked at billing's endpoint edge — supersedes the user-id allowlist / role gate. Identity owns capabilities (see ADR-0060 2026-06-30). No new binding paths — changes land under billing/** above
# ADR-0078: amendment 2026-12-29 (what reconciliation may repair) — replaces points 4 and 5 of the deletion-cancellation invariant: no cancel for a missing or expired row, never an access change; the expiry sweep and the deletion handler stop the provider before a row ends. No new glob — lands under billing/** above
ADR-0079  identity/**/user/Capability.kt            Capability-based feature authz: capabilitiesFor(role?) incl. guest (null→{}); matrix player→{hint}, maintainer→{hint,contribuer,billing:subscribe}; minimal role-differentiating set only (universal features stay open); subscription-TIER access is ADR-0078, out of scope
# ADR-0079: hint enforcement is grid POST /v1/puzzles/{id}/hints (grid/api/**/routes/PuzzleRoute.kt) — assert `hint`; carry capabilities on grid/application/**/auth/WhoAmI.kt (read from identity whoami, absent ⇒ deny). No new glob — lands under ADR-0018 grid/** + ADR-0044 SessionMiddleware paths
# ADR-0079: contribuer becomes maintainer-only (NEW policy) — survey enforces `contribuer` on SubmitRatingRoute/MeContributionsRoute/MePreferencesRoute; survey/**/identity/{IdentityClient,CachedSessionVerifier}.kt carry capabilities (mirror billing SessionPrincipal). No new glob — lands under ADR-0056 survey/** + ADR-0044 SessionMiddleware paths
# ADR-0079: frontend gates are cosmetic — useHintGate.ts + contribuer.lazy.tsx gate on useCapability(cap) (frontend/src/ui/components/billing/useCapability.ts); billing useBillingGate unchanged. No new glob — lands under ADR-0002 frontend/** + ADR-0050 a11y paths
ADR-0080  identity/**/user/Capability.kt            Subscription-derived entitlement: capabilitiesFor(role, tier) adds tier-gated caps for the `subscriber` tier (grilles:all, grilles:generate); identity persists tier from SubscriptionChanged INTERNALLY; whoami/me stay capabilities-ONLY (NO tier field — consumers gate on caps, never tiers). Manage-panel labels come from billing getSubscription(). Tier set = {free, subscriber}. Offer = Gratuit (jour + 7j + déjà-commencée) vs « Accès complet » (toutes grilles + génération); 2€/20€; lock = >7j AND not started
# ADR-0080: identity gains its FIRST inbound NATS consumer — SubscriptionChanged on wordsparrow.user.subscription-changed (identity/infrastructure/**/nats/SubscriptionChangedConsumer.kt, mirror survey UserRoleChangedConsumer); last-write-wins by userId/changedAt; the api creates its durable JetStream consumer (2026-12-29 amendment). No new glob — lands under ADR-0044 identity/** + ADR-0049 NATS paths
# ADR-0080: grid enforces the gating rule server-side for archived-grid access + generation using the tier-derived capability via the session principal (read from identity whoami, absent ⇒ deny; mirror grid WhoAmI capability-source). Frontend gates are cosmetic. No new glob — lands under ADR-0018 grid/** + ADR-0079 capability-source paths
# ADR-0080: frontend builds the prod surfaces directly from the ADR's offer decision (no mockup gallery exists in this repo) — offer /abonnement, /abonnement/merci, réglages manage panel, paywall sheet + locked-grid markers + upsell — gated on useSubscriber()/useCapability('grilles:all'); framing binding = neutral/factual (no hype, no pressure, no donation speech, round prices, provider never named, tutoiement). W3 renames the existing createCheckoutSession('premium') + 'premium' test strings to the `subscriber` tier id. One-off month + gift surface DEFERRED (need Mollie one-time-payment flow). No new glob — lands under ADR-0002 frontend/** paths
# ADR-0080: amendment 2026-07-06 (billing GA) — the test-phase `billing:subscribe` gate on offer *visibility* is lifted; the subscribe offer (promo surfaces + `/abonnement`) renders to every non-subscriber, guests included, via useCanSubscribe/AbonnementScreen. Checkout enforcement is unchanged: `requireCapability(billing:subscribe)` still guards billing routes server-side (ADR-0078). No new glob — lands under ADR-0002 frontend/** paths
# ADR-0080: amendment 2026-12-29 (consumer lifecycle) — identity-api creates its subscription-changed durable itself and retries the bind; the chart bootstrap Job is retired. No new glob — lands under ADR-0049 NATS paths
ADR-0081  grid/application/src/main/kotlin/com/bliss/grid/application/puzzle/**  Daily-puzzle identity is unique-per-generation, not deterministic-from-date: DailyPuzzleSelector drops puzzleIdForDate; each generation gets a new random UUID v7 (Generators.timeBasedEpochGenerator(), per ADR-0003 §6); date resolves to the most-recently-created puzzles row for that puzzle_date; ListDailyPuzzles + EnsureUpcomingDailies idempotency switch from fixed-id get to date->current-row resolution (Wave 3b/3c). gridNumber/difficulty stay date-derived
ADR-0081  grid/api/src/main/kotlin/com/bliss/grid/api/routes/PuzzleRoute.kt  Daily GET (/v1/puzzles/daily ~line 111) resolves the date to its current row instead of computing the deterministic id; 404 unchanged when no row for the date (Wave 3b/3c)
ADR-0081  grid/*/src/main/resources/db/migration/**  Migration adds nullable puzzle_date column + index to puzzles; daily rows set it, on-demand path leaves it null; expand-and-contract, regeneration appends a new row (newest wins), no delete/update — preserves the immutable-puzzle design
# ADR-0081: regeneration-safe daily identity — fresh random UUID v7 per generation so a regenerated grid gets uncorrupted state (hint usage / progress / ADR-0075 sync blobs are keyed by puzzleId). No frontend change needed; superseded rows accumulate (GC deferred)
ADR-0082  identity/application/**/usecases/BeginOidcLoginUseCase.kt  Request `email` scope: Google `openid email`, Apple `email` (supersedes ADR-0045 openid-only). No name/profile/picture
ADR-0082  identity/domain/**/oidc/OidcIdToken.kt    Retain the `email` claim (was dropped by ADR-0045); only from the signed token and only when `email_verified` is true (verified-address amendment, 2026-12-29); the callback `user` field is not read
ADR-0082  identity/**/usecases/CompleteOidcLoginUseCase.kt  Persist the verified email (was emailAtLink=null); no verified email = account without one, stored one kept; recommended model = canonical nullable users.email set/refreshed at sign-in + link
ADR-0082  identity/api/openapi.yaml                  /v1/users/me gains nullable `email` (the ONLY endpoint that exposes it); /v1/auth/whoami does NOT carry it (minimization — whoami fires on every authed request across contexts); emailOptIn opt-in machinery retired (email is by-necessity, not consent)
ADR-0082  billing/infrastructure/**/provider/MollieBillingAdapter.kt  Pass caller email (read from identity /v1/users/me at checkout) to Mollie createCustomer for invoices/receipts; billing stores it only with the checkout consent (2026-12-29 amendment)
# ADR-0082: RGPD basis = performance of contract / legal obligation (invoicing), purpose-limited to billing/receipts/recovery; erasure unchanged (email on users row, ON DELETE CASCADE + UserDeleted); still no name/picture/IP. Supersedes ADR-0045 OAuth-scope + email-retention parts. Transparency (confidentialité + CGV + DPA/records-of-processing) updates required — accountant/DPO angle
# ADR-0082: amendment 2026-12-29 (billing keeps the subscriber's address) — billing_checkout_consents.email and the legal-email records are kept 10 years as invoicing evidence, account deleted or not, subscribers only, no other use; nothing enforces the end yet; unpaid checkouts are not covered. Rows in docs/privacy/retention-schedule.md. No new glob — lands under billing/** above
# ADR-0082: amendment 2026-12-29 (verified address) — a provider's address is kept only when its signed id_token says `email_verified` true (boolean or string); else the account has none and a stored one stays. No new glob — lands under identity/** above
# ADR-0082: amendment 2026-12-30 (order never paid) — a daily billing-worker job erases billing_checkout_consents.email 30 days after the last order, only when the provider proves nothing was paid or can still be; any doubt keeps the address and is counted. No new glob — lands under billing/** above
# ADR-0082: second amendment 2026-12-30 (order never paid is deleted whole) — the same job, under the same conditions, deletes the billing_checkout_consents rows, with or without an address, and the billing_customers row; an order without a customer reference goes too, a customer the provider does not know is kept; an empty payment list the provider gives for that customer counts as never paid, only while the live provider profile has never changed. No new glob — lands under billing/** above
ADR-0083  identity/domain/**/user/Capability.kt         Mint `multiplayer:host-unlimited` for the subscriber tier only (dedicated cap, not `grilles:all`); consumers see capabilities, never tiers (ADR-0079)
ADR-0083  game/application/**/auth/CookieVerifier.kt     WhoAmI carries `capabilities` parsed from identity whoami — game becomes a capability consumer (mirrors grid/survey/billing); absent ⇒ empty ⇒ deny-only
ADR-0083  game/application/**/usecases/LobbyUseCases.kt  Host quota: authed player = 1 WAITING lobby (findWaitingByOwnerUser, reopen existing); `multiplayer:host-unlimited` ⇒ unlimited
ADR-0083  game/api/**/routes/LobbiesRoute.kt             Guest = 0: anon `POST /v1/lobbies` returns 401 (hosting requires sign-in); joining stays open to everyone
# ADR-0083: Multiplayer hosting entitlement — extends ADR-0080 into game; guest 0 / player 1 open lobby / subscriber unlimited; join open to all; server-side enforced in game (unlike cosmetic solo grid gating). guest=0/player=1 ship now, subscriber=∞ dormant until billing GA
ADR-0084  grid/api/openapi.yaml                          New internal `POST /v1/puzzles/{id}/validate-word` → `{correct}`; client-facing `/validate` stays binary (ADR-0076 §9 unchanged)
ADR-0084  grid/api/**/routes/PuzzleRoute.kt              validate-word route: single-word `{correct}`; service-token gate + internal-only exposure (not on the public ingress)
ADR-0084  grid/application/**/puzzle/ValidatePuzzleUseCase.kt  Word-scoped validation reuse: `correct` iff every submitted cell matches solution; no positional data leaked
ADR-0084  game/infrastructure/**/HttpWordValidator.kt    Call validate-word per candidate word with `X-Service-Token`; response DTO is `{correct}`; wire-shape contract test REQUIRED (the gap that let #1170 break co-op silently)
ADR-0084  game/application/**/usecases/LobbyUseCases.kt  Validator failure must be observable (logged/metered), not a silent swallow — a total lock outage must never again be invisible
ADR-0084  frontend/src/ui/v2/multiplayer/useCoopValidating.ts  Co-op pulse timeout → reject → `rejectingPositions` → shake (timeout-driven; the shake trigger is SUPERSEDED by ADR-0085's server-driven `wordRejected`; the shake itself and `rejectingPositions` are replaced by the lean of ADR-0129 §12)
# ADR-0084: Internal service-authenticated word validation for multiplayer locking — restores co-op word-locking broken by ADR-0076's binary `/validate` (#1170 dropped `incorrectCells`, game-api still required it → swallowed parse failure → nothing locked). Dedicated internal `validate-word` (token + not-publicly-routed); solo never regains per-cell feedback. HTTP not NATS (ADR-0049). Extends ADR-0076. §2's "solo never regains per-cell feedback" amended by ADR-0099 (client-facing `/verify`, cooldown-bounded).
ADR-0085  game/api/asyncapi.yaml                         New server→client `wordRejected` event (mirror of `wordLocked`); reverses `WordLocked`'s "no wrong-word event" description for the co-op path only (ADR-0076 §9 untouched)
ADR-0085  game/application/**/usecases/LobbyUseCases.kt  Emit `LobbyEvent.WordRejected(positions, rejectedAt)` when a fully-filled candidate word validates incorrect (mirror of the WordLocked emit)
ADR-0085  frontend/src/ui/v2/multiplayer/useCoopValidating.ts  Shake is server-driven: `wordRejected` → clear pulse + shake immediately; the MAX_MS timeout is demoted to a silent safety-clear (no shake). Since 2026-12-28 the letters lean once instead (ADR-0129 §12), for the player who wrote the last letter only
# ADR-0085: Synchronous wrong-word feedback via `wordRejected` — the co-op shake becomes server-authoritative (mirror of `wordLocked`) instead of a client-side pulse-timeout guess. Leaks nothing (positions the player already typed; wrong-completion already inferable). Broadcast, symmetric with wordLocked. Extends ADR-0084; reverses the `WordLocked` "no wrong-word event" description for co-op only (ADR-0076 §9 untouched).
ADR-0086  game/api/asyncapi.yaml                         `wordLocked` gains `lockedBy: SessionId`; `lockedPositions` items become `LockedCell {row,column,lockedBy}` (per-cell owner) for late-joiner coloring
ADR-0086  game/api/openapi.yaml                          `GET /v1/lobbies/{id}` GameSession.lockedPositions items become `LockedCell {row,column,lockedBy}` (mirror asyncapi)
ADR-0086  game/application/**/usecases/LobbyUseCases.kt  `WordLocked` carries `lockedBy` = the completing player; `GameSession` tracks lock owner per position; crossing lock emits only new cells (first-writer-wins on the shared cell)
ADR-0086  frontend/src/ui/components/grid/PuzzleBoard.tsx  Owned solved cell tints `color-mix(var(--player-color) 32%, solved-fill)` from `playerColor(lockedBy)`; solo/no-owner untinted (WCAG AA)
# ADR-0086: Attribute locked co-op words to the player who found them — `wordLocked.lockedBy` + `LockedCell` snapshot; frontend soft-tints solved cells with the finder's `playerColor`. First-writer-wins on crossing cells (server emits diff-not-union + additive snapshot, so a shared cell keeps its first owner). Extends ADR-0084.
ADR-0087  modal_jobs/**                            Modal Command-R is the SOLE clue-generation + training lane (amends ADR-0057)
ADR-0087  scripts/clue_generation/**               MLX lane (run_production.sh, train_lora.sh, train_dpo.sh, generate_clues_lora*, lora_iter*.yaml) RETIRED 2026-06-23 — never invoke for new work
ADR-0087  scripts/eval/**                          validate_clue/inflation/runtime guards stay live (lane-independent); CamemBERT filter retired as a shipping gate
ADR-0088  frontend/panda.config.ts                       Dark mode « jardin de nuit »: ws.* promoted to semanticTokens with {base,_dark}; dark condition = [data-theme=dark]
ADR-0088  frontend/src/ui/v2/**                          Night-ramp values for the v2 chrome; SVG art + hero gradients consume CSS vars so they theme
ADR-0088  frontend/index.html                            Pre-paint data-theme applied from localStorage wordsparrow.theme ('clair'|'sombre'); default light, no prefers-color-scheme (2026-07-12 addendum drops 'auto')
ADR-0088  frontend/src/infrastructure/session/localStorageTheme.ts  Theme port adapter: load/save/apply wordsparrow.theme; legacy 'auto' resolves to light
ADR-0088  frontend/src/ui/v2/ReglagesScreen.tsx          Theme control lives in Réglages; two-option toggle (Clair|Sombre), default clair
# ADR-0088: Dark mode « jardin de nuit » — ws.* and semantic tokens promoted to {base,_dark} pairs, condition = [data-theme=dark]; theme setting 'clair'|'sombre' persisted in localStorage, applied pre-paint; default clair (2026-07-12 addendum removed the 'auto'/system-default lane).
ADR-0089  */api/deploy/chart/values-prod.yaml        Orange-cloud api+auth via external-dns.alpha.kubernetes.io/cloudflare-proxied: "true"; game stays gray (WS); rollback = remove the annotation
ADR-0089  infra/platform/values-prod.yaml            Per-visitor limits behind the proxy: ingress-nginx reads CF-Connecting-IP only from Cloudflare's published ranges; use-forwarded-headers stays off; weekly drift check in .github/workflows/cloudflare-ranges.yml (2026-12-29 amendment)
ADR-0089  terraform/cloudflare-cache-rules.tf        cloudflare_ruleset (http_request_cache_settings): host api.wordsparrow.io + /v1/puzzles/daily, respect origin TTL, bypass on __Secure-ws_session cookie
ADR-0089  grid/worker/**                             Purge-on-regen: exact-URL CF purge (no-date /v1/puzzles/daily [+?date=]) after every generation run; each URL purged as default + one Origin variant per prod origin (Vary: Origin from credentialed CORS); 30-file/call chunking; failure logs, never fails the Job; Zone.Cache Purge-scoped token Secret
ADR-0089  */api/src/main/kotlin/**/Module.kt         Timing-Allow-Origin: https://wordsparrow.io https://www.wordsparrow.io in DefaultHeaders (all five services)
ADR-0089  frontend/src/sw.ts                         SW is a 4th cache layer: date-scope the date-less daily's cache key to the UTC day + drop no-store bodies, so a rollover isn't replayed until hard refresh (2026-07-11 amendment)
ADR-0089  */api/**/routes/PuzzleRoute.kt             Daily ETag = "<puzzleId>-<clue-content-hash>" (dailyEtagOf): id flips on regen (ADR-0081), hash flips on in-place clue correction (ADR-0108) so revalidation returns 200 not a stale 304 (2026-07-13 amendment)
# ADR-0089: amends ADR-0007 §4 (DNS-only posture narrowed to WS hosts); daily cache policy = anon-only public,max-age=0,must-revalidate + s-maxage-to-UTC-midnight + content ETag="<puzzleId>-<clue-hash>" (304), cookie ⇒ private,no-store; daily/list stays public,no-cache — never edge-cached (unbounded query variants vs exact-URL purge); regen propagates via ADR-0081 fresh-UUID + edge purge; in-place clue corrections (ADR-0108) propagate via the clue-hash ETag flip + edge purge (2026-07-13 amendment)
ADR-0090  frontend/wrangler.jsonc                    Assets-only Worker owns name, 404-page not_found_handling (no SPA fallback, 2026-12-28 amendment), preview_urls, custom-domain routes (routes added only at cutover); TF never owns the Worker
ADR-0090  frontend/public/_headers                   No /assets/* rule: it would also cover 404s; scripts/generate-asset-headers.ts adds one immutable rule per built file (max 100 rules)
ADR-0090  frontend/public/_redirects                 No SPA fallback: every client-side route needs a prerendered file or a rule here
ADR-0090  frontend/src/ui/routes/**                  No SPA fallback: a new route needs a routeManifest entry (prerendered) or a _redirects rule, else a hard load is a 404
ADR-0090  .github/workflows/deploy-frontend.yml      Publish via cloudflare/wrangler-action: `deploy` on main-push, `versions upload` + PR comment on PRs; build steps byte-for-byte; CI is the only path to production
ADR-0090  frontend/scripts/spread-deploy.ts             Main deploys in two steps: new assets under the live pages, then the new pages with replaced assets kept 3 days
ADR-0090  terraform/cloudflare-pages*.tf             TF keeps zone-level resources + the Pages project (grace-period 301 to wordsparrow.io) until T+1-month decommission; cutover removes only the cloudflare_pages_domain attachments
# ADR-0090: amends ADR-0004 (hosting: Cloudflare Pages → Workers static assets); deploy/promotion/rollback shape of ADR-0004 stands, only the hosting product changes
ADR-0091  identity/domain/**/auth/**                 Email-OTP domain: OtpCode, ChallengeSecret, EmailOtpChallenge; TTL + 5-attempt-cap + single-use invariants
ADR-0091  identity/application/**/usecases/RequestEmailOtpUseCase.kt  Start: enumeration-safe 202, per-email 60s cooldown + daily cap, hashed code + hashed binding secret
ADR-0091  identity/application/**/usecases/VerifyEmailOtpUseCase.kt   Verify: challenge-cookie binding check, Option-B verified-email account resolution, session mint
ADR-0091  identity/api/**/auth/ChallengeCookies.kt    __Secure-ws_otp_chal HttpOnly short-TTL binding cookie (PKCE-style)
ADR-0091  identity/api/**/routes/EmailOtpRoute.kt     POST /v1/auth/email/start + /v1/auth/email/verify
ADR-0091  identity/api/**/routes/LogoutAllRoute.kt    POST /v1/auth/logout-all — revoke all sessions except the caller (provider-agnostic)
ADR-0091  identity/infrastructure/**/db/migration/V9__*.sql  Expand identity_user_providers CHECK to include 'email' (expand-and-contract)
# ADR-0091: passwordless email-OTP login; email = first-class provider; verified-email collision = same account (Option B), never merge on ambiguity; per-IP limiting delegated to ingress-nginx (no IP stored); full cross-provider merge deferred
ADR-0092  identity/infrastructure/**/email/BrevoEmailSender.kt   Brevo transactional adapter (Ktor HttpClient → POST /v3/smtp/email; no vendor SDK)
ADR-0092  identity/api/**/config/IdentityApiConfig.kt            Reads BREVO_API_KEY (nullable; required fail-fast only when IDENTITY_EMAIL_OTP_ENABLED)
# ADR-0092: paid service (maintainer-approved 2026-07-03, Starter plan); EU data residency; SPF/DKIM/DMARC domain-auth is the deliverability lever; swappable behind the EmailSender port
ADR-0093  identity/application/**/usecases/RequestEmailOtpUseCase.kt  Nested daily send budget: daily total (150) + new-account sub-cap (50) → 100/day registered floor; production 400/300 plus a new-account monthly sub-cap of 2000 (2026-12-29 amendment); classifies via UserRepository.findByEmail; gates before per-email throttles
ADR-0093  identity/application/**/ports/EmailOtpChallengeRepository.kt  countNewAccountCreatedSince(since) over account_existed = false (daily total reuses countAllCreatedSince)
ADR-0093  identity/domain/**/auth/EmailOtpChallenge.kt  accountExisted: Boolean recorded at creation (point-in-time classification)
ADR-0093  identity/infrastructure/**/db/migration/V11__*.sql  Nullable account_existed column (expand-and-contract)
ADR-0093  identity/api/**/Wiring.kt  IDENTITY_OTP_DAILY_CAP (150) + IDENTITY_OTP_NEW_ACCOUNT_DAILY_CAP (50) + IDENTITY_OTP_NEW_ACCOUNT_MONTHLY_CAP (1500) env overrides, set by the chart's emailOtp values
ADR-0093  identity/application/**/usecases/PurgeSignInCodesUseCase.kt  Code requests erased after 31 days, daily, by identity-api (2026-12-29 amendment)
ADR-0093  identity/application/**/usecases/DeleteUserUseCase.kt  Deleting an account blanks its address on the code requests, which stay counted (2026-12-29 amendment)
# ADR-0093: amends ADR-0091 enumeration-safety — accepts a bounded 202-vs-503 account-existence oracle in the degraded (new-bucket-exhausted) state; mitigates the #1357 shared-budget DoS by reserving a registered floor; OIDC unaffected, ADR-0032-alerted, env-tunable
ADR-0094  billing/**                                     Consumer-law posture: billing MAY store consent records + send its OWN transactional email (dedicated Brevo adapter, NO send-budget cap); receipt-not-facture; Chatel(annual)/price/CGV-change notices
ADR-0094  frontend/src/infrastructure/analytics/matomoTracker.ts  Cookieless CNIL-exempt audience measurement ⇒ NO cookie consent banner; adding a non-exempt/ad tracker re-opens this
ADR-0094  frontend/src/ui/v2/ConditionsAbonnementScreen.tsx  CGV page = the linked contract text (Art. 1/7 acceptance); checkout consent must link here
# ADR-0094: consumer-law conformity umbrella — extends ADR-0078/0082 billing PII posture (consent + billing-sent uncapped email); Chatel=annual only; no cookie banner; B2C receipt-not-facture (<25€ TTC tripwire), on-request factures + e-reporting via Qonto (registered Plateforme Agréée, not Mollie)
# ADR-0094: amendment 2026-12-30 (consent of an order never paid) — a consent row never changes, and is deleted only with an order never paid (conditions in ADR-0082); a player who paid once keeps every row 10 years. No new glob — lands under billing/** above
ADR-0095  grid/domain/src/main/kotlin/com/bliss/grid/domain/generation/LayoutAnchorer.kt  Low-density daily generation: anchored long runs (carve K targeted long horizontal runs, perturbation stays on so board stays fillable). Rejected LayoutDistiller (disables perturbation → unfillable). Daily config anchorCount=3 + best-of-N; depends on sigle short-word overlay. 2026-07-14 amendment: carveVertical (vertical anchor columns) exists but is default-off and NOT enabled in prod — measured worse on both boards (densifies, fewer long words)
ADR-0095  grid/domain/src/main/kotlin/com/bliss/grid/domain/generation/LongWordCoverage.kt  2026-07-14 amendment: per-axis grid-relative long-word thresholds (Lh=F*width, Lv=F*height, F=0.4) + letter-sum coverage score + bestByCoverage(N) selector. The lever that actually raises long-word count; best-of-N by coverage, NOT more anchoring
ADR-0095  grid/domain/src/main/kotlin/com/bliss/grid/domain/generation/GridConstraints.kt  Per-axis run caps lTargetHorizontal/lTargetVertical + anchorCount/anchorLength (default off; daily = 11/8, anchor 3). Do NOT re-add distillBudget (falsified: distiller disables perturbation). 2026-07-14: verticalAnchorCount/verticalAnchorLength default-off (measured-rejected, densifies)
ADR-0095  grid/application/src/main/kotlin/com/bliss/grid/application/puzzle/PuzzleConstraints.kt  Daily size split: dailyPuzzleConstraints() = 22×15 (re-scaled knobs anchor 3/len 10, lH 9/lV 6), distinct from defaultPuzzleConstraints() 28×20 API default. 2026-07-14: PUZZLE_BEST_OF_N=16 (on-demand parallel best-of-N by coverage, env-overridable PUZZLE_BEST_OF_N)
# ADR-0095: low-density daily generation — LayoutAnchorer carves K targeted long horizontal runs into fresh seeds so perturbation stays on and boards stay fillable; rejected LayoutDistiller (disables perturbation, Konsist-unsafe currentTimeMillis)
ADR-0096  grid/domain/src/main/kotlin/com/bliss/grid/domain/model/Word.kt  Word.separators: A-Z letter run + hyphen offset metadata (1..len-1, strictly increasing); compound display only, not cells/validation
ADR-0096  grid/infrastructure/src/main/kotlin/com/bliss/grid/infrastructure/persistence/CsvWordRepository.kt  Ingest folds interior hyphens into separator offsets (was: drop non-A-Z); other non-A-Z chars still drop
ADR-0096  grid/api/openapi.yaml  DefinitionCell.separators (offsets, default []); Clue unchanged
ADR-0096  frontend/src/ui/components/grid/PuzzleBoard.tsx  Hyphen overlay drawn in the inter-cell GAP along the arrow axis
ADR-0096  game/api/openapi.yaml  GameDefinitionClue.separators (optional; absent = empty)
ADR-0096  game/api/asyncapi.yaml  GameDefinitionClue.separators; mirrors game/api/openapi.yaml
ADR-0096  game/domain/src/main/kotlin/com/bliss/game/domain/GameCell.kt  A shared game keeps the separators of the grid it copies
ADR-0096  game/infrastructure/src/main/kotlin/com/bliss/game/infrastructure/persistence/PostgresLobbyRepository.kt  Separators stored with the clue; absent in older games = empty
ADR-0097  grid/infrastructure/src/main/kotlin/com/bliss/grid/infrastructure/persistence/CsvWordRepository.kt  Corpus read path is Hetzner Object Storage via fromStream(), not the classpath CSV (supersedes ADR-0013 §8); startup fetch + cached-file fallback
ADR-0097  grid/infrastructure/src/main/resources/words/words-fr.csv  Corpus + themed overlays leave the public repo/image; source of truth is the private wordsparrow-clue-data repo, runtime copy is a private Hetzner bucket
ADR-0097  terraform/**  Private Hetzner Object Storage bucket + scoped read-only/write keys (OpenTofu); key inventoried in docs/secrets.md
ADR-0097  data/curated/**  Clue training/eval data moves to the private wordsparrow-clue-data repo; not a public artefact
ADR-0097  grid/api/deploy/chart/templates/**  fetch-corpus initContainer pulls the bucket via MC_HOST_store (no writable $HOME needed); emptyDir cache only, PVC resilience deferred (§4)
ADR-0097  grid/api/deploy/chart/values*.yaml  corpus.objectStore.* config surface; fetchCorpusImage pinned to digest via the chart's guard pattern
ADR-0098  game/application/src/main/kotlin/com/bliss/game/application/usecases/LobbyUseCases.kt  Quota = 1 active game (WAITING|IN_PROGRESS) by owner_user_id (findActiveByOwnerUser, supersedes findWaitingByOwnerUser); explicit relinquish nulls owner_user_id → ownerless; ClaimLobbyOwnershipUseCase quota-gated; LeaveLobbyUseCase must NOT touch owner_user_id (disconnect keeps ownership)
ADR-0098  game/application/src/main/kotlin/com/bliss/game/application/usecases/LobbyGarbageCollector.kt  GC gains ownerless (owner_user_id IS NULL) non-terminal idle>7d sweep via IdleLobbies.OWNERLESS (amends ADR-0055 matrix)
ADR-0098  game/domain/src/main/kotlin/com/bliss/game/domain/Lobby.kt  Ownership-lease transitions: isOwnerless()/relinquishOwner()/claimOwner(); owner_user_id null = ownerless
ADR-0098  game/api/src/main/kotlin/com/bliss/game/api/routes/LobbiesRoute.kt  Create counts active OWNED games; POST /v1/lobbies/{id}/ownership claim route (quota-gated, present-only)
ADR-0098  game/api/src/main/kotlin/com/bliss/game/api/routes/SessionsRoute.kt  A guest leaves a game from a list: guest seat only, always 204, an ownerless lobby forgets its last host (amendment 2026-12-30)
ADR-0098  game/api/src/main/kotlin/com/bliss/game/api/routes/LobbyWebSocketRoute.kt  Explicit leaveLobby frame relinquishes ownership; disconnect grace path drops presence only, keeps owner_user_id
ADR-0098  game/infrastructure/src/main/kotlin/com/bliss/game/infrastructure/persistence/PostgresLobbyRepository.kt  findActiveByOwnerUser + findIdle(OWNERLESS); eraseSession rule 2 vacates (owner_user_id NULL + owner_session_id sentinel) instead of transferring; a deleted account releases the lobbies it owns, deleted if nobody else has a seat and never the last host again (amendment 2026-12-30)
ADR-0098  game/api/openapi.yaml  POST /v1/lobbies/{lobbyId}/ownership (claim): 200 lobby / 401 / 403 not-present-or-owned / 409 quota
ADR-0098  game/api/openapi.yaml  ownerless boolean on Lobby + LobbySummary (wire ownerless-ness, not inferred from ownershipChanged events); DELETE /v1/lobbies/{lobbyId}/ownership (relinquish): 200 ownerless-lobby / 401 / 403 not-owner / 404
ADR-0098  game/api/openapi.yaml  DELETE /v1/lobbies/{lobbyId}/membership (leaveLobby): drop caller's seat, relinquish-if-owner, destroy-if-ownerless-and-empty ⇒ delete-if-alone / leave-if-others from a list; 204 / 401 / 403 not-a-member / 404 (amendment 2026-07-08)
ADR-0098  game/api/openapi.yaml  DELETE /v1/sessions/{sessionId}/lobbies/{lobbyId} (leaveLobbyAsGuest): the same for a guest seat, X-Session-Secret (ADR-0130); idempotent 204 / 400 / 403 (amendment 2026-12-30)
ADR-0098  frontend/src/ui/home/HomeScreen.tsx  « Crée une partie » in TogetherSheet → useCreateOrResume: IN_PROGRESS create-response ⇒ owned-game modal (rejoin / always-offered new / subtle subscribe hint), else navigate
ADR-0098  frontend/src/ui/routes/lobby.$lobbyId.tsx  handleClaim: guest (anon) tapping Reprendre → host sign-in flow first (ownership needs an account, ADR-0083); playing host-less game stays guest-open; start-new no longer occupant-gated — always offered (relinquish→host-less/claimable, not stranded) (2026-07-08 amendment)
# ADR-0098: Multiplayer lobby ownership as a claimable lease — 1 active game by owner_user_id (sticky across disconnect); explicit relinquish→ownerless→claim; RGPD rule 2 vacates not transfers; 7d ownerless GC; amends ADR-0055 & ADR-0083
ADR-0099  grid/api/openapi.yaml  New POST /v1/puzzles/{puzzleId}/verify: per-cell `correct` booleans for filled cells only (never the canonical letter), 429 on cooldown with no `cells` array
ADR-0099  grid/api/src/main/kotlin/com/bliss/grid/api/routes/PuzzleRoute.kt  /verify route, auth-gated like /hints; 429 within the 30-min cooldown, no positional data leaked on cooldown response
ADR-0099  grid/application/src/main/kotlin/com/bliss/grid/application/puzzle/**  VerifyCooldownCalculator: 30-min (1800s) per-(user_id, puzzle_id) server-authoritative cooldown, the named rate-limit mitigation against answer-key brute force; VerifyGridUseCase resolves canonical letters server-side, never returns them — only per-cell correctness
# ADR-0099: relates to / amends ADR-0076 AND ADR-0084 §2 — /verify is a second, narrower carve-out from the answers-off-the-wire posture alongside the §7 hint exception, and it reopens for solo the client-facing per-cell surface ADR-0084 §2 forbade (safe now because bounded by a 30-min per-puzzle cooldown, ~13h per uniform-letter alphabet sweep, a rate limit §2's uncapped internal validate-word never had). ADR-0076 §9's binary /validate, §§7-8's hint mechanic, and ADR-0084's internal validate-word are all unchanged; strictly less generous than the whole-word hint it replaces on solo.
ADR-0100  scripts/clue_generation/**               Unified corpus row schema (adds pos); normalize-then-merge assembler replaces the six in-place mutators; reconcile_lemmas is POS-aware derive/validate
ADR-0100  scripts/eval/**                          POS-aware runtime lemma guard: (surface,pos)->lemma must be deterministic, zero violations
ADR-0100  grid/infrastructure/**/CsvWordRepository.kt  Loader accepts the new optional pos column (same tolerance pattern as lemma); runtime doesn't use pos yet
ADR-0100  **/words/words-fr.csv                    Runtime corpus gains a pos column; lemma is never defaulted to the surface again
# ADR-0100: unified (surface,pos)->lemma authoring contract fixes the lia/lie/es/vue lemma-collision bugs that let WordAcceptor's same-lemma dedup miss inflections; extends ADR-0097 (private corpus) and ADR-0058 (per-source licensing unchanged)
ADR-0101  */api/deploy/db-chart/**                 CNPG HA/DR hardening tracker: set resource requests/limits (R2), billing instances:3 (R4); backups recurrence handled by ADR-0010 ScheduledBackups
ADR-0101  grid/api/deploy/chart/templates/postgres-cluster.yaml  Same R1-R5 remediation applies to grid's Cluster spec — grid uses a standalone chart, not the db-chart subchart layout, so the db-chart glob above doesn't route here
ADR-0101  */api/deploy/chart/templates/pdb.yaml   R5 PodDisruptionBudgets (minAvailable 1, gated on replicaCount>1); game exempt — single-replica by design (ADR-0018 §3, ADR-0134)
ADR-0101  terraform/**                             Add worker node capacity (R1, worker_count 1→3) before tainting control-plane (R3); node count is the keystone for real CNPG failure-domain spread
# ADR-0101: cluster HA/DR audit + remediation tracker — 3-instance clusters that don't span nodes, empty resource specs (BestEffort), schedulable control-plane, single-instance billing; remediation ordered on node capacity (R1). Complements ADR-0009/0010/0011 (deploy/provisioning) and the 2026-07-11 backup fix.
ADR-0102  frontend/src/application/game/playerScores.ts   Co-op score = count of lockedPositions per lockedBy (ADR-0086 attribution); frontend-only derivation
ADR-0102  frontend/src/ui/v2/multiplayer/PlayerStrip.tsx   Live roster chip carries the player's validated-letter count (join-order, no re-sort)
ADR-0102  frontend/src/ui/v2/multiplayer/ResultatsScreen.tsx  Résultats ranks players by validated-letter score descending
# ADR-0102: co-op validated-letter score — per-player validated-letter count on roster chips (live) and a score-ranked Résultats leaderboard; frontend-only derivation from lockedPositions[].lockedBy (ADR-0086).
ADR-0103  survey/**/*Signalement*                   Player clue-report: optional-auth capture, maintainer queue; the harm email links to /signalements and leaves the note out (2026-12-30)
ADR-0103  survey/api/openapi.yaml                   POST /v1/signalements + ReportReason enum
ADR-0103  frontend/src/**/signalement*              Report sheet + /signalements triage (contribuer-gated)
ADR-0103  survey/**/usecases/ForgetHandledSignalementsUseCase.kt  Amendment 2026-12-30: a decision erases the note; the report goes one year after triaged_at; a pending one is never touched; counts only in the logs
ADR-0103  survey/api/deploy/chart/templates/cronjob-retire.yaml  Amendment 2026-12-30: the hourly CronJob also runs --forget-handled-reports, in a container of its own
ADR-0103  survey/**/db/migration/*player_reports*   player_reports table + dedup index; wordText optional, dedup keyed on (reporter, clue, puzzle) since V13
ADR-0103  frontend/src/ui/moderation/*                    /signalements: one card per clue and word; a decision is sent for each group of the server behind it, and can be sent again
ADR-0104  .github/workflows/tofu-k8s.yml            Gated CI apply for terraform/k8s: workflow_dispatch plan/apply, apply behind prod-infra environment approval; secrets env-injected, non-secret vars from repo Variables
ADR-0104  terraform/k8s/**                          Provisioned either manually (ADR-0011) or via the gated tofu-k8s workflow; state/HCLOUD_TOKEN never leave Actions on the CI path
ADR-0114  frontend/src/application/progress/**       Solo progress is keyed by puzzleId alone (no grid fingerprint): pullAndMergeOne(puzzleId) pulls, semantically merges (ADR-0075), pushes back — no content-based discard. Supersedes ADR-0105
ADR-0114  frontend/src/infrastructure/session/localStorageSolo.ts  SoloStore bucket keyed by puzzleId; no fingerprint field or reconcile. Regen orphans progress via new puzzleId (ADR-0081); an in-place clue correction (ADR-0108) preserves it via the unchanged puzzleId
ADR-0114  frontend/src/ui/routes/play.tsx            /play loader calls pullAndMergeOne(puzzle.id) with no fingerprint; calendar (progressOf(summary.id)) and loader both key on puzzleId, so done-state and the opened grid cannot disagree
ADR-0126  frontend/src/application/progress/**       Local-first: the device answers first, the sync only adds. Merge per cell (latest time wins, locked beats unlocked, erasures and restarts carry a time); must stay commutative, associative, idempotent
ADR-0126  frontend/src/infrastructure/session/localStorageSolo.ts  One stored value per grid; saving a letter never rewrites the history; finished grids are never dropped to make room
ADR-0126  frontend/src/ui/routes/play.tsx            The loader waits for the puzzle only, never for the progress sync; account changes land in the open grid in place
ADR-0126  frontend/src/ui/play/openedDaily.ts       `/play` left open past midnight UTC: the grid stays, a page loaded again finds it if begun and not finished, and signing in returns to its date
ADR-0126  identity/api/openapi.yaml                  Progress list takes cursor/limit and returns nextCursor/hasMore; no parameters = full set for old clients; 409 on PUT carries the stored entry
ADR-0126  identity/infrastructure/**                 Progress caps: 32 MiB and 10,000 grids per account, size checked on every write; payload stays opaque
ADR-0127  grid/infrastructure/src/main/kotlin/com/bliss/grid/infrastructure/persistence/CsvWordRepository.kt  Lemmas listed in the private words/rare-lemmas.txt tag all their forms with the `rare` theme; accents compared as written
ADR-0127  grid/domain/src/main/kotlin/com/bliss/grid/domain/generation/GridConstraints.kt  At most one rare word per grid (DEFAULT_THEME_LIMITS)
ADR-0127  grid/domain/src/main/kotlin/com/bliss/grid/domain/generation/WordAcceptor.kt  A rare word counts against the cap whichever clue is shown, on top of any theme of that clue (2026-12-31 amendment)
ADR-0128  grid/api/src/main/kotlin/com/bliss/grid/api/routes/PuzzleRoute.kt  Custom solo grids: creation needs `grilles:generate`; check-word only for the owner of a custom grid created with confirmation, else 404; an unknown id generates only for a service-token caller
ADR-0128  grid/api/src/main/kotlin/com/bliss/grid/api/routes/CustomPuzzleRoute.kt  Solution read only by the owner of a custom grid, subscription ended or not (2026-12-30 amendment); one 404 for every other id, `private, no-store`
ADR-0128  frontend/src/ui/play/**                  Custom grid: check and reveals come from the solution, asked for once the player presses, with no wait
ADR-0128  game/infrastructure/src/main/kotlin/com/bliss/game/infrastructure/HttpPuzzleProvider.kt  Sends the service token when asking grid for a puzzle
ADR-0129  frontend/panda.config.ts                       Colour families, day/night roles; screens use roles, never raw colours (amends ADR-0072, ADR-0088)
ADR-0129  frontend/panda.config.ts                       Motion: duration and easing tokens (`geste`, `passage`, `eclosion`, `fete`); reduced motion is `_motionReduce` (device, unless the player chose), set in the tokens, and in a style only to stop a loop or change what moves
ADR-0129  frontend/src/infrastructure/session/localStorageReducedMotion.ts  Less motion: the choice of the player (`data-motion`, set pre-paint), otherwise what the device asks for; styles use `_motionReduce`, code `reducedMotion()`, never the media query itself
ADR-0129  frontend/src/infrastructure/session/localStorageDisplay.ts  How the site is drawn, by choice (§17): « Contraste renforcé » and « Grands caractères », kept on the device, set pre-paint on `<html>`; styles use `_strongContrast` and `_largeText`, code `useDisplay` and `useLargeText`
ADR-0129  frontend/src/ui/player/DisplayRow.tsx           The same rows in the settings and in the menu of a grid (§17); one is added only once it works on every kind of grid
ADR-0129  frontend/panda.config.ts                       Stronger contrast (§17): `_strongContrast` in the tokens, and in a style only for a line or a ring
ADR-0129  frontend/src/ui/components/grid/playLayout.ts   Large letters (§17): `largeCell` picks the size of the cells for the window; the grid is then played from close on every device
ADR-0129  frontend/src/ui/play/PlayLayout.tsx             Large letters (§17): the sizes of the keys are set here, in variables that `KeyboardKey` reads, so that the home keeps its own; `_lyingTablet` puts the clue beside the grid
ADR-0129  frontend/src/ui/player/KeysTiles.tsx            Place of the keys on a tablet (§17): `data-keys` is set pre-paint, `_thumbKeys` in styles and `useThumbKeys` in code follow the same media query; change them together
ADR-0129  frontend/src/ui/page/Sheet.tsx                 The one sheet: pulled down by its head, a window on a computer; no new screen draws its own
ADR-0129  frontend/src/ui/lib/pageMoves.ts                A page comes in only when gone on to; the one gone back to stands still, at the height it was left
ADR-0129  frontend/index.html                            Pre-paint sets data-theme (roles) and data-ambiance (sky and what sits on it, background) from wordsparrow.theme (falls back to the former bliss.theme) and the device hour
ADR-0129  frontend/src/infrastructure/session/localStorageTheme.ts  Setting = « Selon l'heure » (default) or a fixed ambience; sombre reads as Nuit, clair as Après-midi
ADR-0129  frontend/src/ui/i18n/messages.fr.ts             Words: the site says « tu », the label of a button says « je »; the mode cards of the home each start with an order: « Joue à plusieurs », « Joue à l’infini », « Compose ta grille »
ADR-0129  frontend/src/ui/home/**                        Home is the hub, no navigation bar; branch, flowers and bird are decoration only; legal links stay visible
ADR-0129  frontend/src/ui/home/HomeSections.tsx           Columns on a computer (§6, §18): the week is half of the width in every case, no empty block, order in the page = order on the screen
ADR-0129  frontend/src/ui/resume/**                      « Reprends » (§18): grids and games in one list, order held while the page is open, every face up to eight, the number said once both sources have answered; what a card says is written once, in `gridWords.ts` and `gamesModel.ts`
ADR-0129  frontend/src/application/session/HomeMemory.ts   The games of the last visit (§18): kept for their owner only, without name, title nor join code
ADR-0129  frontend/src/ui/home/useListedGames.ts          The games of the last visit show at once (§18), to their owner only; once drawn, nothing takes nor leaves a place
ADR-0129  frontend/src/ui/home/TogetherSheet.tsx          Where « Rejoins un ami » is not a card, the card to play together asks create or join before anything is created (Words)
ADR-0129  frontend/src/ui/home/ModeCards.tsx              One width (`JOIN_SHOWN`) shows « Rejoins un ami » as a card and turns « Joue à plusieurs », which asks, into « Crée une partie », which creates (Words)
ADR-0129  frontend/src/ui/home/TogetherPage.tsx           The same for someone signed out, on a page: creating needs a free account, joining needs none (Words)
ADR-0129  frontend/src/ui/home/HomeBackdrop.tsx           The sky is the background of the whole home page, down to the ground: no edge, slower than the content, moved by CSS only
ADR-0129  frontend/src/ui/page/PageSky.tsx                 The sky behind every other page (§15): beside the column on a computer, beside the title on a phone, one bough that nothing on the page moves or hides
ADR-0129  frontend/src/ui/page/Bough.tsx                   The branch in flower, one per page, in the bottom left corner of the window (§15): its size follows the window alone; softer colours below 1,400 px, where words may lie on it
ADR-0129  frontend/src/ui/home/homeStyles.ts             The moving sky stays cheap without a graphics card: opaque, by whole pixels, the page on its own layer (`wholeSky`, `homeTimeline`)
ADR-0129  frontend/src/ui/home/homeMoments.ts            The home's flourish, once a day (decided in index.html), and today's flower opening; never on the way back, never in the way of a press
ADR-0129  frontend/src/ui/home/useWink.ts                The sun and the moon answer a touch once: a surprise, never a control nor a hint; the press stays with the page, nothing with reduced motion
ADR-0129  frontend/src/ui/paper-look/useAnswer.ts         The house and the stream answer a touch the same way, away from any control; nothing is drawn before nor left after, and with reduced motion a still picture shows for a moment; the family may `rebond`
ADR-0129  frontend/src/ui/home/homeStyles.ts             What can be pressed takes `focusable` (veil on hover, focus ring around the veil); nothing moves under the pointer, and what has its own ground takes `sinks` when pressed
ADR-0129  frontend/src/ui/player/PlayerScreen.tsx           The page « Toi » (§16): who, settings, account, help, legal links, in one order for every width; nothing pushes the settings down once drawn
ADR-0129  frontend/src/ui/lib/changeSky.ts               Picking an ambience goes through `changeSky`: one body sets, the other rises, and a press meanwhile still counts
ADR-0129  frontend/src/design-system/touchRoom.ts        Room for a finger around a control (§8): half the way to its neighbour; the container sets a gap under 8 px
ADR-0129  frontend/src/design-system/notReady.ts         What cannot be pressed yet: a main button turns pale rose, a quiet one stays quiet, never an opacity over words; during a request, `aria-busy` and no change of look
ADR-0129  frontend/src/ui/lib/useWaited.ts               What was waited for fades in (`appears`, `partsAppear`); what was there at once does not move
ADR-0129  frontend/src/ui/page/pageStyles.ts             Rounded shapes go past the words above them, never set back: `pastWords`, `rowPastWords`, and `cardPastWords` in homeStyles.ts
ADR-0129  frontend/src/design-system/components/DefCell/clueLayout.ts  Clue font (§11): size and lines come from the character widths written by scripts/fonts/clue_font.py, never from measuring the page
ADR-0129  scripts/fonts/clue_font.py                   Clue fonts (§11): Fredoka with the open « a » of Google Sans Flex, in the cells and beside the grid; renamed, both notices in the files and in `fonts/OFL.txt`
ADR-0129  frontend/src/ui/page/**                        Controls float over a page that dissolves under them; no band and no tint behind them
ADR-0129  frontend/src/ui/v2/**                          Design system « une journée dans le cerisier »: roles, shapes, motion, 44 px targets
ADR-0129  frontend/src/ui/lib/playerColor.ts             Eight fixed player colours, one per seat; pink reserved for the current word (amends ADR-0086)
ADR-0129  frontend/src/domain/game/types.ts             `seatOf`: a player's seat gives their colour on every screen, letters of a shared grid included
ADR-0129  frontend/src/ui/components/grid/**             The grid (§10): close view to play, whole view as a map on a phone, clues drawn at every size; spacing, arrows, current clue
ADR-0129  frontend/src/ui/components/grid/playLayout.ts   Cells and gaps (§10) are whole pixels of the screen: take them from `useBoardGeometry`, never a fixed size; a scale at rest goes through `crisp` in camera.ts
ADR-0129  frontend/src/ui/components/grid/useGridNavigation.ts  The cursor never leaves a word by itself, found or not (§13, amends §12); inside it, a typed letter always moves it on; a locked cell always shows the letter the server knows
ADR-0129  frontend/src/ui/lib/motion.ts                  Motion of the game (§12): `transform` and `opacity` only, on the tokens, nothing with reduced motion; never delays a letter
ADR-0129  frontend/src/ui/v2/multiplayer/**               What another player does (§12) shows quietly: it fades in, never rises nor vibrates, and waits while the player writes
ADR-0129  frontend/src/ui/v2/multiplayer/CoopPresenceLayer.tsx  Another player: a ring, their initial and a small point towards their next letter; never their whole word tinted
ADR-0129  frontend/src/ui/play/useFinale.ts              A finished grid (§12): the title at once, then one `fete`, once, skipped by any press or key; never for a grid opened again
ADR-0129  frontend/src/ui/components/grid/AssistCooldown.tsx  « Vérifier » at rest (§12): a flower grows with the time left, which is also written
ADR-0129  frontend/src/ui/play/GameMenu.tsx               « Comment on joue » is first in the menu of a grid (§12) and leads to the help page, as on the home and on a received grid
ADR-0129  frontend/src/ui/play/AssistButton.tsx           « Vérifier » at rest (§12): the time left is text only; the tips live on the help page, never on a second mark in the header
ADR-0129  frontend/src/infrastructure/session/localStorageVibration.ts  The player chooses what vibrates (§12): nothing, what they achieve, or each key as well
ADR-0129  frontend/src/ui/components/grid/useGridNavigation.ts  Arrow keys (§10): stop on a definition with a word left, unless the only one leaves straight ahead; pass over what is found, never a dead end
ADR-0129  frontend/src/ui/components/grid/leaveGrid.ts  Leaving the grid with a keyboard (§10): one Tab stop, last on the page; Escape goes to « Retour », Escape again comes back to the letter
ADR-0129  frontend/src/ui/components/grid/useGridVerification.ts  A letter « Vérifier » found wrong (§12): leaning, with a cross, until it is written again; never told by its colour alone
ADR-0129  frontend/src/design-system/components/Cell/**     A confirmed cell carries a leaf (§12) only with the stronger contrast or the colours of the device; every cell at rest has the same line (ADR-0138 §9). Each letter of the current word has a 2 px outline, 4 px on a found letter where the cursor is (§10)
ADR-0129  frontend/src/design-system/components/Cell/cellLook.ts  Edge of a letter cell (§10), at its foot and on its right, written once: `cellFace`, `cellEdge`, `cellRing` for the current word, and `onCellFace` to centre the letter inside it
ADR-0129  frontend/src/design-system/components/DefCell/**  Clue text (§10): four sizes, when a word may be broken; the arrow leaves the clue cell for the answer's first cell
ADR-0129  frontend/src/design-system/components/DefCell/**  The clue of a word its author chose (§10) is violet, found or not, pink while answered; the clue panel says whose word it is
ADR-0129  frontend/src/ui/play/**                        Phone panel (§10): view button in the keyboard, « Vérifier » or the players in the header
ADR-0129  frontend/src/ui/play/Keyboard.tsx                 No keys on the screen of a computer (`pointer: fine`), at any width (§10); the view button then stands beside the clue
ADR-0129  frontend/src/ui/play/PlayLayout.tsx               On a phone on its side the clue and the keys stand beside the grid (§10): the `_lying` condition of panda.config.ts, never a query of its own
ADR-0129  frontend/src/ui/play/PanZoom.tsx                  On a computer the grid keeps three cells of height and the page scrolls to the cell in hand (§10); never under a finger
ADR-0129  frontend/src/ui/play/camera.ts                    A hand slides any cell to the middle (§10): `reach` for a hand, `bound` for every move of the site, which never adds empty space
ADR-0129  frontend/src/ui/play/clueOnShow.ts                A grid opens with the next cell of the clue on show in hand (§10), alone or together: taken once, never on a finished grid
ADR-0129  frontend/src/ui/play/clueOnShow.ts                « Suivante » in the action colour (§13): only while the player's own word is full and another has an empty cell; Tab and « Précédente » keep their order
ADR-0129  frontend/src/design-system/components/Lockup/**   One bird for the logo and the mascot (§14); one bird per view: the name alone where the bird is in the scenery
ADR-0129  frontend/og/icons/**                              The bird of `SparrowShapes` (§14) for the app icons; then run `pnpm og:images` and raise the number in the file names
ADR-0129  frontend/public/favicon-*.svg                       The bird of the app icon redrawn on a grid of 16 (§14): round eye, folded corner; a new drawing takes a new number
ADR-0130  game/application/src/main/kotlin/com/bliss/game/application/usecases/SessionSecrets.kt   First secret of a guest session is remembered as SHA-256, then required (amends ADR-0018 §6, §7)
ADR-0130  game/api/src/main/kotlin/com/bliss/game/api/routes/SessionsRoute.kt   Listing and erasing a guest session, and leaving one of its games, check X-Session-Secret
ADR-0130  game/domain/src/main/kotlin/com/bliss/game/domain/Identifiers.kt   The reserved session id is refused wherever a caller names a session, and owns no lobby
ADR-0130  game/api/src/main/kotlin/com/bliss/game/api/routes/LobbiesRoute.kt   Creating a lobby refuses the reserved session id
ADR-0130  game/api/src/main/kotlin/com/bliss/game/api/routes/LobbyRebindRoute.kt   Rebinding a guest session to an account checks X-Session-Secret
ADR-0130  game/api/src/main/kotlin/com/bliss/game/api/routes/LobbyWebSocketRoute.kt   joinLobby checks and remembers sessionSecret; never broadcast
ADR-0130  game/application/src/main/kotlin/com/bliss/game/application/usecases/LobbyGarbageCollector.kt   Sweeps the hashes of sessions without a seat, 30 days after they were first seen
ADR-0130  game/infrastructure/**/persistence/PostgresSessionSecretRepository.kt   session_secrets: hash only; forgotten 30 days after first seen once the session holds no seat
ADR-0130  frontend/src/infrastructure/session/localStorageSession.ts   Secret kept and cleared together with the session id; sent to game-api only
ADR-0131  frontend/src/**/analytics/**             Route templates, never an address; the opposition switch and Do Not Track stop everything; places in a second Matomo site without a visitor; a reload never counts a place again
ADR-0131  frontend/src/ui/texts/ConfidentialiteScreen.tsx  Holds the switch; says what is measured before it ships
ADR-0131  docs/analytics/event-taxonomy.md         Audience events leave from the browser only; place names are never listed in the repository
ADR-0132  grid/api/openapi.yaml                      Player-made grids: POST/GET/DELETE /v1/puzzles/authored, PUT /v1/puzzles/authored/{id}/name (session only, 40 code points, empty = none), POST /v1/puzzles/{id}/report; creation needs `grilles:generate`, playing needs only the link; 410 once removed; the maintainer lists reported grids only, but reads or removes any by id; a removal can be undone for 30 days by the maintainer alone, then the text is erased; the grid names the author's clues by id, worked out at read time from letters and clue, never the words
ADR-0132  grid/domain/**/generation/**             A grid built around 3-12 imposed words: smallest of 10x10, 12x12, 15x12 holding every word, else a failure naming those left out; two searches at once per server for players' accounts, ADR-0128 grids included, multiplayer ones not counted, else 503 `generation-busy`
ADR-0132  grid/infrastructure/**/persistence/**    Player-made grids live in `authored_puzzles`, never in `puzzles`: corpus maintenance (blocklist, corrections, previews, clue listing) cannot meet them; their text never reaches the corpus or a log; one open report line per grid and reason; the name of a grid goes with its text, and the database refuses one on an erased row; the text of a removed grid moves to a table of its own, so no player route can read it
ADR-0132  grid/api/deploy/chart/**                   Nightly job: the text of a grid removed more than 30 days ago is deleted; it logs a count only
ADR-0132  grid/infrastructure/**/events/UserEventSubscribers.kt  Amendment 2026-12-29: account erasure runs twice, on the event and again once it is two minutes old; five deliveries at most, retries backing off
ADR-0132  grid/application/**/puzzle/EraseUserDataUseCase.kt  Hints are erased first: that waits for the player's lock, so a creation already storing its grid is erased too
ADR-0132  grid/application/**/puzzle/GenerationSlots.kt  One generation at a time per account on each server, not across replicas; 20 stored player-made grids per day, counted in the database, holds across them
ADR-0132  frontend/src/ui/moderation/Grid*            The maintainer's cards and sheet for the grids of players: read, remove, put back for 30 days, erase; a removed grid shows until when it is kept
ADR-0132  frontend/src/**                          The author's screen keeps its draft in the browser; the grid's page names its author, offers the report, and is not indexed
ADR-0133  game/api/asyncapi.yaml                  Races: one private grid per player; a new server frame says whether it is private in a race (§2)
ADR-0133  game/api/openapi.yaml                   Races: the REST snapshot has no letters (§2); `stillToFinish` keeps a won race among the games to finish (§6)
ADR-0133  game/domain/**                          Races: `Lobby` never holds the letters of a race; ranks one by one under the lock, no ties (§2, §4)
ADR-0133  game/application/**/usecases/LobbyUseCases.kt  Races: every start needs two present players; no row and no race without proof of identity (§5, §7)
ADR-0133  game/application/**/usecases/LobbyGarbageCollector.kt  Races: a letter accepted in a race is activity of the lobby (§6)
ADR-0133  game/api/**/LobbyRooms.kt             Races: while the host is away, the return of a second player begins the countdown and a failed start is tried again (§5)
ADR-0133  game/api/**/routes/LobbyWebSocketRoute.kt  Races: letters, locks and end go to their player only; the 10 s to the next race begin once nobody present is still playing (§5)
ADR-0133  game/infrastructure/**/persistence/**   `race_grids` follows sign-in, sign-out and renaming; a finisher who leaves keeps their row until the next race; deletion and erasure remove it (§5, §7)
ADR-0133  frontend/src/ui/v2/multiplayer/**       Races: the choice of mode shows only when the server sends `mode`; the host sees who is still playing before starting again
ADR-0133  frontend/src/ui/v2/multiplayer/RaceResults.tsx  Races: only a player who finished can see their grid again (2027-01-01 amendment)
ADR-0133  game/domain/**/Race.kt                  Races: giving up is final; a race without a winner stays IN_PROGRESS, COMPLETED still means won (2026-12-29 amendment)
ADR-0133  game/application/**/usecases/**         Races: the host ends a race at any time, naming its puzzle before the win (2026-12-29 amendment)
ADR-0106  terraform/k8s/providers/hetzner/server.tf              `fip_holder = count.index == 0` gates the DNAT + `bliss.io/fip-holder` label to worker[0]. (The "non-holders must alias NO FIP" rule is amended by ADR-0112: each non-holder now aliases its OWN assigned egress FIP — safe because the black hole only happened when the SHARED ingress FIP was aliased on a non-assigned node. DNAT/label stay holder-only.)
ADR-0106  terraform/k8s/providers/hetzner/cloud-init/worker.yaml.tftpl  `bliss.io/fip-holder=true` node-label set only when `fip_holder` is true
ADR-0106  terraform/k8s/providers/hetzner/floating-ip.tf          FIP assignment is worker[0] specifically, not "the worker node" — worker_count can be >1 (ADR-0101 R1)
ADR-0106  infra/platform/values-prod.yaml                        ingress-nginx.controller.nodeSelector must be `bliss.io/fip-holder: "true"`, not `bliss.io/role: worker` — pins the controller pod to the node that actually has the FIP aliased
ADR-0107  scripts/eval/inflect_clue.py             Inflater is the agreement engine (PyRealB rejected on the differential — see ADR revision). Relative-`qui` frame: `Qui + verbe` agrees the relative verb with the answer (number, 3rd person). Numerals are in the direct-object set so the pp-only-skip guard catches `Relier deux conduits`
ADR-0107  scripts/eval/test_inflect_clue.py         Head-selection regression tests: relative-`qui` agreement + ppas numeral-object skip. Verify any inflater change against a full-corpus differential (changes must stay in the intended class)
ADR-0108  grid/**/correction/**                     Clue-corrections: identity is old_clue_text (text-join, no FK); kinds replace/forbid_clue (blocklist_word deferred); forbidding a word's only clue is rejected
ADR-0108  grid/api/src/main/resources/db/migration/*clue_corrections*  clue_corrections table: audited rows (created_by) + backfill-progress columns; expand-and-contract, no puzzles FK
ADR-0108  grid/**/CorrectionAwareWordRepository*     Generation overlay: applies active corrections to each Word at gen time so future grids are clean without a corpus rebuild; export reconciles into data/curated/clue_overrides_fr.csv
# ADR-0108: amendment 2026-12-26 (corrections outlive the corpus) — active = every non-reverted correction, exported/seeded included; every production generation path (API, dailies, regeneration) goes through CorrectionAwareWordRepository; ClueCorrections is an ordered history; WordRepository.revision() makes GridGenerator rebuild its index
ADR-0108  grid/domain/**/correction/ClueCorrections.kt  Ordered correction history: only corrections newer than the last applied follow on, so chains resolve and reversals never loop
ADR-0108  grid/worker/src/main/kotlin/com/bliss/grid/worker/Main.kt  --process-corrections backfill (durable/resumable, CronJob-driven) + --export-corrections; queue is "rows still matching old_clue_text"
ADR-0108  grid/api/**/routes/CorrectionRoute*        POST /v1/corrections (202) + GET /v1/corrections/{id}; gated by requireCapability("admin:signalements"); patches preserve puzzleId (progress kept)
ADR-0108  identity/domain/src/main/kotlin/com/bliss/identity/domain/user/Capability.kt  admin:signalements is maintainer-only; do not grant to PLAYER/tier (distinct from contribuer, ADR-0079)
# ADR-0108: amendment 2026-07-24 (bulk correction seeding) — grid-worker --seed-corrections bulk-inserts clue_corrections replace rows (created_by=seed-job, exported_at pre-stamped so ExportCorrectionsUseCase's `exported_at IS NULL` skips the override flush), then the existing --process-corrections sweep backfills grids in place; reusable GA bulk clue-fix without regeneration/progress-orphaning. First user: ppas definition replacement. New binding paths (grid-worker --seed-corrections + a seed Job in the grid chart) land with the worker-command impl PR.
ADR-0108  grid/api/openapi.yaml                     Amendment 2026-07-13: GET /v1/words/{word}/clues (admin:signalements, deny-by-default) → WordCluesResult, every clue the corpus carries for the word (Word.clues), cooldown-unfiltered; powers the Corriger alternate-definition picker
ADR-0108  grid/api/**/routes/CorrectionRoute*       listWordClues route: reads the word's Word.clues by folded surface, admin:signalements-gated; 404 word-not-found
ADR-0108  grid/**/correction/*                       Amendment 2027-01-02: a replace holds for one word; without wordText, puzzleId lets the server find the word, which is stored and never returned or logged; 404 clue-not-on-puzzle, 409 clue-on-several-words / clue-already-corrected
ADR-0108  grid/api/**/routes/CorrectionRoute*       GET /v1/corrections/preview: read-only dry-run counts (affectedDailies/affectedSolo) for a clue correction before it's applied; admin:signalements-gated
ADR-0108  frontend/src/ui/moderation/*                    The sheet that corrects, deletes or blocks; without the word, the grid that shows the clue stands for it (puzzleId) and nothing on screen or on the wire names the word; with neither, no correction
ADR-0108  frontend/src/ui/moderation/CorrectClue.tsx  Amendment 2027-01-02: correcting from a grid of the day or a free grid; only what is read changes, never the played `puzzle`; no word before it is found; neither shared games nor grids a player made
ADR-0109  infra/platform/templates/fip-egress-snat-daemonset.yaml  Self-healing DaemonSet asserting a POSTROUTING SNAT to the FIP for pod egress (extends ADR-0035's declarative-config preference where no declarative surface exists). Was holder-pinned + single hardcoded FIP; ADR-0112 made it per-node self-discovering (runs everywhere, SNATs to each node's own aliased FIP)
ADR-0109  infra/platform/values.yaml                                fipEgressSnat.* defaults (disabled, image tag/digest); floatingIp removed by ADR-0112 (discovered per-node)
ADR-0109  infra/platform/values-prod.yaml                           fipEgressSnat.enabled for prod; floatingIp removed by ADR-0112
ADR-0110  grid/**/correction/**                     blocklist_word: applyTo drops the word unconditionally (overlay already omits null-yielding words); record path skips the last-clue guard; identity is word_text (old_clue_text null)
ADR-0110  grid/api/src/main/resources/db/migration/*blocklist_word*  Expand-contract: kind CHECK += 'blocklist_word'; old_clue_text relaxed to nullable
ADR-0110  grid/**/persistence/*GridBackfill*        Blocklist backfill is a NEW strategy (patch-only can't remove a word): match stored grids on payload wordText; dailies → EnsureUpcomingDailiesUseCase.execute(date,force=true); solo → DELETE row (regen on next GET). Progress orphaned by the new puzzleId (ADR-0081/0114)
ADR-0110  grid/api/**/routes/CorrectionRoute*       POST /v1/corrections/blocklist-word (202, audited) + GET /v1/corrections/blocklist-preview (dry-run counts); admin:signalements. Destructive → impact preview + typed-word confirm client-side
ADR-0111  grid/api/openapi.yaml                     New internal `POST /v1/puzzles/{id}/resolve-word` {clueText} → {word}; serviceToken-gated + off public ingress; returns PLAINTEXT (stricter than ADR-0084's binary), ADR-0076 §9 preserved (word never to the player)
ADR-0111  grid/api/**/routes/PuzzleRoute.kt         resolve-word route: puzzleId+clueText → the one placement's wordText from the stored puzzle; service-token gate; 404 clue-not-on-puzzle
ADR-0111  survey/api/openapi.yaml                   SignalementRequest.wordText deprecated (server owns it); SignalementSummary gains surface + puzzleId and wordText becomes the server-resolved answer word
ADR-0111  survey/**/usecases/SubmitSignalementUseCase*  Resolve the word via grid at submit + persist on the report; accept + backfill when grid is unreachable
ADR-0111  survey/infrastructure/**/grid/GridWordResolver*  survey→grid resolve-word client (X-Service-Token), mirrors IdentityClient; surface-dispatched (puzzle now, mini-game corpus branch stubbed)
ADR-0111  survey/infrastructure/src/main/resources/db/migration/*  word_text now holds the resolved answer (repurposed from the player letters); puzzleId stays nullable
ADR-0111  frontend/src/application/signalement/reportClue.ts  The client never holds the word; report guard keys on clue+puzzle, not letters
ADR-0111  frontend/src/ui/moderation/ClueCard.tsx          Display the server-resolved word (reliable) from reportsModel's group
ADR-0112  terraform/k8s/providers/hetzner/floating-ip.tf          Per-worker egress FIPs: worker[0] reuses the ingress FIP; each worker[i>0] gets hcloud_floating_ip.worker_egress[i-1] assigned to that server (assignment is what stops the ADR-0106 §1 black hole). All must be on the Brevo allowlist
ADR-0112  terraform/k8s/providers/hetzner/server.tf              worker_floating_ips local: every worker aliases exactly one FIP (holder=ingress, others=own egress FIP). Amends ADR-0106 §2 (non-holders no longer floating_ip="")
ADR-0112  terraform/k8s/providers/hetzner/cloud-init/worker.yaml.tftpl  Split gating: netplan FIP alias on `floating_ip != ""` (all workers); :6443 DNAT + floating-ip-config.service + bliss.io/fip-holder label on `fip_holder` (worker[0] only). Non-holder FIPs are egress-only
ADR-0112  infra/platform/templates/fip-egress-snat-daemonset.yaml  Amends ADR-0109: runs on every node (no holder nodeSelector), discovers the node's FIP (global eth0 addr that isn't the default-route source), SNATs to it; nodes with no FIP idle. Un-pins mail from the holder
ADR-0113  game/domain/**/Lobby.kt                         Lobby lifecycle gains COMPLETED->IN_PROGRESS (rematch) and COMPLETED->WAITING (return to salon) edges; COMPLETED no longer terminal
ADR-0113  game/application/**/usecases/*                  RematchUseCase + ReturnToSalonUseCase (owner-only, COMPLETED-only; share StartGame puzzle-fetch/session-build); state-guarded under mutate
ADR-0113  game/api/asyncapi.yaml                          Adds owner-only rematch + returnToSalon command frames; reuses gameStarted / lobbyState broadcasts (no new server->client event)
ADR-0113  game/api/**/routes/LobbyWebSocketRoute*         Wires the two commands; scheduleRematch on the gameSolved path (backgroundScope + delay, only with somebody present, re-check state + completedAt, mirrors scheduleReconnectGrace)
ADR-0113  frontend/src/**/multiplayer/ResultatsScreen*    10s "Nouvelle partie dans N" countdown (completedAt+delay); host Rejouer maintenant / Annuler; all keep Accueil
ADR-0113  frontend/src/ui/v2/multiplayer/FinishedGrid.tsx  "Revoir la grille", right under the picture: a client-only copy of the finished game stays on screen when the next one starts, until the player joins (2027-01-01 amendment)
ADR-0115  survey/api/openapi.yaml                        `mine` self-report flag on SignalementSummary; GET /v1/signalements/historique (flat, 200-cap, contribuer-gated)
ADR-0115  survey/**/*Signalement*                         Amends ADR-0103: self-flag derived from reporter_id at read time (RGPD-safe); historique is a triaged-only, ungrouped, capped maintainer view
ADR-0116  survey/api/openapi.yaml                        POST /v1/signalements/{reportId}/undo — reopen a triaged report (revertToPending, clears triaged_at/by)
ADR-0116  survey/**/*Signalement*                         Amendment 2027-01-02: a decision settles the whole group and erases its notes; undo reopens exactly what that decision settled (shared triaged_at)
ADR-0116  grid/api/openapi.yaml                          POST /v1/corrections/reverse — compensating reverse by clue-text join (replace→replace(new→old) patches back; forbid/blocklist→deactivate overlay, no regen)
ADR-0116  grid/**/correction/ReverseCorrectionUseCase.kt  Amendment 2027-01-02: without wordText, the report's puzzleId limits the reverse to the word that has or had the clue in that grid
ADR-0116  frontend/src/ui/moderation/HandledScreen.tsx    Rouvrir cancels the correction (grid) then reopens the reports (survey); undo is compensating, not a rollback; a report only filed touches no correction
ADR-0117  grid/domain/src/main/kotlin/com/bliss/grid/domain/generation/**  Template-first generation: TemplateSynthesizer builds valid airy run-capped templates at any size (build-checked vs a structural all-length-padded Lexicon, no perturbation/geometric fallback), backoff distillation (whiten blacks keeping only fill-checked removals) finds the airiest fillable frontier, template library reused via unlimited distinct fills. Rejected fill-order-first / more+vertical anchoring / greedy word-first construction / structural-only distillation (all measured). Corpus is the binding limit — companion short-form enrichment. Amendment 2026-12-23: distillation removes side-by-side blacks first (interior pairs outweigh edge pairs). Amendment 2026-12-24: on-demand 11x11/15x12/28x20 grids fill layouts mined by `grid-worker --mine-layouts` and shipped in grid/infrastructure/src/main/resources/layouts/ (admitted only if fills succeed and share ≤25% of words), dense generator as fallback
ADR-0117  grid/domain/src/main/kotlin/com/bliss/grid/domain/generation/BackoffDistiller.kt  Removal order: corner-to-corner zigzags, then side-by-side interior blacks, then the rest; the miner refuses more than one zigzag per 200 cells (amendment 2026-12-24)
ADR-0117  grid/domain/src/main/kotlin/com/bliss/grid/domain/generation/BlackMover.kt  Offline refinement of mined layouts: moves or drops touching blacks while fills succeed, crediting words of 6+ letters; run with `grid-worker --refine-layouts` (amendment 2026-12-25)
ADR-0117  grid/infrastructure/src/main/**/layouts/**  Mined layouts for on-demand grids and dailies, and their reader; regenerate with `grid-worker --mine-layouts` then `--refine-layouts` (twice at 28x20, keeping only results that still fill), never by hand (amendments 2026-12-24, 2026-12-25)
ADR-0117  grid/domain/src/main/kotlin/com/bliss/grid/domain/generation/LongConjugation.kt  Library fills leave out conjugated verbs of 6+ letters except on the last layout attempt (amendment 2026-12-25)
ADR-0117  grid/domain/src/main/kotlin/com/bliss/grid/domain/generation/Plural.kt  Library fills hold at most one plural per 45 cells (GridConstraints.maxPlurals) except on the last layout attempt; plurals are tried last; exceptions listed there, neither rule past 400 cells (amendment 2026-12-31)
ADR-0117  grid/domain/src/main/kotlin/com/bliss/grid/domain/generation/SlotRegistry.kt  A layout is rejected when a letter cell belongs to no word (amendment 2026-12-25)
ADR-0117  grid/domain/src/main/kotlin/com/bliss/grid/domain/generation/BitmaskCsp.kt  Value ordering gives rare letters a small bonus over the LCV score (amendment 2026-12-25)
ADR-0117  grid/domain/src/main/kotlin/com/bliss/grid/domain/generation/BitmaskCsp.kt  Fill priority: nouns, then adjectives and infinitives, then plurals and the rest, then recent answers (amendments 2026-12-29, 2026-12-31)
ADR-0117  grid/application/src/main/kotlin/com/bliss/grid/application/puzzle/GeneratePuzzleUseCase.kt  Dailies fill a library layout first and distil only when none fills (amendment 2026-12-25)
ADR-0118  grid/application/src/main/kotlin/com/bliss/grid/application/puzzle/PuzzleConstraints.kt  Daily grid sizing: every distilled daily (ADR-0117) is 15x12, Sunday included (amended 2026-12-27; Sunday was 22x15). distilledDailyBaseConstraints holds the one size, over a bare base (no ADR-0095 dense knobs); replaced dailies are distilled too. Gated with GRID_DAILY_DISTILL for the nightly run.
ADR-0119  data/external/demonette/**               Démonette-2 (Démonext) raw dump: French derivational-morphology DB, CC BY-SA 4.0 (SA class, permitted per ADR-0058 matrix), gitignored — never shipped verbatim
ADR-0119  scripts/demonette/**                     Ingest: normalize Démonette-2 CSVs into a filtered internal derivation graph (semantically-motivated direct relations whose derived form is corpus-present); foundation for family-aware grid dedup, morphological clue-leak detection, and derivational clue propagation (each its own ADR)
ADR-0119  scripts/grid_family/build_derivational_family_edges.py  Folds `complexite=simple` Démonette relations to grid-cell A-Z lemma pairs (roadmap item 1, shipped); output is NOT committed here (ADR-0058 redistribute-forbidden) — regenerate into the private corpus-dir bucket (`morphology/derivational_family_edges.csv`, ADR-0097) on a Démonette ingest bump
ADR-0119  grid/api/src/test/kotlin/com/bliss/grid/api/FamilyDedupGateTest.kt  Gate test asserting the derivational family edges block dedup for direct pairs (saut/sauter) without transitive spread (port/rapport)
ADR-0120  grid/infrastructure/src/main/kotlin/com/bliss/grid/infrastructure/persistence/CsvWordRepository.kt  Loads grammalecte-derived participle adj-lemma->verb-lemma edges (main resource, MPL-2.0) and ADR-0119's Démonette-derived simple derivational edges (NOT a main resource — loaded through the private corpus-dir resolver, ADR-0097, per ADR-0058), and completes the per-surface family key so WordAcceptor bridges both; see ADR-0119 above for the derivational half
ADR-0120  grid/infrastructure/src/main/resources/morphology/participle_family_edges.csv  Generated artifact (grammalecte lexique-derived); regenerate via scripts/grid_family/build_participle_family_edges.py on a grammalecte bump
ADR-0120  scripts/grid_family/**                    Emits folded participle->verb family edges from the grammalecte lexique for the grid dedup bridge (ADR-0120); also home to ADR-0119's derivational edge builder (see above)
ADR-0121  data/external/demonette/derived/demonette_leak.csv  Corpus-scoped ≤2-hop derivational-leak graph (answer_lemma→related_lemma,hop); private/gitignored SA artifact built from the Démonette dump; consumed by the clue leak gate
ADR-0121  scripts/demonette/build_leak_graph.py    Builds the ≤2-hop leak graph from Démonette relations + the runtime corpus, excluding complexite in {accidentel, motiv-sem}
ADR-0121  scripts/eval/demonette_leak.py           Leak-graph loader + is_derivational_leak(): flags a clue token derivationally related (≤2 hops) to the answer; no-ops when the private graph is absent
ADR-0121  scripts/clue_generation/audit_derivational_leaks.py  One-shot audit reporting existing derivational leaks in the committed words-fr.csv
ADR-0121  scripts/clue_generation/strip_derivational_leaks.py  Idempotent remediation: blanks a corpus's derivational-leak clues to the "no clue" placeholder (clue = word)
ADR-0122  scripts/clue_generation/clue_admission.py  Fail-closed sure/refused split for inflated clues: allowlisted shapes only, each backed by a labelled sample; a refused clue is rewritten for its exact surface, never repaired by a new grammar rule
ADR-0122  scripts/eval/inflect_clue.py             Frozen: no new agreement rules. A bad inflated clue is handled by refusing its shape and authoring at surface level
ADR-0123  grid/domain/src/main/kotlin/com/bliss/grid/domain/generation/WordAcceptor.kt  Clue pick order: the playful or plain clue shown longest ago, playful on ties, up to width×height/20 per grid; without a calendar, an even draw (2026-12-30 amendment)
ADR-0123  grid/application/src/main/kotlin/com/bliss/grid/application/puzzle/EnsureUpcomingDailiesUseCase.kt  Reads the stored grids of 90 days on either side, so that a word shows its clues in turn (2026-12-30 amendment)
ADR-0123  grid/domain/src/main/kotlin/com/bliss/grid/domain/generation/GridConstraints.kt  Playful cap = width×height/20, merged by effectiveThemeLimits; an explicit themeLimits entry for playful wins
ADR-0123  grid/infrastructure/src/main/kotlin/com/bliss/grid/infrastructure/persistence/CsvWordRepository.kt  Playful clues load from words/themed/playful.csv, letter extracts excepted (2026-12-29 amendment); overlay words keep their part of speech (without it the filler ranks them last)
ADR-0123  docs/clue-style-guide-v2.md             Authored playful clues: pronoun subject allowed, no `?` needed, up to 35 characters, real idiom behind each
ADR-0124  frontend/src/ui/seo/dailyPages.ts       One indexable page per daily at /mots-fleches/<date> from DAILY_PAGES_FROM; clues + answer lengths, never answers; other dates noindex
ADR-0124  frontend/src/ui/routes/mots-fleches.tsx  The list of these pages: prerendered with its links, linked from the foot of the home and from /grilles; noindex and unlinked before DAILY_PAGES_FROM
ADR-0124  frontend/scripts/dailyPageData.ts       Production build reads dailies from the public grid API and fails (keeps the live deployment) when it cannot
ADR-0124  .github/workflows/deploy-frontend.yml   Daily scheduled deploy publishes the new grid's page
ADR-0125  infra/backup-check/**                   Daily backup freshness check + weekly restore into a throwaway cluster; manual unblock Job may delete one stuck Backup record; the restored cluster is owned by its Job and never gets a `backup` section
ADR-0125  .github/workflows/deploy-backup-check.yml  Chart deploy; manual input runs one restore check on demand
ADR-0125  .github/workflows/unblock-backup.yml     Manual run of the in-cluster Job that deletes one stuck Backup record
ADR-0125  infra/matomo/files/**                    Nightly MariaDB dump, restored before it is sent; 30 days in the Postgres backups' bucket under `matomo/` (2026-12-31 amendment)
ADR-0125  infra/matomo/templates/backup.yaml       The job runs in `wordsparrow`: the bucket key never enters the `matomo` namespace (2026-12-31 amendment)
ADR-0134  game/api/deploy/chart/templates/deployment.yaml  Replacement by overlap: RollingUpdate maxSurge 1 / maxUnavailable 0, replicas stays 1, no preStop pause
ADR-0134  game/api/**/SessionManager.kt            A server told to stop closes with 1012, refuses new sockets with 503 and declares nobody absent
ADR-0134  game/api/**/LobbyRooms.kt                A game active until one minute after this server's first connection comes from the former one: 30 s for its players to return; until then each arrival shows the lobby to everybody
ADR-0134  game/infrastructure/**/events/**         During an overlap each server closes the connections of a deleted account that it holds; the durable consumer still handles the event once
ADR-0134  game/infrastructure/**/db/migration/**   The version in production must keep working on the new schema: add first, remove in a later deploy; a table lock needs a short `lock_timeout`
ADR-0135  grid/api/openapi.yaml                    Solution of a past daily: refused for today and later from the server's UTC date alone, one 404 for every refusal, `no-store`
ADR-0135  grid/api/src/main/kotlin/com/bliss/grid/api/routes/DailySolutionRoute.kt  The only route that sends the full solution of a daily: same answer for everyone, headers of §6
ADR-0135  grid/api/src/main/kotlin/com/bliss/grid/api/routes/PuzzleRoute.kt  No route sends a daily's full solution before its UTC day is over; the date is checked before any grid is read
ADR-0135  frontend/src/ui/play/**                  Solution: where letters can be revealed, « Vérifier » compares in the browser, without account or wait; a letter or a word is written, locked and marked, never refused; any help makes the finished grid a bud, without average time or sharing; the whole grid takes a second press, read-only, writes nothing, and offers the next daily as a finished grid does
ADR-0135  frontend/src/application/progress/**     `revealed` marks the letters taken from the solution, `helped` the grid that had any help, even after a restart; a merge keeps the marks of both sides
ADR-0135  frontend/src/ui/home/**                  A started past daily says « Solution disponible » on its card; no card for the solution itself
ADR-0136  frontend/public/grilles-papier/**        One published past grid per number, solution included; clues may be rewritten before printing; never renumbered or reused, 30 files at most, made by the command only
ADR-0136  frontend/src/ui/routes/papier*           A paper grid is opened by number, never by a day; no account, and an unknown number offers today's grid
ADR-0136  frontend/src/ui/home/**                  A paper grid has its own id and name: never a flower of the calendar nor a day to resume
ADR-0136  frontend/scripts/paper/**                Copies one finished daily from the public API; refuses today, later days and a number already taken (docs/runbooks/paper-grids.md); the sheet carries no day and no letter
ADR-0137  grid/domain/src/main/kotlin/com/bliss/grid/domain/generation/BitmaskCsp.kt  A hard word leaves only easier words on its crossings
ADR-0137  grid/domain/src/main/kotlin/com/bliss/grid/domain/generation/GridGenerator.kt  Library fills keep hard words apart and off letters between two clue cells; the last layout tried and the distilled fallback do not
ADR-0137  grid/domain/src/main/kotlin/com/bliss/grid/domain/generation/WordAcceptor.kt  An obscure word stays so under any clue, and counts as rare
ADR-0137  grid/application/src/main/kotlin/com/bliss/grid/application/puzzle/PuzzleConstraints.kt  Dailies cap the `obscure` theme at 0
ADR-0137  grid/application/src/main/kotlin/com/bliss/grid/application/puzzle/GeneratePuzzleUseCase.kt  2026-12-31 amendment: a daily tries ten layouts, the tenth without the word rules; on demand four
ADR-0137  grid/domain/src/main/kotlin/com/bliss/grid/domain/generation/GridLayout.kt  A daily leaves out the shapes of the dailies within 20 days, and tries those with few trapped letters first
ADR-0137  grid/application/src/main/kotlin/com/bliss/grid/application/puzzle/EnsureUpcomingDailiesUseCase.kt  Recent shapes come from the grids read for the clue cooldown; nothing new is stored
ADR-0137  grid/infrastructure/src/main/resources/layouts/15x12.txt  Prefer new layouts with at most five letters between two clue cells; leave out touching clue cells and staircases
ADR-0137  grid/infrastructure/src/main/kotlin/com/bliss/grid/infrastructure/persistence/CsvWordRepository.kt  Private never-daily-lemmas.txt and hard-lemmas.txt match the lemma of the row, not the surface
ADR-0138  frontend/src/design-system/look/paperRoles.ts   Every colour of the site, by role, for the four ambiences and the stronger contrast; a new role enters a list of `tests/paper-contrast.test.ts`; the seats keep their hues, in brighter tones, and stay 3:1 with their ring
ADR-0138  frontend/src/ui/paper-look/**                  Cut paper (amends ADR-0129): one garden from one spot, one light, thickness by distance, one pattern per matter; the bird is the cell and is never framed; no use changes
ADR-0138  frontend/src/design-system/look/blossom.ts      §4: the one cherry flower of the site; whoever draws one, whole, flat or cut out, takes its shapes here
ADR-0138  frontend/src/ui/page/popUp.ts                   §9 bis: the picture of a finished grid is a part of it, the same each time; an unfinished race shows an empty board
ADR-0138  frontend/src/ui/components/grid/foundClues.ts   §9: a clue cell whose words are all found becomes a flower, unless a letter was revealed; alone or together
ADR-0138  frontend/src/design-system/components/Lockup/name*.ts   §8: the name as a drawing, in arrow feathers, small and large; plain letters for the stronger contrast, forced colours and print; never typed in a font
ADR-0138  scripts/fonts/title_font.py               §8: cuts Rowdies 400 and 700, and prints the size of the stand-in written in `fonts.css`; run it again with a new version of the font
ADR-0139  grid/api/openapi.yaml  Small daily: addresses of its own, a future date is a 404, no `gridNumber`; `/v1/puzzles/daily*` stays the large one
ADR-0139  grid/api/src/main/resources/db/migration/*small_daily*  `small_daily_date` beside `puzzle_date`, never both on a row; expand only
ADR-0139  grid/infrastructure/src/main/kotlin/com/bliss/grid/infrastructure/persistence/**  A solo grid has neither `puzzle_date` nor `small_daily_date`; a small daily is made again after a blocked word, never deleted
ADR-0139  grid/application/src/main/kotlin/com/bliss/grid/application/puzzle/EnsureUpcomingDailiesUseCase.kt  Small daily: no clue in common with the large one three days before and after, and the small one gives way
ADR-0139  grid/application/src/main/kotlin/com/bliss/grid/application/puzzle/GeneratePuzzleUseCase.kt  Small daily: library layouts only; a repeated clue before no grid, never a hard word
ADR-0139  grid/application/src/main/kotlin/com/bliss/grid/application/puzzle/PuzzleConstraints.kt  Small daily: 6x8, no hard, rare or obscure word
ADR-0139  grid/domain/src/main/kotlin/com/bliss/grid/domain/generation/GridGenerator.kt  `withoutHardWords` holds on every attempt, the last one included
ADR-0139  grid/infrastructure/src/main/resources/layouts/6x8.txt  Listed, not mined: no clue cells that touch, no letter between two of them, at most three words of two letters
ADR-0139  grid/api/deploy/chart/templates/cronjob-process-corrections.yaml  Paused before any rollback to a worker that does not know the small daily, once small dailies are stored
ADR-0139  grid/worker/src/main/kotlin/com/bliss/grid/worker/Main.kt  `--regenerate-dailies` is for the large daily only
ADR-0139  grid/worker/src/main/kotlin/com/bliss/grid/worker/Main.kt  The nightly job makes the large dailies, then the small ones four days ahead; neither stops the other; no edge purge for the small one
ADR-0139  grid/api/src/main/kotlin/com/bliss/grid/api/routes/SmallDailyRoute.kt  Small daily: the date is checked before any grid is read; `public, no-cache`, never `s-maxage`
ADR-0139  infra/observability/alerts/files/small-dailies-stale.json  Reads `ensure_small_dailies_summary`; the two dailies never share a summary event
ADR-0139  frontend/src/infrastructure/pwa/swCache.ts  The small daily asked without a date needs the day in its cache key, like the large one
ADR-0139  grid/worker/src/main/kotlin/com/bliss/grid/worker/SmallDailies.kt  The stored title is « La mini du jour »: players read « la mini », never « la petite »; the code keeps `small-daily`
ADR-0140  game/api/openapi.yaml                       Groups of friends: one list with everything; times only for a day the reader has finished; code and session id never in an address; one 404 for unknown and not yours; a valid cookie wins over a guest's headers
ADR-0140  game/domain/**/FriendGroup*.kt              Groups: 20 members, 10 per player; removing a member changes the code in the same write; no creator rather than one who did not ask; the count and the flame belong to the group: a finish counts once, leaving lowers nothing, yesterday's grid mends the run
ADR-0140  game/application/**/usecases/*Group*.kt     Groups: a finished day is today or yesterday in UTC, kept with each membership; the first time stays; a player without a group leaves nothing
ADR-0140  game/application/**/usecases/LobbyGarbageCollector.kt  Groups: finished days go after the next one, members after 12 months without a visit, groups with their last member
ADR-0140  game/infrastructure/**/persistence/**       Groups: the secret of a guest who is a member is never forgotten; a deleted account gets no membership
ADR-0140  game/infrastructure/**/events/UserEventSubscribers.kt  Groups: a deleted account leaves them, a renamed one is renamed there
ADR-0140  game/api/**/routes/GroupsRoute.kt           Groups: proof by cookie, or by session id and secret, both required; no name, code or session id in a log
ADR-0140  game/api/**/routes/LobbyRebindRoute.kt      Groups: signing in moves a guest's memberships to the account; signing out moves nothing; after the user lock is released, since a group takes its own connection
ADR-0140  frontend/src/ui/**                          Groups: never say that somebody is absent, late or has missed a day; no order by time; a flame that is out is not a loss, and nobody kept it or let it go out
```

## Adding entries

When adding a new ADR or making an existing one operationally binding for a
new path, append to the registry above. The CI gate enforces that any change
to `docs/adr/NNNN-*.md` is paired with a touch of this file in the same PR.
That doesn't mean the touch has to add a line — sometimes an ADR is purely
contextual and doesn't govern a specific path — but if the gate trips on an
ADR that genuinely doesn't bind any path, add an "# ADR-NNNN: contextual, no
binding paths" comment line below the table so the diff is explicit.

# ADR-0089: API edge — Cloudflare proxy for non-WS hosts, daily-cache policy, regen purge

## Status
Accepted (maintainer approved the rollout plan in-session, 2026-07-03)

## Context
The 2026-07-03 performance analysis
(`docs/superpowers/plans/2026-07-03-query-timings-perf-analysis.md`) measured a fast backend —
every page-load query completes in ≤ ~40 ms of server-side processing — behind a slow path to
it. Two multiplying factors dominate perceived latency:

- **Round-trip amplification.** A cold visitor pays ~5–6 *serial* round trips to a single
  Hetzner origin before any data renders: JS boot (fetches start ~570 ms after navigation),
  per-API-origin DNS+TCP+TLS (~150–200 ms each, up to 4 origins per session), a CORS preflight
  per endpoint URL, then the GET. No endpoint emits `Cache-Control` or `ETag`; there is no CDN
  in front of the API.
- **No real IPv6 on the API hosts.** `dig AAAA api.wordsparrow.io @1.1.1.1` returns nothing —
  the origin is IPv4-only, so IPv6-only/NAT64 clients transit a translation gateway. Measured
  on such a network: RTT to the Hetzner origin 1.0–1.6 s during congestion windows while
  Cloudflare-served assets (real AAAA) stayed fast. API fetch durations of 2–3 s were observed
  on `/` while FCP stayed under 500 ms.

The standing DNS posture is ADR-0007 §4 ("No proxy / orange-cloud — DNS-only mode keeps the
API path clean for SSE and any future WebSocket without a Cloudflare middleman"), carried
forward after the k3s migration by external-dns's `--no-cloudflare-proxied` default
(`infra/platform/values.yaml`, which cites the posture as "ADR-0007 §2"). That blanket rule
predates WebSockets being confined to one host: today only `game.wordsparrow.io` carries WS
traffic (ADR-0018), and Cloudflare's free tier is only hostile to *it* (proxy idle-timeout on
long-lived connections). The other API hosts pay the no-edge penalty for a reason that no
longer applies to them.

Caching the daily puzzle is newly safe because of ADR-0081: each (re)generation mints a fresh
random UUID v7 and the date resolves to the most-recently-created row, so a puzzle response is
immutable per id — the id itself is a correct strong validator. One complication: the daily
GET embeds a per-user hint budget (`hintsRemaining`, `secondsUntilNextHint`) when a
`__Secure-ws_session` cookie is present, so only the anonymous variant may be publicly cached.

## Decision

### 1. Proxy scope: orange-cloud api + auth; game stays gray
Orange-cloud `api.wordsparrow.io` (grid) and `auth.wordsparrow.io` (identity) via the
per-Ingress annotation `external-dns.alpha.kubernetes.io/cloudflare-proxied: "true"` in each
chart's `values-prod.yaml`. external-dns already runs the cloudflare provider with
`--no-cloudflare-proxied` as the *default* (`infra/platform/values.yaml`); the annotation
overrides it per record, so the platform default stays untouched. `game.wordsparrow.io` stays
gray-cloud — Cloudflare's free-tier WS idle timeout would sever live sessions, so ADR-0007's
reasoning survives for WS hosts only. `billing`/`survey`/`otlp`/`analytics` stay gray for now;
extending the proxy to them is a follow-up after the pattern proves out on grid + identity.
Proxying also publishes edge AAAA records for the proxied hosts, fixing the measured
NAT64-path penalty (the origin is IPv4-only and gains no AAAA of its own).

*Amended 2026-12-29.* Behind the proxy, the ingress sees Cloudflare's address as the TCP source,
so the per-IP limits of the proxied hosts counted every visitor of one edge address together.
ingress-nginx takes the visitor from `CF-Connecting-IP` (`enable-real-ip`,
`forwarded-for-header`), and only when the TCP source belongs to Cloudflare's published ranges
(`proxy-real-ip-cidr`). On any other source, which includes every request to the gray hosts and
to the origin's own address, the header is ignored and the TCP source counts.
`use-forwarded-headers` stays off, so clients never set `X-Forwarded-*`. `CF-Connecting-IP` is
preferred to `X-Forwarded-For` because Cloudflare overwrites it instead of appending to what the
client sent. Limits apply per full address, so an IPv6 visitor is counted by /128.
`cloudflare-ranges.yml` compares the trusted ranges with the published list every week. A missing
range only brings back the shared count for the visitors who arrive through it.

### 2. TLS: keep HTTP-01 through the proxy
Keep the existing HTTP-01 ClusterIssuer
(`infra/platform/templates/clusterissuer-letsencrypt.yaml`, solver `http01` / ingress class
`nginx`); the ACME challenge flows through the Cloudflare proxy to the origin. The rollout
includes a forced-renewal verification (`cmctl renew` or re-annotate) on both proxied hosts
right after the flip. Rollback = remove the annotation; external-dns reverts the record to
gray. Pre-flight checked at flip time: the zone SSL mode is Full (strict).

### 3. Cache policy for the daily endpoints
`GET /v1/puzzles/daily[?date=]`:

- **Cookie-less:**
  `Cache-Control: public, max-age=0, must-revalidate, s-maxage=<seconds-to-next-UTC-midnight>`
  plus a strong `ETag: "<puzzleId>"`, answering `304` on an `If-None-Match` match. Browsers
  revalidate on every use (`max-age=0, must-revalidate`); the Cloudflare edge uses `s-maxage`
  freshness and holds the 200 until UTC midnight or an explicit purge.

  *Amended 2026-07-03.* The original recipe was `public, no-cache, s-maxage=…`, on the
  assumption that `no-cache` bound only browsers while `s-maxage` governed the edge. Prod
  observation with the cache rule live (2026-07-03 ~18:5xZ) disproved it: every anonymous
  request returned `cf-cache-status: REVALIDATED`, never `HIT` — per RFC 9111 §5.2.2.4,
  `no-cache` binds *shared* caches too, so Cloudflare revalidated with origin on every hit
  instead of serving within `s-maxage`. `max-age=0, must-revalidate` gives browsers the same
  revalidate-every-use behaviour without disabling shared-cache reuse. The daily/list recipe
  below keeps `public, no-cache` deliberately: that endpoint must never be edge-cached, and
  binding shared caches is exactly the point there. Companion edge-side requirement: the §4
  cache rule must pin the browser TTL to respect-origin, else Cloudflare rewrites
  `max-age` downstream (rule-side change ships separately).
- **With the `__Secure-ws_session` cookie:** `Cache-Control: private, no-store` — the response
  embeds the per-user hint budget (`hintsRemaining`, `secondsUntilNextHint`) and must never be
  shared.

`GET /v1/puzzles/daily/list`: `public, no-cache` + ETag only — **no edge caching**. Free-plan
purge is exact-URL and the endpoint's query-string variants are unbounded, so a cached copy
could not be reliably purged.

*Amended 2026-07-05.* The exact-URL purge set (§5) must cover two variant axes the original note
missed, both found serving stale after a regen in prod. First, the **canonical no-date URL**
`…/v1/puzzles/daily` (the frontend's "today" request; the server derives the UTC date) is a
distinct cache key from every `…?date=<d>` and must be purged alongside them. Second, the daily
response carries **`Vary: Origin`** because CORS is credentialed (`Module.kt`: `allowCredentials =
true`, so `Access-Control-Allow-Origin` reflects the request origin) — Cloudflare therefore
caches a **separate object per Origin value**, and a plain `{"files":["<url>"]}` purge clears only
the default (no-Origin) variant. Each daily URL is purged as the default variant **and** once per
credentialed prod browser origin (`https://wordsparrow.io`, `https://www.wordsparrow.io`) via the
header-scoped `{"files":[{"url":…,"headers":{"Origin":…}}]}` form. `Vary: Origin` is required by
credentialed CORS and must not be dropped (ADR-0034/0048); the fix is purge coverage only.

*Amended 2026-07-11.* This freshness contract has a **fourth cache layer** the original decision
never accounted for: the PWA service worker (ADR-0026). Its `NetworkFirst` runtime cache for
`/v1/puzzles/*` sits in front of the browser HTTP cache and keys purely on the request URL,
ignoring `Cache-Control` entirely. Because the "today" request is date-less (`/v1/puzzles/daily`,
above), the SW entry key is **stable across the UTC-midnight rollover**, so any `NetworkFirst`
fallback (its 5 s timeout, offline, a flaky link) replayed the previous day's grid until a hard
refresh bypassed the SW — the browser/edge `max-age=0, must-revalidate` + `s-maxage` guarantees
above never reach that layer. Two SW-side fixes restore the contract (implemented in `src/sw.ts`,
which ADR-0026's 2026-07-11 amendment moved to `injectManifest`): (a) a `cacheKeyWillBeUsed`
plugin appends the UTC day to the date-less daily's **cache key only** — the network request stays
date-less so the edge cache and purge set (§5) are untouched — making a rollover a guaranteed SW
miss; and (b) a `cacheWillUpdate` plugin drops `no-store` responses so the cookied daily's
per-user hint budget is never persisted in the shared SW cache.

### 4. Edge cache rule (Terraform)
A net-new `terraform/cloudflare-cache-rules.tf` declares one `cloudflare_ruleset` in phase
`http_request_cache_settings` (provider `cloudflare ~> 5.20` is already pinned at root,
`terraform/versions.tf`): scoped to host `api.wordsparrow.io` + path `/v1/puzzles/daily`,
eligible for cache with "respect origin TTL", bypassing whenever the request cookie contains
`__Secure-ws_session`.

### 5. Purge-on-regen
The grid worker purges the edge after every generation run (ensure + regen paths): exact URLs
`…/v1/puzzles/daily` (no-date) and `…/v1/puzzles/daily?date=<d>` for each persisted date, each
purged as the default variant plus one header-scoped `Origin` variant per credentialed prod
browser origin (see the §3 amendment for the no-date and `Vary: Origin` coverage). Entries are
chunked to the free-plan 30-file-per-call cap. A purge failure logs an error but does not fail
the Job — worst-case staleness is bounded by the until-midnight edge TTL, and a manual one-line
purge is documented. A new k8s Secret carries a Cloudflare API token scoped to `Zone.Cache
Purge` only.

### 6. Timing-Allow-Origin for RUM
All five services add
`Timing-Allow-Origin: https://wordsparrow.io https://www.wordsparrow.io` in their
`DefaultHeaders` so browser OTel resource timings (ADR-0033) stop being opaque for
cross-origin API fetches.

### 7. Regen-propagation guarantee
A regenerated daily propagates immediately by construction: regeneration mints a fresh UUID
(ADR-0081) → the ETag flips → every browser holding the old copy revalidates on next use
(`max-age=0, must-revalidate`) and gets a `200` with the new body; the edge copy is purged
by §5. Worst-case
staleness — purge fails *and* nothing retries — is the until-midnight edge TTL, never a
silently wrong grid replayed onto stale progress (ADR-0081 already guarantees the new id
starts from fresh state).

*Amended 2026-07-13.* ADR-0108 added **in-place** clue corrections that patch
`puzzles.payload` under the **same** id, breaking §3's "immutable per id" premise: the bare
`ETag: "<puzzleId>"` no longer changed when the body did, so a browser holding the pre-correction
copy sent `If-None-Match: "<puzzleId>"`, the origin recomputed the identical etag and answered
`304`, and the client replayed its stale body even after the §5 edge purge (private/incognito
sessions, with no cached copy to revalidate, were the only ones that saw the fix — the observed
symptom). The daily etag is now `"<puzzleId>-<clue-content-hash>"` (`dailyEtagOf`): the id half
still flips on regeneration, and the hash half flips on an in-place correction, restoring the
strong-validator guarantee for both. The §5 purge remains necessary — it forces the edge to
re-fetch so the browser's revalidation reaches an origin that now returns a changed etag.

### Alternatives considered
- **Same-origin `/api/*` through Cloudflare** (kills all preflights and per-origin TLS
  setups): a much bigger migration — OAuth redirect URIs, the `__Secure-ws_session` cookie
  domain, and every MSW handler move. Deferred, not rejected; the proxy step is compatible
  with doing it later.
- **Switch the ClusterIssuer to DNS-01**: unnecessary while HTTP-01 verifies through the
  proxy (§2's forced-renewal check proves it); revisit only if that verification fails.
- **Origin IPv6 on Hetzner** (real AAAA on the ingress): subsumed by the proxy's edge AAAA
  for the hosts that matter; not pursued separately.

## Consequences
- **Amends ADR-0007 §4** (the "no proxy / orange-cloud — DNS-only" posture, cited elsewhere
  as ADR-0007 §2): gray-cloud-everything narrows to *WS hosts only*. Non-WS API hosts may be
  proxied; `game` stays gray until the WS-through-proxy story changes.
- **Anonymous daily traffic is served from the Cloudflare edge** (`cf-cache-status: HIT`),
  cutting the dominant page-data fetch from an origin round trip to an edge one; repeat
  visits revalidate with 304s.
- **Authed traffic bypasses the cache end-to-end**: `private, no-store` at origin, cookie
  bypass at the edge — the hint budget is never shared or stale.
- **New coupling: grid worker → Cloudflare API** for purge, with a new secret to provision
  and rotate (`docs/secrets.md` entry lands with the implementation PR). Purge failure is
  observable (error log) but non-fatal.
- **TLS renewal now transits the proxy**; a renewal regression surfaces at the §2 forced
  renewal, and rollback is a single annotation removal.
- Implementation lands in the follow-up waves of
  `docs/superpowers/plans/2026-07-03-perf-edge-caching-rollout.md`; this ADR is
  governance-only (ADR-0001 §7).

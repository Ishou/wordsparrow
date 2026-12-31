# Bliss — Project Context for Claude

> Rationale lives in [`MANIFESTO.md`](./MANIFESTO.md). Decisions live in
> [`docs/adr/`](./docs/adr/). Onboarding lives in
> [`CONTRIBUTING.md`](./CONTRIBUTING.md),
> [`docs/local-development.md`](./docs/local-development.md), and
> [`docs/deploy.md`](./docs/deploy.md). **This file is the operational
> map**: where things live, which commands to run, what never to do.
> If something is binding here, follow it; if rationale is missing, the
> ADR or MANIFESTO has it.

## What this repo is

- "Bliss" is the working codename; the product is **WordSparrow**
  (ADR-0005), a French *mots fléchés* puzzle game.
- Live: <https://wordsparrow.io>. Status: sandbox / pre-alpha.
- Single-maintainer + a fleet of AI agents working in parallel
  (ADR-0001). Most operational rules below exist because they make
  that fleet tractable.

## Bounded contexts

| Path        | Layers                                      | Stack                                                                          | Schema                                                          |
|-------------|---------------------------------------------|--------------------------------------------------------------------------------|-----------------------------------------------------------------|
| `grid/`     | `domain/` `application/` `infrastructure/` `api/` `worker/` | Kotlin 2.3.21 + Ktor on JDK 21; Postgres via CNPG + Flyway                     | `grid/api/openapi.yaml`                                         |
| `game/`     | `domain/` `application/` `infrastructure/` `api/`           | Kotlin/JVM + Ktor REST + WebSocket (ADR-0018)                                  | `game/api/openapi.yaml` + `game/api/asyncapi.yaml` (ADR-0019)   |
| `identity/` | `domain/` `application/` `infrastructure/` `api/`           | Kotlin/JVM + Ktor; Postgres via CNPG + Flyway; NATS (ADR-0044, ADR-0049)       | `identity/api/openapi.yaml`                                     |
| `survey/`   | `domain/` `application/` `infrastructure/` `api/` `worker/` | Kotlin/JVM + Ktor; Postgres via CNPG + Flyway; NATS (ADR-0056)                 | `survey/api/openapi.yaml`                                       |
| `billing/`  | `domain/` `application/` `infrastructure/` `api/` `worker/` | Kotlin/JVM + Ktor; Postgres via CNPG + Flyway; Mollie adapter (ADR-0078)       | `billing/api/openapi.yaml` + `billing/api/asyncapi.yaml`         |
| `frontend/` | `domain/` `application/` `infrastructure/` `ui/`            | Vite + React 19 + TS + Panda CSS + Ark UI + TanStack Router + OTel (ADR-0002)  | consumes all; types generated from the OpenAPI YAMLs            |

Hexagonal: `domain/` depends on nothing; `application/` defines ports;
`infrastructure/` implements adapters; `api/` is the HTTP/WS edge. No
vendor SDK imports in `domain/` or `application/`. Cross-context imports
are forbidden — communicate via merged schemas or domain events.

Architecture tests enforce this in CI:
- JVM: **Konsist** (`*ArchitectureTest.kt` under `<ctx>/<layer>/src/test/`).
- TS: `eslint-plugin-boundaries` (`frontend/eslint.config.js`).

## Commands

### Local cluster (mirrors prod k3s via k3d — see [`docs/local-development.md`](./docs/local-development.md))

```sh
make cluster-up         # create k3d cluster (idempotent)
make cluster-bootstrap  # install ingress-nginx, cert-manager, CNPG
make deploy-local       # build grid-api + survey-api, import into k3d, helm install
make dev                # API hot reload + Vite HMR (FORCE=1 kills strays on 7777/7778/5173)
make cluster-status     # kubectl get nodes,pods -A
```

### JVM (every context but `frontend/`) — from repo root

```sh
./gradlew build --parallel --build-cache      # all contexts, what CI runs
./gradlew :grid:application:test --parallel   # one module
./gradlew spotlessCheck                       # CI gate; spotlessApply to fix in place
```

### Frontend — from `frontend/`

```sh
pnpm dev          # Vite + Panda codegen
pnpm test         # vitest
pnpm e2e          # Playwright
pnpm a11y         # axe-core via Playwright (ADR-0050 a11y baseline)
pnpm personas     # screenshots of a screen as each player of docs/design/personas.md
pnpm typecheck    # tsc -b (panda codegen runs first)
pnpm api:check    # regenerate OpenAPI types and fail on drift — run after schema edits
```

## Schema-first workflow (ADR-0001 §3, ADR-0003)

The schema is the contract; do not hand-edit generated types.

1. Open a **schema-only PR** touching `<ctx>/api/openapi.yaml` (or
   `asyncapi.yaml`) with no implementation. CI gate: `openapi-lint`.
2. After it merges, producer and consumer PRs land in parallel.
3. Frontend regenerates types via `pnpm api:check`; the
   `openapi-typescript-drift` gate fails any PR whose
   `frontend/src/infrastructure/api/{grid,game,identity,survey}/types.ts` is
   out of sync; for `billing`, only `pnpm api:check` tells.

## CI gates (must be green to merge)

Workflows in [`.github/workflows/`](./.github/workflows/):

- `ci` — Gradle build, tests, Spotless, Konsist arch tests.
- `commitlint`, `dco`, `branch-name`, `secret-scan` (gitleaks).
- `openapi-lint`, `openapi-typescript-drift`, `helm-lint`, `api-chart-lint`,
  `readme-diagrams-drift`.
- `codeql`, `dependency-review`.
- `claude-code-review` — automated §6a review/fix cycle on PRs.

Never bypass: no `--no-verify`, no `--no-gpg-sign`, no force-push to
`main` or to another agent's branch.

## Branches, commits, PRs

- **Branch:** `<type>/<short-description>` where `<type>` ∈
  {`feat`, `fix`, `chore`, `refactor`, `test`, `docs`}. Enforced by
  `branch-name.yml`. **This supersedes ADR-0001 §2's
  `claude/<context>-...` form.** Bot exemptions: `dependabot/`,
  `renovate/`.
- **Commit:** conventional, with bounded-context scope (and layer when
  it sharpens the message):
  - `feat(grid-application): score puzzles by interlock density`
  - `fix(frontend-grid): handle empty cell on backspace`
  - `chore(api-game): regenerate openapi types`
  - **WIP commits must use a valid type** — `wip(...)` is rejected by
    commitlint. Use `chore(<scope>): wip ...`.
- **PR:** one workstream per PR. Hard cap **400 lines of diff**,
  excluding generated code and blank lines (ADR-0001 §4, 2026-04-26
  addendum). The body names the workstream, the bounded context and
  layer, and any schemas shipped first. No PR modifies files outside
  its declared scope.
- **DCO:** every commit is signed off (`git commit -s`). Bot-authored
  commits (`*[bot]`) are exempt.

## Deployment

- **Frontend** → Cloudflare Workers static assets (ADR-0090, amends
  ADR-0004) via `.github/workflows/deploy-frontend.yml`. The retired
  Pages project serves a 301 redirect until its 2026-08-04 deletion.
- **API + worker** → self-managed k3s on Hetzner (ADR-0009) via
  `.github/workflows/deploy-api-k8s.yml`. Helm charts in
  `<ctx>/api/deploy/chart/` (database: `db-chart/` beside it, but for `grid/`) and, for
  what the contexts share, `infra/*/`. Provisioning is OpenTofu in `terraform/`
  (ADR-0010, ADR-0011).
- **Daily-puzzle pre-generation** is a k8s CronJob (ADR-0042).
  **Words/clues batch worker** is ADR-0013.
- Secrets inventory & recovery: [`docs/secrets.md`](./docs/secrets.md).
  Deploy bindings: [`docs/deploy.md`](./docs/deploy.md).

## Observability

- Structured JSON logs with correlation IDs. **No `println` / no
  `console.log`. No string concatenation in log messages.**
- OpenTelemetry from day 1; the frontend ships traces via a public
  ingest (ADR-0033).
- Backend: **SigNoz on ClickHouse** (ADR-0027, ADR-0041), with a
  dedicated worker topology (ADR-0040).
- Alerts on **symptoms** (API 5xx via Gmail SMTP, ADR-0032), not
  causes.

## Engineering rules with operational bite

These are the principles that change *what an agent does in this repo*.
Full rationale is in MANIFESTO.md.

- **TDD for domain logic.** Failing test first, then implementation,
  then refactor. Don't test trivial getters/delegation. Domain logic
  targets near-100% mutation coverage.
- **Mock only at external boundaries.** Never mock a class you wrote
  — use the real instance or an in-memory implementation.
- **Property-based tests** for serialization, parsing, validation.
- **Small PRs, one workstream.** See the 400-line cap above.
- **Cross-cutting infra hotfix is one workstream.** An identical-shape
  diff applied to every bounded context (e.g., a JDK base-image digest
  bump in every `<ctx>/api/Dockerfile`, a Gradle classpath constraint
  added in the root `build.gradle.kts`'s `subprojects {}` block, a
  workflow YAML fix that affects all matrix rows) is **one** workstream
  under ADR-0001 §1, not N cross-context workstreams. The justification
  is that the change is N copies of the same line, not N independent
  decisions; splitting forces N round-trips through §6a for zero added
  review signal. Bundle only when the diff is **literally** identical
  per context — the moment one context's edit diverges from the others,
  split. The commit scope for the bundled PR is the cross-cutting
  surface being patched (`fix(infra):` for Dockerfiles, `fix(build):`
  for `build.gradle.kts`, `fix(ci):` for workflows) — not a bounded-
  context scope, since none owns the change.
- **ADR before non-trivial change.** A new dependency, a new bounded
  context, a contract change spanning contexts, a build-system or
  deploy-target change — ADR merges first (ADR-0001 §7).
- **ADR pre-read by path.** Before any non-trivial change, identify the
  ADRs that govern the file paths you'll touch. The mapping lives in
  [`docs/adr/INDEX.md`](./docs/adr/INDEX.md). Run
  `scripts/adr-context.sh <path>...` to emit the bodies of matching ADRs;
  read them in full before writing code. The dispatch skill prepends this
  output to every implementer prompt automatically — for one-off edits in
  a regular session, run the script yourself. Skipping this step is what
  produces incidents like the 2026-05-26 survey-api CORS regression:
  ADR-0048 was already canonical, but the scaffolding agent never read it,
  repeated the explicit-allowlist anti-pattern, and shipped the fifth CORS
  incident of the same shape to prod. **Tell** you're about to make this
  mistake: you're about to touch a `Module.kt`, a persistence file, a
  route, an auth boundary, or a chart and have not yet run the helper.
  Stop and run it.
- **Registries cannot lag the things they register.** When you add or
  modify an ADR, update [`docs/adr/INDEX.md`](./docs/adr/INDEX.md) in the
  same PR. When you add a bounded context or a top-level module, update
  the bounded-contexts table at the top of this file. When you add a load-
  bearing rule, update the relevant skill or procedure. CI's
  `registry-coherence.yml` enforces the load-bearing cases (ADR ↔ INDEX.md,
  new module ↔ this file); the rule is broader than what CI checks, so
  apply it as a habit, not just where the gate forces it.
  The README infra diagrams are a registry too: `docs/infra/topology.yaml`
  declares the diagram edges and cloud nodes, and `scripts/infra_diagrams/`
  regenerates the Mermaid into `README.md`. The `readme-diagrams-drift.yml`
  gate fails if a new Helm chart or terraform cloud resource is added
  without updating the descriptor, or if `README.md` is stale. Regenerate
  with `make diagrams`.
- **`post-bump-enhancement` issues are AI-synthesized, not authored.**
  The ADR-0068 breaking-bump pipeline opens these as opportunistic
  follow-ups; their bodies come from release notes + LLM inference, not
  from reading our code, so every factual claim (key name, file/line,
  "existing releases keep CSA") is a hypothesis to verify before acting,
  not ground truth. The same bump can run several times and emit
  near-identical follow-ups citing different spine issues — most apparent
  duplication is that, so dedupe by spine reference before treating two as
  distinct. Triage the backlog (dedupe → consolidate multi-angle
  investigations into one umbrella → rank `priority:high|medium|low`) with
  the `triage` skill or `/triage` (which triages any open issue, with a
  dedicated lens for these synthesized follow-ups); labels and comments
  apply automatically, but confirm before closing any issue. **Tell** you're
  about to make this mistake: you're about to open a PR implementing a
  `post-bump-enhancement` body verbatim without having checked its claims
  against the real chart/changelog, or you're filing a second issue for
  work a sibling spine run already tracks.
- **Comments document non-obvious WHY, in one line.** Default to no
  comment. If you write one, it's a single line on a non-obvious
  *why* — a hidden constraint, a subtle invariant, a workaround for a
  specific bug. Don't explain WHAT (well-named identifiers do that).
  Don't reference PRs / tasks / callers / the current fix — those rot
  as the codebase evolves; they belong in the PR description.
  Multi-paragraph comment blocks (consecutive `//` / `#` / multi-line
  `/* */` or `"""`) are forbidden in new code — if you need more than
  one line, you've found ADR-worthy context. Write the ADR, link from
  one line. Reviewers flag this every cycle and implementers keep
  re-adding it; pre-empt at write-time. **Exception:** the codebase
  has pre-existing legitimate multi-line blocks (ASCII diagrams,
  non-obvious CSS reasoning, fixture audits) — leave those alone
  unless you're already editing the surrounding code.
- **Design for the seven players, not for a full account.** Before proposing or
  changing a screen, read [`docs/design/personas.md`](./docs/design/personas.md),
  name the screen's main player, and look at it as each of the seven with
  `pnpm personas`. A proposal shows at least `beginner` and the main player.
  **Tell** you're about to make this mistake: your mockup has a full history,
  several games and no lock on it.
- **Migrations are expand-and-contract**, backward-compatible.
- **Feature flags** deploy dark, release bright; flags carry expiry
  dates.
- **Accessibility is a requirement** (WCAG AA, ADR-0050), not a
  follow-up ticket.
- **Secrets never in code.** Injected at runtime. Git hooks and
  `secret-scan` (gitleaks, listed in CI gates above) prevent accidental
  commits.
- **Licensed-data posture: see [ADR-0058](./docs/adr/0058-commercial-data-license-posture.md).**
  WordSparrow has commercial intent. CC BY-NC-* sources (Lexique3) are
  forbidden for training/filter paths. CC BY-SA sources (DBnary) are
  permitted with the ShareAlike posture documented in the ADR. Every
  new data source added under `data/`, `scripts/`, or `modal_jobs/`
  needs a matrix entry in the same PR — "licence review needed" is no
  longer a valid spec state. **Tell** you're about to make this
  mistake: you're adding a path under `data/external/`, importing a
  TSV/CSV from a French linguistic resource you haven't classified,
  or carrying a "(licence TBD)" note into a spec. Stop and consult
  the ADR matrix.
- **Clue generation runs on Modal Command-R only — the local MLX lane
  is retired** ([ADR-0087](./docs/adr/0087-retire-mlx-clue-generation-lane.md),
  2026-06-23). Generation is `modal_jobs/04_generate_command_r.py` +
  `pipeline_v2` gates + LLM judge; training is the RAFT loop in
  `docs/runbooks/clue-loop.md`. Never invoke `mlx_lm`,
  `run_production.sh`, `train_lora.sh`/`train_dpo.sh`, or a new
  `lora_iter*.yaml` — those scripts hard-stop by design. **Tell**
  you're about to make this mistake: you're proposing "the local MLX
  pipeline" for clue work, importing `mlx_lm`, or reading MLX-era
  defaults out of an old script as if they were production. Stop and
  read ADR-0087 + the `clue-ai` skill.
- **Auth/authz changes need a threat model.** ADR or PR body must
  include one before the PR is reviewed.
- **Configure-in-cluster, not push-from-CI.** When the work is
  *configure* an app already running in the cluster (apply SigNoz
  alert rules, create a JetStream stream, seed a feature-flag table),
  do it with a Helm `post-install,post-upgrade` Job *inside* the
  chart — mirror `infra/nats/templates/stream-bootstrap-job.yaml`.
  The Service is directly reachable from a Job in the same namespace;
  the app's API key lives as a k8s Secret. CI's role is
  `helm upgrade --install`, not POSTing JSON. **Tell** you're
  about to make this mistake: you're typing `kubectl port-forward`,
  `KUBECONFIG_PROD`, or "oauth2-proxy bypass" into a GitHub Actions
  workflow whose actual job is "send a few HTTP requests to an
  in-cluster app". Stop and use the chart-Job pattern.
- **Three patches on the same path = the shape is wrong.** When the
  same workflow / script / pipeline has needed three local fixes in
  sequence (each unlocking the next failure), the architecture is
  wrong, not the patch. Step back and ask "what would I do designing
  this from scratch today?" — if the answer differs from what you're
  patching, switch.
- **Fetch a known-working example before authoring a payload for a
  complex external API.** When you're about to write JSON / YAML / SQL
  for a system you have never successfully talked to, the canonical
  shape comes from a source of truth — the server's request-validator
  source code, its repo's official example file, or a `GET` of an
  existing resource you create via its UI. **Not** from documentation
  prose or LLM-synthesized schemas. Patching reactively to "field X
  missing" / "field Y has wrong type" error messages costs one fix
  cycle per missing field. The 2026-05-21 SigNoz alerts workstream
  cycled through 4 PRs (auth header → `version: v5` → full v5 shape →
  `notificationSettings`) because the first author synthesized from
  partial docs; a single fetch of `pkg/apiserver/signozapiserver/
  ruler_examples.go` from the SigNoz repo would have given the
  complete shape in one. **Tell** you're about to make this mistake:
  you have a schema-validator error from a remote API, you're about
  to edit one missing field, and you have not yet fetched a known
  good example. Stop. Fetch first.
- **Verify an option against the code before offering it as a choice.**
  When a spec, plan, or recommendation presents concrete approaches,
  each one is feasibility-checked against *this* codebase first —
  cite the file/structure that makes it work, or mark it
  `UNVALIDATED — confirm <X> first` and don't present it as vetted. A
  caveat written *inside* an option ("needs to confirm…") is not a
  substitute for resolving it: resolve it, or label the whole option
  UNVALIDATED. Architectural verbs — "derive at render time", "inherit
  from", "share at build time" — are the highest-risk; confirm the
  mechanism exists *here*, don't assume it from how the stack usually
  works. **Tell** you're about to make this mistake: you're writing
  "approach (a) vs (b)" into a spec/plan and you have not opened the
  files that make each one work. The 2026-06-15 #976 CNPG spec proposed
  "derive `waitImage` from the db-chart `imageName` at render time" —
  architecturally impossible (the charts are separate Helm releases;
  the code comment said so), and the option even carried its own
  contradicting caveat. It was picked as vetted and only surfaced three
  stages later when an agent tried to build it.

## Things to never do without explicit approval

- Add or remove a top-level bounded context.
- Add a new runtime language (Kotlin and TypeScript are in scope).
- Introduce a paid third-party service.
- Modify `MANIFESTO.md`. Agents may edit this `CLAUDE.md` without prior
  approval when codifying a maintainer instruction, capturing a new
  recurring incident's prevention rule, or keeping the bounded-contexts
  table in sync with the codebase.
- Push directly to `main`, force-push a shared branch, or run
  destructive git on shared history.

## How to collaborate with the maintainer

- **Challenge bad ideas.** "This is a bad idea because…" — don't just
  execute. Every recommendation names trade-offs (what else was
  considered, downsides).
- **No sycophancy.** Skip "great question." Be honest, respectful,
  direct.
- **Verify, don't guess.** Read the file. Run the build. Say "I don't
  know" rather than guessing.
- **Read the ADR before non-trivial work.**
  [`docs/adr/INDEX.md`](./docs/adr/INDEX.md) is the path → ADR registry;
  `scripts/adr-context.sh <path>...` emits the bodies of matching ADRs.
  Recent landmarks: 0001 (workflow), 0003 (cross-language API), 0009
  (k3s deploy), 0018 (game context), 0050 (a11y), 0039 (bitmask-CSP
  grid generator), 0042 (daily pre-gen worker), 0034/0048 (CORS wildcard
  predicate), 0056 (survey context), 0065 (security scanning posture).

## ADR template

```
# ADR-NNNN: Title

## Status
Proposed | Accepted | Superseded by ADR-XXXX

## Context
What is the issue? Why does a decision need to be made?

## Decision
What was decided.

## Consequences
What becomes easier, harder, or different.
```

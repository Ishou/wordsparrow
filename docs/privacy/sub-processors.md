# Sub-processors Register

> Authoritative list of third parties that process personal data on
> behalf of WordSparrow. Every PR that introduces a new vendor in the data
> path must update this file.

## Current sub-processors

### Hetzner Online GmbH

- **Role.** Infrastructure provider. Hosts the k3s cluster (game-api,
  grid-api, Postgres CNPG, MariaDB for Matomo, Matomo itself), the
  floating IP (ADR-0012), and the Storage Box used for backups
  (ADR-0010).
- **Location.** Germany (Falkenstein, Nuremberg). Data does not leave
  the EU.
- **Categories of data processed.** Visitor IP addresses, all data stored
  in the application databases (accounts and email addresses, pseudonyms,
  letters, player-made grids, clue reports, billing records, Matomo visit
  data), the technical logs, and the backups.
- **Lawful basis for transfer.** None required: Hetzner is established
  in the EU and processing is intra-EU.
- **DPA.** Hetzner's standard Auftragsverarbeitungsvertrag (AVV / DPA)
  applies. Reference: <https://www.hetzner.com/AV/AV_en.pdf>.

### Cloudflare, Inc.

- **Role.** DNS, delivery of the static frontend from Workers (ADR-0090),
  and proxy in front of `api.wordsparrow.io` (grids) and
  `auth.wordsparrow.io` (accounts) (ADR-0089). It ends TLS for these
  hostnames, so it sees their requests and answers, and passes the visitor's
  IP address on to us. Games together, payment, the survey, the audience
  measurement and the browser traces go to Hetzner directly. It also forwards
  the messages sent to `contact@wordsparrow.io` to our mailbox.
- **Location.** United States (corporate seat). Operates a global Anycast
  network with European edge nodes; EU traffic is generally served from
  EU PoPs.
- **Categories of data processed.** Visitor IP addresses, request
  metadata (URL, user agent), content of the grid and account requests: email
  address and sign-in code when signing in, letters, words and clues of
  player-made grids. Messages sent to the contact address, in transit.
- **Lawful basis for transfer.** EU-US Data Privacy Framework, for certified
  organisations; failing that, Standard Contractual Clauses (EU Commission
  implementing decision 2021/914).
- **DPA.** Cloudflare's standard DPA applies. Reference:
  <https://www.cloudflare.com/cloudflare-customer-dpa/>.

### Google LLC

- **Role.** Identity provider, only for players who sign in with Google
  (ADR-0044). Hosts the mailbox that receives the messages sent to
  `contact@wordsparrow.io`.
- **Location.** United States (corporate seat).
- **Categories of data processed.** The player's authorisation choice. Google
  returns an account identifier and the email address (`openid email`,
  ADR-0082). The sender's address and the content of the messages sent to us,
  kept for as long as the request takes to handle.
- **Lawful basis for transfer.** EU-US Data Privacy Framework: Google LLC
  states that it is certified. Reference:
  <https://policies.google.com/privacy/frameworks>. Failing that, Standard
  Contractual Clauses.
- **DPA.** To be confirmed, for the sign-in and for the mailbox.

### Brevo

- **Role.** Sends our emails: sign-in codes (ADR-0092) and the messages tied
  to a subscription (ADR-0094).
- **Location.** France; data hosted in the EU by default (ADR-0092).
- **Categories of data processed.** Recipient email address and the content of
  the message.
- **Lawful basis for transfer.** None required: intra-EU.
- **DPA.** Offered by Brevo (ADR-0092).

### Mollie B.V.

- **Role.** Payment provider of the subscription (ADR-0078). Keeps its own
  customer record, also after the account is deleted (ADR-0082).
- **Location.** Netherlands.
- **Categories of data processed.** Email address of players who subscribe,
  payment details they give to Mollie, payment history.
- **Lawful basis for transfer.** None required: established in the EU.
- **DPA.** Data-residency terms are tracked in ADR-0078.

## Vendors **not** in scope

The following are explicitly **not** sub-processors at this time. If
they ever are, this file changes:

- **Matomo Cloud** — we self-host Matomo on Hetzner; no data leaves
  for Matomo's infrastructure.
- **Google Analytics, Mixpanel, Amplitude, Segment, PostHog Cloud** —
  rejected during ADR-0025 alternatives review.
- **Sentry, Datadog, New Relic, any APM** — observability rollout
  (ADR-0007) is a separate concern; if a vendor is selected there,
  this file is updated as part of that PR.
- **SMS providers, marketing email** — WordSparrow sends neither.
- **LLM providers (OpenAI, Anthropic, Mistral, Cohere)** — clue
  generation is an offline batch pipeline (ADR-0013). LLM calls happen
  on the operator's machine over individual API keys, with input limited
  to public lexical data; **no user-generated content** is sent to any
  LLM provider at runtime. If runtime LLM usage is ever introduced,
  this file is updated.

## Adding a sub-processor

A PR introducing a new sub-processor must:

1. Add a section here with role, location, categories of data, lawful
   basis for transfer, and DPA reference.
2. Update [`privacy-notice.md`](./privacy-notice.md) so users learn of
   the change.
3. Update the retention schedule if the new vendor's retention differs.
4. Be reviewed against the manifesto's `MUST NOT` clauses on data
   sharing.

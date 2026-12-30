# ADR-0082: Player email collection for billing/invoicing

## Status
Accepted

Supersedes ADR-0045 (the OAuth-scope and email-retention decisions).
Relates to ADR-0044 (identity OIDC sign-in), ADR-0078 (billing bounded
context PII posture), ADR-0025 (product analytics / RGPD posture).

## Context

ADR-0045 pinned a strict data-minimization stance for the `identity/`
context: request `openid` only on both Google and Apple, never fetch or
retain an email, and store no name, picture, or client IP. It made that
stance load-bearing on purpose — the OAuth scope is `openid` only in
`BeginOidcLoginUseCase` (with an inline comment forbidding the change),
`OidcIdToken` deliberately drops any `email`/`name`/`picture` claim the
IdP returns, `CompleteOidcLoginUseCase` writes `emailAtLink = null`, and
`MeResponse` exposes no email. ADR-0045's own "Why this is load-bearing"
section states that requesting `email` scope "would require this ADR to
be superseded" and that "the supersession discussion is the forcing
function that keeps minimization honest."

This ADR is that supersession, and here is the forcing function: the
subscription is going live. The maintainer operates WordSparrow through a
**French EURL with accounting** (ADR-0078), so the EURL is the legal
merchant. A French merchant selling a subscription is **legally required
to invoice paying customers**, and customers should receive a receipt.
Both the invoice and the receipt need the customer's email address. There
is no minimization argument that survives a statutory invoicing
obligation — the email is now collected by necessity, not by choice.

We could have collected the email only at the point of purchase (ask the
subscriber to type it into the checkout). The maintainer decided instead
to collect the verified email for **all signed-in players** at sign-in,
so that recovery is possible and the checkout flow is frictionless. This
ADR documents that decision and the narrow, purpose-limited processing
it entails.

## Decision

### OAuth scope — request `email`

- **Google:** `openid email` (was `openid`).
- **Apple:** `email` (was `openid`). Apple returns the email in two
  places: the `id_token` `email` claim, and — **only on the very first
  sign-in** — a `user` JSON field on the callback (`AppleCallbackRoute`).
  We must capture the email from that first-sign-in `user` field because
  Apple does not return it again on subsequent sign-ins. Apple **"Hide My
  Email"** relay addresses (`…@privaterelay.appleid.com`) are valid
  deliverable addresses and are accepted as-is; they are opaque to us but
  Apple forwards mail sent to them.
  *Source of the address: see the amendment of 2026-12-29 on verified
  addresses, below.*

We still request **no** `profile`/`name` scope and capture **no** name or
picture — the delta from ADR-0045 is `email` and nothing else.

### Retain the verified email

`OidcIdToken` (and the Apple first-sign-in path) now **keep** the `email`
claim instead of dropping it. `CompleteOidcLoginUseCase` and the provider
link paths persist it.

**Storage model (recommended):** store a **canonical per-user email** —
a nullable `users.email` column — set and refreshed from the IdP at
sign-in and at provider-link. Email is a property of the billed *player*,
not of a specific IdP link, so the canonical column lives on `users`, not
on `identity_user_providers`. The existing per-provider
`identity_user_providers.email_at_link` column (the ADR-0045 opt-in
placeholder, always NULL today) may continue to capture per-provider
provenance if useful, but the canonical `users.email` is the single value
that billing and the UI read. This is the recommended model; the
implementation wave finalizes the exact column and migration
(expand-and-contract, ADR-0044 §CNPG posture).

### Scope of collection

Captured for **all signed-in players** at sign-in (maintainer decision),
**purpose-limited** to: billing/invoicing, receipts, and account
recovery. Not used for marketing, profiling, or analytics.

### Expose the email

- **identity `GET /v1/users/me`** gains a nullable `email` field so the
  player can see the address on file (shown on `/compte`) — and this is
  the **only** endpoint that exposes the email.
- **identity `GET /v1/auth/whoami`** does **not** carry the email.
  whoami is called by every session-verifying context (billing, grid,
  survey) on essentially every authenticated request; putting the email
  there would hand each of those services the caller's own email whether
  it needs it or not. Data minimization wins over the one-round-trip
  convenience — the email stays on the account-detail endpoint only.
- **billing** reads the caller's email from identity's `GET /v1/users/me`
  at **checkout time** (a dedicated call from the checkout route, session
  cookie forwarded) and passes it to the **Mollie customer at creation** —
  `MollieBillingAdapter` previously called
  `client.createCustomer(userId.toString())` with no email; it now passes
  the email through so Mollie holds it for invoices and receipts. The
  extra round-trip is paid only on the rare checkout path, never on
  ordinary authenticated traffic.

**This narrows ADR-0078's "no PII in billing" posture, explicitly.**
ADR-0078 said the provider is system-of-record for PII and that billing
persists only opaque refs + entitlement state. That remains true for
*storage*: billing **stores no email**. The single change is that billing
now **passes the email through** to the provider at customer creation
instead of creating an email-less customer. Billing handles the email in
flight (identity → Mollie) and retains none of it.

### RGPD

- **Legal basis:** performance of the contract / compliance with a legal
  obligation (invoicing under the Code de commerce) — **not** consent and
  **not** legitimate-interest marketing. The email is processed because a
  merchant must invoice its customers.
- **Purpose limitation:** billing, receipts, and account recovery only.
- **Erasure — unchanged.** The email is a column on the `users` row, so
  it is deleted with the user through the existing `ON DELETE CASCADE`
  and the `UserDeleted` event (ADR-0044, ADR-0075). No new erasure path.
  Statutory invoice retention (Code de commerce ~10y, per ADR-0078) is
  satisfied by the **provider's** records, not ours — our copy is
  deletable on erasure.
- **Retention:** kept while the account exists; deleted on account
  deletion. Provider (Mollie) retains invoice records per its statutory
  obligation.
- **Everything else in ADR-0045 stays minimized:** still **no name, no
  picture, no client IP** in application code; the `__Secure-ws_session`
  cookie posture is unchanged; the account-enumeration-safe uniform
  sign-in response is unchanged.
- **`emailOptIn` is superseded.** ADR-0045's opt-in machinery — the
  post-sign-in consent screen, the `emailOptIn` field on `MeResponse` /
  `UpdateMeRequest`, and the `email_at_link != null` derivation of
  `emailOptIn` in `GetMeUseCase` — was built for an *optional*,
  player-typed email. Email is now collected by necessity for a legal
  purpose, so the opt-in framing is wrong and is retired. The
  implementation wave removes the opt-in consent surface and the
  `emailOptIn` field (or repurposes it to a read-only "email on file"
  indicator); it is no longer a consent toggle.

### Transparency

The **privacy notice** (`/confidentialite`) and the **sign-in surface**
must disclose that we collect the player's email and for what purpose;
the **CGV** must reference the email used for the invoice. The exact
wordings land in the implementation wave and require maintainer /
accountant validation.

## Consequences

**Easier:**
- Real, legally compliant invoices and receipts for paying customers.
- A verified email enables account recovery — the gap ADR-0045 flagged
  ("no email-based password recovery … irrecoverable") is closed.

**Harder / flagged:**
- **Reverses a load-bearing minimization stance.** The privacy notice and
  CGV must be updated *before* this ships; the DPA / records-of-processing
  (registre des traitements) should reflect the new processing activity —
  this is the accountant/DPO angle and needs the maintainer's review.
- **Billing now handles PII it previously never touched.** It is
  pass-through only (identity → provider, stored nowhere in billing), but
  it is still a widening of billing's data surface from strictly-opaque to
  PII-in-flight, and the ADR-0078 threat model wording should note it.
- **Apple relay addresses work but are opaque.** Mail to
  `…@privaterelay.appleid.com` is delivered, but we cannot recognize the
  underlying identity and the player can disable forwarding at any time.
- **Transparency copy is a merge precondition.** As with any new
  processing activity (ADR-0025 §5), the privacy-notice update gates the
  rollout; the wordings are DRAFT-à-valider until the maintainer/accountant
  sign off.

## Amendment to ADR-0045

ADR-0045's Status is set to `Superseded by ADR-0082`; its body is left
intact as the historical record of the minimization stance and why it was
load-bearing.

## Amendment 2026-12-29: billing keeps the subscriber's address as invoicing evidence

> Legal reading by the project, not by a lawyer: to be confirmed by the
> accountant.

### Context
This ADR said that billing stores no email and that our copy is deletable on
erasure. ADR-0094 then let billing keep consent records and send its own legal
emails, and the address given at checkout is stored with the consent. Deleting
an account erases the address held by `identity` and the row in
`billing_subscriptions`. It does not touch the other billing tables:

| Table | What stays after the account is deleted |
| --- | --- |
| `billing_checkout_consents` | user id, address, accepted terms and their version, dates |
| `billing_outbound_emails` | user id, subject and text of each legal email, status, dates; no recipient address |
| `billing_renewal_notices` | user id, provider reference, end of period, date sent |
| `billing_customers` | user id and provider customer reference |

A customer may ask for an invoice after leaving (ADR-0094 §5). Without the
address, nothing links that request to a payment.

The CNIL gives billing data as its example of intermediate archiving: they are
kept ten years under the Code de commerce, "même si la personne concernée n'est
plus cliente"
([durées de conservation](https://www.cnil.fr/fr/les-durees-de-conservation-des-donnees)).

### Decision
- **For a player who subscribed, billing keeps these records for ten years**,
  account deleted or not, as evidence of the contract and of its invoicing.
- **They serve nothing else once the account is deleted**: answer a request for
  an invoice, a dispute or an inspection, and finish sending a legal email
  already due under that contract. No marketing, no statistics, no attempt to
  find the player again.
- **A checkout that was never paid is not covered.** It has no invoice, so this
  basis does not justify keeping its address.
- The address held by `identity` is still erased with the account.

### What the code does today
- Nothing deletes these rows after ten years. The first ones reach that age in
  2036; the deletion must exist before then.
- They sit in the same database as live subscriptions, without the separate,
  restricted access that intermediate archiving calls for.
- A checkout started and never paid also leaves its address in
  `billing_checkout_consents`, and nothing removes it.

### Consequences
- The sentences "billing stores no email" and "our copy is deletable on erasure"
  no longer hold for `billing_checkout_consents`.
- The privacy notice must say that a subscriber's address outlives the account.
- ADR-0094 §6 still holds for accounting documents: the invoices themselves are
  kept by the merchant's bookkeeping, and billing builds no archive a customer can
  open. What billing keeps is the evidence needed to link a request to one of
  those invoices. Keeping that evidence for ten years is a decision of this
  amendment, not of §6.

## Amendment 2026-12-29: a provider's address is kept only when its signed token says it is verified

### Context
The decision above speaks of a verified email. This amendment says what
"verified" means and names one source, the signed token. It replaces the
sentences on the `user` field of the Apple callback.

### Decision
- The address comes from the signed `id_token` only. The `user` field of the
  Apple callback is not read, as `identity/api/openapi.yaml` already says.
- It is kept only when the token's `email_verified` claim is true. Google
  [documents a boolean](https://developers.google.com/identity/openid-connect/reference);
  Apple a [string or a boolean](https://developer.apple.com/documentation/signinwithapplejs/authorizationi/id_token).
  Both `true` and `"true"` count. Any other value, or no claim, means no address.
- Without a verified address, sign-in still succeeds. A new account has no
  address, and an address already stored stays as it is.

### Consequences
- An account can have no address, as `MeResponse.email` already allows. Checkout
  does not require one.
- A legal email needs an address (ADR-0094). Without one, billing retries for
  about two days, then marks the email as failed and logs an alert.

## Amendment 2026-12-30: the address of an order never paid is erased after 30 days

### Context
The 2026-12-29 amendment on invoicing evidence leaves unpaid checkouts out of the
ten years. No local column proves that an order was never paid: the subscription
row goes with the account, and a payment may be known to the provider only.

### Decision
A daily job, `billing-worker --erase-abandoned-checkouts`, sets
`billing_checkout_consents.email` to null for a user when all of this holds:

1. the last order the user started is at least 30 days old;
2. billing holds no subscription, legal email or renewal notice for that user;
3. the provider lists at least one payment for that user, and every one of them
   is `expired`, `canceled` or `failed`, without a payment date.

Anything else keeps the address and is counted in the log: a payment taken (a
refunded or disputed one stays `paid`), one still `open` or `pending`, an unknown
status, no customer or no payment found, no answer. The statement that erases
checks 1 and 2 again.

- **The decision covers a user, not one order.** A consent has no link to a
  payment, so a player who paid once keeps every address given, under the ten
  years.
- **The consent row stays, without the address.** If a payment came in after all,
  the accepted terms are still on file, and the legal emails go to the address
  held by the provider.
- At most 200 users a run, drawn at random, so that kept ones never block others.
- A run stops after five refusals in a row, and fails when the provider refused
  some requests and settled no user's case: a wrong key must not look like a success.

A `paid_at` column was considered. It would hold only what our webhook saw, and
a payment it missed is the case that must never be erased.

### Consequences
- A player who starts a new order before the 30 days restarts the period.
- The provider keeps its own customer record, with the address, as before.
- "Nothing removes it", in the 2026-12-29 amendment, no longer holds.

## Amendment 2026-12-30: an order never paid is deleted whole after 30 days

### Decision
The job of the previous amendment deletes the rows of `billing_checkout_consents`,
address and accepted terms together, and the player's row in `billing_customers`,
in one transaction. The limit is unchanged, and so are the refusals,
but for the first point below. Rows without an address, and a customer reference left
without an order, are covered too. A player who paid once keeps every row, under the
ten years.

- **An order without a customer reference is deleted too.** The reference is written
  before the first payment and removed only here, once every payment it had is known
  as unpaid: without one, nothing was paid. The statement that deletes checks again
  that none has appeared.
- **A customer the provider does not know is kept**, and so is any error. The log
  counts them.
- **An empty list of payments proves that nothing was paid** when the provider answers
  it for this customer: the list names the customer and counts zero. Condition: the
  live profile at the provider has never changed since the first order. A payment taken
  under another profile could be missing from the list. If the profile ever changes,
  this point no longer holds, and an empty list must keep the order again.
- **What counts as paid**: a payment date, or the status `paid` or `authorized`. In the
  provider's SDK (1.8.14, `ListPaymentResponseStatus`) no status means refunded or
  disputed; `amountRefunded` and `amountChargedBack` stand beside the status. That such
  a payment keeps `paid` and its date is what we expect; it is not verified on a real one.
- **A checkout and the deletion do not cross.** The transaction locks the consent
  table for a moment. After two seconds of waiting, the player is kept and counted, and
  the run goes on. A checkout writes its consent before it reads the customer: it stops
  the deletion, or finds no customer and creates one.
- **`billing_processed_events` has no row for an order never paid**: one is written
  once a payment has opened a subscription. A row in `billing_subscriptions`,
  `billing_outbound_emails` or `billing_renewal_notices` stops the deletion.

### Consequences
- The provider's callback about a deleted order reads the payment at the provider,
  never our rows. An expired payment changes nothing.
- The job still treats `expired`, `canceled` and `failed` as final. If a payment came
  in all the same, the subscription would open, the customer reference would be
  written again from the payment, and the contract would go to the address the
  provider holds, without the line on the waiver of the withdrawal period.
- "The consent row stays, without the address", in the previous amendment, no
  longer holds.
- The provider keeps its own customer record, with the address, after we delete our
  reference. Only the metadata of that record still names the player.

# Data Retention Schedule

> Authoritative list of how long WordSparrow keeps each piece of data and how it
> is enforced. Any new processing activity introduced by a feature must add
> a row here as a precondition to merge.

## Schedule

| Data | Storage | Retention | Enforcement |
|---|---|---|---|
| `sessionId` (UUID v7) | Browser `localStorage` | Until the user clears browser storage or clicks "Erase my data" | User-controlled; see ADR-0021 |
| Pseudonym | Browser `localStorage` | Same as `sessionId` | User-controlled |
| `puzzle_hint_usage` rows | Postgres (CNPG) | **90 days from `updated_at`** | k8s CronJob (Phase 7), nightly `DELETE WHERE updated_at < now() - interval '90 days'` |
| Checks asked on a grid (`puzzle_verify_usage`) | Postgres (CNPG, grid) | **90 days from the last check** | k8s CronJob, nightly (ADR-0099); deleted with the account |
| Account email address (`identity_users.email`) | Postgres (CNPG, identity) | While the account exists | Removed with the account row (ADR-0082) |
| Sign-in code request (`identity_email_otp_challenges`) | Postgres (CNPG, identity) | 31 days from its creation; the address is blanked at once when the account is deleted | identity-api, at start and once a day (ADR-0093) |
| Lobby row (`lobbies`) | Postgres (CNPG, `game-api` schema) | Counted from the last activity. WAITING: 24 hours; IN_PROGRESS: 30 days, or 7 days when no account owns it; COMPLETED: 7 days, and no limit while an account owns it or has a seat in it | game-api, every 5 minutes (ADR-0055 §c) |
| Lobby membership row (`lobby_players`) | Postgres | Lifetime of the parent lobby (`ON DELETE CASCADE`) | Inherits lobby retention |
| Cell entry row (`lobby_cell_entries`) | Postgres | Lifetime of the parent lobby; `written_by_session_id` is NULLed on RGPD erasure (letter retained for puzzle coherence, attribution dropped) | Inherits lobby retention; ADR-0055 three-rule cascade for erasure |
| Grid of a player in a race between friends: letters, name, seat, session, account if any, rank and time of finish, or that they gave up (`race_grids`) | Postgres | Until the next race starts, the host goes back to the waiting room or the player leaves before finishing; otherwise as long as the parent lobby. No cleanup removes a finished lobby that an account owns or has a seat in: its last race stays until one of these events, or the deletion of the account for its own row | game-api, with each of these events (ADR-0133); deleted with the account or on erasure, and at sign-out from a session without a secret; `ON DELETE CASCADE` for the rest |
| Group of friends: name and code to join it; how many small daily grids its members have finished together, the last day one of them did, and the days in a row up to it, with the run a missing day interrupted; nothing there says which member (`friend_groups`) | Postgres (CNPG, `game-api` schema) | While it has a member | game-api, as its last member goes (ADR-0140 §7) |
| Member of a group: name, account or session, date of joining and of the last visit, whether they are its creator (`friend_group_members`); for a guest, the hash of the secret of their session too (`session_secrets`) | Postgres | Until they leave, are removed, delete their account or erase their session; otherwise **12 months** after the last visit, which is the last day they opened a group, or the day of the last small daily grid they finished | game-api, with each of these events; every 5 minutes for the 12 months (ADR-0140 §7) |
| Small daily grid finished by a member: its day, and the time shown if any (`friend_group_finishes`) | Postgres | Until the **end of the next day** (UTC), or as long as the member if shorter | game-api, every 5 minutes; `ON DELETE CASCADE` with the member (ADR-0140 §7) |
| Id of a deleted account, refused by the games meanwhile (`refused_accounts`) | Postgres (CNPG, `game-api` schema) | **1 hour** after the deletion | game-api, every 5 minutes (ADR-0049, 2026-12-30 amendment) |
| Messages between our servers about an account: deletion, new name, subscription (`WORDSPARROW_USER_EVENTS`) | NATS JetStream | **7 days**; **30 days** for a message that could not be handled | `max_age` of the two streams (ADR-0049) |
| Checkout consent and email address of a subscriber (`billing_checkout_consents`) | Postgres (CNPG, billing) | **10 years**, even after the account is deleted, as invoicing evidence and for nothing else | **None yet**: no job deletes these rows (ADR-0082, 2026-12-29 amendment) |
| Checkout consent, email address and provider customer reference when the checkout was never paid (`billing_checkout_consents`, `billing_customers`) | Postgres (CNPG, billing) | **30 days** after the last checkout the player started. It stays longer while the payment provider does not confirm that nothing was paid or can still be | billing-worker deletes the rows, once a day (ADR-0082, 2026-12-30 amendments) |
| Subscription emails sent, renewal notices, provider customer reference (`billing_outbound_emails`, `billing_renewal_notices`, `billing_customers`) | Postgres (CNPG, billing) | **10 years** for a subscriber, on the same basis; no email address in these tables | **None yet** |
| Subscription state (`billing_subscriptions`) | Postgres (CNPG, billing) | While the account exists | Deleted when the account is, once the payment provider has confirmed the cancellation (ADR-0078) |
| Days a grid was started (`wordsparrow.audience.days`) | Browser `localStorage` | **14 days**, dates only | Older dates are dropped when the site opens and at each start; erased by "Erase my data", by the audience switch and by Do Not Track (ADR-0131 §4) |
| Objection to the audience measurement (`wordsparrow.audience`) | Browser `localStorage` | Until the player turns the measurement back on or clears browser storage | User-controlled; written only when it is off (ADR-0131 §2) |
| Letters written by a signed-in player, one record per grid (`puzzle_progress`) | Postgres (CNPG, identity) | While the account exists; it stays when the grid is a player's own and that grid is deleted, with the letters only, neither clues nor author's name | Deleted with the player's account |
| Grid made from a player's own words: author's name, name of the grid, words, clues (`authored_puzzles`) | Postgres (CNPG, grid) | Until its author deletes it, or the maintainer removes or erases it; a line without any text (id, owner, size, dates) then stays while the account exists, for the daily limit and the "removed" answer | Text blanked at once; every line deleted with the account (ADR-0132) |
| The same texts once the maintainer has removed the grid (`removed_authored_puzzles`) | Postgres (CNPG, grid) | **30 days** from the removal, for the maintainer alone to read or put back; less if the author, the account's deletion or the maintainer erases it | grid-api refuses them after 30 days; k8s CronJob, nightly, deletes them (ADR-0132 §6) |
| Reports on such a grid (`authored_puzzle_reports`) | Postgres (CNPG, grid) | Until the maintainer dismisses them; a count and the date of the last one per reason, nothing about who reported | Deleted when the grid is removed or erased (ADR-0132 §4) |
| Report on a clue (`player_reports`): clue, word, reason, grid, free-text note, account if any | Postgres (CNPG, survey) | The note until the report is handled; the rest **1 year** after it is handled. While it waits to be handled, no limit | survey-api erases the note with the decision; the hourly survey CronJob does the same for any left and deletes the report after a year; the account is taken off when it is deleted (ADR-0103, 2026-12-30 amendment) |
| Rating of a clue or of a pair of clues (`ratings`, `pair_ratings`): marks, account, time taken, date | Postgres (CNPG, survey) | Linked to the account while it exists; then kept without account or time taken, and with the month only | survey-api, when the account is deleted (ADR-0056) |
| Words and clues of a grid being written (`wordsparrow.authored.draft`) | Browser `localStorage` | Until the grid is made, the account is deleted or the player clears them; not at sign-out, and another player of the same browser never sees them | User-controlled (ADR-0132) |
| Matomo visit + event data | MariaDB (k3s, dedicated to Matomo) | **365 days**, 13 months in all with the dumps below | Matomo admin UI: visits older than 365 days deleted every day, on every site |
| Home as last shown: lists of grids, grids begun from a link without their author, when each was last played (`wordsparrow.home`, `wordsparrow.lastPlayed.*`) | Browser `localStorage` | Until sign-out, erasure or the player clears browser storage | User-controlled (ADR-0129 §18) |
| Unfinished games as last shown: whose they are (account id, or session id for a guest), since when that player is known here, how many there are, and for the twelve latest the id, state, whether it has no host, whether the player has still to finish it, number of players, their seats and which one is the player's, progress, last activity; never a name, a title nor a join code (in `wordsparrow.home`) | Browser `localStorage` | Until sign-out, erasure or the player clears browser storage. An account's also go, their number aside, on a visit where nobody, or another account, is signed in; a guest's stay until somebody signs in. An account's are not shown past **7 days**, the length of a session, before the server has answered | User-controlled (ADR-0129 §18) |
| Places a link was shared (second Matomo site) | MariaDB | **365 days**, 13 months in all with the dumps below; nothing in the browser | Same admin setting as above (ADR-0131 §5) |
| Nightly dump of the Matomo database, visits included | Object storage (Hetzner), with the Postgres backups | **30 days**, so a visit leaves the last dump within 13 months | The `matomo-backup` job deletes older dumps, every version of them, after each new one (ADR-0125, 2026-12-31 amendment) |
| Matomo aggregated reports | MariaDB | Indefinite (already aggregated, non-identifying) | n/a |
| Application logs and traces, browser traces and errors included; they may hold an account id, an IP address, a user agent | SigNoz (k3s) | **7 days** | SigNoz settings: General → Data retention |
| Cloudflare access logs | Cloudflare-side | Per Cloudflare's own retention policy | Outside WordSparrow control |

## Special cases

### Erasure on user request

The "Effacer mes données" button is shown to signed-in players and deletes the
account: `identity` deletes its rows and announces the deletion, and each
context then erases or unlinks what it holds (ADR-0049). A guest clears the
site's data in the browser; the guest's games together end with the periods above.
Everything kept in the browser about the player goes with the account, solo grids
included; the settings and the objection to the audience measurement stay, so that
erasing does not turn it back on.

The API also erases a guest session on request:

1. Backend: `DELETE /v1/sessions/{sessionId}` on `grid/api` removes all
   `puzzle_hint_usage` rows for that session.
2. Backend: `DELETE /v1/sessions/{sessionId}` on `game/api` applies the
   ADR-0055 three-rule cascade across every lobby the session is a
   member of:

   - **Rule 1 — sole-player owner.** When the erased user is the only
     player in a lobby they own, the lobby is deleted outright. The
     `lobbies` row drop cascades to `lobby_players` and
     `lobby_cell_entries` via `ON DELETE CASCADE`, so nothing keyed to
     the lobby survives.
   - **Rule 2 — owner with remaining players.** The lobby is left without
     an owner, and any remaining player may claim it (ADR-0098 §3). It no
     longer names the erased user as host, the erased user's
     `lobby_players` row is dropped, and every `lobby_cell_entries`
     row authored by them has `written_by_session_id` set to `NULL`.
     The words they found no longer name their finder.
     The placed letters survive so the puzzle stays coherent for the
     other players; only attribution is removed.
   - **Rule 3 — non-owner.** The `lobby_players` row is dropped and the
     erased user's cell-entry attributions are NULLed, and the words they
     found no longer name them. The lobby and its owner are otherwise
     unchanged.

   The `race_grids` rows of the session are deleted, in lobbies left too. In
   those lobbies its letters and the words it found lose their attribution as
   well, and a lobby without an owner no longer names it as last host.

   The session leaves its groups of friends, and its finished days go with it. A
   group where nobody is left is deleted (ADR-0140).

3. Matomo visits are intentionally NOT deleted — they are already
   non-attributable by design. The daily-rotated salted hash means visits
   from prior days cannot be linked, and the fresh local sessionId
   generated after the erase breaks linkage with same-day visits.
   Matomo data persists in aggregate, anonymous form under the 13-month
   retention window.

Aggregate Matomo data (e.g. "10 grids solved on 2026-05-08") remains
because it cannot be attributed to an individual visitor; this is
disclosed in the privacy notice.

### Account deletion and subscriptions

Deleting an account does not delete the billing evidence of a player who
subscribed. It is kept ten years to answer a request for an invoice, a dispute
or an inspection, and is used for nothing else. The legal reading is recorded in
ADR-0082 (2026-12-29 amendment) and awaits the accountant's confirmation.

### IP addresses

The application databases never hold an IP address. The technical logs may, for
7 days.

- **Matomo** receives the visitor IP at ingest time, immediately
  anonymizes the last two octets, and only the anonymized form is
  stored. CNIL deliberation 2020-091 requires this for the consent
  exemption.
- **Cloudflare** sees IPs because it terminates TLS for the frontend, the
  grid API and the account API, and passes them on to us to limit the number
  of requests (ADR-0089); its own logs follow its DPA.
- **Hetzner** hosts the servers that receive them.

### Backups

Postgres (CNPG) backups inherit the application's retention windows on
restore. A backup taken on day N includes `puzzle_hint_usage` rows that
were live on day N and may persist in cold storage longer than the
90-day cap. The same goes for the text of a deleted grid. Backups are not
actively scrubbed; they are kept 30 days, plus the one that opens that window,
as governed by the backup policy in ADR-0010 and the encryption-at-rest
posture of the Storage Box.

Matomo dumps are kept 30 days too. A visit deleted by Matomo comes back if an
older dump is restored, until Matomo's next cleanup.

## Review

This schedule is reviewed on every PR that introduces a new
`AnalyticsEvent` subtype, a new database table, or a new sub-processor.
The reviewer must confirm the corresponding row exists here.

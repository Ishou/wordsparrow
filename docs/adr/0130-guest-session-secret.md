# ADR-0130: A secret beside the guest session id

## Status

Accepted (amends ADR-0018 §6 and §7)

## Context

A guest has no account. Their browser draws a session id, keeps it in
`localStorage` and sends it to `game-api` (ADR-0018 §6). ADR-0018 left the
cryptographic binding of that id to a later decision; this is it.

For accounts, ADR-0066 already separates two jobs: the account id names the
seat, the session cookie proves who is asking. Guests get the same separation.

## Decision

1. **The browser draws a second value.** 256 bits from Web Crypto, kept beside
   the session id under `wordsparrow.session.secret`, and erased with it.
2. **It is sent, never shown.** In the `X-Session-Secret` header over REST and
   in the `joinLobby` frame over WebSocket. Never in a URL, a log, an answer or a
   broadcast, and never to another context than `game`.
3. **The server remembers a hash.** The first secret received for a session is
   stored as SHA-256 in `session_secrets`. Joining, listing, rebinding and
   erasing with that session then need the same one, or answer
   `session-secret-mismatch` (403).
4. **Accounts are unaffected.** An account's seats answer to its cookie only
   (ADR-0066). The secret covers what a guest session holds.
5. **The hash lives as long as it is useful.** It goes with the erasure of the
   session. The target is also to forget it 30 days after it was first seen
   once the session holds no seat — not yet implemented, see Open questions.
6. **Adoption is gradual.** The field is optional in the contract while open tabs
   and installed apps update; it becomes required once they have.

## Threat model

| Threat | Answer |
|---|---|
| Spoofed session id (ADR-0018 §7) | the id names the player, the secret proves the caller |
| The table is read | hashes of 256 random bits, useless without the secret |
| Two first secrets race | `INSERT … ON CONFLICT DO NOTHING`; the stored one decides |
| Comparison timing | `MessageDigest.isEqual` |
| A script runs on the page | not covered: it reads the secret as it would the session id |

## Consequences

- Easier: guests and accounts follow the same rule, a name on one side and a
  proof on the other.
- Harder: every new endpoint that acts for a guest session must check the secret.
  `SessionSecrets` is a required parameter of the routes that do.
- Different: clearing one of the two values without the other locks the session
  out of its games. The site always clears both.

## Alternatives considered

- **A signed cookie for guests.** Unreadable by scripts, but guest play would
  then depend on a cookie, which the privacy notice says it does not use.
- **Migrate the id itself to a new format.** It is the key of the seat on the wire
  and in the stored games; every live game would need migrating for the same
  result.

## Open questions

- **The 30-day sweep (Decision §5) is not implemented.** `PostgresSessionSecretRepository`
  has `find`, `remember` and `forget`; `forget` runs on session erasure only.
  No scheduled job queries `session_secrets` for rows older than 30 days with
  no seat. Track as follow-up work before relying on this for data-retention
  claims.

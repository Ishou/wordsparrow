# Analytics Event Taxonomy

> Single source of truth for the analytics events Bliss emits. The
> frontend tracker and the backend `MatomoAnalyticsAdapter`s both follow
> this list. Adding, removing, or renaming an event requires a PR that
> updates this file.

## Naming convention

Events are namespaced and versioned:

```
<bounded-context>:<event>:v<n>
```

In Matomo the context is the event category and `<event>:v<n>` the action.

- `<bounded-context>` is the emitter's context (`game`, `grid`,
  `frontend` for client-only events).
- `<event>` is `snake_case`, describes the user-meaningful action.
- `v<n>` starts at `v1`. Bump to `v2` whenever the event's properties
  change shape (field renamed, removed, or semantics shifted). The two
  versions then coexist for a deprecation window before `v1` is removed.

Examples:

- `game:lobby_created:v1`
- `grid:hint_used:v1`
- `frontend:grid_abandoned:v1`

## Property conventions

- Property keys are `camelCase`, matching ADR-0003 §6.
- **No `sessionId`, IP, pseudonym, or any direct identifier** in
  properties. Visitor identity is carried by Matomo's `_id` field
  (daily-rotated salted hash, see ADR-0025 §3).
- Numeric properties use SI-aligned units (`durationMs`, `gridSize`).
- Optional properties may be absent; do **not** ship `null` placeholders.

## Initial event set

The list is intentionally small; future events go through the same naming
and review process.

### `game:` and `grid:` (server-emitted, switched off, to be removed)

Both charts empty `MATOMO_URL`, so nothing leaves: a server cannot see that a
player objects (ADR-0131 §3). Add none.

| Event | When | Properties |
|---|---|---|
| `game:lobby_created:v1` | `CreateLobby` use case succeeds | `gridSize` (e.g. `"11x11"`) |
| `game:lobby_joined:v1` | `JoinLobby` use case succeeds | `playerCount` (after join) |
| `game:player_renamed:v1` | `RenameSelf` use case succeeds | (no properties) |
| `game:lobby_code_rotated:v1` | The owner changes the invitation code | (no properties) |
| `game:game_started:v1` | A game starts, automatic rematches included | `gridSize`, `playerCount` |
| `game:game_solved:v1` | The grid is complete | `gridSize`, `playerCount`; event value = milliseconds |
| `game:lobby_left:v1` | `LeaveLobby` use case succeeds | (no properties) |
| `grid:puzzle_generated:v1` | A puzzle is generated and persisted | `gridSize`, `language` |
| `grid:hint_used:v1` | Hint endpoint returns a letter | `gridSize`; event value = hints used so far |

### `survey:` (browser-emitted, clue rating pages)

`session_start`, `verdict_*`, `item_signaled`, `correctif_proposed`,
`signin_prompt_clicked` and their `pair_*` twins, unversioned. They cover the maintainers' rating pages, not play.

### `frontend:` (browser-emitted)

| Event | When | Properties |
|---|---|---|
| `frontend:grid_started:v1` | First letter or hint in a solo grid that was empty; a resumed grid does not count again. Together: the player's first letter in that game or that race | `gridSize`, `mode` (`"solo"` \| `"custom"` \| `"authored"` \| `"paper"` \| `"group"` \| `"race"`) |
| `frontend:grid_resumed:v1` | First letter or hint of a visit in a solo grid that already held letters; opening it without playing does not count | `gridSize`, `mode` (`"solo"` \| `"custom"` \| `"authored"` \| `"paper"`) |
| `frontend:grid_finished:v1` | A grid is solved during the visit; reopening a solved grid does not count, nor does one finished with help from the solution (ADR-0135). Together: for each player who wrote in it and is still there. In a race: the player's own grid, whoever has won | `gridSize`, `mode` (`"solo"` \| `"custom"` \| `"authored"` \| `"paper"` \| `"group"` \| `"race"`); event value = seconds played |
| `frontend:solution_viewed:v1` | Letters of the solution are given on a past daily, a custom grid or a paper grid, once per visit for each part (ADR-0135, ADR-0128, ADR-0136) | `gridSize`, `part` (`"letter"` \| `"word"` \| `"grid"`) |
| `frontend:day_played:v1` | First `grid_started` of a day in this browser | `days` (`1` \| `2` \| `3` \| `4+`): days with a start out of the last fourteen, this one included |
| `frontend:authored_created:v1` | A subscriber's grid from their own words is made | `gridSize` |
| `frontend:authored_sent:v1` | Its author copied or shared the link; sent beside `v2` for one release cycle, then dropped | (no properties) |
| `frontend:authored_sent:v2` | The same; never the name itself. A name given after the link was sent is not counted | `named` (`"yes"` \| `"no"`): whether the grid had a name then |
| `frontend:authored_opened:v1` | The page of the link shows who made the grid; not when a player comes back to letters already written | (no properties) |
| `frontend:player_removed:v1` | The host confirms that a player leaves the game (ADR-0029). Nothing about who was removed | `where` (`"waiting_room"` \| `"group"` \| `"race"`) |
| `frontend:offer_viewed:v1` | The subscription offer is shown to a non-subscriber | `visitor` (`"guest"` \| `"signed_in"`) |
| `frontend:checkout_started:v1` | The payment session is created, just before the redirect | `cadence` (`"monthly"` \| `"yearly"`) |
| `frontend:subscribed:v1` | The payment return page sees the paid access | `tier` (`"subscriber"`) |
| `frontend:grid_abandoned:v1` | Player navigates away from a grid before solving. **Not wired yet** | `gridSize`, `mode`, `cellsFilled` |

`custom` is a grid a subscriber started at their own size (ADR-0128). `authored`
is a grid made from a player's own words (ADR-0132), its author's own plays
included. `paper` is the grid of a printed sheet, without its number (ADR-0136). No
event says which grid, which words or whose.

`group` counts players, not games: three friends on one grid are three starts.
A reconnection, a reload or a rematch does not count the same game twice for a
player, because the game itself remembers who wrote each letter. One exception:
a player whose letters have all been erased or written over, and who then
reloads, counts as starting again.

`race` counts players too, each on their own grid (ADR-0133). A player starts a
race once, on whichever device they go on with it, and finishes when their own
grid is complete: a friend's win is no finish. A race given up is a start without
a finish; nothing says that it was given up, nor who won, nor a place.

`day_played` counts browsers, not people: two devices count twice, and a cleared
storage starts over. `days=2` or more is a player who came back; `3` or more is
the habit issue #1980 looks for.

Properties are sent as the Matomo event name, `key=value` pairs joined by
`;`. Reloading the payment return page repeats `subscribed`, so read it as unique
visits; the billing database stays the reference for subscriber counts.

## Places a link was shared (second Matomo site)

Counted apart from the audience, without a visitor (ADR-0131 §5 and §6), only
where `VITE_MATOMO_PLACES_SITE_ID` is set. An address carries `?de=<place>`: 1 to
16 characters among `a-z`, `0-9` and `-`.

| Matomo field | Value |
|---|---|
| Category | `place` |
| Action | the place; `partage` (link shared after a win), `invitation` (first page under `/join/`) and `papier` (typed address of a paper grid) are reserved. The last two count neither a reload, nor going back, nor a page opened from the site or after signing in |
| Name | `arrived`, then `started` on the first `grid_started`, then `finished` on the next `grid_finished`; once each per load of the site |

Read totals of events, and nothing under ten arrivals. **Never list the names of
places in this repository.**

## Page views

Tracked automatically by the frontend tracker via TanStack Router on
every route change. The URL sent is the route template (`/join/$code`,
`/lobby/$lobbyId`, `/mots-fleches/$date`), without query parameters. A
path that matches no route is sent as `/404`. The title of the tab goes with it:
the reports by title split when a title changes, those by URL do not.

## Versioning workflow

When an event's shape needs to change:

1. Add the new event under a bumped version (`v2`) in this file.
2. Update emitters to dual-write `v1` and `v2` for one release cycle.
3. After the cycle, drop `v1` from emitters and from this table.
4. Existing Matomo reports are updated to reference the new name.

This mirrors the spec-first / contract-first discipline of ADR-0003 for
HTTP and AsyncAPI events.

## Out-of-band properties

Matomo automatically attaches the rotated visitor hash, page URL, user
agent (anonymized), referrer, and country (no city). These are **not**
declared in this file because they are platform-level metadata, not
event-level properties.

## What this file is **not**

- Not a list of metrics or dashboards. Those live in Matomo itself.
- Not a list of OpenTelemetry spans. Distributed tracing is a distinct
  workstream tracked under ADR-0007.
- Not a place to spec UI features. Use [`IDEAS.md`](../../IDEAS.md) and
  [`docs/superpowers/specs/`](../superpowers/specs/) for that.

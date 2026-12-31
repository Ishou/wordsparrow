# ADR-0126: Local-first solo progress

## Status

Accepted (amends ADR-0075; keeps ADR-0114's keying by `puzzleId`)

## Context

ADR-0075 syncs solo progress across a signed-in player's devices. The device
is meant to be the source of truth and the sync a background side-channel. The
implementation does not hold to that, in five ways:

| Behaviour | Cause |
|---|---|
| Opening a grid waits for the network even when the grid is on the device | The `/play` loader awaits `pullAndMergeOne` |
| Every letter costs more as the history grows | All grids share one localStorage value, rewritten on each save |
| An erased letter comes back; a letter from the older copy can win | The merge is a union of cells with one timestamp for the whole grid, so an erasure leaves no trace |
| Two devices with the same grid open keep conflicting | The play timer uploads the whole grid every 5 s, which makes the other device's base stale |
| Every visit to the home or calendar downloads the whole history | The batch pull has no "since" |

The account also stops accepting new grids at 500 (`MAX_PUZZLES_PER_USER`),
about 16 months of dailies.

The data is small: about 5 KB of JSON for a finished daily. None of these costs
is inherent.

## Decision

**The device always answers first. The network only ever adds to what is
already on screen.**

### 1. Opening a grid never waits for the sync

The `/play` loader waits for the puzzle only. Progress is read from the device.
Whatever the account adds is applied to the open grid in place, through the
path co-op uses (`applyRemoteCellUpdate`): no reload, no focus change, no
echo upload. Locks, hints and the timer update the same way, and a merge that
fills the last cell runs the usual completion check.

On a device that has never seen the grid, letters appear shortly after it opens.

`/play` without a date is the grid of the day, which changes at midnight UTC. A page loaded
again there opens the grid it was left on, at its own address, as long as that grid is begun
and not finished; `openedDaily.ts` keeps which one in the browser's history entry, by the
server's own date. Midnight never changes a grid on the screen, and signing in from it returns
to its date.

### 2. One stored value per grid

Each grid gets its own localStorage key, `bliss.solo.grid.<session>.<puzzleId>`,
in a compact form. Saving a letter rewrites that grid only. The calendar reads
all grids once and keeps their counts in memory. The `storage` event refreshes
other tabs.

The old single value is split on first run and removed only after every grid has
been written. If storage is full, the rest stays in the old value for a later
visit. Finished grids are never dropped to make room: they would show as not
played. The limit is far away, at about 3,700 finished grids.

### 3. Each cell carries its own time

The merge compares cells, not grids:

- A cell is a letter or an erasure, with the time it was written. The latest wins.
- A locked cell always wins over an unlocked one.
- A new write is stamped `max(now, latest stamp seen in this grid + 1 ms)`, so a
  device with a slow clock can still overwrite what it has just received.
- "Rejouer" stamps the grid with a restart time. The copy with the later restart
  replaces the other one entirely.
- Hints and elapsed time keep the larger value within the same restart.

The merge is commutative, associative and idempotent; property-based tests
assert all three. Receiving an entry twice is therefore harmless.

The payload only gains fields: `t` on each entry, `erased: [{r, c, t}]` and
`restartedAt`. An entry without `t` takes its grid's time, which is ADR-0075's
rule, so clients that are not updated yet keep working. They drop the new
fields when they write, so an erasure can still come back while one is in use.

### 4. The sync only moves what changed

`GET /v1/users/me/progress` accepts optional `cursor` and `limit`:

- With either, it returns the entries changed since the cursor, oldest first,
  and an opaque `nextCursor` with `hasMore`. The last page's cursor steps back a
  few seconds, so a write committed late is sent again rather than missed.
- With neither, it returns the full set, as today.

`409` on `PUT` includes the stored entry, so a conflict takes one more request
instead of two.

The client keeps its cursor and the base times of the last 100 grids exchanged
on the device; an older grid costs one extra request through the `409`. One
engine replaces the per-screen pulls. It asks for changes at sign-in, at app
start, when a grid opens, when the app becomes visible and when the network
returns. It uploads a grid after a letter, lock, hint or restart, and when the
app is hidden. The timer alone never triggers an upload; its value travels with
the next one.

### 5. The cap is on size, not on 500 grids

An account may hold 32 MiB of progress in at most 10,000 grids. 500 grids at the
64 KiB payload cap is 31 MiB, so the worst case per account stays the same. The
64 KiB payload cap and the 60 writes per minute are unchanged.

## Alternatives considered

- **Tune the current sync** (shorter waits, reload on merge, fewer pulls).
  Rejected: each step hides one symptom, and the erased-letter bug remains.
- **Merge on the server.** Rejected: identity would have to understand grid
  cells, which ADR-0075 rules out, and the device needs the same merge offline.
- **A CRDT library.** Rejected: one last-write-wins value per cell is a few
  dozen lines, against a new dependency on the startup path.
- **IndexedDB.** Not now: it is asynchronous, so the first paint would wait for
  it. The compact form fits several thousand finished grids in localStorage. The
  store stays behind its port, so this can change without touching the sync.
- **Live push between devices (SSE or WebSocket).** Not now: moving from one
  device to another makes the app visible, which already asks for changes. Two
  devices playing the same grid at the same moment catch up at their next
  upload.

## Threat model

- **Authorization:** no new endpoint. The user still comes from the session
  cookie, and every query keeps `WHERE user_id = :principal`.
- **Cursor:** client-controlled input. It holds a position only and is never
  used to select the user. A malformed one gets `400`.
- **Conflict body:** returns the caller's own row, already readable with `GET`.
- **Resource use:** `limit` is capped at 200. The size cap is checked on every
  write, so small rows cannot be created first and grown later.
- **Privacy:** cell times show when a player typed. They are grid progress under
  the player's account, erased with it by the existing cascade, and are never
  logged or sent to analytics.
- **Tampering:** a player can forge times only in their own progress.

## Consequences

### Easier

- A grid already on the device opens with no network request in the way.
- Typing costs the same with 10 grids or 5,000.
- A sync with nothing new is one small request.
- Erasing a letter or restarting a grid holds across devices.

### Harder

- The client owns a finer merge, which is why its laws are tested as properties.
- Both payload shapes and both list forms stay supported until old clients have
  aged out.

### Different

- Progress can visibly arrive in an open grid. It never moves the focus.
- The other device's timer is only as recent as its last upload.

## Rollout

Each step is its own change and is safe on its own:

1. Identity schema: `cursor`, `limit`, `nextCursor`, `hasMore`, entry in `409`.
2. Identity: change list with its `(user_id, updated_at, puzzle_id)` index, new caps.
3. Frontend: one stored value per grid, with migration.
4. Frontend: per-cell times and the new merge.
5. Frontend: the sync engine, in-place updates, and a loader that no longer
   waits. The per-screen pulls are removed.

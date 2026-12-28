# Players we design for

Seven players the site must work for. Each one forces a choice the others do
not: what the site knows about them, what they came for, what a screen shows
when there is little to show.

**What is known and what is assumed.** "Access" and "On screen" come from the
product rules (ADR-0018, ADR-0080, ADR-0083, ADR-0128). "Came for" and "Fails
when" are assumptions: the analytics count grids started and resumed, not who
opens which page, and no player has been interviewed. Replace an assumption as
soon as a measure or a real player contradicts it, and say which.

## The seven

| Key | Who | Access | On screen | Came for | Fails when |
|---|---|---|---|---|---|
| `visitor` | Arrives from a search engine, mostly on a phone. Has never played. | Guest | No history at all | Trying one grid now | They must understand modes, accounts or a calendar first |
| `invited-friend` | Opens a link a friend sent, on a phone. | Guest | One game, not theirs | Being in the grid with the others | The page speaks to the host, or asks for an account |
| `beginner` | Created an account this week. Two grids finished, one started. | Free account | Almost empty lists | A reason to come back tomorrow | The page shows what is locked or missing |
| `regular-guest` | Plays most days on one device, never signed up. | Guest | A full history, on this device only | Today's grid, in one tap | They lose everything without having been told |
| `regular-free` | Plays most days, on phone and computer, sometimes with friends. | Free account; one game of their own at a time | Several started grids, a few games | Today's grid, then what is under way | A game under way is hard to find |
| `subscriber` | Plays several grids a day, makes custom ones, hosts games. | Everything | Long lists everywhere | Choosing among many | Lists are cut without saying so, or an offer is shown again |
| `returning` | Subscriber back after three weeks away. | Everything | An empty week, old started grids | Catching up at their own pace | The absence reads as a reproach |

Accessibility is not an eighth player. Any of the seven may use a keyboard, a
screen reader or large text, and ADR-0050 applies to all of them.

## Using them

1. **Name one main player for the screen**, the one it must serve best when two
   needs conflict. Home: `regular-free`. Game room: `invited-friend`. Offer:
   `regular-free`.
2. **Look at the screen as each of the seven**, on a phone and on a computer.
   Start with `beginner`: a page is easy to make look good with a full history.
3. **For each, answer three questions**: what do they do first, what do they
   see that is not for them, what is missing.
4. **Write the answer that costs the most** in the pull request. A screen that
   is fine for all seven has usually not been looked at.

A proposal shown to the maintainer carries at least `beginner` and the
screen's main player.

## Seeing a screen as one of them

From `frontend/`:

```sh
pnpm personas                                   # home, or the game room for the invited friend
SCREENS=/grilles,/reglages pnpm personas        # other screens
PERSONAS=beginner,subscriber THEME=nuit pnpm personas
```

Pictures land in `frontend/personas/shots/<screen>/<player>-<phone|computer>.png`
and are not committed. The data behind each player is in
`frontend/personas/personas.ts`, typed by the API contracts. Where the machine
provides its own browser, set `CHROMIUM_PATH`.

## Changing the list

Add a player only when they force a choice none of the seven does; otherwise
change the closest one. This table and `personas.ts` change together.

## Where the mockups are

Screens under study and their sources are in the private
`wordsparrow-clue-data` repository, under `design/`. They are not copied here.
The design system they led to is
[ADR-0129](../adr/0129-cherry-tree-day-design-system.md).

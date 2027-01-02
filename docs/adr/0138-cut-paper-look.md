# ADR-0138: Cut paper — one garden, one bird that is a cell

## Status

Accepted. Amends ADR-0129 §2 to §5, §7, §10, §11 and §14 to §16: colours, sky, type, shapes, the look of
the grid, the bird and the scenery. A screen not redrawn yet keeps the drawings of ADR-0129 (§11 below).
The 2027-01-01 amendment to §8 supersedes ADR-0005 §6 (type-only wordmark) and the wordmark half of
ADR-0043 §4 (bicolor Fraunces wordmark) — the sparrow icon spec in ADR-0043 §4 is untouched.

## Context

The site is pleasant to use, but only the top of the home page is its own: under it, white rounded cards
and a rounded font could belong to any app. ADR-0129 gave the site a sky, a branch and a bird, drawn as
flat shapes beside each other, with no place they belong to.

## Decision

The look becomes Japanese cut paper. **The use does not change**: same blocks, order, places, sizes of what
is pressed, words and controls. Every rule of use in ADR-0129 stands: Words, controls that stay, the
answer to the pointer, not ready, motion, §6, §8, §12, §13, §17, §18, and the behaviours in §10 and §16.

### 1. One garden, seen from one spot

All scenery is one garden: a pavilion on a hill, a stream that comes down from it, a bridge that carries
the path over the stream, irises on its bank, and close to us the cherry branch where the bird stands. Each
screen is a view of that garden, or shows none of it. An object is there for a reason: it stands on
something, serves something, and has the size of its distance. Otherwise it goes. A phone gets fewer
things, never cut-down ones. No word lies on a busy ground.

### 2. Layers of paper, one light

- Every shape is a flat sheet with a light edge and a cast shadow. On one screen the light has one direction.
- Thickness follows distance: far hills lie flat, the middle is thin, and what is near (branch, bird, cards)
  is thick. Near is large, dark and sharp; far is small and pale.
- A pattern belongs to one matter, always the same: waves are water, the hemp leaf is ground, arrow
  feathers are the wing of the bird.

### 3. The bird is the cell

§14 stands: the bird is a grid cell. So it is never put in a cell, a tile, a frame or a square card, nor right
in front of the square moon. It stands free, on the branch or on an edge. Without room to stand free, it is
not there. The app icon, which the bird fills, stays.

### 4. The branch keeps its meaning

The branch still keeps the trace of the grids played: its flowers are the days of the week, one open flower
for each day played, a bud for the others, as the row of the week says. A flower stands whole, alone or by
two. The line of the branch does the work, not the number of flowers.

Amendment (2027-01-02): every flower of the site is the same cherry flower: five petals apart, each with a notch
at its tip, small folds around five stamens and a small heart. The former one, five petals over five others, could
be any flower. Its shapes are in one place, `design-system/look/blossom.ts`: `BLOSSOM.outline` is the whole flower in
one line, for a flat one, a hole or a stamp, and `BLOSSOM.petal` one petal. Found clues, the branch, the
week, the calendar, the flower of two words and the wait of « Vérifier » all take them there. A bud is oval and slimmer.

### 5. Sun and moon tell the hour

One square tells the hour by its height, its colour and its shape, so that the four are told apart without
colour:

| Ambience | Height | Look |
|---|---|---|
| Matin | low, half behind the far hill | vermilion |
| Après-midi | high, small | gold |
| Soir | low on the other side, large, sinking behind the hill | orange |
| Nuit | high | a cream crescent, a few square stars |

Never rays. Never a red shape alone in the middle of a pale empty ground. Never brighter than the button.
The pictures of the ambience setting follow the same table. The moon no longer shows its real phase.

### 6. What a colour means

| Colour | Meaning | Since ADR-0129 |
|---|---|---|
| Rose | acts, marks what was played, the word in hand | kept |
| Pollen | the daily grid, what is for subscribers, a letter of the solution | kept |
| Green | custom grids and checking; also the clues, the ground and the text | kept |
| Violet | multiplayer, and the clues of a word its author chose | kept |
| Blue | nothing any more: joining with a code takes the violet of multiplayer | changed |

The eight seats keep their hues and their ink, in brighter tones: the two closest, orange and sand, stand further
apart, and the ring is a little darker to stay at 3:1 on each (§7). Night is pine green, no longer blue. Paper is
cream, ink is dark green. The values live in `paperRoles.ts`, and screens still ask for a role.

### 7. New roles

- **Text on a dark ground.** Under the scene the page is made of dark green sheets, on which titles and links
  lie. Day text cannot be read there, so `groundText` and `groundFocus` serve what lies on `ground`,
  `groundMid` and `groundDeep`. One focus colour cannot reach 3:1 on both cream and that green.
- **The grid has its own ink.** Its cells stay light at night, unlike cards. They take `cellInk`, `cellWord`
  and `cellAction`, which do not follow the text and the action of the page.

### 8. Type

Rowdies for titles and grid letters, in place of Fredoka; it is under the OFL. Nunito stays for the interface,
and so does the clue font of §11, with its widths and its computed lines.

Amendment (2027-01-01): the name is a drawing, no longer text. Its letters, from the outlines of Rubik Black
(OFL), are cut in the arrow feathers of the wing (§2), in two close tones, both 3:1 on the sky and the page; the
holes of the « o » are cells and the second « r » is the arrow of a clue, of plain paper. There is a small
drawing up to about 200 px wide and a large one from about 250 px. The stronger contrast, the colours of the
device and the printed sheet take the letters without feathers. The name alone never brings a second bird.

### 9. The states of a cell

Each state has a shape as well as a colour:

| State | Colour | Shape |
|---|---|---|
| Cursor | solid rose | a darker rose line |
| Word in hand | pale rose | rose line all around; a found letter keeps its own colour under it |
| Waiting, empty or written | paper | green line |
| Right | pale green | the same green line; a leaf with the stronger contrast or the colours of the device |
| From the solution or a hint | pollen | ochre line, diamond |
| Wrong | pale vermilion | a line inside the cell, a folded corner with a cross |
| Clue in hand | pale rose | rose line, dark words |
| Clue found | no cell | a cherry flower on the board |

Amendment (2027-01-01): every cell at rest has the same shape, a line of 2 px and the same shade, clue cells included; a
state changes the colour of the cell, never its outline. Before, the line was the sign of a found letter, and cells with and
without it looked cut differently.

A clue whose words are all found gives way to a flower, violet when its author chose the word. It is not green: the
found letters, the clues to answer and the found clues no longer share one hue. The clue is never lost: it comes back in its
cell while its word is in hand, or under a mouse, and screen readers always have it. A word with a revealed letter gives
no flower, and its clue stays written on pale green. The solution of a grid keeps every clue in words.

### 9 bis. The picture of a finished grid

The picture is a part of the grid played, never the whole in small: at most six columns by five rows, with
the cells, clues and arrows of the board. The part is always the same for a grid, around two whole words
that cross. A word cut by its edge stays empty. After a group game each letter has the colour of its
finder, and the part shows as many finders as it can. A race not finished shows an empty board, for a
picture tells no word of a grid still to play. « Revoir la grille » opens the whole grid.

### 10. Contrast floors

| What | Usual | « Contraste renforcé » |
|---|---|---|
| Words, on each ground they lie on | 4.5:1 | 7:1 |
| Rings, icons, lines that tell a state | 3:1 | 3:1 |

A unit test reads every role in the four ambiences, with and without the stronger contrast, and fails on a role
that no list names. The clue of an author stays under 3:1 against the green ones (1.6:1): both carry pale
words at 4.5:1, which leaves no room for more. « Mot signé » in the clue panel still says it in words.

### 11. Replaced in place, piece by piece

- The new look takes the place of the old one: no switch, no second palette, no copy of the old drawings.
  A drawing leaves the repository in the change that replaces it.
- Colours and type change first, for the whole site at once. Screens are redrawn after, one at a time,
  and each stays readable in between.
- The rules of use, saved grids and accounts are out of reach of all these changes.

## Alternatives

- **A second look built behind a constant until one switch.** Rejected: each shared component would have to
  look right twice, and what is not live can break without anyone being told. It would spare players a
  site half redrawn; the site is a pre-alpha with very few of them.
- **A switch for the player or a share of the players.** Rejected: every visit would download two sets of
  styles, drawings and fonts, and the first image would have to wait for the choice.
- **A long-lived branch.** Rejected: it would drift away from a site that changes every day.

## Consequences

- For some days the site is half old, half new: rounded shapes and the old scenery under the new colours.
- Going back means reverting each piece, not one line.
- The scenery is drawn in more shapes than today: pages grow by some kilobytes, more so if the drawings
  for a phone and for a computer are both in the page. Rowdies has fixed weights only: two
  are cut for the site (400, 700), 17.6 kB together. A page with a grid also keeps Fredoka, for its clue.
- The grid is a light surface in a dark page at night, brighter than today.
- Every drawing is code to maintain by hand, for four ambiences.
- What answers a touch on the sun has to be drawn again, since it has no rays to turn.
- No server, schema or authorization change; no threat-model impact.

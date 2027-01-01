# ADR-0129: Cherry-tree day — design system, ambiences and home hub

## Status

Accepted. Amends ADR-0072 (palette, shapes), ADR-0086 (player colours) and
ADR-0088 (night values, theme setting).
Amended by ADR-0138 (cut paper): colours, sky, type, shapes, bird and scenery.

## Context

The site gained modes and pages faster than it gained character: the daily
grid, custom grids, multiplayer games and started grids compete on the home
page, and a navigation bar carries two destinations. Colours are chosen screen
by screen, and the dark theme is one flat green. The redesign (issue #1843)
needs shared rules before any screen changes.

## Decision

### 1. One idea: a day in the cherry tree

The sky tells the hour, the tree keeps the trace of the grids played, and paper
stays light for reading and writing. The branch, the flowers and the bird are
decoration: never focusable, never the only carrier of information.

### 2. Colour families

| Family | Stops |
|---|---|
| Plumage | 50 `#FDF1F5` · 100 `#F9DCE5` · 300 `#EFA3BA` · 500 `#D45D83` · 600 `#BE4970` · 800 `#7A2444` |
| Feuillage | 50 `#EFF8F2` · 100 `#DDF0E5` · 200 `#C4E5D3` · 400 `#7FB59B` · 600 `#35705A` · 800 `#214B40` |
| Pollen | 50 `#FEF8E6` · 100 `#FAEBBE` · 300 `#F2CF6E` · 500 `#E0AC36` · 700 `#7D5A0F` · 800 `#4A3D0C` |
| Ciel | 50 `#EEF7FB` · 100 `#D9ECF6` · 300 `#A9D3EC` · 500 `#5FA3D3` · 700 `#2B6793` · 800 `#1F3550` |
| Crépuscule | 50 `#F3F1F9` · 100 `#E1DDF0` · 300 `#ABA2CF` · 600 `#665688` · 800 `#3B315A` · 900 `#221D3B` |
| Papier | 0 `#FFFDF8` · 100 `#F8F3E6` · 200 `#EDE6D2` · 400 `#B9AF95` · 700 `#5F5A42` · 800 `#4C4824` |

One colour, one meaning: pink acts and marks what was played, pollen is the
daily grid and subscriber content, green is custom grids and checking, violet is
multiplayer, blue is joining with a code.

**Amendment 2026-12-29.** Inside a grid a player made, violet also marks the
clues of the words that player chose (§10). The two never meet: a multiplayer
game is never played on such a grid.

### 3. Roles, not colours

Screens ask for a role; no screen picks a colour itself. What lies behind
everything is the background of the ambience (§4).

| Role | Day | Night | Used for |
|---|---|---|---|
| surface | `#FFFFFF` | `#2A3556` | cards, sheets |
| soft surface | `#F8F3E6` | `#35426A` | quiet buttons, fields |
| text | `#214B40` | `#FBF6E9` | titles, content |
| secondary text | `#4C4824` | `#C9D2E6` | details |
| line | `#DDF0E5` | `#3D4A70` | separators |
| action / on action | `#BE4970` / `#FFFFFF` | `#EFA3BA` / `#3A1226` | main button, progress |
| soft action | `#F9DCE5` | `#6A4568` | current word |
| check / on check | `#35705A` / `#FFFFFF` | `#7FC2A3` / `#10291F` | confirm |
| marker / on marker | `#F2CF6E` / `#3A2F08` | same | daily grid, subscribers |
| error / soft error | `#A8391F` / `#FBE4DB` | `#FFB09B` / `#5A2B2B` | message, wrong letter |
| focus | `#1F3550` | `#F2CF6E` | keyboard outline |

The lowest text contrast in this table is 4.8 by day and 6.6 at night.
Existing `ws.*` names stay while screens still use them; their values move to
this table.

### 4. Four ambiences, two sets of roles

| Ambience | Hours | Sky | Background | Roles |
|---|---|---|---|---|
| Matin | 5–12 | `#FBE3C4 #FCEFD8 #DCEFE1` | `#F6F0DC #D3E8D6` | day |
| Après-midi | 12–18 | `#8CC1E8 #B4D9EF #DDEFF2` | `#CDE9DA #BBE0CD` | day |
| Soir | 18–22 | `#E79C6E #D98A8E #C7A9C4` | `#F0E0E0 #DAD2E4` | day |
| Nuit | 22–5 | `#1F3550 #252E49 #2B2742` | `#1F3550 #221D3B` | night |

An ambience changes only the sky, what sits on it, and the background, so
cards, sheets and the grid keep two versions to maintain. `data-theme` keeps selecting the roles; `data-ambiance`
selects sky, what sits on it, and background. Both are set before first paint.

What sits directly on the sky has its own roles, because the evening sky is too
dark for the day action colour and too warm for the day text:

| Role | Matin, Après-midi | Soir | Nuit |
|---|---|---|---|
| sky text | `#214B40` | `#0F2A22` | `#FBF6E9` |
| sky action / on sky action | `#BE4970` / `#FFFFFF` | `#FFFFFF` / `#A83A60` | `#FFFFFF` / `#A83A60` |

On the home page the sky is not a block but the background of the whole page: one
gradient from the top of the sky down to the ground, with no edge, at the back.
Three distances show while it scrolls: the content, with the branch and the
bird, at full speed; the sky at about a third of it; the sun, the moon and the
stars almost still, gone before the first title reaches them. CSS moves them
(scroll timelines); without that, or with reduced motion, they stand still.
Without a graphics card the processor draws the whole sky again at each step. So it
stays cheap to draw (30 December 2026): a plain colour behind the gradient, whole
pixels, and a page on its own layer, whose words move without being painted again.
Titles and links laid directly on this background take the sky text colour,
which reads on every part of the gradient in the four ambiences.

- The setting is « Selon l'heure » (default) or one fixed ambience, stored under
  `wordsparrow.theme`; without it, the former `bliss.theme` is read.
- A stored `sombre` reads as Nuit and a stored `clair` as Après-midi, so a past
  choice is kept. Anything else reads as « Selon l'heure ».
- The hour is the device's. The operating-system scheme is still not consulted.
- The ambience never changes while a grid is open; it updates on the next screen.
- The greeting follows the real hour, whatever the ambience.

### 5. Type, shape, motion

Fredoka for titles and grid letters, Nunito for the interface, Hanken Grotesk
inside clue cells. Spacing 4, 8, 12, 16, 24, 32, 48. Radii 10 (cell, key),
16 (button), 22 (card), 30 (sky). Motion 120 ms (press), 220 ms (page, sheet),
420 ms (a flower opens), 1.6 s once (a finished grid). Under
`prefers-reduced-motion` everything appears without moving. Icons are Phosphor:
filled for a mode, outlined for a tool.

### Words

The site speaks to the player as « tu »: titles, sentences, windows. The label
of a button is what the player asks for, so it says « je »: the button
« Résilier mon abonnement » opens the window « Résilier ton abonnement ? ». The
change of person is intended.

The cards of « Jouer autrement » on the home page are the exception (29 December
2026): each one starts with an order, « Joue à plusieurs », « Joue à l’infini »,
« Compose ta grille ». « Joue à l’infini » makes a new grid at will: it says what
the padlock keeps, and stays true as settings are added. It holds because nothing
counts these grids: a player makes one at a time, as many as they like. The title
says it all, with no line under it, and the page a card opens to make a grid
bears the same name; « sur mesure » only describes a grid already made.

The three are equals: on a phone they are three tiles in a row, and turn into
three rows when the text is large for the width, never two and one.

A computer has room for a fourth, « Rejoins un ami », right after « Crée une
partie »: it leads straight to the page that asks for the code. A phone does not
show it, nor does a screen reader find it there: the sheet offers the same.

Where « Rejoins un ami » is not shown, the card to play together creates nothing by
itself: it opens a sheet with « Crée une partie » and « Rejoins un ami ». A guest who
comes to join a friend presses that card first, and would otherwise find themselves
in a game of their own. Where « Rejoins un ami » stands beside it, the choice is
already on the screen: the card is titled « Crée une partie », and a press creates
the game. One width decides for the two cards, the title and the press. Someone
signed out goes to a page instead, `/a-plusieurs`, which says that creating needs a
free account and that joining a friend needs none; once signed in they come back
to it, and still press before a game is created.

### Controls that stay while a page scrolls

The way back, the logo and the player's button stay in view, each on its own
ground, with no band behind them: a band of sky over the green page cuts it in
two. The page dissolves under them, blurred and never tinted: a tint shows as a
band wherever the background has another colour. On the home page the words
vanish into the same sky, drawn once more above them. Nothing else stays: the title
of a page leaves. At the top of the page the controls lie on the sky. `floating.ts`
holds the three styles; a new page takes them from `SkyPage`.

The way back stands in the margin, 12 px from the content, as soon as the window
leaves room for it: over a white card its white ground would melt into the card,
and it would hide the start of the lines passing under it. The title then takes
the edge of the content. Without that room it goes 4 px past the content.

### What answers the pointer

Everything that can be pressed answers the same way. A veil fades in between its
ground and what is drawn on it, a little stronger while pressed; a card's shadow
deepens too. Nothing moves: an element that lifts makes its words tremble and its
edge flicker under the pointer. The veil is rose on a surface, dark on a strong
button by day, light at night. A picture to choose gets a ring instead, and a
link inside a text an underline. Only a real pointer hovers, so a tap leaves
nothing behind. `focusable` in `homeStyles.ts` brings the veil and the focus ring
together: the ring goes around the veil, which can be wider than the words, and in a
card that holds a single line both take the shape of the card.

"Nothing moves" is about the pointer; a press amends it. The veil is there at once, since a short tap would be
over before one that fades in, and what has its own ground (`sinks`: a button, a
card, a tile to choose) goes in to 97 % of its size. A line inside a card, a word
that leads somewhere, the keys and the cells of a grid keep still. The finger
does not lose what it holds: the touch area keeps its size. Under reduced motion
only the veil answers.

What cannot be pressed yet (30 December 2026) keeps readable words and is never faded: at
55 % the label of « Créer ma grille » fell to 2.25:1, on a button that says what is missing.
A main button takes a pale rose ground and dark rose words, the reverse at night; a quiet
one keeps a pale neutral ground, and words alone or a line of a card only soften their
ink. All read at 4.5:1, at 7:1 with « Contraste renforcé ». The three looks are in
`notReady.ts`. Arrows and icons alone may still fade. With forced colours, where a
ground says nothing, the ink is `GrayText`.

A request is another state. The button pressed and those held with it say `aria-busy`
and keep exactly their look: half a second of another colour is a blink.

### Rounded shapes under words

With the same edge, a shape with rounded corners looks set back from the title
above it. It therefore goes past the words, never the other way:

| Shape | Past the words |
|---|---|
| card, picture tile, icon in a rounded square, switch | 3 px |
| wide button, field in the same column | 4 px |
| large circle, like the portrait | 5 px |
| row of days, small key or cell | 1 px |

A shape that takes the whole width goes past on both sides; one held by an edge
goes past on that side. Its visible edge counts, a pale ground included, and
words are measured from their first stroke. Words under a shape are set in by the
same amount. Shapes in one column share one edge, and what is centred stays
centred. `cardPastWords`, `pastWords` and `rowPastWords` hold the values.

### Motion

Durations and easings are tokens in `panda.config.ts`; a new animation takes
them and never writes its own.

| Duration | | For |
|---|---|---|
| `geste` | 120 ms | the answer to a finger or a pointer, a window going away |
| `passage` | 220 ms | a sheet, a window or a page coming or going |
| `eclosion` | 420 ms | a flower opens |
| `fete` | 1.6 s | once, a finished grid, or a touch on the sun, the moon, the house or the stream of the garden |

| Easing | For |
|---|---|
| `arrive` | what comes in: fast, then settles |
| `part` | what goes away: slow, then fast |
| `rebond` | a flower, the bird and its family at the door, nothing else |

- What goes away never takes longer than what comes in.
- `prefers-reduced-motion` is set in the tokens and nowhere else: each duration
  becomes 1 ms, not 0, so that the end of an animation is still announced to the
  code that waits for it. A loop has to be stopped by its own style instead,
  since at 1 ms it would flicker.
- « Réduire les animations » in the settings starts on what the device asks for and
  follows it; once the player touches it, their choice wins, in both directions.
  Following the device stays the default (WCAG 2.3.3): only an explicit request
  brings the animations back. The choice is `data-motion` on `<html>`, `reduced` or
  `full`, set in `index.html` before the first paint. Styles read the device and the
  choice through `_motionReduce`, the code through `reducedMotion()` in `motion.ts`;
  nothing else asks the device.
- A new question over the page is a `Sheet`, and the screens that still draw
  their own move to it. The finger pulls it down by its head, and it leaves from
  where the finger let it go; its words scroll without moving it. On a computer
  it is a window in the middle.
- A page gone on to comes in lightly: its words slide in by 28 px on a sky that
  is already there. On the way back, by the button, the browser or the phone's
  own gesture, nothing moves and the page is at the height it was left. The first
  page of a visit, the home and the grid never slide in.
- The shapes kept for what is still to come breathe together, five times, then
  keep still. What was waited for fades in at the same place; what was there at
  once, or before its shape could be seen, does not move.
- What nobody expected comes in under what is already there, never above it, and
  a list takes no more room than was kept for it until the next visit.
- A short message rises from the bottom, and goes away faster than it came.
- When the player picks an ambience, the sun or the moon sets, the other rises
  and the light changes under them. A press made meanwhile ends the change and
  counts. The sky never changes this way on its own.
- The home has two moments, and neither delays a press. Once a day at most, the
  sun comes up, the flowers open one after the other and the bird flies in;
  `index.html` decides before the first paint, so that the bird is never there
  before it flies in. The first home after today's grid is finished opens its
  flower, and the bird leaves it the place. Neither plays on the way back. The
  bird hops when it is touched.
- The sun and the moon answer a touch too, once, on every page that shows them, in one
  `fete`: the sun turns its rays, swells in the morning and bows in the evening; the moon
  fills, dozes and rocks. They stand behind the page: a press on anything over them stays
  its own, and nothing hints at them (29 December 2026).

### 6. The home page is the hub

There is no navigation bar in the target design. Home leads everywhere; other
pages have a back button. The bar leaves each page when that page is redesigned.
The privacy, legal, terms and help links stay visible on the home page.

On a computer (from 1024 px; 29 December 2026) every row of the home stands on
the same four columns, 16 px apart: the week and « Reprends » take two each (§18),
« Jouer autrement » four, or two under the week. The cards of a row are as tall
as each other, even a single game beside the week. A row with fewer cards stays
on the left: a card drawn out to fill the row would look like another kind of card.
The order in the page is the order on the screen at every width, without
CSS that reorders, so that the Tab key and a screen reader follow what is seen.

### 7. Player colours

Eight fixed colours, one per seat, replace the hue derived from the player:
`#A5CB7C #FBE27F #8FCBEF #E0B3F2 #FBB887 #BDF6DC #B0B6C6 #CDBB93`, with
`#214B40` as ink. Pink is reserved for the current word. Every player sees the
same colour for the same seat. It ships with the multiplayer screens. A letter
found in a shared game takes the plain colour of its finder's seat, in every
ambience: mixed into the cell, eight colours can no longer be told apart. The
players stay on one low row on a phone, so that eight of them never cover the
grid.

### 8. Accessibility (ADR-0050)

- Touch targets are at least 44 px; for a switch, the whole row.
- State never relies on colour alone: a finished day is a flower, a started one
  a ring, a confirmed letter carries a leaf, a wrong one a cross.
- In a multiplayer grid a found letter shows its author by colour; the clue panel
  names the author when the word is selected.
- On a touch screen, what can be pressed answers around its shape too (`touchRoom`),
  up to half the way to its neighbour, so no two rooms run into each other.
  Neighbours closer than 8 px have their container set the gap. A message lying
  over controls lets the finger through its words.

### 9. Order of release

Colours, ambiences and home; `/grilles`; account and settings; subscription and
multiplayer; the play screen, then the grid itself (§10).

### 10. The grid and its phone panel

On a 390 × 664 px phone, a whole 15 × 12 grid gives 20 px cells and clues of
about 3 px: no drawing makes them readable. So the two views have two jobs.

- **Close view, to play.** Cells of 56 px. The grid opens on it and follows the
  word being written; a player who moves the grid is not pulled back until they
  write or choose another word. With reduced motion it jumps instead of gliding.
- **Whole view, a map.** Pressing a cell goes back to the close view there. Clues are
  drawn at every size (31 December 2026): hidden under 40 px, they made players look for
  the smallest size that still showed them. A size chosen between the two views stays,
  unless its cells are under 24 px, too small for a finger. On a computer the grid stays whole, with its clues, for as
  long as the cells are at least 44 px.
- **A hand slides the grid past its edges** (31 December 2026). A thumb at the foot of a
  phone does not reach the first rows and columns, so a drag may bring any cell to the
  middle of the frame, on all four sides, and the grid stays where it was left. Closer, a
  pinch or a wheel keeps the point under it; further away, it adds no empty space. The
  whole grid stays centred.
  - The site adds no empty space: opening, coming close and the whole view keep the grid
    in its frame, and a change of size keeps at most the space there was;
    undone, it gives the same view back.
  - While there is some, a cell written, erased or pressed in view moves nothing, nor does
    a clue pressed beside it, even with the rest of the word out of view. A word chosen
    from the panel or with the keyboard is shown with its clue. When the site has to move, it comes back within bounds
    in the direction it moves only: a row slid down to the thumb stays there along its word.
  - Rejected: a permanent margin above the first row takes room from every grid and helps
    neither the first columns nor a hand held another way.
  - Rejected: a spring that pulls the grid back takes the cell away as the thumb leaves the
    grid to press it, and adds a movement nobody asked for.
  - Rejected: a grid that opens lower shows fewer rows to everyone, and the first rows are
    out of reach again after one drag or one word.
- **On arrival, ready to write.** The next cell of the clue on show is in hand, along
  its word, on a phone as on a computer, alone or together: a key writes there. It is
  taken once, without moving the view; a dialog open over the grid keeps the focus, and
  a finished grid opens with no cell in hand. On a phone the cells are read-only, so its
  own keyboard stays away. This amends step 9 of the manual script of ADR-0050, where
  the focus stayed on the page.
- **The arrow keys stop on a definition** that has a word left to find, other than the
  one in hand; it is framed in pink and the panel shows that word, where a letter goes.
  From there, an arrow takes the word that leaves its way, or goes straight on. When the
  only word left leaves the way the arrow points, there is no choice to offer: the cursor
  goes straight to its first open cell, written or not (29 December 2026). Letters
  and definitions already found are passed over. With nothing left straight ahead, the
  cursor goes to the nearest open cell on that side: no arrow leads to a dead end.
- **The way out with a keyboard** (29 December 2026). For Tab the grid is one stop, the
  letter in hand, and it comes last, after the menu, the clue panel and the buttons;
  on a touch screen the keys on screen follow it, so that a screen reader goes from the
  clue to the grid. Once inside, Tab and Shift+Tab go from word to word. Escape goes to « Retour »,
  so that Escape then Enter leaves the page; Escape again, from any control, comes back
  to the same letter. What is open over the page takes Escape first. A finished grid
  keeps its stop, for those who read it with a screen reader. This amends step 2 of the
  manual script of ADR-0050, where Tab met the grid before the controls.

This section is the target, not a description of the code of 28 December 2026. It
replaces the 5 px gap, the arrow tabs drawn on clue cells, the
unequal split of a cell, the monospaced grid letters, the tool row above the clue
panel, and the opening on the whole view.

Sizes are for a 56 px cell and scale with it:

| Element | Rule |
|---|---|
| Space between cells | 2.5 px, half of the former 5 px: the room goes to the cells |
| The same space everywhere | 2 px, in place of the 2.5 px above. Cells and spaces are whole pixels of the player's screen, and the grid at rest is drawn at a scale that puts its cells a whole number of those pixels apart; up to half of its margins make room for it. A fraction makes the browser draw some spaces a pixel wider than others (29 December 2026) |
| Edge of a letter cell | 1.5 px at its foot and on its right, in whole pixels of the screen, so that rows and columns look equally far apart; none on a definition (29 December 2026) |
| Clue text | centred, 13, 11.5, 11 or 10 px; 9 px only when nothing else fits |
| Broken word | only when the whole clue does not fit at 11 px |
| Arrow | leaves the clue cell, where a yellow tab carries it today, for the first cell of the answer: a thin stroke |
| Current clue | pink like its word, alone when the cell holds two clues |
| Clue of a word its author chose | violet where the site's are green, on its half only when the cell holds two; lighter by day and darker at night once found, like the green. The clue panel says « Mot signé Camille », on its top edge, so that nothing moves: never told by colour alone (29 December 2026) |
| Current word | a pink line of 2 px around each of its letters, in place of their edge, and around a word shown on a white card: its pale ground alone is 1.3 by day and 1.0 at night against an empty cell. It takes no room, so no letter moves; the cell of the cursor stays solid pink, without a line (30 December 2026) |
| Confirmed letter in the current word | keeps its colour, with a pink ring of 2 px; 4 px where the cursor is, as on a definition (29 December 2026) |

The phone panel holds the clue with the letters of its word, then the keyboard.
The button that changes view sits in the keyboard row, under the thumb, because
it is used all the time in the close view. « Vérifier » sits in the header, away
from the letters: it rests for 30 minutes, so a slip costs a lot. In a shared
game the players take that place, on one row up to eight.

A computer has its own keys, so it never shows these, however narrow the window
is, or however far the page is zoomed in: they took the height the grid needs
(30 December 2026). « A computer » is `pointer: fine`, a mouse or a trackpad
first; a tablet given a mouse still puts the finger first and keeps the keys.
The button that changes view then stands beside the clue.

In a window of a computer under 1024 px, the grid is never lower than three
whole cells: under that, near 300 % on a common screen, the page scrolls
instead, the clue stays at its foot, and the cell in hand is brought between the
two at each move (30 December 2026).
The wheel then scrolls the page, and zooms with Ctrl only. From 1024 px the
column beside the grid scrolls, never the page. A page under a finger does not
scroll, whatever its height.

On a phone on its side (a finger first, wider than high, 560 px wide or more,
under 450 px high) the clue and the keys stand beside the grid, not under it: one
under the other they left it no whole cell (30 December 2026). An upright phone
in a split screen and a small tablet keep them under it. They take the right half, 390 px at
most, about the width they have on a phone held upright, so the grid always has
half or more. The keys go from 44 px down to 36 px high where the clue would
touch them. The play screen stays clear of the notch on both sides.

### 11. The font of the clues (amends §5)

A clue is read in a cell of 26 to 56 px, so its font is chosen for the most
letters per line that stay legible: Fredoka narrowed to 80 % of its width, weight
560, the family already used for titles and letters. It is a fixed cut of 14.7 KB,
`wordsparrow-clue.woff2`, built by `scripts/fonts/clue_font.py` along with a table
of character widths.

Its « a » and « æ » come from Google Sans Flex (30 December 2026). From afar the
round « a » of Fredoka reads as an « o », and Fredoka has no other one. Fonts made
for low vision (Atkinson Hyperlegible, Luciole) are wider: in the same cell they
are set smaller and, on blurred drawings compared by calculation, not with
readers, do no better. Encode Sans Condensed did best there but lost the rounded
look. The borrowed « a » stays about a tenth thinner than its neighbours, for at
their weight its bowl fills in. A heavier font takes more room, so one clue in ten
is set a size smaller; none goes under the smallest size there was.

The clue beside the grid shows the same « a », from a file of 1.5 KB that holds
that letter alone. Titles, buttons and typed letters keep Fredoka as it is. Both
files carry another name than Fredoka and both copyright notices, under the OFL,
and come with a grid only.

The size and the lines of a clue are computed from that table, never measured on
the page: a clue does not move when the font arrives, and every browser cuts words
in the same place.

This takes the place of the Hanken Grotesk of §5, and of the measuring that fitted
it, in the change that draws the grid with it. Until then §5 stands as written.

### 12. The grid in motion

A grid takes some 150 letters, so what answers a letter lasts a `geste` and never
keeps the next one waiting: the cursor moves first, the animation follows.

| Gesture | Motion |
|---|---|
| Key pressed | goes down at once, comes back up in a `geste`; this amends "keep still" above for the on-screen keys only |
| Letter written | settles into its cell, `geste` |
| Letter erased | shrinks and fades, `geste`; its cell is already free |
| Word confirmed | the whole word rises letter by letter, letters already green included, and turns green, a leaf grows on each new one, `passage`; the cursor is already in the next word |
| Two words from one letter | the same from that letter outwards, and a flower opens there, `eclosion` |
| Wrong word | its letters lean once, `eclosion`, and a few words say so; nothing is erased |
| « Vérifier » | one diagonal pass: the right letters turn green with a leaf; the wrong ones turn red, lean and carry a cross until they are written again |
| « Vérifier » at rest | a flower gains its five petals over the 30 minutes, `eclosion`, beside the minutes left; no running seconds |
| « Vérifier » back | its icon opens once, `eclosion` |
| Grid finished | the board becomes its picture and goes to its place, `eclosion`; flowers open and the green leaves in rings around the last letter, then the title and the bird, one `fete` in all. A press or a key shows the end at once. Not played for a grid opened again. Since 2026-12-31 the title comes first, at once, for it is what is read: only the picture and the bird take their time |
| Letter of another player | fades in, `passage` |
| Cursor of another player | a ring of 3 px in the colour of their seat, with their initial and a small point towards their next letter, glides from cell to cell, `passage`; their word is no longer tinted |
| Word of another player | its colour and its leaves fade in along the word, `passage`; all at once while the player is writing. Nothing rises, nothing vibrates; the score of the finder pops, `passage` |
| Another word | its pink unfolds in reading order, and the clue comes from the side of the word just left, `geste` |

- The player chooses what vibrates: nothing, what they achieve (the default: a word,
  two words, the finished grid), or each key as well. The choice is not offered on a
  device that cannot vibrate.
- Only `transform` and `opacity` move. A cell that changes colour takes its new
  face at once, under its former one, which fades.
- A confirmed cell carries a leaf for as long as the grid is open: its colour is
  not the only sign.
- `src/ui/lib/motion.ts` plays them on the tokens. With reduced motion it plays
  nothing.

« Vérifier » at rest can be pressed (29 December 2026): the time left opens a tip about
arrow-word clues, another one each time, and a link to all of them on the help page. This is
when a stuck player has nothing else to ask for, and it takes no room from the grid. A small
book on its corner says so, never a light bulb, which promises a hint; the panel opens on
« Astuce de mots fléchés ». No tip solves a clue of the grid.

This tip is withdrawn (29 December 2026): the time left is text again, with nothing to press.
« Aide », on the game card and in the menu of the game, already leads to every tip; a second
mark for the same thing in the header reads as clutter.

**« Comment on joue » (31 December 2026)** is the name of that link in the menu of a grid, where it comes
first: a player who meets arrow words for the first time looks for the rules, not for help, and the
home already names the same page so. The page starts with the rules and also holds tips, keys and the
contact. The game card of a computer keeps « Aide », since the longer name does not fit beside its
other tools at 1024 px, as do « Toi » and the footer. A received grid offers « Comment on joue »
beside the report (ADR-0132).

### 13. The cursor stays on a found word (29 December 2026, amends §12)

This replaces « the cursor is already in the next word » in the table of §12. In an
arrow-word grid a player picks words here and there, zone by zone. Being sent to
another place by the grid is brutal, so **the cursor never leaves a word by itself**:
not for a word the player completes, one found by another player, a hint or
« Vérifier », in any kind of grid. There is no setting for it. The word takes its
colour, the view does not move, and the player chooses what comes next.

- What the player asks for still passes over what is found: Tab, Shift+Tab and the
  arrows of the panel go to the next word with an open cell, the arrow keys to the
  next open cell.
- On a found word, letters and erasing do nothing. On a found letter of a word still
  open, a letter goes to the next open cell of that word.
- While a word is being checked, a letter typed at its end replaces the last one, as
  in a grid that confirms nothing. If the word was right, its letters come back when
  it locks: a cell is never locked with another letter than the one the server knows.
- A letter that fills the last empty cell of its word keeps the cursor on that cell, wherever it is in the
  word (31 December 2026): one letter too many then replaces only itself, as at the end of a word.
  A letter equal to the one in the next cell goes over it instead, and typing advances as usual from
  there: the rest of the word typed all the same changes nothing, and another word can be typed over. A
  slip on the first letter of a double therefore stays when the right letter follows, since it is also the
  next one. A full word written again from its start still advances cell by cell. A player who turned
  « Sauter les cases remplies » off goes to the next cell every time, as asked.

Rejected: holding the letters typed during the check to write them in the next word,
which only made sense with the jump, and a setting to jump or not.

**« Suivante » shows the way on (31 December 2026).** Since nothing else happens after a full
word, a newcomer waits. While the word in hand is full, « Suivante » in the clue panel takes
`ws.action`, and leads to the next word with an empty cell, from the last clue back to the first.

- *Colour only*: no motion, no fade, nothing said aloud, and it goes with the first letter erased.
  The name of the button becomes « Définition suivante à remplir », so that a screen reader hears
  where it leads.
- *It tells nothing about the word*: a right, a wrong and an unchecked one light it alike. It stays lit
  once the word is confirmed, since the next step is the same and a colour that left with the green
  would look like a verdict.
- *With no empty cell left* in another word, « Suivante » has its usual colour, name and order, which
  serves to read the grid again. So it does while a solution is read.
- *In a shared game*, only for the word whose last letter this player wrote: a word completed by
  another player, or whose author is no longer known after a reload, lights nothing (§12). In a race every
  letter is the player's own.
- « Précédente », Tab, Shift+Tab and Enter keep the order above, full words included: that is how a player
  comes back to a word to correct it.

Rejected: a line of words in the panel, which moves the grid or takes room for good, and going on
by itself, which is the jump this section removed.

### 14. The bird is a grid cell (29 December 2026)

The logo was a square bird and the mascot a round one: two characters. They are
now one drawing, `SparrowShapes`: a leaning cell with rounded corners, a beak
shaped like the head of an answer arrow, a tail in the colour of the text beside
it. The mascot adds two feet and a pale belly, too fine for the logo.

One bird per view. Where the bird stands in the scenery, the home page and the
share images, the brand is the name alone. The logo with its bird stays where
there is no scenery: app icon, browser tab, header of the other pages.

`pnpm og:images` draws the share images and the app icons, the latter from
`og/icons/`. The browser tab has its own drawing, `public/favicon-v2.svg`, on a grid of 16.

A new icon takes a new file name (`-v3`): browsers keep an icon by its address. Chrome on Android compares
the pictures instead: it keeps the installed icon when the new one differs by 11 % or more
(`WebApkUpdateManager.java`), and takes the new colours all the same. Only installing again shows a new drawing.

### 15. The sky stands behind every page (29 December 2026)

Away from the home, the sun was drawn over the page, inside the column of the
content. It now stands behind the page, as on the home, with the same three
distances.

- On a computer the sun or the moon stands beside the column, the stars in both
  margins. The words never lie on them, so they drift slowly and never
  fade. Beside a wide page there is room only at the height of the bar, whose
  veil would blur them: there the sun or the moon fades as on a phone.
- On a phone there is no margin: they stay beside the title and fade as soon as
  the page moves.
- A flowering bough rises from the bottom left corner, across from the sun, only
  beside the content where its margin leaves room: from 1,100 px next to a
  narrow column, from 1,400 px next to a wide one. It is full enough to fill that
  side by itself: nothing else is added there. The bird stays on the home.
- Below 1,100 px the same bough stands at the foot of a page that ends early,
  where 170 px or more are left. It never goes behind words or a card, and is
  never faded to fit: its flowers would turn grey. It is there with the first words
  and does not move: scenery never arrives after the page. A page still waiting for
  what it will hold shows none.
- Amended (30 December 2026): the two rules above are replaced. The bough at the
  foot depended on what the page held, and four corrections did not stop it from
  coming in after the words. There is now one bough, part of the sky, in the bottom
  left corner of the window. Its size follows the window alone, so it is in the
  first image and nothing on the page moves or hides it. The content passes over it.
  Below 1,400 px, where words may lie on it, it is 215 px wide and has colours of
  its own, all light by day and all dark by night: any text laid on the sky keeps
  its AA contrast on petals, wood and leaves. It is not faded: that turned the
  flowers grey. From 1,400 px it stands in the margin in its full colours. What it
  costs: at night, under light text, the petals are a deep pink, not a pale one.
  Only the three text colours are written on the sky itself; anything else, an error
  first of all (`errorOnSky`), brings its own ground.
- The colours of the sky stay as high on the page as before: small text sits on
  the pale part.
- With reduced motion, or in a browser without scroll timelines, all of it stays
  still.

### 16. The page « Toi » (30 December 2026)

A player opens it to change a setting more often than to read about their account,
so the settings come right after who they are: the figures, or « Garde ta
progression » for a guest, then the settings, the account and the subscription, the
help, and the legal texts. On a 390 px phone the settings start at 264 px, not 488.

- One order for every width. On a computer the first two stand in the left column,
  the account and the help in the right one; nothing is reordered by CSS, so the Tab
  key and a screen reader follow what is seen.
- Three rows help a player: « Aide », « Nous écrire », « À propos ». The legal texts
  are the small links of the home, at the foot: nobody looks for them by browsing,
  and they stay one press away.
- Nothing pushes the settings down once they are drawn: the card of an unknown
  visitor has the height of the guest's, figures that only another device knows wait
  for the next visit, and « Installer l'application » comes in under the help.

What it costs: a guest finds the subscription lower on a phone, at 882 px, not 288.

### 17. How the site is drawn, by choice (30 December 2026)

Two settings, « Contraste renforcé » and « Grands caractères », can be combined.
Neither is a theme: they add to the ambience of §4 and to the roles of §3, day and
night. They stand in the settings and in the menu of a grid, are kept on the device
(`wordsparrow.strongContrast`, `wordsparrow.largeText`) and set on `<html>` before the
first paint, so that nothing changes size or colour under the eyes of the player.
A setting is shown only once it works on every kind of grid.

**« Contraste renforcé »** follows `prefers-contrast: more` until the player chooses:

- each cell, clue and key has a line all around, over 7:1 on a cell, in place of the
  shade at its foot; the word in hand has a ring of 4 px, a found letter in hand 7 px;
- the clues to find are darker, the ones found paler, the clues of an author
  included; text in the grid is over 7:1;
- the rose, the secondary text and the separators are darker by day and paler at
  night, in the tokens, so that every page follows;
- the colours of the seats stay: they say who a player is.

Styles use `_strongContrast`, code `useDisplay`; neither asks for the media query itself.
The colours of the device (`forced-colors`) still win over it.

**« Grands caractères »** changes the grids alone. Off until the player chooses.

- The cells are 92 px on a computer, 104 px on a tablet held upright, 84 px laid down,
  74 px on a phone, 64 px on a low one or one on its side; a letter takes two thirds
  of its cell. The gaps and the whole pixels of §10 stay.
- The grid opens close and follows the word, on a computer and a tablet too. « Voir toute
  la grille » is one press away, and a press on the whole grid comes back close there.
  A grid that is whole at almost that size has no close view.
- The clue is 44 px on a computer, 38 px on a tablet, 25 px on a phone, three lines of a
  smaller size when it is long. Its card keeps one height, so the grid never moves.
- The keys on the screen take the width there is and their letters follow: 75 × 64 px on
  a tablet of 820 px held upright, where they were a block of 500 px in the middle, and
  52 px high on a phone, whose width was already full. The grid keeps five whole rows or
  more on a phone of 844 px, four on one of 640 px.
- On a tablet laid down the clue stands beside the grid, its arrows under the words, and
  the keys run under both, 48 px high: with the clue above them, the grid had four rows,
  not six.
- On a touch tablet, « Clavier » offers two places for the keys, shown by two pictures:
  « En bas », the default, which changes nothing, and « Sous les pouces », in two halves
  at both ends of the width, within 310 px of its edge, for a tablet held in both hands.
  Laid down, the clue goes over the left half and the grid takes the whole height between
  the two; upright, the clue and the grid stay above. The choice goes with or without
  « Grands caractères ». Phones and computers neither offer it nor follow it.
- A window of a computer lower than 320 px is a page zoomed in some four times: it
  already shows large letters, and one more size would leave no room for the grid.

Rejected: one zoom for the whole page, which the browser already has and which takes from
the grid what it gives to the buttons; a slider, whose every step would have to hold on
every screen.

### 18. « Reprends »: one list on the home (30 December 2026, amends §5 and §6)

What a player began stands in one list, « Reprends », grids and games together.
It replaces « À finir » and « Tes parties », whose separate rows showed three
portraits for seven players, let the week change width with the number of games,
and gave no sign that there was more.

**One list, two shapes.** Under 1024 px it is a row that runs past the right edge of
the screen; from 1024 px it is a notebook that fills half of the width. The width is
the one that already turns the home into columns, and shows « Rejoins un ami ». An
upright tablet (768 to 820 px) keeps the row: half of it is 352 px, where « Compose
ta grille » no longer holds on a line, and the row shows four cards and a half.

- *The row* scrolls natively and never by itself. The width of a card is computed so that
  one is always cut, from 320 px up. A card that takes the focus comes into view.
  With one or two cards nothing is cut: they fill the width.
- *The notebook* shows five lines, or four and the top of a fifth under « Voir les N ». The
  line that is cut is a drawing: neither the keyboard nor a screen reader meets it.

**Order.** Last played first: the player's own last letter in a grid, the last thing
that happened in a game, whoever did it. The order is taken when the page opens and
holds while it is open: what a friend plays meanwhile changes the words of its card,
never its place, and what arrives late goes to the end, before the days never opened.
What was just played is first on the way back, before any server has answered: a game
puts its own line up to date while it is open, and the device keeps the time of the last
letter of the sixty latest grids. Coming back, the row stands where it was left; if what was just played now comes first, it starts from there.

**What is in it.** Every daily grid with a letter in it and unfinished, every
custom grid not finished, even without a letter, every game not finished (a race until
the player is done with it), and the grids received by link that were begun on this
device. Not the grid of the day nor the one the
main button already opens, nor a finished game. A grid the player wrote is not in it:
they know its words, and « Tes grilles » holds it. Of a received grid the device keeps the id
and the size, never who made it, and forgets them when the grid was taken away. Signing out and « Effacer mes données »
forget all that the home keeps. A day kept for subscribers stays out,
as it did, unless the player had begun it. Missed days fill the empty places up to five, after
everything else; alone, their title is « À rattraper ».

**When there is little.** One to three lines: the notebook stands beside the week, as
tall as it, and « Jouer autrement » takes the row under them. Nothing at all: the week
and « Jouer autrement » take a half each. No empty block is ever drawn, and the week is
half of the width in every case. A guest's « Garde tes grilles » comes right after the
week.

**While it loads**, where the device keeps no list of games, the shape of the last visit is kept, and nothing moves. A player with
games waits for both sources, 3 s at most for the games: then the grids show, with one
place held for the games (also on a first visit, when nobody knows whether there are any), where « Impossible de charger tes parties » can be said. The
number in « Voir les N » is written once both have answered, never before.

**The games of the last visit** stay on the device (31 December 2026): the twelve latest
unfinished ones, with their progress, state, seats and colours, the id of the account or of the
guest's session they belong to, and the date that player was first seen here. No name, no title and no
join code, since what is about friends must not outlive their account. The game
being played brings its own line up to date; one that is left, or no longer exists, goes. The
list leaves the device with sign-out and « Effacer mes données ». An account's also goes on a visit
where nobody, or another account, is signed in; a guest's stays until somebody signs in.

They show at once with the grids, then the list corrects itself. « Partie à 3 » stands
where the names come.

- *Nothing takes nor leaves a place* once that list is drawn. What is no longer to be
  resumed keeps its line until the page is left, and says so: « Partie à 3, introuvable,
  finie ou quittée », or what it became. Closing the gap would bring the next line under a finger
  already on its way. What is new stands after everything else: at the end of the row on a phone,
  in « Voir les N » alone on a computer, where one more line would shrink the others.
- *Pressed before the correction*, a game that no longer exists opens « Partie introuvable »,
  one that was left says why it cannot be joined; both lead back to a home that has forgotten it.
- *A game without a host*, pressed before the correction, is taken over only once the server has told
  who is there and that it still has none; until then nothing is sent, for eight seconds at most.
- *Every line of words holds in the room kept for it*: a card that grew would push the week down.
- *The placeholders show instead* where nobody was ever known, once a session has had time to
  end (seven days), and as soon as the server names somebody else.
- *Without an answer* the list stays, and « Voir tout » says what could not be loaded.

**« Voir les N »** leads to `/grilles/en-cours`, one page for all of it: the same order, a
menu on each game to invite or leave, finished games under the rest for seven days. N
counts what is unfinished there, the grid of the day included. `/grilles/a-finir` and
`/grilles/multijoueur` lead to it. On a phone the link stands beside the title, before the row,
and once more at its end for the finger alone. The page no longer creates a game: the
home does, one press away.

**What a card says** is the same for all, on the home and on that page: a name, then how far
it is and when it was last played, « 60 %, hier ». A daily grid has its date for a name, and says
no other; a past one left unfinished says « 60 %, solution disponible » (ADR-0135). It is never
higher for that. A grid without a date is named by its kind and size, « Sur mesure, 9 × 7 ».

**Portraits.** A game shows the face of every player, eight at most, set in a square the
size of a small grid, each in the colour of their seat (§7).

## Alternatives

- **A dark or light choice only.** Rejected: it keeps the look flat and asks
  the player to choose something the hour already says.
- **Four full colour sets.** Rejected: twice the pairs to verify for contrast
  with little visible gain, since cards and grid look alike in the three light
  ambiences.
- **Readable clues in the whole view on a phone.** Rejected: at full width the
  cells reach 25 px and the clues 4 px.
- **Keep the navigation bar.** Rejected: with two destinations it takes room
  without helping.

## Consequences

- Players who never chose a theme see a dark site from 22:00 to 05:00.
- Until every screen is redesigned, new colours coexist with old layouts.
- Every colour pair keeps two values, checked for WCAG AA by the a11y suite.
- No server, schema or authorization change; no threat-model impact.

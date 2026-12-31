# Make a paper grid

A sheet to print and leave somewhere, with a number that opens the same grid on
the site for good (ADR-0136). At most 30 numbers exist, and a number is never
given to another grid.

## 1. Choose the day

Any daily that is over. Look for short clues: the sheet is read at arm's length.

## 2. Copy the grid

From `frontend/`, with the next free number:

```sh
ls public/grilles-papier
pnpm paper:copy <number> <YYYY-MM-DD>
```

The command prints the path of the file it wrote. It refuses today's grid and
later ones, a number already taken, and a thirty-first grid. It reads the public
API only and needs no secret.

A clue may be rewritten in the file (`text` of its cell) before printing, never
its word nor its letters. A report on a rewritten clue arrives without its word.
Do not rewrite after printing: the sheet and the site would differ.

## 3. Put it online before printing

Open a pull request with the new file alone, merge it, and wait for the deploy.
Then open `https://wordsparrow.io/papier/<number>` on a phone. Print only once
that page shows the grid.

## 4. Print

```sh
pnpm exec playwright install chromium   # once
pnpm paper:print <number> <place> <file.pdf>
```

`<place>` is the name the visits are counted under: 1 to 16 letters without
accents, digits or hyphens. It is only in the QR code. Keep it, and the PDF, out
of the repository. The command also gives the size of the smallest clue; below
8 pt, choose another day.

Print on A4, at 100 %: « Ajuster à la page » makes some lines thicker than
others. Scan one sheet before printing the rest.

## If a word has to go

Delete the file. Its number then answers that no grid has it, and offers
today's. Do not give the number to another grid: the sheets are still out there.

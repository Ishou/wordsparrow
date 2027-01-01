import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QrCode } from '@ark-ui/react/qr-code';
import { NAME_LARGE } from '../../src/design-system/components/Lockup/nameLarge.ts';
import type { PaperFile } from './paperFile.ts';
import { INK, onDots, round, sheetGrid } from './sheetGrid.ts';

// A4, laid down like the grid on the site.
const [WIDTH, HEIGHT, MARGIN] = [297, 210, 10.7];
const ROOT = join(import.meta.dirname, '..', '..');
const font = (...path: string[]) => `url(data:font/woff2;base64,${readFileSync(join(ROOT, ...path)).toString('base64')})`;

/** What the QR code opens: the grid itself, with the place the sheet is left at (ADR-0131). */
export function sheetAddress(number: number, place: string): string {
  if (!/^[a-z0-9-]{1,16}$/.test(place)) throw new Error('the place takes 1 to 16 letters without accents, digits or hyphens');
  return `https://wordsparrow.io/papier/${number}?de=${place}`;
}

const qrCode = (address: string) => renderToStaticMarkup(
  createElement(QrCode.Root, { value: address, encoding: { ecc: 'Q', border: 0 } }, createElement(QrCode.Frame, { className: 'qr', shapeRendering: 'crispEdges' }, createElement(QrCode.Pattern))),
);

// Black and white only: a printer without colours turns any other shade into dots.
const BIRD = `<svg class="bird" viewBox="-94 -72 188 150" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round">
<path d="M-10 48V70M14 48V70M-10 70H2M14 70H26M-10 70L-16 73M14 70L8 73" fill="none"/><g transform="rotate(-8)">
<path d="M-46 -6L-84 -22L-76 -4L-86 12L-46 14z" fill="${INK}"/>
<path d="M-38 -50H38Q50 -50 50 -38V14L14 50H-38Q-50 50 -50 38V-38Q-50 -50 -38 -50z" fill="#fff"/>
<path d="M50 14L14 50L11 17Q11 11 17 11z" fill="#fff"/>
<path d="M-41 -4H-4Q1 -4 0 1L-4 18Q-7 31 -20 36L-31 40Q-36 41 -37 36z" fill="${INK}" stroke="none"/>
<path d="M-32 7L-20 14L-8 7M-31 19L-20 26L-10 19" fill="none" stroke="#fff" stroke-width="4.2"/>
<path d="M48 -30L84 -9L48 6z" fill="#fff"/><path d="M48 -9H84"/>
<circle cx="22" cy="-23" r="11.5" fill="${INK}" stroke="none"/><circle cx="26" cy="-27" r="3.8" fill="#fff" stroke="none"/></g></svg>`;

const NAME = `<svg class="name" viewBox="0 -700 ${NAME_LARGE.width} 700" role="img" aria-label="WordSparrow" lang="en" fill="${INK}"><path d="${NAME_LARGE.word}${NAME_LARGE.sparrow}${NAME_LARGE.arrow}"/></svg>`;

/** The page to print, and the size in points of its smallest clue. Nothing on it gives a letter of the solution. */
export function sheetPage({ number, puzzle }: Pick<PaperFile, 'number' | 'puzzle'>, place: string): { readonly html: string; readonly smallest: number } {
  const grid = sheetGrid(puzzle);
  const [left, top] = [onDots(MARGIN), onDots((HEIGHT - grid.height) / 2)];
  const aside = left + grid.width + 5;
  const column = WIDTH - MARGIN - aside;
  const html = `<!doctype html><html lang="fr"><meta charset="utf-8"><title>WordSparrow, grille papier n° ${number}</title><style>
@font-face{font-family:Clue;font-weight:500;src:${font('src', 'design-system', 'fonts', 'wordsparrow-clue.woff2')}}
@font-face{font-family:Fredoka;font-weight:300 700;src:${font('node_modules', '@fontsource-variable', 'fredoka', 'files', 'fredoka-latin-wght-normal.woff2')}}
@page{size:${WIDTH}mm ${HEIGHT}mm;margin:0}*{box-sizing:border-box;margin:0}
body{width:${WIDTH}mm;height:${HEIGHT}mm;position:relative;background:#fff;color:${INK};font-family:Fredoka;font-weight:500;-webkit-print-color-adjust:exact}
body>*,aside>*{position:absolute}svg{display:block}.grid{left:${round(left)}mm;top:${round(top)}mm;overflow:visible}
aside{left:${round(aside)}mm;top:${round(top)}mm;width:${round(column)}mm;height:${grid.height}mm;text-align:center}aside>*{width:100%}
aside .bird{left:${round((column - 22) / 2)}mm;top:0;width:22mm;height:17.55mm}
.name{top:20.4mm;overflow:visible}
.kind{top:28.6mm;font-size:11pt;line-height:1.3}
.stuck{bottom:${round(column + 18.5)}mm;line-height:1.2;font-size:16.2pt;white-space:nowrap}.stuck small{display:block;margin-top:1.6mm;font-size:12.5pt;line-height:1.28}
.code{left:0;bottom:13mm;height:${round(column)}mm}.qr{width:100%;height:100%}
.address{bottom:0;font-size:9.2pt;line-height:1.3;white-space:nowrap}.address b{display:block;font-size:14pt;font-weight:600;line-height:1.35}
</style>${grid.svg}<aside>${BIRD}${NAME}
<p class="kind">Une nouvelle grille<br>chaque jour,<br>sans compte</p>
<p class="stuck">Tu bloques&nbsp;?<small>Révèle une lettre,<br>un mot ou toute<br>la grille.</small></p>
<div class="code">${qrCode(sheetAddress(number, place))}</div>
<p class="address"><b>Grille n° ${number}</b>wordsparrow.io/papier</p></aside></html>`;
  return { html, smallest: grid.smallest };
}

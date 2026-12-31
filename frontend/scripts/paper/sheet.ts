import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QrCode } from '@ark-ui/react/qr-code';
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

const BIRD = `<svg class="bird" viewBox="-25.8 -18.4 49.6 34"><g transform="translate(0 -1.6) rotate(-8)">
<path d="M-24.5 -3.5 L-11 -1 L-11 8.6 Z" stroke-width="2" stroke-linejoin="round" fill="${INK}" stroke="${INK}"/>
<path d="M13 -6.9 L22.6 -2.5 L13 1.9 Z" fill="#E3C65A" stroke="#E3C65A" stroke-width="1.4" stroke-linejoin="round"/>
<rect x="-14" y="-14.5" width="28" height="28" rx="8" fill="#D45D83"/>
<path d="M5.4 1.4 C5.4 6 0.6 8.6 -11 8 C-9 2 -5 -3 0.4 -3 C3.6 -3 5.4 -1.2 5.4 1.4 Z" fill="#B5416A"/>
<circle cx="7.6" cy="-6.4" r="3.3" fill="#fff"/><circle cx="8.2" cy="-6.2" r="1.9" fill="${INK}"/></g></svg>`;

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
aside .bird{left:${round((column - 24) / 2 - 0.4)}mm;top:0;width:24mm;height:16.45mm}
.name{top:19.4mm;font-size:16.2pt;line-height:1;letter-spacing:-.015em;white-space:nowrap}.name b{font-weight:600;color:#D45D83}
.kind{top:28.6mm;font-size:11pt;line-height:1.3}
.stuck{bottom:${round(column + 18.5)}mm;line-height:1.2;font-size:16.2pt;white-space:nowrap}.stuck small{display:block;margin-top:1.6mm;font-size:12.5pt;line-height:1.28}
.code{left:0;bottom:13mm;height:${round(column)}mm}.qr{width:100%;height:100%}
.address{bottom:0;font-size:9.2pt;line-height:1.3;white-space:nowrap}.address b{display:block;font-size:14pt;font-weight:600;line-height:1.35}
</style>${grid.svg}<aside>${BIRD}<p class="name">Word<b>Sparrow</b></p>
<p class="kind">Une nouvelle grille<br>chaque jour,<br>sans compte</p>
<p class="stuck">Tu bloques&nbsp;?<small>Révèle une lettre,<br>un mot ou toute<br>la grille.</small></p>
<div class="code">${qrCode(sheetAddress(number, place))}</div>
<p class="address"><b>Grille n° ${number}</b>wordsparrow.io/papier</p></aside></html>`;
  return { html, smallest: grid.smallest };
}

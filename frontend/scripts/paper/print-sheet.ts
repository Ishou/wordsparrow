// Draws the sheet of a paper grid (ADR-0136). Usage: pnpm paper:print <number> <place> <file.pdf>
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { fileName, type PaperFile } from './paperFile.ts';
import { sheetPage } from './sheet.ts';

const [number = '', place = '', target = ''] = process.argv.slice(2);
if (!/^[1-9]\d{0,3}$/.test(number) || !target.endsWith('.pdf')) throw new Error('usage: pnpm paper:print <number> <place> <file.pdf>');
const file = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', 'public', 'grilles-papier', fileName(Number(number))), 'utf8')) as PaperFile;
const { html, smallest } = sheetPage(file, place);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage();
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({ path: resolve(target), preferCSSPageSize: true, printBackground: true });
} finally {
  await browser.close();
}
process.stdout.write(`${resolve(target)}, smallest clue ${smallest} pt\n`);

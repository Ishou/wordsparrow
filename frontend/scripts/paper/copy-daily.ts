// Copies a finished daily into the file of a paper grid (ADR-0136). Usage: pnpm paper:copy <number> <YYYY-MM-DD>
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fileName, MOST_FILES, paperFile } from './paperFile.ts';

const API = 'https://api.wordsparrow.io';
const FOLDER = join(import.meta.dirname, '..', '..', 'public', 'grilles-papier');

export interface CopyOptions {
  readonly folder?: string;
  readonly fetch?: typeof globalThis.fetch;
  readonly now?: Date;
}

/** Writes the file and returns its path; throws, and writes nothing, when the copy is refused. */
export async function copyDaily(number: string, date: string, { folder = FOLDER, fetch = globalThis.fetch, now = new Date() }: CopyOptions = {}): Promise<string> {
  if (!/^[1-9]\d{0,3}$/.test(number)) throw new Error('the number must be between 1 and 9999');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) throw new Error('the day must be written YYYY-MM-DD');
  if (date >= now.toISOString().slice(0, 10)) throw new Error('only a day that is over can be copied');
  const path = join(folder, fileName(Number(number)));
  if (existsSync(path)) throw new Error(`number ${number} is taken: sheets already printed lead to it`);
  if (existsSync(folder) && readdirSync(folder).filter((name) => name.endsWith('.json')).length >= MOST_FILES) throw new Error(`there are ${MOST_FILES} paper grids already: see ADR-0136 §6`);
  const read = async (what: string) => {
    const response = await fetch(`${API}/v1/puzzles/${what}?date=${date}`);
    if (!response.ok) throw new Error(`${what} of ${date}: HTTP ${response.status}`);
    return response.json();
  };
  const file = paperFile(Number(number), await read('daily'), await read('daily/solution'), randomUUID());
  mkdirSync(folder, { recursive: true });
  writeFileSync(path, `${JSON.stringify(file)}\n`, { flag: 'wx' });
  return path;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [number = '', date = ''] = process.argv.slice(2);
  copyDaily(number, date).then(
    (path) => process.stdout.write(`${path}\n`),
    (error: unknown) => {
      process.stderr.write(`Refused: ${error instanceof Error ? error.message : String(error)}\n`);
      process.exitCode = 1;
    },
  );
}

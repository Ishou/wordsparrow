import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { copyDaily } from '../scripts/paper/copy-daily';
import { MOST_FILES, problemOf, type PaperFile } from '../scripts/paper/paperFile';

const NOW = new Date('2026-11-10T00:30:00Z');
const DAILY = {
  id: 'daily-id', title: 'Grille', language: 'fr', width: 3, height: 1, hintsAllowed: 3, hintsRemaining: 2, secondsUntilNextVerify: 60, gridNumber: 309, difficulty: 'facile', createdAt: '2026-11-01T00:00:00Z',
  cells: [
    { kind: 'definition', position: { row: 0, column: 0 }, clueId: 'c1', text: 'Avant do', arrow: 'right', separators: [] },
    { kind: 'letter', position: { row: 0, column: 1 } },
    { kind: 'letter', position: { row: 0, column: 2 } },
  ],
};
const LETTERS = [{ row: 0, column: 1, letter: 'S' }, { row: 0, column: 2, letter: 'I' }];
const SOLUTION = { puzzleId: 'daily-id', date: '2026-11-05', cells: LETTERS };

let folder: string;
const answering = (daily: unknown = DAILY, solution: unknown = SOLUTION) => vi.fn(async (url: string) => new Response(JSON.stringify(url.includes('/solution') ? solution : daily))) as unknown as typeof fetch;
const copy = (number: string, date: string, fetch = answering()) => copyDaily(number, date, { folder, fetch, now: NOW });

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'papier-'));
});

describe('copying a daily for a sheet (ADR-0136)', () => {
  it('keeps the grid and its letters under an id of its own, without what belongs to a day or a player', async () => {
    const text = readFileSync(await copy('12', '2026-11-05'), 'utf8');
    const file = JSON.parse(text) as PaperFile;
    expect(file).toMatchObject({ number: 12, dailyId: 'daily-id', letters: LETTERS, puzzle: { width: 3, height: 1, cells: DAILY.cells } });
    expect(file.puzzle.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(Object.keys(file.puzzle)).not.toEqual(expect.arrayContaining(['gridNumber']));
    expect(text).not.toContain('2026-11-05');
  });

  it.each([['2026-11-10', 'today'], ['2026-11-11', 'tomorrow']])('refuses %s, %s, without asking for it', async (date) => {
    const fetch = answering();
    await expect(copy('12', date, fetch)).rejects.toThrow('only a day that is over');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('never gives a number to another grid', async () => {
    const path = await copy('12', '2026-11-05');
    const before = readFileSync(path, 'utf8');
    await expect(copy('12', '2026-11-06')).rejects.toThrow('number 12 is taken');
    expect(readFileSync(path, 'utf8')).toBe(before);
  });

  it.each([['0', '2026-11-05'], ['012', '2026-11-05'], ['10000', '2026-11-05'], ['../1', '2026-11-05'], ['12', '2026-02-30'], ['12', '5 novembre']])('refuses « %s » for « %s »', async (number, date) => {
    await expect(copy(number, date)).rejects.toThrow('must be');
    expect(readdirSync(folder)).toEqual([]);
  });

  it('writes nothing when the day changed between its grid and its solution, or when a letter is missing', async () => {
    await expect(copy('12', '2026-11-05', answering(DAILY, { ...SOLUTION, puzzleId: 'other' }))).rejects.toThrow('same version');
    await expect(copy('12', '2026-11-05', answering(DAILY, { ...SOLUTION, cells: LETTERS.slice(1) }))).rejects.toThrow('does not fill');
    expect(readdirSync(folder)).toEqual([]);
  });

  it(`stops at ${MOST_FILES} grids`, async () => {
    for (let n = 1; n <= MOST_FILES; n += 1) writeFileSync(join(folder, `${n}.json`), '{}');
    await expect(copy('31', '2026-11-05')).rejects.toThrow('ADR-0136');
  });
});

describe('the paper grids of the site', () => {
  const shipped = join(__dirname, '..', 'public', 'grilles-papier');
  const names = existsSync(shipped) ? readdirSync(shipped) : [];

  it('are a handful, each whole and with an id of its own', () => {
    expect(names.length).toBeLessThanOrEqual(MOST_FILES);
    const files = names.map((name) => ({ name, file: JSON.parse(readFileSync(join(shipped, name), 'utf8')) as PaperFile }));
    for (const { name, file } of files) expect([name, problemOf(file)]).toEqual([`${file.number}.json`, null]);
    expect(new Set(files.map(({ file }) => file.puzzle.id)).size).toBe(files.length);
  });
});

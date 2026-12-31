import { gameDay } from '@/ui/grids/gamesModel';
import type { ResumeGrid } from '@/ui/home/homeModel';
import { t } from '@/ui/i18n';

const KINDS = { custom: 'home.started.custom', received: 'home.resume.received' } as const;

/** A day by its date, a sheet by its number, any other grid by its kind and size. */
export function gridName(grid: ResumeGrid): string {
  if (grid.kind === 'received' && grid.paper !== undefined) return t('paper.play.title', { number: grid.paper });
  return grid.kind === 'daily' ? grid.title : `${t(KINDS[grid.kind])}, ${grid.title}`;
}

/** Like a game's: how far it is, then when it was last played; a day has its date for a name, and says that it can be read to the end (ADR-0135). */
export function gridDetail(grid: ResumeGrid, now: Date, short = false): string {
  if (grid.pct === 0) return t('home.started.todo');
  const more = grid.kind === 'daily'
    ? !grid.today && t('home.started.solution').toLowerCase()
    : grid.playedAt !== undefined && gameDay(new Date(grid.playedAt).toISOString(), now, short);
  return more ? `${grid.pct} %, ${more}` : `${grid.pct} %`;
}

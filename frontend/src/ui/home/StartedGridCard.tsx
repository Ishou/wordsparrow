import { Link } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import { t } from '@/ui/i18n';
import type { StartedGrid } from './homeModel';
import { focusable, raised } from './homeStyles';

const card = css({ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0, padding: '12px 14px', borderRadius: '18px', bg: 'ws.surface', color: 'ws.text', fontFamily: 'wsUi', textDecoration: 'none', boxShadow: 'wsCard', lg: { padding: '18px 20px', borderRadius: '22px' } });
const body = css({ flex: 1, minWidth: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', columnGap: '14px', rowGap: '7px', alignItems: 'center', lg: { gridTemplateColumns: 'minmax(0, 1fr)', rowGap: '3px' } });
const name = css({ gridColumn: '1', fontSize: '15px', fontWeight: 'black', lineHeight: '20px' });
const kindLine = css({ display: 'none', lg: { display: 'block', fontSize: '13px', fontWeight: 'bold', lineHeight: '18px', color: 'ws.textMuted' } });
const solutionLine = css({ '&&': { display: 'block', gridColumn: '1', fontSize: '13px', fontWeight: 'bold', lineHeight: '16px', color: 'ws.textMuted', lg: { lineHeight: '18px' } } });
const phoneKind = css({ lg: { display: 'none' } });
const track = css({ gridColumn: '1', height: '6px', borderRadius: '3px', bg: 'ws.actionSoft', overflow: 'hidden', lg: { display: 'none' } });
const fill = css({ display: 'block', height: '100%', borderRadius: '3px', bg: 'ws.action' });
const progress = css({ gridColumn: '2', gridRow: '1 / span 2', fontSize: '14px', fontWeight: 'black', lineHeight: '19px', color: 'ws.action', lg: { gridColumn: '1', gridRow: 'auto' } });
const thumb = css({ flex: 'none' });
const clueFill = css({ fill: '#4F6E5C', _dark: { fill: '#7FA08E' } });
const letterFill = css({ fill: '#E586A4' });
const emptyFill = css({ fill: '#F2EDDA', _dark: { fill: '#46557E' } });

const CLUES = [0, 2, 4, 10, 13, 17, 20];
const LETTERS = Array.from({ length: 25 }, (_, i) => i).filter((i) => !CLUES.includes(i));

export function Thumb({ pct }: { readonly pct: number }) {
  const filled = LETTERS.slice(0, Math.round((pct / 100) * LETTERS.length));
  return (
    <svg className={thumb} width="53" height="53" viewBox="0 0 53 53" aria-hidden="true">
      {Array.from({ length: 25 }, (_, i) => (
        <rect key={i} x={(i % 5) * 11} y={Math.floor(i / 5) * 11} width="9" height="9" rx="2" className={CLUES.includes(i) ? clueFill : filled.includes(i) ? letterFill : emptyFill} />
      ))}
    </svg>
  );
}

const hasSolution = (grid: StartedGrid): boolean => grid.kind === 'daily' && !grid.today && grid.pct > 0;

export const startedKind = (grid: StartedGrid): string => t(hasSolution(grid) ? 'home.started.solution' : grid.kind === 'daily' ? 'home.started.daily' : 'home.started.custom');

export function playSearch(grid: StartedGrid): { readonly date?: string; readonly grille?: string } {
  if (grid.kind === 'custom') return { grille: grid.puzzleId };
  return grid.today ? {} : { date: grid.date };
}

/** A grid to go back to; at 0 % it is one to catch up on. */
export function StartedGridCard({ grid, kind = startedKind(grid) }: { readonly grid: StartedGrid; readonly kind?: string }) {
  const state = grid.pct > 0 ? `${grid.pct} %` : t('home.started.todo');
  return (
    <Link
      to="/play"
      search={playSearch(grid)}
      preload="intent"
      className={cx(card, focusable, raised)}
      aria-label={t('home.started.aria', { title: grid.title, kind: kind.toLowerCase(), progress: state })}
    >
      <Thumb pct={grid.pct} />
      <span className={body}>
        <span className={name}>
          {grid.title}
          {grid.kind === 'custom' ? <span className={phoneKind}>, {kind.toLowerCase()}</span> : null}
        </span>
        <span className={cx(kindLine, hasSolution(grid) && solutionLine)}>{kind}</span>
        <span className={track}><span className={fill} style={{ width: `${grid.pct}%` }} /></span>
        <span className={progress}>{state}</span>
      </span>
    </Link>
  );
}

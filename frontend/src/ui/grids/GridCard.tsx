import { css, cx } from 'styled-system/css';
import type { ResumeGrid } from '@/ui/home/homeModel';
import { focusable, raised } from '@/ui/home/homeStyles';
import { GridLink } from '@/ui/resume/GridLink';
import { gridDetail, gridName } from '@/ui/resume/gridWords';
import { Thumb } from '@/ui/resume/Thumb';
import { CardFace } from './CardFace';
import { fullDay } from './gridsText';

const card = css({ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0, padding: '12px 14px', borderRadius: 'wsCardSmall', bg: 'ws.surface', color: 'ws.text', fontFamily: 'wsUi', textDecoration: 'none', boxShadow: 'wsCard', lg: { minHeight: '99px', padding: '18px 20px', borderRadius: 'wsCard' } });

/** A grid to go back to. */
export function GridCard({ grid, now, todayIso }: { readonly grid: ResumeGrid; readonly now: Date; readonly todayIso: string }) {
  return (
    <GridLink grid={grid} className={cx(card, focusable, raised)}>
      <CardFace picture={<Thumb pct={grid.pct} />} name={grid.kind === 'daily' ? fullDay(grid.date, todayIso) : gridName(grid)} detail={gridDetail(grid, now)} />
    </GridLink>
  );
}

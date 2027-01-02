import { useRef, useState } from 'react';
import { css, cx } from 'styled-system/css';
import type { GridModeration, GridReportReason, RemovedGrid, ReportedGrid } from '@/application';
import { t, type MessageKey } from '@/ui/i18n';
import { relativeTimeFr } from '@/ui/lib/relativeTimeFr';
import { deep, quiet } from '@/ui/page/pageStyles';
import { inCard, Settled } from './ClueCard';
import { dayFr, gridName, GridSheet, type GridDone } from './GridSheet';
import { card, foot, footRow, harmful, headLine, muted, small, why, word } from './reportStyles';

const REASON = { insult: 'reports.grid.insult', private_person: 'reports.grid.privatePerson', sexual_or_violent: 'reports.grid.sexualOrViolent', other: 'reports.reason.other' } as const satisfies Record<GridReportReason, MessageKey>;
const DONE = { filed: 'reports.grid.filed', removed: 'reports.grid.removed', restored: 'reports.grid.restored', erased: 'reports.grid.erased' } as const satisfies Record<GridDone, MessageKey>;
const unbroken = css({ whiteSpace: 'nowrap' });

/** A grid of a player: reported and to be judged, or removed and to be put back. */
export function GridCard({ grid, moderation }: { readonly grid: ReportedGrid | RemovedGrid; readonly moderation: GridModeration }) {
  const self = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<GridDone | null>(null);
  const [stuck, setStuck] = useState(false);
  const name = gridName(grid);
  const reports = 'reports' in grid ? grid.reports : [];
  const count = reports.reduce((sum, report) => sum + report.count, 0);
  const putBack = () => moderation.restore(grid.id).then(() => { setDone('restored'); setStuck(false); }, () => setStuck(true));
  return (
    <article ref={self} className={card} data-testid="moderated-grid">
      <div className={headLine}>
        <h3 className={word}>{name}</h3>
        {count > 1 ? <span className={cx(muted, unbroken)}>{t('reports.times', { count })}</span> : null}
      </div>
      {reports.length > 0 ? <p className={cx(why, harmful)}>{reports.map((report) => (reports.length > 1 && report.count > 1 ? `${t(REASON[report.reason])} (${report.count})` : t(REASON[report.reason]))).join(', ')}</p> : null}
      <p className={muted}>{[grid.name ? t('reports.grid.by', { author: grid.authorName }) : null, 'keptUntil' in grid ? t('reports.grid.kept', { day: dayFr(grid.keptUntil) }) : relativeTimeFr(grid.lastReportedAt)].filter(Boolean).join(', ')}</p>
      <div className={foot}>
        {done ? <Settled key={done} action={done === 'removed' ? { label: t(stuck ? 'reports.retry' : 'reports.grid.putBack'), onClick: () => void putBack() } : undefined}>{t(stuck ? 'reports.grid.stuck' : DONE[done])}</Settled> : (
          <div className={footRow}><button type="button" className={cx(small, reports.length > 0 ? deep : quiet)} onClick={() => setOpen(true)} aria-label={t('reports.grid.read.what', { what: name })}>{t('reports.grid.read')}</button></div>
        )}
      </div>
      <GridSheet grid={grid} reported={reports.length > 0} moderation={moderation} open={open} onClose={() => setOpen(false)} onDone={setDone} finalFocusEl={() => inCard(self.current)} />
    </article>
  );
}

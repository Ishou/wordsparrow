import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import type { AuthoredPuzzles } from '@/application';
import { NOOP_ANALYTICS, trackAuthoredOpened, type AnalyticsPort } from '@/application/analytics';
import type { Puzzle } from '@/domain';
import { focusable } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { GridPicture } from '@/ui/page/GridPicture';
import { button, primary, textButton } from '@/ui/page/pageStyles';
import { ResultLayout, ResultLine } from '@/ui/page/ResultLayout';
import { SkyPage } from '@/ui/page/SkyPage';
import { ReportGridSheet } from './ReportGridSheet';

const quietRow = css({ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', whiteSpace: 'nowrap' });
// A link is a line of text: its words would stand above those of the button beside it.
const tall = css({ display: 'flex', alignItems: 'center' });

/** What opens from the link: who made the grid, and one button to play it. */
export function ReceivedScreen({ puzzle, authoredPuzzles, analytics = NOOP_ANALYTICS, onPlay }: { readonly puzzle: Puzzle; readonly authoredPuzzles?: AuthoredPuzzles; readonly analytics?: AnalyticsPort; readonly onPlay: () => void }) {
  const [reporting, setReporting] = useState(false);
  useEffect(() => trackAuthoredOpened(analytics), [analytics]);
  const name = puzzle.authored?.name;
  const signed = t('authored.received.title', { author: puzzle.authored?.authorName ?? '' });
  return (
    <SkyPage backTo="/" wide>
      <ResultLayout title={name ?? signed} holds={name === undefined ? undefined : t('authored.received.waiting')} facts={<ResultLine>{name === undefined ? `${puzzle.width} × ${puzzle.height}` : signed}</ResultLine>} picture={<GridPicture puzzle={puzzle} />} prominent>
        <button type="button" className={cx(button, primary)} onClick={onPlay}>{t('authored.received.play')}</button>
        <div className={quietRow}>
          <Link to="/aide" className={cx(textButton, focusable, tall)}>{t('home.howTo')}</Link>
          <button type="button" className={cx(textButton, focusable)} onClick={() => setReporting(true)}>{t('authored.received.report')}</button>
        </div>
      </ResultLayout>
      <ReportGridSheet puzzleId={puzzle.id} authoredPuzzles={authoredPuzzles} open={reporting} onClose={() => setReporting(false)} />
    </SkyPage>
  );
}

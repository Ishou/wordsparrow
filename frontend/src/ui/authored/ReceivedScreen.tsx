import { useEffect, useState } from 'react';
import { cx } from 'styled-system/css';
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

const NOBODYS: ReadonlySet<string> = new Set();

/** What opens from the link: who made the grid, and one button to play it. */
export function ReceivedScreen({ puzzle, authoredPuzzles, analytics = NOOP_ANALYTICS, onPlay }: { readonly puzzle: Puzzle; readonly authoredPuzzles?: AuthoredPuzzles; readonly analytics?: AnalyticsPort; readonly onPlay: () => void }) {
  const [reporting, setReporting] = useState(false);
  useEffect(() => trackAuthoredOpened(analytics), [analytics]);
  return (
    <SkyPage backTo="/" wide>
      <ResultLayout title={t('authored.received.title', { author: puzzle.authored?.authorName ?? '' })} facts={<ResultLine>{puzzle.width} × {puzzle.height}</ResultLine>} picture={<GridPicture puzzle={puzzle} letters={[]} own={NOBODYS} />} prominent>
        <button type="button" className={cx(button, primary)} onClick={onPlay}>{t('authored.received.play')}</button>
        <button type="button" className={cx(textButton, focusable)} onClick={() => setReporting(true)}>{t('authored.received.report')}</button>
      </ResultLayout>
      <ReportGridSheet puzzleId={puzzle.id} authoredPuzzles={authoredPuzzles} open={reporting} onClose={() => setReporting(false)} />
    </SkyPage>
  );
}

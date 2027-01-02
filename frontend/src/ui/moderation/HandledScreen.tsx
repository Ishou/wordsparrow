import { useRef, useState } from 'react';
import { cx } from 'styled-system/css';
import { reopenSignalement, SurveyUndoFailed, type CorrectionClient } from '@/application/correction';
import type { SurveyClient } from '@/application/survey';
import { t } from '@/ui/i18n';
import { relativeTimeFr } from '@/ui/lib/relativeTimeFr';
import { button, danger, errorText, quiet } from '@/ui/page/pageStyles';
import { Sheet } from '@/ui/page/Sheet';
import { SkyPage } from '@/ui/page/SkyPage';
import { inCard, Settled } from './ClueCard';
import { GridCard } from './GridCard';
import { Nothing, ReportList, useLoaded } from './ReportList';
import { handledByClue, REASON, type HandledClue } from './reportsModel';
import type { ReportsScreenProps } from './ReportsScreen';
import { afterGrids, card, clue, foot, footRow, headLine, muted, sections, small, why, word } from './reportStyles';

function HandledCard({ handled, surveyClient, correctionClient }: { readonly handled: HandledClue; readonly surveyClient: SurveyClient; readonly correctionClient?: CorrectionClient }) {
  const self = useRef<HTMLElement>(null);
  const [asking, setAsking] = useState(false);
  const [state, setState] = useState<'handled' | 'busy' | 'reopened'>('handled');
  const [failure, setFailure] = useState<string | null>(null);
  const acted = handled.decision === 'action';
  const reopen = async () => {
    setState('busy');
    setFailure(null);
    const [first, ...others] = handled.reportIds;
    try {
      if (acted && correctionClient) await reopenSignalement({ correctionClient, surveyClient }, { reportId: first!, oldClueText: handled.clue, owner: handled.owner });
      else await surveyClient.undoSignalement(first!);
      await Promise.all(others.map((id) => surveyClient.undoSignalement(id)));
      setState('reopened');
      setAsking(false);
    } catch (error) {
      setState('handled');
      setFailure(t(error instanceof SurveyUndoFailed ? 'reports.reopen.half' : 'reports.failed'));
    }
  };
  const close = () => { if (state !== 'busy') setAsking(false); };
  return (
    <article ref={self} className={card} data-testid="handled-clue">
      <div className={headLine}><h3 className={word}>{handled.word ?? t('reports.word.unknown')}</h3><span className={muted}>{t(acted ? 'reports.done.handled' : 'reports.done.filed')}</span></div>
      <p className={clue}>{handled.clue}</p>
      <p className={why}>{handled.reasons.map((reason) => t(REASON[reason])).join(', ')}</p>
      <p className={muted}>{relativeTimeFr(handled.triagedAt)}</p>
      {acted && !correctionClient ? null : (
        <div className={foot}>
          {state === 'reopened' ? <Settled>{t('reports.done.reopened')}</Settled> : <div className={footRow}><button type="button" className={cx(small, quiet)} onClick={() => { setFailure(null); setAsking(true); }} aria-label={t('reports.reopen.what', { what: handled.word ?? handled.clue })}>{t('reports.reopen')}</button></div>}
        </div>
      )}
      <Sheet open={asking} onClose={close} role="alertdialog" title={t('reports.reopen.title')} description={t(acted && handled.owner ? 'reports.reopen.acted' : 'reports.reopen.filed')} finalFocusEl={() => inCard(self.current)}>
        {failure ? <p className={errorText} role="alert">{failure}</p> : null}
        <div className={footRow}>
          <button type="button" className={cx(button, quiet)} onClick={close} disabled={state === 'busy'}>{t('reports.cancel')}</button>
          <button type="button" className={cx(button, acted ? danger : quiet)} onClick={() => void reopen()} disabled={state !== 'handled'} aria-busy={state === 'busy' || undefined}>{t('reports.reopen')}</button>
        </div>
      </Sheet>
    </article>
  );
}

/** What was decided, and the way back. */
export function HandledScreen({ surveyClient, correctionClient, gridModeration }: ReportsScreenProps) {
  const grids = useLoaded(async () => (await gridModeration?.removed()) ?? []);
  const clues = useLoaded(() => surveyClient.listHandledSignalements().then(handledByClue));
  return (
    <SkyPage title={t('reports.history')} backTo="/signalements" wide>
      <div className={sections}>
        {clues.items.length === 0 && grids.items.length === 0 ? <Nothing>{t('reports.history.none')}</Nothing> : null}
        <ReportList name={t('reports.grids.removed')} loaded={grids} keyOf={({ id }) => id}>{(grid) => <GridCard grid={grid} moderation={gridModeration!} />}</ReportList>
        <div className={afterGrids} hidden={grids.items === 'loading'}><ReportList name={t('reports.clues')} loaded={clues} keyOf={({ key }) => key}>{(handled) => <HandledCard handled={handled} surveyClient={surveyClient} correctionClient={correctionClient} />}</ReportList></div>
      </div>
    </SkyPage>
  );
}

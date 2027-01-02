import { useEffect, useRef, useState, type ReactNode } from 'react';
import { css, cx } from 'styled-system/css';
import type { CorrectionClient } from '@/application/correction';
import type { SignalementDecision, SurveyClient } from '@/application/survey';
import { t, type MessageKey } from '@/ui/i18n';
import { relativeTimeFr } from '@/ui/lib/relativeTimeFr';
import { deep, quiet, textButton } from '@/ui/page/pageStyles';
import { ClueSheet, type Done } from './ClueSheet';
import { REASON, type ReportedClue } from './reportsModel';
import { useCorrectionProgress } from './useCorrectionProgress';
import { card, clue, foot, footRow, harmful, headLine, muted, settled, small, why, word } from './reportStyles';

const unseen = css({ srOnly: true });
const DONE = { corrected: 'reports.done.corrected', deleted: 'reports.done.deleted', blocked: 'reports.done.blocked' } as const satisfies Record<Done, MessageKey>;

/** What takes the place of the buttons of a card, and the focus they had. */
export function Settled({ children, action }: { readonly children: ReactNode; readonly action?: { readonly label: string; readonly onClick: () => void } }) {
  const line = useRef<HTMLDivElement>(null);
  useEffect(() => { line.current?.focus({ preventScroll: true }); }, []);
  return <div ref={line} tabIndex={-1} data-settled="" role="status" className={settled}><span>{children}</span>{action ? <button type="button" className={textButton} onClick={action.onClick}>{action.label}</button> : null}</div>;
}

/** Where the focus goes once a sheet closes: what was just decided, or the button that opened it. */
export const inCard = (card: HTMLElement | null) => card?.querySelector<HTMLElement>('[data-settled], button') ?? null;

/** A reported clue, from the reading to the proof that it is settled, without moving the others. */
export function ClueCard({ reported, surveyClient, correctionClient }: { readonly reported: ReportedClue; readonly surveyClient: SurveyClient; readonly correctionClient?: CorrectionClient }) {
  const self = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<'open' | 'busy' | 'filed' | Done>('open');
  const [failed, setFailed] = useState<'file' | 'undo' | 'decision' | null>(null);
  const [shown, setShown] = useState(reported.clue);
  const [correctionId, setCorrectionId] = useState<string | null>(null);
  const { progress, error } = useCorrectionProgress(correctionClient!, correctionId);
  const all = (act: (id: string) => Promise<void>) => Promise.all(reported.reportIds.map(act));
  const decide = (decision: SignalementDecision) => all((id) => surveyClient.decideSignalement(id, decision));

  const file = () => {
    setState('busy');
    setFailed(null);
    decide('dismiss').then(() => setState('filed'), () => { setState('open'); setFailed('file'); });
  };
  const undo = () => all((id) => surveyClient.undoSignalement(id)).then(() => { setState('open'); setFailed(null); }, () => setFailed('undo'));
  const close = () => decide('action').then(() => setFailed(null), () => setFailed('decision'));
  const done = (what: Done, id: string, text?: string) => {
    setState(what);
    setCorrectionId(id);
    if (text) setShown(text);
    void close();
  };

  const what = reported.word ?? reported.clue;
  const patched = error ? null : progress?.backfillStatus === 'done' ? t('reports.grids.done', { count: progress.gridsPatched }) : t(progress?.backfillStatus === 'failed' ? 'reports.grids.failed' : 'reports.grids.running');
  return (
    <article ref={self} className={card} data-testid="reported-clue">
      <div className={headLine}>
        <h3 className={word}>{reported.word ?? t('reports.word.unknown')}</h3>
        {reported.count > 1 ? <span className={muted}>{t('reports.times', { count: reported.count })}</span> : null}
      </div>
      <p className={clue}>{shown}</p>
      <p className={cx(why, reported.harm && harmful)}>{reported.reasons.map(({ reason, count }) => (reported.reasons.length > 1 && count > 1 ? `${t(REASON[reason])} (${count})` : t(REASON[reason]))).join(', ')}</p>
      {reported.notes.map((note) => <p key={note} className={why}>{t('reports.note', { note })}</p>)}
      <p className={muted}>{[reported.mine ? t(reported.count > 1 ? 'reports.mine.among' : 'reports.mine') : null, reported.where, relativeTimeFr(reported.latestAt)].filter(Boolean).join(', ')}</p>
      <div className={foot}>
        {failed ? <span role="alert" className={unseen}>{t('reports.failed')}</span> : null}
        {state === 'open' || state === 'busy' ? (
          <div className={footRow}>
            {correctionClient && reported.owner ? <button type="button" className={cx(small, deep)} onClick={() => setOpen(true)} aria-label={t('reports.correct.what', { what })}>{t('reports.correct')}</button> : null}
            <button type="button" className={cx(small, quiet)} onClick={file} disabled={state === 'busy'} aria-label={t(failed === 'file' ? 'reports.retry.what' : 'reports.file.what', { what })}>{t(failed === 'file' ? 'reports.retry' : 'reports.file')}</button>
          </div>
        ) : state === 'filed' ? <Settled action={{ label: t(failed ? 'reports.retry' : 'reports.cancel'), onClick: () => void undo() }}>{t('reports.done.filed')}</Settled>
          : failed === 'decision' ? <Settled key="retry" action={{ label: t('reports.retry'), onClick: () => void close() }}>{t('reports.done.notFiled', { done: t(DONE[state]) })}</Settled>
            : <Settled>{[t(DONE[state]), patched].filter(Boolean).join(', ')}</Settled>}
      </div>
      {correctionClient && reported.owner ? <ClueSheet clue={reported.clue} owner={reported.owner} gridToOpen={reported.gridToOpen} correctionClient={correctionClient} open={open} onClose={() => setOpen(false)} onDone={done} finalFocusEl={() => inCard(self.current)} /> : null}
    </article>
  );
}

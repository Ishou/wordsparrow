import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import { t } from '@/ui/i18n';
import { useToast } from '@/ui/components/primitives';
import { focusRing, veil } from '@/ui/home/homeStyles';
import { button, errorText, field, fieldLabel, primary, quiet, rowPastWords } from '@/ui/page/pageStyles';
import { Sheet } from '@/ui/page/Sheet';
import { useLastCell } from './useLastCell';
import { useReportClue } from './useReportClue';
import { ReportRateLimitedError } from '@/application/survey';
import type { ReportReason, ReportSurface, SurveyClient } from '@/application/survey';

const REASONS: readonly ReportReason[] = [
  'mot_offensant',
  'definition_offensante',
  'erreur_sens',
  'erreur_grammaire',
  'definition_revele',
  'ambigu',
  'trop_facile',
  'trop_difficile',
  'autre',
];

const reasonLabelKey = {
  mot_offensant: 'signalement.reason.mot_offensant',
  definition_offensante: 'signalement.reason.definition_offensante',
  erreur_sens: 'signalement.reason.erreur_sens',
  erreur_grammaire: 'signalement.reason.erreur_grammaire',
  definition_revele: 'signalement.reason.definition_revele',
  ambigu: 'signalement.reason.ambigu',
  trop_facile: 'signalement.reason.trop_facile',
  trop_difficile: 'signalement.reason.trop_difficile',
  autre: 'signalement.reason.autre',
} as const;

const fieldset = css({ '--under': '0px', border: 0, padding: 0, margin: 0, display: 'flex', flexDirection: 'column' });
const legend = css({ padding: 0, marginBottom: '6px', fontSize: '15px', fontWeight: 'black' });
const reasonRow = cx(veil, css({
  '--veil': 'token(colors.ws.action)', display: 'flex', alignItems: 'center', gap: '12px', minHeight: '44px', marginInline: '-12px', paddingInline: '12px', borderRadius: 'wsRow', cursor: 'pointer', fontSize: '16px', lineHeight: '20px',
  '&:has(input:focus-visible)': { outline: '3px solid token(colors.ws.focus)', outlineOffset: '-2px' },
  '&:has(input:checked)': { bg: 'ws.surfaceSoft', fontWeight: 'bold' },
}));
const radioInput = css({ flex: 'none', width: '20px', height: '20px', margin: 0, accentColor: 'token(colors.ws.action)', outline: 'none' });
const noteField = css({ minHeight: '84px', paddingBlock: '12px', resize: 'vertical', lineHeight: '24px' });
const notice = css({ margin: 0, fontSize: '14px', lineHeight: '20px', color: 'ws.textMuted' });
const noticeLink = cx(focusRing, css({ color: 'ws.text', fontWeight: 'black', textDecoration: 'underline', borderRadius: '6px' }));
const actions = cx(rowPastWords, css({ display: 'flex', flexWrap: 'wrap', gap: '10px', '& > button': { flex: '1 1 7em', width: 'auto' } }));

export interface ReportClueSheetProps {
  readonly surveyClient?: SurveyClient | null;
  readonly surface: ReportSurface;
  readonly clueText: string;
  readonly puzzleId?: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

export function ReportClueSheet({ surveyClient, surface, clueText, puzzleId, open, onOpenChange }: ReportClueSheetProps) {
  const { report } = useReportClue(surveyClient ?? null);
  const { show } = useToast();
  const lastCell = useLastCell();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [note, setNote] = useState('');
  const [failure, setFailure] = useState<string | null>(null);

  const change = (next: boolean) => {
    if (!next) {
      setReason(null);
      setNote('');
      setFailure(null);
    }
    onOpenChange(next);
  };
  const close = () => change(false);

  const submit = async () => {
    if (!reason || submitting) return;
    setSubmitting(true);
    setFailure(null);
    try {
      await report({
        clueText,
        reason,
        surface,
        note: note.trim() || undefined,
        puzzleId,
      });
      show({ text: t('signalement.success'), tone: 'info' });
      close();
    } catch (err) {
      setFailure(t(err instanceof ReportRateLimitedError ? 'signalement.error.rateLimited' : 'signalement.error'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Sheet open={open} onClose={() => { if (!submitting) close(); }} title={t('signalement.title')} description={clueText} finalFocusEl={lastCell} testId="report-clue-sheet" backdropTestId="report-clue-backdrop">
      <fieldset className={fieldset}>
        <legend className={legend}>{t('signalement.reason.legend')}</legend>
        {REASONS.map((r) => (
          <label key={r} className={reasonRow}>
            <input type="radio" name="signalement-reason" className={radioInput} value={r} checked={reason === r} onChange={() => setReason(r)} />
            <span>{t(reasonLabelKey[r])}</span>
          </label>
        ))}
      </fieldset>
      <div>
        <label className={fieldLabel} htmlFor="signalement-note">{t('signalement.note.label')}</label>
        <textarea id="signalement-note" className={cx(field, noteField)} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder={t('signalement.note.placeholder')} />
      </div>
      <p className={notice}>
        {t('signalement.notice.pre')}
        <Link to="/confidentialite" className={noticeLink}>{t('signalement.notice.link')}</Link>
      </p>
      {failure ? <p className={errorText} role="alert">{failure}</p> : null}
      <div className={actions}>
        <button type="button" className={cx(button, quiet)} onClick={close} disabled={submitting} aria-busy={submitting || undefined}>{t('signalement.cancel')}</button>
        <button type="button" className={cx(button, primary)} onClick={() => { void submit(); }} disabled={!reason || submitting} aria-busy={submitting || undefined}>{t('signalement.submit')}</button>
      </div>
    </Sheet>
  );
}

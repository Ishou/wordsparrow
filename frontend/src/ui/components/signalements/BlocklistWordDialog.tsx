import { useState } from 'react';
import { css } from 'styled-system/css';
import { t } from '@/ui/i18n';
import { Sheet } from '@/ui/page/Sheet';
import { useToast } from '@/ui/components/primitives';
import { applyBlocklist, markSignalementHandled, previewBlocklist, SurveyDecisionFailed } from '@/application/correction';
import type { BlocklistPreview, CorrectionClient } from '@/application/correction';
import type { SurveyClient } from '@/application/survey';
import { useCorrectionProgress } from './useCorrectionProgress';

// Fold to the server's match form (uppercase, accents stripped) so the typed confirm accepts any casing/diacritic spelling.
const fold = (s: string): string =>
  s.trim().toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const trigger = css({
  minHeight: '44px',
  paddingInline: '16px',
  borderRadius: '11px',
  border: '1px solid token(colors.ws.danger)',
  bg: 'transparent',
  color: 'errorText',
  fontFamily: 'wsUi',
  fontSize: '15px',
  fontWeight: 'bold',
  cursor: 'pointer',
  transition: 'background-color 120ms, color 120ms',
  _hover: { bg: 'errorBg' },
  _disabled: { opacity: 0.5, cursor: 'not-allowed', _hover: { bg: 'transparent' } },
  _focusVisible: { outline: '3px solid token(colors.ws.sakuraRose)', outlineOffset: '2px' },
});
const triggerHint = css({ fontSize: '12px', color: 'ws.khaki', fontStyle: 'italic', alignSelf: 'center' });

const warning = css({ fontSize: '13px', color: 'errorText', margin: '0 0 12px', lineHeight: '1.5' });
const countsText = css({ fontSize: '14px', color: 'ws.jadeInk', margin: '0 0 14px', lineHeight: '1.5' });
const previewMuted = css({ fontSize: '13px', color: 'ws.khaki', margin: '0 0 14px', lineHeight: '1.5' });
const fieldLabel = css({ display: 'block', fontFamily: 'wsUi', fontSize: '13px', fontWeight: 'bold', color: 'ws.jadeInk', marginBottom: '6px' });
const textField = css({
  width: '100%',
  minHeight: '44px',
  padding: '10px 12px',
  borderRadius: '12px',
  border: '1px solid token(colors.ws.hairline)',
  bg: 'ws.sable',
  color: 'ws.jadeInk',
  fontFamily: 'wsUi',
  fontSize: '15px',
  _focusVisible: { outline: '3px solid token(colors.ws.sakuraRose)', outlineOffset: '1px' },
});
const rejected = css({ fontSize: '13px', color: 'errorText', margin: '12px 0', lineHeight: '1.5', fontWeight: 'bold' });
const progressText = css({ fontSize: '13px', color: 'ws.khaki', margin: '12px 0', lineHeight: '1.5' });
const doneText = css({ fontSize: '13px', color: 'ws.jadeInk', margin: '12px 0', lineHeight: '1.5', fontWeight: 'bold' });
const actions = css({ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '4px' });
const btnBase = { minHeight: '44px', paddingInline: '18px', borderRadius: '13px', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer', border: 'none' } as const;
const cancelBtn = css({ ...btnBase, bg: 'transparent', color: 'ws.khaki', _hover: { bg: 'ws.sable' }, _focusVisible: { outline: '3px solid token(colors.ws.sakuraRose)', outlineOffset: '2px' } });
const dangerBtn = css({ ...btnBase, bg: 'ws.danger', color: 'ws.surface', _hover: { filter: 'brightness(0.96)' }, _disabled: { opacity: 0.45, cursor: 'not-allowed' }, _focusVisible: { outline: '3px solid token(colors.ws.sakuraRose)', outlineOffset: '2px' } });

export interface BlocklistWordDialogProps {
  readonly correctionClient: CorrectionClient;
  readonly surveyClient: SurveyClient;
  readonly reportId: string;
  readonly word?: string | null;
  // Called once the word has been blocklisted and the report marked handled, so the queue can drop the row.
  readonly onBlocklisted?: () => void;
  // Test seam; production uses the default poll cadence.
  readonly pollIntervalMs?: number;
}

export function BlocklistWordDialog({
  correctionClient,
  surveyClient,
  reportId,
  word,
  onBlocklisted,
  pollIntervalMs,
}: BlocklistWordDialogProps) {
  const { show } = useToast();
  const target = word?.trim() || undefined;
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<BlocklistPreview | null>(null);
  const [previewError, setPreviewError] = useState(false);
  const [typed, setTyped] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [correctionId, setCorrectionId] = useState<string | null>(null);
  const [decisionFailed, setDecisionFailed] = useState(false);
  const { progress } = useCorrectionProgress(correctionClient, correctionId, pollIntervalMs);

  const settled = correctionId !== null && !decisionFailed;
  const inputId = `blocklist-confirm-${reportId}`;
  const hintId = `blocklist-hint-${reportId}`;

  const onOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) {
      if (!target) return;
      setPreview(null);
      setPreviewError(false);
      setTyped('');
      setSubmitting(false);
      setCorrectionId(null);
      setDecisionFailed(false);
      previewBlocklist(correctionClient, target)
        .then(setPreview)
        .catch(() => setPreviewError(true));
    } else if (settled) {
      onBlocklisted?.();
    }
  };

  const submit = async () => {
    if (submitting || !target) return;
    setSubmitting(true);
    setDecisionFailed(false);
    try {
      const accepted = await applyBlocklist(
        { correctionClient, surveyClient },
        { reportId, blocklist: { kind: 'blocklist_word', wordText: target } },
      );
      setCorrectionId(accepted.correctionId);
      show({ text: t('blocklist.success'), tone: 'info' });
    } catch (err) {
      if (err instanceof SurveyDecisionFailed) {
        setCorrectionId(err.correctionId);
        setDecisionFailed(true);
      } else {
        show({ text: t('blocklist.error'), tone: 'error' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const retryDecision = async () => {
    setSubmitting(true);
    try {
      await markSignalementHandled(surveyClient, reportId);
      setDecisionFailed(false);
      show({ text: t('blocklist.success'), tone: 'info' });
    } catch {
      show({ text: t('blocklist.error'), tone: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const confirmed = target !== undefined && fold(typed) === fold(target);
  const canSubmit = !submitting && preview !== null && confirmed;

  return (
    <>
      <button
        type="button"
        className={trigger}
        data-testid="blocklist-trigger"
        disabled={!target}
        aria-describedby={!target ? hintId : undefined}
        onClick={() => onOpenChange(true)}
      >
        {t('blocklist.trigger')}
      </button>
      {!target ? <span id={hintId} className={triggerHint}>{t('blocklist.trigger.needWord')}</span> : null}

      <Sheet open={open} onClose={() => onOpenChange(false)} title={t('blocklist.title')} description={target} testId="blocklist-sheet">
        <div>
          {settled ? (
            <>
              {progress?.backfillStatus === 'failed' ? (
                <p className={rejected} role="status">{t('blocklist.progress.failed')}</p>
              ) : progress?.backfillStatus === 'done' ? (
                <p className={doneText} role="status">{t('blocklist.progress.done', { patched: progress.gridsPatched })}</p>
              ) : progress && progress.gridsMatched !== null ? (
                <p className={progressText}>
                  {t('blocklist.progress.running', { patched: progress.gridsPatched, matched: progress.gridsMatched })}
                </p>
              ) : (
                <p className={progressText}>{t('blocklist.progress.pending')}</p>
              )}
              <div className={actions}>
                <button type="button" className={cancelBtn} onClick={() => onOpenChange(false)}>{t('blocklist.close')}</button>
              </div>
            </>
          ) : (
            <>
              <p className={warning}>{t('blocklist.warning')}</p>

              {previewError ? (
                <p className={rejected} role="alert">{t('blocklist.preview.error')}</p>
              ) : preview === null ? (
                <p className={previewMuted} role="status">{t('blocklist.preview.loading')}</p>
              ) : (
                <p className={countsText}>
                  {t('blocklist.preview.counts', { dailies: preview.affectedDailies, solo: preview.affectedSolo })}
                </p>
              )}

              <div>
                <label className={fieldLabel} htmlFor={inputId}>{t('blocklist.confirm.label', { word: target ?? '' })}</label>
                <input
                  id={inputId}
                  className={textField}
                  type="text"
                  value={typed}
                  placeholder={t('blocklist.confirm.placeholder')}
                  autoComplete="off"
                  onChange={(e) => setTyped(e.currentTarget.value)}
                />
              </div>

              {decisionFailed ? <p className={rejected} role="alert">{t('blocklist.retryNotice')}</p> : null}

              <div className={actions}>
                <button type="button" className={cancelBtn} onClick={() => onOpenChange(false)}>{t('blocklist.cancel')}</button>
                {decisionFailed ? (
                  <button type="button" className={dangerBtn} onClick={() => void retryDecision()} disabled={submitting}>{t('blocklist.retry')}</button>
                ) : (
                  <button type="button" className={dangerBtn} onClick={() => void submit()} disabled={!canSubmit}>{t('blocklist.submit')}</button>
                )}
              </div>
            </>
          )}
        </div>
      </Sheet>
    </>
  );
}

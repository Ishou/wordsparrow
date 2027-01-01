import { useState } from 'react';
import { css, cx } from 'styled-system/css';
import type { AuthoredPuzzles, GridReportReason } from '@/application';
import { useToast } from '@/ui/components/primitives';
import { veil } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { button, errorText, primary, quiet, rowPastWords } from '@/ui/page/pageStyles';
import { Sheet } from '@/ui/page/Sheet';

const REASONS: readonly GridReportReason[] = ['insult', 'private_person', 'sexual_or_violent', 'other'];
const choices = css({ '--under': '0px', border: 0, padding: 0, margin: 0, display: 'flex', flexDirection: 'column' });
const unseen = css({ srOnly: true });
const choice = cx(veil, css({
  '--veil': 'token(colors.ws.action)', display: 'flex', alignItems: 'center', gap: '12px', minHeight: '48px', marginInline: '-12px', paddingInline: '12px', borderRadius: 'wsRow', cursor: 'pointer', fontSize: '16px', lineHeight: '20px',
  '&:has(input:focus-visible)': { outline: '3px solid token(colors.ws.focus)', outlineOffset: '-2px' },
  '&:has(input:checked)': { bg: 'ws.surfaceSoft', fontWeight: 'bold' },
}));
const radio = css({ flex: 'none', width: '20px', height: '20px', margin: 0, accentColor: 'token(colors.ws.action)', outline: 'none' });
const actions = cx(rowPastWords, css({ display: 'flex', flexWrap: 'wrap', gap: '10px', '& > button': { flex: '1 1 7em', width: 'auto' } }));

/** Tells the site about a grid another player made; no account and nothing to write. */
export function ReportGridSheet({ puzzleId, authoredPuzzles, open, onClose }: { readonly puzzleId: string; readonly authoredPuzzles?: AuthoredPuzzles; readonly open: boolean; readonly onClose: () => void }) {
  const { show } = useToast();
  const [reason, setReason] = useState<GridReportReason | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const close = () => {
    setState('idle');
    setReason(null);
    onClose();
  };
  const send = () => {
    if (!reason) return;
    setState('busy');
    authoredPuzzles?.report(puzzleId, reason).then(() => {
      show({ text: t('signalement.success'), tone: 'info' });
      close();
    }, () => setState('failed'));
  };
  return (
    <Sheet open={open} onClose={() => { if (state !== 'busy') close(); }} title={t('authored.report.title')} description={t('authored.report.legend')}>
      <fieldset className={choices}>
        <legend className={unseen}>{t('authored.report.legend')}</legend>
        {REASONS.map((r) => (
          <label key={r} className={choice}>
            <input type="radio" name="grid-report" className={radio} checked={reason === r} onChange={() => setReason(r)} />
            {t(`authored.report.${r}`)}
          </label>
        ))}
      </fieldset>
      {state === 'failed' ? <p className={errorText} role="alert">{t('signalement.error')}</p> : null}
      <div className={actions}>
        <button type="button" className={cx(button, quiet)} onClick={close} disabled={state === 'busy'} aria-busy={state === 'busy' || undefined}>{t('common.cancel')}</button>
        <button type="button" className={cx(button, primary)} onClick={send} disabled={!reason || state === 'busy'} aria-busy={state === 'busy' || undefined}>{t('signalement.submit')}</button>
      </div>
    </Sheet>
  );
}

import { useState } from 'react';
import { LinkSimple } from '@phosphor-icons/react';
import { cx } from 'styled-system/css';
import { AuthoredPuzzleError, type GridModeration, type ModeratedGrid } from '@/application';
import { useToast } from '@/ui/components/primitives';
import { t } from '@/ui/i18n';
import { useBackDismiss } from '@/ui/lib/useBackDismiss';
import { button, errorText, field, fieldLabel, primary } from '@/ui/page/pageStyles';
import { PlainField } from '@/ui/page/PlainField';
import { Sheet } from '@/ui/page/Sheet';
import { SettingsRow } from '@/ui/player/SettingsRow';
import { GRID_DONE, gridName, GridSheet } from './GridSheet';

const ID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i;

/** A complaint can come by e-mail, with nothing but the link of the grid. */
export function GridByLink({ moderation, row }: { readonly moderation: GridModeration; readonly row: () => HTMLElement | null }) {
  const [step, setStep] = useState<'closed' | 'asking' | 'found' | 'reading'>('closed');
  const [link, setLink] = useState('');
  const [grid, setGrid] = useState<ModeratedGrid | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const toast = useToast();
  const close = () => setStep('closed');
  useBackDismiss(step === 'asking', close);
  const id = ID.exec(link)?.[0].toLowerCase();
  const find = async () => {
    if (!id || busy) return;
    setBusy(true);
    setFailure(null);
    try {
      setGrid(await moderation.read(id));
      setStep('found');
    } catch (error) {
      setFailure(t(error instanceof AuthoredPuzzleError && error.kind === 'gone' ? 'reports.link.none' : 'reports.failed'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <SettingsRow icon={LinkSimple} tone="sable" label={t('reports.link')} onClick={() => { setLink(''); setFailure(null); setStep('asking'); }} />
      <Sheet open={step === 'asking'} onClose={close} title={t('reports.link.title')} testId="link-sheet" finalFocusEl={row} onClosed={() => setStep((now) => (now === 'found' ? 'reading' : now))}>
        <div>
          <label className={fieldLabel} htmlFor="grid-link">{t('reports.link.label')}</label>
          <PlainField id="grid-link" className={field} value={link} onChange={(e) => { setLink(e.target.value); setFailure(null); }} enterKeyHint="go" onKeyDown={(e) => { if (e.key === 'Enter') void find(); }} />
          {failure ? <p className={errorText} role="alert">{failure}</p> : null}
        </div>
        <button type="button" className={cx(button, primary)} onClick={() => void find()} disabled={!id || busy} aria-busy={busy || undefined}>{t('reports.grid.read')}</button>
      </Sheet>
      {grid ? <GridSheet grid={grid} reported={false} moderation={moderation} open={step === 'reading'} onClose={close} finalFocusEl={row} onDone={(done) => toast.show({ text: t('reports.link.done', { what: gridName(grid), done: t(GRID_DONE[done]).toLowerCase() }) })} /> : null}
    </>
  );
}

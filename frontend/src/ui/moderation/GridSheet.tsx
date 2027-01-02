import { useEffect, useState } from 'react';
import { cx } from 'styled-system/css';
import { AuthoredPuzzleError, type GridModeration, type ModeratedGrid } from '@/application';
import { Skeleton } from '@/design-system';
import { t, type MessageKey } from '@/ui/i18n';
import { useBackDismiss } from '@/ui/lib/useBackDismiss';
import { button, danger, errorText, primary, quiet, textButton } from '@/ui/page/pageStyles';
import { Sheet } from '@/ui/page/Sheet';
import { apart, dangerWords, entries, footRow, muted } from './reportStyles';
import { useStepFocus } from './useStepFocus';

export const dayFr = (iso: string) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' }).format(new Date(iso));
export const gridName = ({ name, authorName }: Pick<ModeratedGrid, 'name' | 'authorName'>) => name ?? t('reports.grid.unnamed', { author: authorName });

export const GRID_DONE = { filed: 'reports.grid.filed', removed: 'reports.grid.removed', restored: 'reports.grid.restored', erased: 'reports.grid.erased' } as const satisfies Record<string, MessageKey>;
export type GridDone = keyof typeof GRID_DONE;

const failureOf = (error: unknown) => t(error instanceof AuthoredPuzzleError && error.kind === 'gone' ? 'reports.grid.gone' : 'reports.failed');

/** What the maintainer reads to judge a grid, and what they can do with it. */
export function GridSheet({ grid, reported, moderation, open, onClose, onDone, finalFocusEl }: {
  readonly grid: Omit<ModeratedGrid, 'entries'>;
  /** With reports to file, when it is left as it is. */
  readonly reported: boolean;
  readonly moderation: GridModeration;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onDone: (done: GridDone) => void;
  readonly finalFocusEl: () => HTMLElement | null;
}) {
  const [read, setRead] = useState<ModeratedGrid | null>(null);
  const [erasing, setErasing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  useBackDismiss(open, onClose);
  useStepFocus(erasing);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setRead(null); setErasing(false); setFailure(null);
    moderation.read(grid.id).then((found) => { if (alive) setRead(found); }, (error: unknown) => { if (alive) setFailure(failureOf(error)); });
    return () => { alive = false; };
  }, [open, grid.id, moderation]);

  const run = async (done: GridDone, act: (id: string) => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    try {
      await act(grid.id);
      onDone(done);
      onClose();
    } catch (error) {
      setFailure(failureOf(error));
    } finally {
      setBusy(false);
    }
  };
  const error = failure ? <p className={errorText} role="alert">{failure}</p> : null;

  return (
    <Sheet
      open={open}
      onClose={() => { if (!busy) onClose(); }}
      title={erasing ? t('reports.erase.title') : gridName(grid)}
      description={erasing ? t('reports.erase.sub') : t(grid.name ? 'reports.grid.madeBy' : 'reports.grid.made', { author: grid.authorName, day: dayFr(grid.createdAt) })}
      finalFocusEl={finalFocusEl}
      testId="grid-sheet"
    >
      {erasing ? (
        <>
          {error}
          <div className={footRow}>
            <button type="button" className={cx(button, quiet)} onClick={() => { setErasing(false); setFailure(null); }} disabled={busy}>{t('reports.cancel')}</button>
            <button type="button" className={cx(button, danger)} onClick={() => void run('erased', moderation.erase)} disabled={busy} aria-busy={busy || undefined}>{t('reports.erase.confirm')}</button>
          </div>
        </>
      ) : !read ? error ?? <div role="status" aria-label={t('reports.loading')}><Skeleton tone="onCard" height={220} radius="var(--radii-ws-card)" /></div> : (
        <>
          <dl className={entries}>{read.entries.map(({ word, clue }) => <div key={word}><dt>{word}</dt><dd>{clue}</dd></div>)}</dl>
          {error}
          {read.keptUntil ? (
            <>
              <button type="button" className={cx(button, primary)} onClick={() => void run('restored', moderation.restore)} disabled={busy} aria-busy={busy || undefined}>{t('reports.grid.restore')}</button>
              <div className={apart}><button type="button" className={cx(textButton, dangerWords)} onClick={() => { setErasing(true); setFailure(null); }} disabled={busy}>{t('reports.erase')}</button></div>
            </>
          ) : (
            <>
              <p className={muted}>{t('reports.grid.remove.sub')}</p>
              <div className={footRow}>
                <button type="button" className={cx(button, danger)} onClick={() => void run('removed', moderation.remove)} disabled={busy} aria-busy={busy || undefined}>{t('reports.grid.remove')}</button>
                {reported ? <button type="button" className={cx(button, quiet)} onClick={() => void run('filed', moderation.dismiss)} disabled={busy}>{t('reports.file')}</button> : null}
              </div>
            </>
          )}
        </>
      )}
    </Sheet>
  );
}

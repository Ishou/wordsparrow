import { useMemo, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Copy, ShareNetwork } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { AuthoredPuzzleError, type AuthoredPuzzles } from '@/application';
import { NOOP_ANALYTICS, trackAuthoredSent, type AnalyticsPort } from '@/application/analytics';
import type { AuthoredEntry, Puzzle } from '@/domain';
import { useToast } from '@/ui/components/primitives';
import { focusable } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { shareOrCopyInviteUrl, useCanNativeShare } from '@/ui/lib/shareInvite';
import { GridPicture } from '@/ui/page/GridPicture';
import { button, errorText, onSky, primary, textButton } from '@/ui/page/pageStyles';
import { ResultLayout, ResultLine } from '@/ui/page/ResultLayout';
import { SkyPage } from '@/ui/page/SkyPage';
import { ownLetters } from './ownLetters';
import { RemoveSheet } from './RemoveSheet';

const under = css({ margin: '-4px 0 0', minHeight: '20px', fontSize: '15px', fontWeight: 'bold', lineHeight: '20px', textAlign: 'center' });
const links = css({ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', columnGap: '20px' });

/** A grid seen by its author: their own words in it, and the link to send. */
export function MadeGridScreen({ puzzle, entries, authoredPuzzles, analytics = NOOP_ANALYTICS }: {
  readonly puzzle: Puzzle;
  readonly entries: readonly AuthoredEntry[];
  readonly authoredPuzzles?: AuthoredPuzzles;
  readonly analytics?: AnalyticsPort;
}) {
  const navigate = useNavigate();
  const { show } = useToast();
  const canShare = useCanNativeShare();
  const drawing = useMemo(() => ownLetters(puzzle, entries), [puzzle, entries]);
  const [copied, setCopied] = useState(false);
  const [removing, setRemoving] = useState<'asked' | 'busy' | 'failed' | null>(null);

  const send = () => {
    shareOrCopyInviteUrl(`${window.location.origin}/pour-toi/${puzzle.id}`, t('authored.made.shareText'))
      .then((result) => {
        setCopied(result === 'copied');
        if (result !== 'dismissed') trackAuthoredSent(analytics);
      })
      .catch(() => {
        setCopied(false);
        show({ text: t('grids.games.copyFailed'), tone: 'error' });
      });
  };
  const remove = () => {
    setRemoving('busy');
    const leave = async () => {
      await navigate({ to: '/mes-grilles', replace: true });
      // The button that had the focus left with its page.
      document.getElementById('main-content')?.focus();
    };
    authoredPuzzles?.remove(puzzle.id).then(leave, (error: unknown) => (error instanceof AuthoredPuzzleError && error.kind === 'gone' ? leave() : setRemoving('failed')));
  };

  return (
    <SkyPage backTo="/mes-grilles" wide>
      <ResultLayout
        title={t('authored.made.title')}
        facts={<ResultLine>{t('authored.made.words', { count: entries.length })}, {puzzle.width} × {puzzle.height}</ResultLine>}
        picture={<GridPicture puzzle={puzzle} {...drawing} />}
        prominent
      >
        <button type="button" className={cx(button, primary)} onClick={send}>
          {canShare ? <ShareNetwork size={19} weight="bold" aria-hidden="true" /> : <Copy size={19} weight="bold" aria-hidden="true" />}
          {t(canShare ? 'authored.made.send' : 'authored.made.copy')}
        </button>
        <p role="status" className={under}>{t(copied ? 'authored.made.copied' : 'authored.made.open')}</p>
        <Link to="/pour-toi/$puzzleId" params={{ puzzleId: puzzle.id }} search={{ jouer: true }} className={cx(button, onSky)}>{t('authored.made.play')}</Link>
        <div className={links}>
          <button type="button" className={cx(textButton, focusable)} onClick={() => setRemoving('asked')}>{t('authored.made.remove')}</button>
        </div>
      </ResultLayout>
      <RemoveSheet open={removing !== null} busy={removing === 'busy'} failure={removing === 'failed' ? <p className={errorText} role="alert">{t('authored.remove.error')}</p> : null} onClose={() => setRemoving(null)} onConfirm={remove} />
    </SkyPage>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Copy, ShareNetwork } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { AuthoredPuzzleError, type AuthoredDrafts, type AuthoredPuzzles } from '@/application';
import { NOOP_ANALYTICS, trackAuthoredSent, type AnalyticsPort } from '@/application/analytics';
import type { AuthClient } from '@/application/auth';
import type { AuthoredEntry, Puzzle } from '@/domain';
import { useOptionalAuth } from '@/ui/components/auth';
import { useToast } from '@/ui/components/primitives';
import { focusable } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { shareOrCopyInviteUrl, useCanNativeShare } from '@/ui/lib/shareInvite';
import { GridPicture } from '@/ui/page/GridPicture';
import { button, errorText, onSky, primary, textButton } from '@/ui/page/pageStyles';
import { ResultLayout, ResultLine } from '@/ui/page/ResultLayout';
import { SkyPage } from '@/ui/page/SkyPage';
import { SignInSheet } from '@/ui/v2/SignInSheet';
import { NameSheet } from './NameSheet';
import { ownLetters } from './ownLetters';
import { RemoveSheet } from './RemoveSheet';
import { ReplaceSheet } from './ReplaceSheet';
import { usePlayerId, useSignedOut } from './usePlayerId';

const under = css({ margin: '-4px 0 0', minHeight: '20px', fontSize: '15px', fontWeight: 'bold', lineHeight: '20px', textAlign: 'center' });
const links = css({ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '8px 20px' });

const asSent = (words: readonly AuthoredEntry[]) => JSON.stringify(words.map(({ word, clue }) => [word.trim(), clue.trim()]));

/** A grid seen by its author: their own words in it, and the link to send. */
export function MadeGridScreen({ puzzle, entries, authoredPuzzles, authoredDrafts, authClient, analytics = NOOP_ANALYTICS }: {
  readonly puzzle: Puzzle;
  readonly entries: readonly AuthoredEntry[];
  readonly authoredPuzzles?: AuthoredPuzzles;
  readonly authoredDrafts?: AuthoredDrafts;
  readonly authClient?: AuthClient;
  readonly analytics?: AnalyticsPort;
}) {
  const navigate = useNavigate();
  const auth = useOptionalAuth();
  const player = usePlayerId();
  const signedOut = useSignedOut();
  const lastSeen = useRef(player);
  useEffect(() => { lastSeen.current = player ?? lastSeen.current; }, [player]);
  const [signingIn, setSigningIn] = useState(false);
  const { show } = useToast();
  const canShare = useCanNativeShare();
  const letters = useMemo(() => ownLetters(puzzle, entries), [puzzle, entries]);
  const [name, setName] = useState(puzzle.authored?.name);
  const [naming, setNaming] = useState(false);
  const [inTheWay, setInTheWay] = useState(0);
  const [copied, setCopied] = useState(false);
  const [removing, setRemoving] = useState<'asked' | 'busy' | 'failed' | null>(null);

  const send = () => {
    shareOrCopyInviteUrl(`${window.location.origin}/pour-toi/${puzzle.id}`, t('authored.made.shareText'))
      .then((result) => {
        setCopied(result === 'copied');
        if (result !== 'dismissed') trackAuthoredSent(analytics, name !== undefined);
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
  /** Whose words are at stake; when nobody can tell, the player learns why nothing happens. */
  const whose = () => {
    const known = signedOut ? undefined : player ?? lastSeen.current;
    if (signedOut) setSigningIn(true);
    else if (known === undefined) {
      show({ text: t('authored.made.redo.unknown'), tone: 'error' });
      void auth?.refresh();
    }
    return known;
  };
  const replace = () => {
    setInTheWay(0);
    const owner = whose();
    if (owner === undefined) return;
    authoredDrafts?.save(owner, { entries, open: { word: '', clue: '' } });
    void navigate({ to: '/creer' });
  };
  const redo = () => {
    const owner = whose();
    if (owner === undefined) return;
    const draft = authoredDrafts?.load(owner);
    const written = draft ? [...draft.entries, draft.open].filter(({ word, clue }) => word.trim() !== '' || clue.trim() !== '') : [];
    if (written.length === 0 || asSent(written) === asSent(entries)) replace();
    else setInTheWay(written.length);
  };

  return (
    <SkyPage backTo="/mes-grilles" wide>
      <ResultLayout
        title={name ?? t('authored.made.title')}
        holds={name === undefined ? undefined : t('authored.made.title')}
        facts={<ResultLine>{t('authored.made.words', { count: entries.length })}, {puzzle.width} × {puzzle.height}</ResultLine>}
        picture={<GridPicture puzzle={puzzle} letters={letters} />}
        prominent
      >
        <button type="button" className={cx(button, primary)} onClick={send}>
          {canShare ? <ShareNetwork size={19} weight="bold" aria-hidden="true" /> : <Copy size={19} weight="bold" aria-hidden="true" />}
          {t(canShare ? 'authored.made.send' : 'authored.made.copy')}
        </button>
        <p role="status" className={under}>{t(copied ? 'authored.made.copied' : 'authored.made.open')}</p>
        <Link to="/pour-toi/$puzzleId" params={{ puzzleId: puzzle.id }} search={{ jouer: true }} className={cx(button, onSky)}>{t('authored.made.play')}</Link>
        <div className={links}>
          <button type="button" className={cx(textButton, focusable)} onClick={() => { if (whose() !== undefined) setNaming(true); }}>{t(name === undefined ? 'authored.name.give' : 'authored.name.change')}</button>
          <button type="button" className={cx(textButton, focusable)} onClick={redo}>{t('authored.made.redo')}</button>
          <button type="button" className={cx(textButton, focusable)} onClick={() => setRemoving('asked')}>{t('authored.made.remove')}</button>
        </div>
      </ResultLayout>
      <SignInSheet open={signingIn} authClient={authClient} onClose={() => setSigningIn(false)} title={t('authored.signIn.title')} description={t('authored.signIn.text')} />
      <NameSheet open={naming} name={name} save={async (typed) => setName(await authoredPuzzles?.rename(puzzle.id, typed))} onClose={() => setNaming(false)} />
      <ReplaceSheet count={inTheWay} onClose={() => setInTheWay(0)} onReplace={replace} onKeep={() => void navigate({ to: '/creer' })} />
      <RemoveSheet open={removing !== null} busy={removing === 'busy'} failure={removing === 'failed' ? <p className={errorText} role="alert">{t('authored.remove.error')}</p> : null} onClose={() => setRemoving(null)} onConfirm={remove} />
    </SkyPage>
  );
}

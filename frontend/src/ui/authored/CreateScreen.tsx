import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import type { AuthoredMakings, AuthoredPuzzleErrorKind } from '@/application';
import { AUTHORED, type AuthoredEntry } from '@/domain';
import { Skeleton } from '@/design-system';
import { isGuestAsFarAsKnown, useOptionalAuth } from '@/ui/components/auth';
import { t, type MessageKey } from '@/ui/i18n';
import { errorText } from '@/ui/page/pageStyles';
import { SkyPage } from '@/ui/page/SkyPage';
import { AbonnementSheet } from '@/ui/v2/AbonnementSheet';
import { SignInSheet } from '@/ui/v2/SignInSheet';
import { useCapabilityGate } from '@/ui/v2/useCapabilityGate';
import { FillCard } from './FillCard';
import { handOver } from './justMade';
import { LeftOutSheet } from './LeftOutSheet';
import { MyGridsRow } from './MyGridsRow';
import { OfferScreen, type OfferScreenProps } from './OfferScreen';
import { PairWriter, type Said } from './PairWriter';
import { useDraft } from './useDraft';
import { usePlayerId, useSignedOut } from './usePlayerId';
import { WaitingScreen } from './WaitingScreen';
import { WordList } from './WordList';

// On a phone the words come last: the two cards above never move under the thumb.
const layout = css({ display: 'flex', flexDirection: 'column', gap: '16px', marginInline: '-3px', lg: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 320px', gridTemplateRows: 'auto auto 1fr', columnGap: '24px', alignItems: 'start' } });
const fill = css({ lg: { gridColumn: '2', gridRow: '1 / 4', position: 'sticky', top: '96px' } });
const left = css({ minWidth: 0, lg: { gridColumn: '1' } });
const words = css({ paddingInline: '3px' });
const alert = css({ textAlign: 'center' });
const pairPlace = css({ height: '293px' });
const fillPlace = css({ height: '190px', lg: { height: '437px' } });
const unseen = css({ srOnly: true });

const SAID: Partial<Record<AuthoredPuzzleErrorKind, MessageKey>> = { 'already-generating': 'authored.error.already-generating', busy: 'authored.error.busy', 'enough-for-today': 'authored.error.enough-for-today' };
const IN_A_SHEET: ReadonlySet<AuthoredPuzzleErrorKind> = new Set(['do-not-fit', 'signed-out', 'subscription-required'] as const);

export interface CreateScreenProps extends OfferScreenProps {
  readonly authoredMakings: AuthoredMakings;
}

const isPair = (a: AuthoredEntry, b: AuthoredEntry) => a.word === b.word && a.clue === b.clue;

/** Where a subscriber writes the words of a grid for someone they know (ADR-0132). */
export function CreateScreen(props: CreateScreenProps) {
  const gate = useCapabilityGate('grilles:generate');
  const session = useOptionalAuth()?.state;
  // A session that ends while someone writes must not take the page away.
  const signedIn = usePlayerId();
  const [entered, setEntered] = useState<string>();
  // Before anything is drawn: the next player must not see these words, even for one image.
  useLayoutEffect(() => { if (signedIn !== undefined) setEntered((before) => (gate === 'allowed' || before === signedIn ? signedIn : undefined)); }, [gate, signedIn]);
  const writer = gate === 'allowed' ? signedIn : entered;
  if (writer !== undefined) return <Writer key={writer} player={writer} {...props} />;
  return gate === 'loading' && !isGuestAsFarAsKnown(session) ? <Opening /> : <OfferScreen {...props} />;
}

/** The place of the two cards, under the title both answers share. */
function Opening() {
  return (
    <SkyPage title={t('authored.title')} backTo="/" wide>
      <div className={layout} data-live role="status" aria-busy="true" aria-label={t('common.loading')}>
        <div className={left}><Skeleton tone="onCard" className={pairPlace} radius="var(--radii-ws-card)" /></div>
        <div className={fill}><Skeleton tone="onCard" className={fillPlace} radius="var(--radii-ws-card)" /></div>
      </div>
    </SkyPage>
  );
}

function Writer({ player, authoredPuzzles, authoredDrafts, authoredMakings, authClient }: CreateScreenProps & { readonly player: string }) {
  const navigate = useNavigate();
  const draft = useDraft(authoredDrafts, player);
  const making = authoredMakings(player);
  const { words: beingMade, made, failure, unplaced, refused } = useSyncExternalStore(making.watch, making.state);
  const signedOut = useSignedOut();
  const wordField = useRef<HTMLInputElement>(null);
  const [said, setSaid] = useState<Said>();
  const [signingIn, setSigningIn] = useState(false);
  const [added, setAdded] = useState('');
  useEffect(() => making.rest, [making]);
  useEffect(() => {
    // The page left just now may have told it since this one was drawn.
    if (!made || !beingMade || making.state().made !== made) return;
    if ('cells' in made) handOver({ puzzle: made, entries: beingMade });
    // The grid takes the place of the page it was written on, and its picture that of the waiting one: nothing comes in.
    void navigate({ to: '/mes-grilles/$puzzleId', params: { puzzleId: made.id }, replace: true });
  }, [made, beingMade, making, navigate]);
  useEffect(() => {
    if (!refused) return;
    const again = draft.entries.find((entry) => isPair(entry, refused));
    if (again) draft.change(again);
    setSaid('refused');
    making.dismiss();
  }, [refused, draft, making]);

  const make = (entries: readonly AuthoredEntry[], all = entries) => {
    if (signedOut) setSigningIn(true);
    else making.start(entries, all);
  };
  const create = () => {
    // A word left without its clue would be missing from the grid without a word about it.
    if (draft.missing) {
      draft.add();
      setSaid(draft.missing);
      wordField.current?.focus();
    } else {
      draft.replace(draft.ready);
      make(draft.ready);
    }
  };

  if (beingMade) return <WaitingScreen title={t('authored.making.title')} words={beingMade.map(({ word }) => word)} />;
  const kept = draft.entries;
  const ready = draft.ready.length;
  const leftOut = kept.filter((entry) => unplaced.some((other) => isPair(entry, other)));
  const without = kept.filter((entry) => !leftOut.includes(entry));
  const add = () => {
    if (!draft.problem) setAdded(t(ready > AUTHORED.minEntries - 1 ? 'authored.words.added' : 'authored.words.added.missing', { word: draft.open.word.trim(), count: AUTHORED.minEntries - ready }));
    draft.add();
  };
  const written = draft.problem === undefined ? '' : draft.open.word;
  return (
    <SkyPage title={t('authored.title')} backTo="/" wide>
      <p role="status" className={unseen}>{added}</p>
      <div className={layout}>
        <div className={left}><PairWriter open={draft.open} problem={draft.problem} changing={draft.changing} wordField={wordField} said={said} onSay={setSaid} onWrite={draft.write} onAdd={add} /></div>
        <div className={fill}>
          <FillCard again={failure === 'busy'} onMissing={() => wordField.current?.focus()} ready={draft.ready} writing={written} onCreate={create}>
            {failure && !IN_A_SHEET.has(failure) ? <p className={cx(errorText, alert)} role="alert">{t(SAID[failure] ?? 'authored.error.failed')}</p> : null}
          </FillCard>
        </div>
        {kept.length > 0 ? <div className={cx(left, words)}><WordList entries={kept} leftOut={leftOut} onChange={(entry) => { draft.change(entry); setSaid(undefined); wordField.current?.focus(); }} onRemove={draft.remove} /></div> : null}
        <MyGridsRow authoredPuzzles={authoredPuzzles} className={left} />
      </div>
      <LeftOutSheet open={failure === 'do-not-fit'} leftOut={leftOut} enoughWithout={without.length >= AUTHORED.minEntries} onClose={making.dismiss} onWithout={() => make(without, kept)} onAgain={() => make(kept)} />
      <SignInSheet open={signingIn || failure === 'signed-out'} authClient={authClient} onClose={() => { setSigningIn(false); making.dismiss(); }} title={t('authored.signIn.title')} description={t('authored.signIn.text')} />
      <AbonnementSheet open={failure === 'subscription-required'} context="authored" onClose={making.dismiss} />
    </SkyPage>
  );
}

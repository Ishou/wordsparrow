import { useId, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import type { AuthClient } from '@/application/auth';
import { LobbyClientError, type LobbyClient } from '@/application/game';
import { EXAMPLE } from '@/ui/authored/example';
import { useOptionalAuth } from '@/ui/components/auth';
import { useCreateOrResume, type UseCreateOrResumeArgs } from '@/ui/components/lobby/useCreateOrResume';
import { t } from '@/ui/i18n';
import { GridPicture } from '@/ui/page/GridPicture';
import { button, errorText, onSky, primary } from '@/ui/page/pageStyles';
import { OfferPage } from '@/ui/subscription/OfferPage';
import { OwnedGameModal } from '@/ui/v2/multiplayer/OwnedGameModal';
import { AccountTag } from './AccountTag';
import { focusable } from './homeStyles';

// The words to come hold the place, however many lines they take at this text size.
const place = css({ display: 'grid', alignItems: 'center', color: 'ws.skyText', '& > *': { gridArea: '1 / 1' } });
const unseen = css({ visibility: 'hidden' });
const waiting = css({ margin: 0, fontFamily: 'wsUi', fontSize: '16px', fontWeight: 'bold', textAlign: 'center' });
const failure = css({ margin: 0, textAlign: 'center' });

// Four players, one word or two each: where two words cross, the one across keeps its colour.
const exampleSeat = (row: number, column: number) => (row === 2 || (row === 8 && column < 7) ? 0 : row === 9 && column > 4 ? 1 : column === 6 ? 2 : 3);
const SEATS = new Map(EXAMPLE.letters.map(({ row, column }) => [`${row},${column}`, exampleSeat(row, column)]));

export interface TogetherPageProps {
  readonly lobbyClient?: LobbyClient;
  readonly getSession?: UseCreateOrResumeArgs['getSession'];
  readonly authClient?: AuthClient;
}

/** To play together: creating needs a free account, joining a friend needs none (ADR-0083). */
export function TogetherPage({ lobbyClient, getSession, authClient }: TogetherPageProps) {
  const auth = useOptionalAuth()?.state;
  // A player whose session could not be checked is not told to sign in: the server decides when they create.
  const player = auth?.status === 'authed' || Boolean(auth?.lastName);
  const tagId = useId();
  return (
    <OfferPage
      title={t('home.modes.multi')}
      text={t('home.together.text')}
      picture={<GridPicture puzzle={EXAMPLE.puzzle} letters={EXAMPLE.letters} seatAt={SEATS} />}
      signIn={{ title: t('home.host.signInPrompt'), description: t('home.host.subtitle') }}
      authClient={authClient}
      actions={(askSignIn) => (
        <>
          {/* Only this button waits to know who is there: a guest with a code can go on at once. */}
          {!lobbyClient || !getSession ? null : auth?.status === 'loading' ? (
            <div className={place}>
              <span className={cx(button, unseen)} aria-hidden="true">{t('home.together.page.create')}</span>
              <p className={waiting} role="status">{t('common.loading')}</p>
            </div>
          ) : player ? <CreateGame lobbyClient={lobbyClient} getSession={getSession} onSignedOut={askSignIn} /> : (
            <button type="button" className={cx(button, primary)} aria-describedby={tagId} onClick={askSignIn}>
              {t('home.together.page.create')}
              <AccountTag id={tagId} />
            </button>
          )}
          <Link to="/join" className={cx(button, onSky, focusable)}>{t('home.together.page.join')}</Link>
        </>
      )}
    />
  );
}

function CreateGame({ lobbyClient, getSession, onSignedOut }: Pick<UseCreateOrResumeArgs, 'lobbyClient' | 'getSession'> & { readonly onSignedOut: () => void }) {
  const [failed, setFailed] = useState(false);
  const coop = useCreateOrResume({
    lobbyClient,
    getSession,
    onError: (cause) => {
      if (cause instanceof LobbyClientError && cause.kind === 'unauthorized') onSignedOut();
      else setFailed(true);
    },
  });
  return (
    <>
      <button type="button" className={cx(button, primary)} aria-busy={coop.pending || undefined} aria-disabled={coop.pending || undefined} onClick={() => { setFailed(false); coop.createOrResume(); }}>
        {t(coop.pending ? 'home.coop.cta.creating' : 'home.together.page.create')}
      </button>
      {failed ? <p className={cx(errorText, failure)} role="alert">{t('grids.games.createFailed')}</p> : null}
      <OwnedGameModal lobby={coop.ownedGame} onRejoindre={coop.rejoindre} onStartNew={coop.startNewGame} onClose={coop.dismiss} startingNew={coop.startingNew} failed={coop.startFailed} />
    </>
  );
}

import { useLayoutEffect, useState } from 'react';
import { useRouteContext } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import type { CustomPuzzles, PuzzleRepository } from '@/application';
import { LobbyClientError, type LobbyClient } from '@/application/game';
import type { ProgressSyncService } from '@/application/progress';
import { gamesExpected as expectedGames, type HomeMemory } from '@/application/session/HomeMemory';
import type { SoloEntriesStore } from '@/application/solo/SoloEntriesStore';
import type { Pseudonym, SessionId } from '@/domain/game';
import { useOptionalAuth } from '@/ui/components/auth';
import { useCreateOrResume } from '@/ui/components/lobby/useCreateOrResume';
import { useToast } from '@/ui/components/primitives';
import { t } from '@/ui/i18n';
import { OwnedGameModal } from '@/ui/v2/multiplayer/OwnedGameModal';
import { SignInSheet } from '@/ui/v2/SignInSheet';
import { SkipLink } from '@/ui/v2/SkipLink';
import { useCapabilityGate } from '@/ui/v2/useCapabilityGate';
import { useScrolled } from '@/ui/page/floating';
import { HomeBackdrop } from './HomeBackdrop';
import { HomeBar } from './HomeBar';
import { HomeFooterLinks } from './HomeFooterLinks';
import { HomeGames } from './HomeGames';
import { PlayerSections, VisitorSections } from './HomeSections';
import { useArrivalEnd, useBloom } from './homeMoments';
import { HomeSky } from './HomeSky';
import { skyText } from './homeSkyText';
import { HostSignInSheet } from './HostSignInSheet';
import { column, homeTimeline, homeTimelineScope } from './homeStyles';
import { ModeCards } from './ModeCards';
import { TogetherSheet } from './TogetherSheet';
import { useHomeModel } from './useHomeModel';

type HomeSession = { readonly sessionId: SessionId; readonly pseudonym: Pseudonym };

const shell = css({ position: 'relative', height: '100%', minHeight: 0, overflow: 'hidden', bg: 'ws.pageBottom', fontFamily: 'wsUi' });
// The page's only scroller: the document itself never scrolls.
const scroller = css({ position: 'relative', height: '100%', overflowY: 'auto', scrollPaddingTop: '72px', scrollPaddingBottom: '12px', display: 'flex', flexDirection: 'column', paddingBottom: 'env(safe-area-inset-bottom)', outline: 'none' });
// A returning player's prerendered page is a newcomer's: index.html hides its words, never the sky, until the real ones are drawn.
const heldBack = css({ '& > div, & > header > div, & > section > div:not([aria-hidden])': { '[data-returning] &': { visibility: 'hidden' } } });
// Cards run 3 px past the titles on both sides: with the same edge, their rounded corners make them look set back.
const below = css({ position: 'relative', display: 'flex', flexDirection: 'column', gap: '20px', paddingTop: '20px', paddingBottom: '16px', '& > *': { marginInline: '-3px' }, lg: { paddingTop: '26px' } });
const footer = css({ marginTop: '-4px', order: 2, lg: { marginTop: 0 } });
const modes = css({ minWidth: 0 });
const srOnly = css({ srOnly: true });

export interface HomeScreenProps {
  readonly puzzleRepository: PuzzleRepository;
  readonly soloEntriesStore: SoloEntriesStore;
  readonly customPuzzles?: CustomPuzzles;
  // Present only when the multiplayer flag is on (ADR-0018 §10).
  readonly lobbyClient?: LobbyClient;
  readonly getSession?: () => HomeSession;
  readonly progressSyncService?: ProgressSyncService;
  readonly homeMemory?: HomeMemory;
}

export function HomeScreen({ puzzleRepository, soloEntriesStore, customPuzzles, lobbyClient, getSession, progressSyncService, homeMemory }: HomeScreenProps) {
  const [sheet, setSheet] = useState<'together' | 'host' | 'account' | null>(null);
  const [createFailed, setCreateFailed] = useState(false);
  const [failures, setFailures] = useState(0);
  const { scroller: main, scrolled, onScroll } = useScrolled();
  const closeSheet = () => setSheet(null);
  // These sheets follow the choices, which are gone when they close.
  const togetherCard = () => main.current?.querySelector<HTMLElement>('[data-early="new-game"]') ?? null;
  const { show: showToast } = useToast();
  const auth = useOptionalAuth();
  const { authClient } = useRouteContext({ from: '__root__' });
  const model = useHomeModel({ puzzleRepository, soloEntriesStore, customPuzzles, progressSyncService, homeMemory });
  const flowered = model.week.at(-1)?.status === 'solved';
  const blooms = useBloom(flowered || !model.listsLoading ? flowered : undefined, model.todayIso, homeMemory);
  useArrivalEnd();
  const customGate = useCapabilityGate('grilles:generate');
  const now = new Date();

  const multiplayerOn = lobbyClient != null && getSession != null;
  const coop = useCreateOrResume({
    lobbyClient: lobbyClient!,
    getSession: getSession!,
    // Safety net for a session that expired between load and tap (ADR-0083).
    onError: (cause) => {
      // Perhaps created all the same, its answer lost: the games are read again.
      setFailures((n) => n + 1);
      if (cause instanceof LobbyClientError && cause.kind === 'unauthorized') setSheet('host');
      else if (sheet === 'together') setCreateFailed(true);
      else showToast({ text: t('grids.games.createFailed'), tone: 'error' });
    },
  });
  const createGame = () => {
    setCreateFailed(false);
    // Only a confirmed guest is stopped here (ADR-0083); the server decides for a session still loading.
    if (auth?.state.status === 'anon') setSheet('host');
    else coop.createOrResume();
  };

  const closeOwned = () => {
    coop.dismiss();
    closeSheet();
    // Perhaps given up all the same, its answer lost.
    if (coop.startFailed) setFailures((n) => n + 1);
  };

  const isPlayer = model.isNewPlayer === false;
  // Games nobody expected come in under the rest: higher up, they would push away what the player is about to press.
  const [gamesExpected] = useState(() => (expectedGames(homeMemory) ?? 0) > 0);
  const games = multiplayerOn && isPlayer ? <HomeGames key={failures} lobbyClient={lobbyClient} getSession={getSession} authClient={authClient} homeMemory={homeMemory} unexpected={!gamesExpected} /> : undefined;
  useLayoutEffect(() => {
    if (model.isNewPlayer !== null) delete document.documentElement.dataset.returning;
  }, [model.isNewPlayer]);
  // The prerendered page shows a guest's lock, so an unknown session keeps it until it is known.
  const [lastWithout] = useState(() => { const kept = homeMemory?.load(); return kept != null && !kept.subscriber; });
  const customLocked = customGate === 'denied' || (customGate === 'loading' && (!isPlayer || lastWithout));
  const lastName = auth && auth.state.status !== 'authed' ? auth.state.lastName : undefined;
  const playerName = auth?.state.status === 'authed' ? auth.state.whoami.displayName : lastName ?? undefined;
  // A guest last time keeps the card's place while the server answers.
  const isGuest = !playerName && (auth?.state.status === 'anon' || lastName === null);

  return (
    <div className={cx(shell, homeTimelineScope)} lang="fr" data-blooms={blooms ? '' : undefined}>
      <HomeBackdrop now={now} scrolled={scrolled} />
      <SkipLink />
      <main ref={main} id="main-content" tabIndex={-1} className={cx(scroller, homeTimeline, heldBack)} onScroll={onScroll}>
        <HomeBar playerName={playerName} scrolled={scrolled} />
        <HomeSky week={isPlayer ? model.week.map((d) => d.status) : []} {...skyText(model, now)} />
        {model.today.status === 'loading' ? <p role="status" className={srOnly}>{t('home.daily.aria.loading')}</p> : null}
        <div className={cx(column, below)}>
          {isPlayer ? (
            <PlayerSections
              model={model}
              games={gamesExpected ? games : undefined}
              onSignIn={isGuest ? () => setSheet('account') : undefined}
            />
          ) : <VisitorSections onSignIn={() => setSheet('account')} />}
          <div className={modes} data-modes="">
            <ModeCards
              onTogether={multiplayerOn ? () => { setCreateFailed(false); setSheet('together'); } : undefined}
              onCreate={createGame}
              creating={coop.pending && sheet === null}
              guest={!playerName}
              locked={customLocked}
            />
          </div>
          {gamesExpected ? null : games}
          <div className={footer}><HomeFooterLinks /></div>
        </div>
      </main>

      <TogetherSheet open={sheet === 'together' && !coop.ownedGame} onClose={() => { coop.abandon(); closeSheet(); }} onCreate={createGame} pending={coop.pending} failed={createFailed} />
      <HostSignInSheet open={sheet === 'host'} authClient={authClient} onClose={closeSheet} finalFocusEl={togetherCard} />
      <SignInSheet open={sheet === 'account'} authClient={authClient} onClose={closeSheet} title={t('home.account.title')} description={t('home.account.text')} />
      <OwnedGameModal lobby={sheet === 'host' ? null : coop.ownedGame} onRejoindre={coop.rejoindre} onStartNew={coop.startNewGame} onClose={closeOwned} startingNew={coop.startingNew} failed={coop.startFailed} finalFocusEl={togetherCard} />
    </div>
  );
}

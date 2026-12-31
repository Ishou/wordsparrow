import { useRef, type RefObject } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import { Skeleton } from '@/design-system';
import { t } from '@/ui/i18n';
import { useLate } from '@/ui/lib/useLate';
import { useWaited } from '@/ui/lib/useWaited';
import { appears } from '@/ui/page/pageStyles';
import { SkyPage } from '@/ui/page/SkyPage';
import { useResume } from '@/ui/resume/useResume';
import { GrillesEmptyState } from '@/ui/v2/GrillesEmptyState';
import { GameCard } from './GameCard';
import { GridCard } from './GridCard';
import { sortGames } from './gamesModel';
import { overCard, sectionTitle } from './gridsStyles';
import { RetryButton } from './RetryButton';
import { useGames, type Games, type GamesDeps } from './useGames';
import type { GridLists } from './useGridLists';

const srOnly = css({ srOnly: true });
const sections = css({ display: 'flex', flexDirection: 'column', gap: '24px' });
// Three, not the home's four: a day with its month and year holds on one line.
const cards = css({ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '12px', lg: { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '14px', '--waiting': '99px' } });
const item = css({ display: 'grid', minWidth: 0 });
const underTitle = css({ marginTop: '10px' });
const message = css({ margin: '0 0 0 -0.07em', fontSize: '15px', fontWeight: 'bold', lineHeight: '21px' });
const unreachable = css({ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', '& button': { alignSelf: 'flex-start', marginLeft: '-8px' } });
const kept = css({ margin: '10px 0 0 calc(3px - 0.07em)', fontSize: '13px', fontWeight: 'bold' });

function Unreachable({ games, title }: { readonly games: Games; readonly title: RefObject<HTMLHeadingElement | null> }) {
  return (
    <div className={unreachable}>
      <p role="status" className={cx(message, overCard)}>{t('home.games.unreachable')}</p>
      <RetryButton onRetry={games.retry} heading={title} />
    </div>
  );
}

function Everything({ lists: { started, startedLoading, caughtUp, todayIso }, games }: { readonly lists: GridLists; readonly games?: Games }) {
  const navigate = useNavigate();
  const title = useRef<HTMLHeadingElement>(null);
  const incomplete = startedLoading || !caughtUp;
  const late = useLate(incomplete);
  const { entries, waiting } = useResume({ started, startedLoading: incomplete && !(late && started.length > 0), games });
  const waited = useWaited(waiting);
  const now = new Date();
  const finished = games && !waiting ? sortGames(games.list, now).finished : [];
  const gameCard = (game: (typeof finished)[number]) => <GameCard game={game} now={now} onClaim={games!.claim} onLeave={games!.leave} />;
  return (
    <SkyPage title={t('home.resume.title')} titleRef={title} backTo="/" wide>
      {waiting ? (
        <>
          <p role="status" className={srOnly}>{t('v2.grilles.loading')}</p>
          <div className={cards} aria-busy="true">{[0, 1, 2].map((i) => <Skeleton key={i} tone="onCard" height="var(--waiting, 77px)" radius="var(--radii-ws-card-small)" />)}</div>
        </>
      ) : (
        <div className={cx(sections, waited && appears)}>
          {entries.length > 0 ? (
            <ul className={cards}>
              {entries.map((entry) => <li key={entry.key} className={item}>{entry.kind === 'grid' ? <GridCard grid={entry.grid} now={now} todayIso={todayIso} /> : gameCard(entry.game)}</li>)}
            </ul>
          ) : games?.loading || games?.failed ? null : <GrillesEmptyState onPlay={() => navigate({ to: '/play' })} />}
          {games?.failed ? <Unreachable games={games} title={title} /> : null}
          {games?.loading ? <p role="status" className={cx(message, overCard)}>{t('v2.grilles.plusieurs.loading')}</p> : null}
          {finished.length > 0 ? (
            <section>
              <h2 className={cx(sectionTitle, overCard)}>{t('grids.games.finished')}</h2>
              <ul className={cx(cards, underTitle)}>{finished.map((game) => <li key={game.id} className={item}>{gameCard(game)}</li>)}</ul>
              <p className={kept}>{t('grids.games.kept')}</p>
            </section>
          ) : null}
        </div>
      )}
      {games?.dialogs}
    </SkyPage>
  );
}

function WithGames({ lists, multiplayer }: { readonly lists: GridLists; readonly multiplayer: GamesDeps }) {
  return <Everything lists={lists} games={useGames(multiplayer)} />;
}

/** Everything the player began, grids and games together (ADR-0129 §18). */
export function ResumeView({ lists, multiplayer }: { readonly lists: GridLists; readonly multiplayer?: GamesDeps }) {
  return multiplayer ? <WithGames lists={lists} multiplayer={multiplayer} /> : <Everything lists={lists} />;
}

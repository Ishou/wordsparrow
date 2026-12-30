import { useMemo, useRef, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import { Skeleton } from '@/design-system';
import { StartedGridCard, startedKind } from '@/ui/home/StartedGridCard';
import { t } from '@/ui/i18n';
import { useLate } from '@/ui/lib/useLate';
import { useWaited } from '@/ui/lib/useWaited';
import { appears } from '@/ui/page/pageStyles';
import { SkyPage } from '@/ui/page/SkyPage';
import { AbonnementSheet } from '@/ui/v2/AbonnementSheet';
import { dayMonthFr, derivePrefetchDates, monthOf, nextMonth, prevMonth } from '@/ui/v2/dailyCalendarModel';
import { GrillesEmptyState } from '@/ui/v2/GrillesEmptyState';
import { usePrefetchDailies } from '@/ui/v2/usePrefetchDailies';
import { GameActions } from './GameActions';
import { GameRow, gameList } from './GameRow';
import { gameName, sortGames } from './gamesModel';
import { overCard, sectionTitle } from './gridsStyles';
import { fullDay } from './gridsText';
import { MonthCalendar, MonthCalendarLoading } from './MonthCalendar';
import { NewGameButtons } from './NewGameButtons';
import { ResumeView } from './ResumeView';
import { RetryButton } from './RetryButton';
import { useGames, type GamesDeps } from './useGames';
import { useGridLists, type GridLists, type GridListsDeps } from './useGridLists';

export type GridsView = 'calendrier' | 'en-cours' | 'a-finir' | 'multijoueur';

const message = css({ margin: '12px 0 0 -0.07em', fontSize: '15px', fontWeight: 'bold', lineHeight: '21px' });
const srOnly = css({ srOnly: true });
const unreachable = css({ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', '& button': { alignSelf: 'flex-start', marginLeft: '-8px' } });
const cards = css({ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '12px', lg: { display: 'grid', gap: '14px' } });
const two = css({ lg: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' } });
// Three, not the home's four: a day with its month and year holds on one line.
const three = css({ lg: { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', '--waiting': '99px' } });
const startedItem = css({ display: 'grid' });
const sections = css({ display: 'flex', flexDirection: 'column', gap: '24px' });
const listCard = css({ marginTop: '10px', padding: '4px 18px', borderRadius: '22px', bg: 'ws.surface', boxShadow: 'wsCard' });
const kept = css({ margin: '10px 0 0 calc(3px - 0.07em)', fontSize: '13px', fontWeight: 'bold' });

interface CalendarProps {
  readonly lists: GridLists;
  readonly month: string;
  readonly onBrowse: (month: string) => void;
}

function CalendarView({ lists, month, onBrowse }: CalendarProps) {
  const { todayIso, infos, earliestMonth, archiveLoading } = lists;
  const [offerOpen, setOfferOpen] = useState(false);
  const currentMonth = monthOf(todayIso);
  const known = infos.size > 0;
  const waited = useWaited(!known && archiveLoading);
  return (
    <SkyPage title={t('grids.title')} backTo="/">
      {!known && archiveLoading ? <MonthCalendarLoading /> : (
        <MonthCalendar
          month={month}
          todayIso={todayIso}
          infos={infos}
          waited={waited}
          onPrev={month > earliestMonth ? () => onBrowse(prevMonth(month)) : undefined}
          onNext={month < currentMonth ? () => onBrowse(nextMonth(month)) : undefined}
          onLocked={() => setOfferOpen(true)}
        />
      )}
      {!known && !archiveLoading ? <p role="status" className={message}>{t('grids.unavailable')}</p> : null}
      <AbonnementSheet open={offerOpen} context="grid" onClose={() => setOfferOpen(false)} />
    </SkyPage>
  );
}

function CardsLoading({ columns }: { readonly columns: string }) {
  return (
    <div className={cx(cards, columns)} aria-busy="true">
      {[0, 1, 2].map((i) => <Skeleton key={i} tone="onCard" height="var(--waiting, 77px)" radius={18} />)}
    </div>
  );
}

function UnfinishedView({ lists: { started: grids, startedLoading, caughtUp, todayIso } }: { readonly lists: GridLists }) {
  const navigate = useNavigate();
  const incomplete = startedLoading || !caughtUp;
  const late = useLate(incomplete);
  // Last played first, whatever comes last: a grid shown before the others would move under the finger.
  const waiting = incomplete && !(late && grids.length > 0);
  const waited = useWaited(waiting);
  return (
    <SkyPage title={t('home.list.started')} backTo="/" wide>
      {waiting ? (
        <>
          <p role="status" className={srOnly}>{t('v2.grilles.loading')}</p>
          <CardsLoading columns={three} />
        </>
      ) : grids.length > 0 ? (
        <ul className={cx(cards, three, waited && appears)}>
          {grids.map((grid) => (
            <li key={grid.kind === 'daily' ? grid.date : grid.puzzleId} className={startedItem}>
              {grid.kind === 'daily' ? (
                <StartedGridCard grid={{ ...grid, title: fullDay(grid.date, todayIso) }} />
              ) : (
                <StartedGridCard grid={grid} kind={grid.createdOn ? t('grids.unfinished.custom', { date: dayMonthFr(grid.createdOn) }) : startedKind(grid)} />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <GrillesEmptyState onPlay={() => navigate({ to: '/play' })} />
      )}
    </SkyPage>
  );
}

function GamesView(deps: GamesDeps) {
  const games = useGames(deps);
  const waited = useWaited(games.loading);
  const title = useRef<HTMLHeadingElement>(null);
  const now = new Date();
  const { current, finished } = sortGames(games.list, now);
  const section = (title: string, list: typeof current) => (list.length === 0 ? null : (
    <section className={cx(waited && appears)}>
      <h2 className={cx(sectionTitle, overCard)}>{title}</h2>
      <div className={listCard}>
        <ul className={gameList}>
          {list.map((game) => (
            <GameRow key={game.id} game={game} now={now} onClaim={games.claim} actions={<GameActions game={game} name={gameName(game)} onLeave={games.leave} />} />
          ))}
        </ul>
      </div>
    </section>
  ));
  return (
    <SkyPage title={t('home.games.title')} titleRef={title} backTo="/">
      <div className={sections}>
        <NewGameButtons {...games.newGame} />
        {current.length + finished.length > 0 ? (
          <>
            {section(t('grids.games.current'), current)}
            {section(t('grids.games.finished'), finished)}
            {finished.length > 0 ? <p className={kept}>{t('grids.games.kept')}</p> : null}
          </>
        ) : games.loading || games.failed ? (
          <div className={games.failed ? unreachable : undefined}>
            <p role="status" className={games.failed ? cx(message, overCard) : srOnly}>{t(games.failed ? 'home.games.unreachable' : 'v2.grilles.plusieurs.loading')}</p>
            {games.failed ? <RetryButton onRetry={games.retry} heading={title} /> : <CardsLoading columns={two} />}
          </div>
        ) : <p className={cx(message, overCard)}>{t('grids.games.intro')}</p>}
      </div>
      {games.dialogs}
    </SkyPage>
  );
}

export interface GridsScreenProps {
  readonly view: GridsView;
  readonly lists: GridListsDeps;
  /** Absent when multiplayer is off (ADR-0018 §10). */
  readonly multiplayer?: GamesDeps;
}

/** The pages of the player's grids; one screen, so that their lists are read once. */
export function GridsScreen({ view, lists: deps, multiplayer }: GridsScreenProps) {
  const lists = useGridLists(deps);
  const { infos, todayIso } = lists;
  // Null until the player browses, so the calendar follows the current month past midnight.
  const [browsed, setBrowsed] = useState<string | null>(null);
  const month = browsed ?? monthOf(todayIso);
  const prefetchDates = useMemo(() => derivePrefetchDates(infos, month), [infos, month]);
  usePrefetchDailies(deps.puzzleRepository, prefetchDates);
  if (view === 'en-cours') return <ResumeView lists={lists} multiplayer={multiplayer} />;
  if (view === 'a-finir') return <UnfinishedView lists={lists} />;
  if (view === 'multijoueur' && multiplayer) return <GamesView {...multiplayer} />;
  return <CalendarView lists={lists} month={month} onBrowse={setBrowsed} />;
}

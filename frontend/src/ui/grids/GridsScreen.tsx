import { useMemo, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { css } from 'styled-system/css';
import { Skeleton } from '@/design-system';
import { StartedGridCard, startedKind } from '@/ui/home/StartedGridCard';
import { t } from '@/ui/i18n';
import { AbonnementSheet } from '@/ui/v2/AbonnementSheet';
import { dayMonthFr, derivePrefetchDates, monthOf, nextMonth, prevMonth } from '@/ui/v2/dailyCalendarModel';
import { GrillesEmptyState } from '@/ui/v2/GrillesEmptyState';
import { usePrefetchDailies } from '@/ui/v2/usePrefetchDailies';
import { GameActions } from './GameActions';
import { GameRow, gameList } from './GameRow';
import { GamesCard } from './GamesCard';
import { gameName, sortGames } from './gamesModel';
import { GridsPage } from './GridsPage';
import { sectionTitle } from './gridsStyles';
import { fullDay } from './gridsText';
import { MonthCalendar, MonthCalendarLoading } from './MonthCalendar';
import { NewGameButtons } from './NewGameButtons';
import { UnfinishedCards } from './UnfinishedCards';
import { useGames, type Games, type GamesDeps } from './useGames';
import { useGridLists, type GridLists, type GridListsDeps } from './useGridLists';

export type GridsView = 'calendrier' | 'a-finir' | 'multijoueur';

const layout = css({ display: 'flex', flexDirection: 'column', gap: '24px', lg: { display: 'grid', gridTemplateColumns: 'minmax(0, 560fr) minmax(0, 452fr)', gap: '18px 28px', alignItems: 'start' } });
// A phone shows the grids to finish first; a computer has them beside the calendar.
const calendarSlot = css({ minWidth: 0, order: 2, lg: { order: 0, gridRow: '1 / span 3' } });
const unfinishedSlot = css({ minWidth: 0, order: 1 });
const gamesSlot = css({ minWidth: 0, order: 3 });
const message = css({ margin: '12px 0 0', fontSize: '15px', fontWeight: 'bold', lineHeight: '21px' });
const cards = css({ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '12px', lg: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '14px' } });
const sections = css({ display: 'flex', flexDirection: 'column', gap: '24px' });
const listCard = css({ marginTop: '10px', padding: '4px 18px', borderRadius: '22px', bg: 'ws.surface', boxShadow: 'wsCard' });
const kept = css({ margin: '10px 4px 0', fontSize: '13px', fontWeight: 'bold' });

interface CalendarProps {
  readonly lists: GridLists;
  readonly games?: Games;
  readonly month: string;
  readonly onBrowse: (month: string) => void;
}

function CalendarView({ lists, games, month, onBrowse }: CalendarProps) {
  const { todayIso, infos, earliestMonth, started, archiveLoading } = lists;
  const [offerOpen, setOfferOpen] = useState(false);
  const currentMonth = monthOf(todayIso);
  const known = infos.size > 0;
  return (
    <GridsPage wide title={t('grids.title')} backTo="/">
      <div className={layout}>
        <div className={calendarSlot}>
          {!known && archiveLoading ? <MonthCalendarLoading /> : (
            <MonthCalendar
              month={month}
              todayIso={todayIso}
              infos={infos}
              onPrev={month > earliestMonth ? () => onBrowse(prevMonth(month)) : undefined}
              onNext={month < currentMonth ? () => onBrowse(nextMonth(month)) : undefined}
              onLocked={() => setOfferOpen(true)}
            />
          )}
          {!known && !archiveLoading ? <p role="status" className={message}>{t('grids.unavailable')}</p> : null}
        </div>
        {started.length > 0 ? <div className={unfinishedSlot}><UnfinishedCards grids={started} todayIso={todayIso} /></div> : null}
        {games ? <div className={gamesSlot}><GamesCard games={games} /></div> : null}
      </div>
      <AbonnementSheet open={offerOpen} context="grid" onClose={() => setOfferOpen(false)} />
    </GridsPage>
  );
}

function ListLoading({ label }: { readonly label: string }) {
  return (
    <div className={cards} role="status" aria-busy="true" aria-label={label}>
      {[0, 1, 2].map((i) => <Skeleton key={i} tone="onCard" height={77} radius={18} />)}
    </div>
  );
}

function UnfinishedView({ lists: { started, startedLoading, todayIso } }: { readonly lists: GridLists }) {
  const navigate = useNavigate();
  return (
    <GridsPage title={t('home.list.started')} backTo="/grilles">
      {started.length > 0 ? (
        <ul className={cards}>
          {started.map((grid) => (
            <li key={grid.kind === 'daily' ? grid.date : grid.puzzleId}>
              {grid.kind === 'daily' ? (
                <StartedGridCard grid={{ ...grid, title: fullDay(grid.date, todayIso) }} />
              ) : (
                <StartedGridCard grid={grid} kind={grid.createdOn ? t('grids.unfinished.custom', { date: dayMonthFr(grid.createdOn) }) : startedKind(grid)} />
              )}
            </li>
          ))}
        </ul>
      ) : startedLoading ? (
        <ListLoading label={t('v2.grilles.loading')} />
      ) : (
        <GrillesEmptyState onPlay={() => navigate({ to: '/play' })} />
      )}
    </GridsPage>
  );
}

function GamesView({ games }: { readonly games: Games }) {
  const { current, finished } = sortGames(games.list);
  const now = new Date();
  const section = (title: string, list: typeof current) => (list.length === 0 ? null : (
    <section>
      <h2 className={sectionTitle}>{title}</h2>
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
    <GridsPage title={t('home.modes.multi')} backTo="/grilles">
      <div className={sections}>
        <NewGameButtons {...games.newGame} />
        {games.list.length > 0 ? (
          <>
            {section(t('grids.games.current'), current)}
            {section(t('grids.games.finished'), finished)}
            {finished.length > 0 ? <p className={kept}>{t('grids.games.kept')}</p> : null}
          </>
        ) : games.loading ? <ListLoading label={t('v2.grilles.plusieurs.loading')} /> : <p className={message}>{t('grids.games.intro')}</p>}
      </div>
    </GridsPage>
  );
}

function View({ view, ...calendar }: CalendarProps & { readonly view: GridsView }) {
  if (view === 'a-finir') return <UnfinishedView lists={calendar.lists} />;
  return view === 'multijoueur' && calendar.games ? <GamesView games={calendar.games} /> : <CalendarView {...calendar} />;
}

function WithGames({ deps, ...props }: Omit<CalendarProps, 'games'> & { readonly view: GridsView; readonly deps: Omit<GamesDeps, 'refreshKey'> }) {
  const games = useGames({ ...deps, refreshKey: props.view });
  return <><View {...props} games={games} />{games.dialogs}</>;
}

export interface GridsScreenProps {
  readonly view: GridsView;
  readonly lists: GridListsDeps;
  /** Absent when multiplayer is off (ADR-0018 §10). */
  readonly multiplayer?: Omit<GamesDeps, 'refreshKey'>;
}

/** The three pages of the player's grids; one screen, so that their lists are read once. */
export function GridsScreen({ view, lists: deps, multiplayer }: GridsScreenProps) {
  const lists = useGridLists(deps);
  const { infos, todayIso } = lists;
  // Null until the player browses, so the calendar follows the current month past midnight.
  const [browsed, setBrowsed] = useState<string | null>(null);
  const month = browsed ?? monthOf(todayIso);
  const prefetchDates = useMemo(() => derivePrefetchDates(infos, month), [infos, month]);
  usePrefetchDailies(deps.puzzleRepository, prefetchDates);
  const props = { view, lists, month, onBrowse: setBrowsed };
  return multiplayer ? <WithGames {...props} deps={multiplayer} /> : <View {...props} />;
}

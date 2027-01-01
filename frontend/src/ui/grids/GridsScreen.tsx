import { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import { touchRoom } from '@/design-system/touchRoom';
import { focusRing } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { useWaited } from '@/ui/lib/useWaited';
import { SkyPage } from '@/ui/page/SkyPage';
import { hasDailyPages } from '@/ui/seo';
import { AbonnementSheet } from '@/ui/v2/AbonnementSheet';
import { derivePrefetchDates, monthOf, nextMonth, prevMonth } from '@/ui/v2/dailyCalendarModel';
import { usePrefetchDailies } from '@/ui/v2/usePrefetchDailies';
import { MonthCalendar, MonthCalendarLoading } from './MonthCalendar';
import { ResumeView } from './ResumeView';
import type { GamesDeps } from './useGames';
import { useGridLists, type GridLists, type GridListsDeps } from './useGridLists';

export type GridsView = 'calendrier' | 'en-cours';

const message = css({ margin: '12px 0 0 -0.07em', fontSize: '15px', fontWeight: 'bold', lineHeight: '21px' });
const byDate = css({ display: 'flex', alignItems: 'center', width: 'fit-content', minHeight: '44px', margin: '12px 0 0', borderRadius: 'wsControlSmall', color: 'inherit', fontSize: '15px', fontWeight: 'bold', textDecoration: 'underline', textUnderlineOffset: '3px', lg: { marginLeft: '2px' } });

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
  const waiting = !known && archiveLoading;
  const waited = useWaited(waiting);
  return (
    <SkyPage title={t('grids.title')} ends="groundThenGarden" gardenFrom="50em" backTo="/">
      {waiting ? <MonthCalendarLoading /> : (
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
      {/* In the prerendered page for whoever only reads its links, but seen once the calendar has its height: it would move under the finger. */}
      {hasDailyPages(todayIso) ? <Link to="/mots-fleches" className={cx(touchRoom, byDate, focusRing)} style={waiting ? { visibility: 'hidden' } : undefined}>{t('v2.dailyGrids.title')}</Link> : null}
      <AbonnementSheet open={offerOpen} context="grid" onClose={() => setOfferOpen(false)} />
    </SkyPage>
  );
}

export interface GridsScreenProps {
  readonly view: GridsView;
  readonly lists: GridListsDeps;
  /** Without it, the games are not shown. */
  readonly multiplayer?: GamesDeps;
}

/** The two pages of the player's grids; one screen, so that their lists are read once. */
export function GridsScreen({ view, lists: deps, multiplayer }: GridsScreenProps) {
  const lists = useGridLists(deps);
  const { infos, todayIso } = lists;
  // Null until the player browses, so the calendar follows the current month past midnight.
  const [browsed, setBrowsed] = useState<string | null>(null);
  const month = browsed ?? monthOf(todayIso);
  const prefetchDates = useMemo(() => derivePrefetchDates(infos, month), [infos, month]);
  usePrefetchDailies(deps.puzzleRepository, prefetchDates);
  if (view === 'en-cours') return <ResumeView lists={lists} multiplayer={multiplayer} />;
  return <CalendarView lists={lists} month={month} onBrowse={setBrowsed} />;
}

import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { CaretRight, UserCircle } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { gamesExpected } from '@/application/session/HomeMemory';
import { sortGames } from '@/ui/grids/gamesModel';
import { useGames, type Games, type GamesDeps } from '@/ui/grids/useGames';
import { t } from '@/ui/i18n';
import { LINES, ResumeSection } from '@/ui/resume/ResumeSection';
import { useResume } from '@/ui/resume/useResume';
import { GroundEdge } from './GroundEdge';
import { WeekStrip } from './WeekStrip';
import type { StartedGrid } from './homeModel';
import { useClaim, useListedGames, type ListedGames } from './useListedGames';
import { cardOnComputer, focusable, fourColumns, raised, sectionHead, sectionLink, sectionTitle, sectionWords, veil } from './homeStyles';
import type { HomeModel } from './useHomeModel';

const visitorMain = css({ display: 'flex', flexDirection: 'column', gap: '20px', minWidth: 0, '& > *': { lg: { gridColumn: 'span 2' } } });
/** On a computer, two halves: the notebook, then the week with what follows it. */
export const homeRows = css({
  // The first section lies on the ground of the garden itself; on a computer, where they stand side by side, one band is enough.
  '& > [data-week]:first-child [data-band]': { display: 'none' }, '& > [data-week] ~ [data-modes]': { '--band': 'token(colors.ws.groundDeep)', lg: { '--band': 'token(colors.ws.groundMid)' } },
  lg: { '& > [data-week] [data-band], & > [data-week]:first-child ~ [data-modes] [data-band]': { display: 'none' }, '& > [data-resume=tall] ~ [data-modes]': { '--edge-top': '58px' }, '&:has(> [data-week])': {
  display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gridTemplateRows: '1fr', columnGap: '22px', '--beside-rows': '1', '&:has(> [data-account])': { '--beside-rows': '2' },
  '& > *': { gridColumn: '1 / -1' },
  '& > [data-resume]': { gridColumn: '1', gridRow: '1 / span var(--beside-rows)' },
  '& > [data-resume=tall]': { gridRow: '1 / span calc(var(--beside-rows) + 1)' },
  '& > [data-week], & > [data-account]': { gridColumn: '1' },
  '& > [data-modes]': { gridColumn: '2', gridRow: '1 / span var(--beside-rows)' },
  '& > [data-resume] ~ [data-week], & > [data-resume] ~ [data-account], & > [data-resume=tall] ~ [data-modes]': { gridColumn: '2', gridRow: 'auto' },
  '& > [data-resume=beside] ~ [data-modes]': { gridColumn: '1 / -1', gridRow: 'auto' },
} } });
const resumeRow = css({ minWidth: 0, display: 'grid' });
// Nothing was expected there: under all the rest but the small links of the foot.
const below = css({ minWidth: 0, order: 1 });
const week = css({ position: 'relative', minWidth: 0, display: 'flex', flexDirection: 'column' });
const weekCard = css({ marginInline: '-1px', lg: { flex: 1, display: 'grid', alignItems: 'center', marginInline: 0, bg: 'ws.surface', borderRadius: 'wsCard', padding: '18px 20px 20px', boxShadow: 'wsCard' } });
const accountRow = css({ display: 'flex' });
const accountCard = css({ display: 'flex', alignItems: 'center', gap: '14px', width: '100%', padding: '18px 20px', border: 0, borderRadius: 'wsCard', bg: 'ws.surface', color: 'ws.text', fontFamily: 'wsUi', textAlign: 'left', cursor: 'pointer', boxShadow: 'wsCard' });
const accountTile = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '46px', height: '46px', flex: 'none', borderRadius: 'wsIcon', bg: 'ws.actionSoft', color: 'ws.onAvatar', _dark: { bg: 'ws.avatar' } });
const accountTitle = css({ display: 'block', fontSize: '16px', fontWeight: 'black', lineHeight: '22px' });
const accountText = css({ display: 'block', fontSize: '13px', fontWeight: 'bold', lineHeight: '22px', color: 'ws.textMuted' });
const howTo = css({ display: 'flex', justifyContent: 'center' });
const howToLink = css({ lg: { _hover: { textDecoration: 'none' }, flex: 1, justifyContent: 'space-between', padding: '18px 20px', borderRadius: 'wsCard', bg: 'ws.surface', fontSize: '16px', boxShadow: 'wsCard' } });

function Caret() {
  return <CaretRight size={16} weight="bold" aria-hidden="true" />;
}

const toPlay = ({ date, title }: HomeModel['catchUp'][number]): StartedGrid => ({ kind: 'daily', date, title, pct: 0 });

export interface PlayerSectionsProps {
  readonly model: HomeModel;
  /** Without it, playing together is not offered. */
  readonly multiplayer?: GamesDeps;
  /** Set for a guest, whose grids live on this device only. */
  readonly onSignIn?: () => void;
}

/** What `homeRows` places, on a computer, around the ways to play. */
export function PlayerSections({ multiplayer, ...rest }: PlayerSectionsProps) {
  return multiplayer ? <WithGames {...rest} multiplayer={multiplayer} /> : <Sections {...rest} expectedGames={0} />;
}

function WithGames({ multiplayer, ...rest }: PlayerSectionsProps & { readonly multiplayer: GamesDeps }) {
  const { homeMemory } = multiplayer;
  const games = useGames(multiplayer);
  const [expectedGames] = useState(() => (games.loading ? gamesExpected(homeMemory) : games.list.length));
  const listed = useListedGames(games, multiplayer);
  const claim = useClaim(listed, games.claim);
  // Answered while nobody knows who is there, their number would be a guest's.
  const failed = games.failed || (listed.last === true && !games.loading);
  return <Sections {...rest} games={{ ...games, failed, claim }} listed={listed} expectedGames={expectedGames} />;
}

type Shape = 'none' | 'beside' | 'tall';
const BESIDE = 3;
const shapeOf = (lines: number): Shape => (lines === 0 ? 'none' : lines > BESIDE ? 'tall' : 'beside');

function Sections({ model, games, listed: listedGames, expectedGames: known, onSignIn }: Omit<PlayerSectionsProps, 'multiplayer'> & { readonly games?: Games; readonly listed?: ListedGames; readonly expectedGames: number | undefined }) {
  const expectedGames = known ?? 1;
  const { started, received, catchUp, action, today, listsLoading } = model;
  // The grid the main button opens is not repeated, but counts on the page of all of them.
  const listed = action.kind === 'finish-other' ? started.slice(1) : started;
  const offered = today.status === 'solved' && started.length === 0 ? 1 : 0;
  const missed = catchUp.slice(offered, offered + LINES).map(toPlay);
  const resume = useResume({ started: [...listed, ...received], startedLoading: listsLoading, missed, fillTo: LINES, grids: [...started, ...received, ...catchUp.map(toPlay)], games: listedGames, awaitGames: expectedGames > 0 });
  const begun = listed.length + received.length + expectedGames;
  // The game nobody is sure of does not count here: « Voir les N » would come under the lines, then leave.
  const sure = listed.length + received.length + (known ?? 0);
  const lines = resume.waiting ? (listsLoading ? LINES : Math.min(sure > LINES ? LINES + 1 : LINES, begun + missed.length)) : resume.entries.length + (resume.place === null ? 0 : 1);
  // Taken from the first frame and held: nothing the player is about to press may move.
  const [shape] = useState(() => shapeOf(lines));
  const gamesMissing = games !== undefined && (games.loading || games.failed);
  const count = started.length + received.length + (today.status === 'started' ? 1 : 0) + (gamesMissing ? expectedGames : games ? sortGames(games.list, new Date()).current.length : 0);
  const countState = model.count === 'late' || games?.failed ? 'late' : model.count === 'waiting' || games?.loading ? 'waiting' : 'known';
  const list = <ResumeSection resume={resume} count={count} countState={countState} expected={lines} guessed={resume.waiting && (listsLoading || known === undefined)} lines={shape === 'beside' ? BESIDE : LINES} games={games} />;
  return (
    <>
      {shape === 'none' ? null : <div className={resumeRow} data-resume={shape}>{list}</div>}
      <section className={week} aria-busy={listsLoading || undefined} data-week="">
        <GroundEdge />
        <div className={sectionHead}>
          <h2 className={sectionTitle}>{t('home.week.title')}</h2>
          <Link to="/grilles" className={sectionLink}>{t('home.week.calendar')}<Caret /></Link>
        </div>
        <div className={cx(weekCard, cardOnComputer)}><WeekStrip days={model.week} /></div>
      </section>
      {onSignIn ? <div className={accountRow} data-account=""><AccountCard onSignIn={onSignIn} /></div> : null}
      {shape === 'none' && lines > 0 && !resume.waiting ? <div className={below}>{list}</div> : null}
      {games?.dialogs}
    </>
  );
}

function AccountCard({ onSignIn }: { readonly onSignIn: () => void }) {
  return (
    <button type="button" data-early="account" className={cx(accountCard, focusable, raised)} onClick={onSignIn}>
      <span className={accountTile}><UserCircle size={25} weight="fill" aria-hidden="true" /></span>
      <span className={css({ flex: 1 })}>
        <span className={accountTitle}>{t('home.account.title')}</span>
        <span className={accountText} data-detail="">{t('home.account.text')}</span>
      </span>
      <Caret />
    </button>
  );
}

export function VisitorSections({ onSignIn }: { readonly onSignIn: () => void }) {
  return (
    <div className={cx(visitorMain, fourColumns)}>
      <AccountCard onSignIn={onSignIn} />
      <div className={howTo}><Link to="/aide" className={cx(sectionWords, veil, raised, howToLink, cardOnComputer)}>{t('home.howTo')}<Caret /></Link></div>
    </div>
  );
}

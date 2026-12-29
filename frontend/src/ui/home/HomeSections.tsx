import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { CaretRight, UserCircle } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { breathes } from '@/design-system';
import { t } from '@/ui/i18n';
import { useWaited } from '@/ui/lib/useWaited';
import { appears } from '@/ui/page/pageStyles';
import { WeekStrip } from './WeekStrip';
import type { StartedGrid } from './homeModel';
import { focusable, raised, sectionHead, sectionLink, sectionTitle, sectionWords, veil } from './homeStyles';
import { SeeAllLink } from './SeeAllLink';
import { StartedGridCard } from './StartedGridCard';
import type { HomeModel } from './useHomeModel';

const visitorMain = css({ display: 'flex', flexDirection: 'column', gap: '20px', minWidth: 0, order: 1, lg: { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', columnGap: '24px', '& > :first-child': { gridColumn: 'span 2' } } });
// On a computer every row shares these three columns; the week leaves the third to the games, or to the account of a guest without any.
const rows = css({ display: 'flex', flexDirection: 'column', gap: '20px', minWidth: 0, lg: { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', columnGap: '24px' } });
const week = css({ minWidth: 0, display: 'flex', flexDirection: 'column', lg: { gridColumn: '1 / -1', '&:has(~ [data-beside])': { gridColumn: '1 / 3' } } });
const weekCard = css({ marginInline: '-1px', lg: { flex: 1, display: 'grid', alignItems: 'center', marginInline: 0, bg: 'ws.surface', borderRadius: '22px', padding: '18px 20px 20px', boxShadow: 'wsCard' } });
const list = css({ minWidth: 0, lg: { gridColumn: '1 / -1' } });
const account = css({ display: 'flex', lg: { gridColumn: '1 / -1', '&[data-beside]:not([data-beside] ~ &)': { gridColumn: '3', gridRow: '1', paddingTop: '44px' } } });
const cards = css({ listStyle: 'none', margin: 0, padding: 0, lg: { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '14px 24px' } });
// A phone shows the latest grid only; the link above leads to the others.
const cardItem = css({ '&:not(:first-child)': { display: 'none' }, lg: { display: 'grid', '&:not(:first-child)': { display: 'grid' } } });
const placeholder = css({ height: '77px', borderRadius: '18px', bg: 'ws.surface', opacity: 0.5, '--breath': '0.3', lg: { height: '99px' } });
const accountCard = css({ display: 'flex', alignItems: 'center', gap: '14px', width: '100%', padding: '18px 20px', border: 0, borderRadius: '22px', bg: 'ws.surface', color: 'ws.text', fontFamily: 'wsUi', textAlign: 'left', cursor: 'pointer', boxShadow: 'wsCard' });
const accountTile = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '46px', height: '46px', flex: 'none', borderRadius: '15px', bg: 'ws.actionSoft', color: 'ws.onAvatar', _dark: { bg: 'ws.avatar' } });
const accountTitle = css({ display: 'block', fontSize: '16px', fontWeight: 'black', lineHeight: '22px' });
const accountText = css({ display: 'block', fontSize: '13px', fontWeight: 'bold', lineHeight: '22px', color: 'ws.textMuted' });
const howTo = css({ display: 'flex', justifyContent: 'center' });
const howToLink = css({ lg: { _hover: { textDecoration: 'none' }, flex: 1, justifyContent: 'space-between', padding: '18px 20px', borderRadius: '22px', bg: 'ws.surface', fontSize: '16px', boxShadow: 'wsCard' } });
const phoneOnly = css({ lg: { display: 'none' } });
const SHOWN = 3;

function Caret() {
  return <CaretRight size={16} weight="bold" aria-hidden="true" />;
}

const toPlay = ({ date, title }: HomeModel['catchUp'][number]): StartedGrid => ({ kind: 'daily', date, title, pct: 0 });

/** Unfinished grids, completed with missed ones; the one the main button opens is not repeated, but counts in the full list. */
function gridList({ started, catchUp, action, today }: HomeModel) {
  const unfinished = action.kind === 'finish-other' ? started.slice(1) : started;
  if (unfinished.length === 0) {
    const offered = today.status === 'solved' && started.length === 0 ? 1 : 0;
    return { title: t('home.list.catchUp'), grids: catchUp.slice(offered, offered + SHOWN).map(toPlay), total: 0, more: 0 };
  }
  const grids = [...unfinished, ...catchUp.map(toPlay)].slice(0, SHOWN);
  const title = grids.length > unfinished.length ? t('home.list.toPlay') : t('home.list.started');
  return { title, grids, total: started.length + (today.status === 'started' ? 1 : 0), more: unfinished.length };
}

export interface PlayerSectionsProps {
  readonly model: HomeModel;
  /** The player's multiplayer games; draws nothing when they have none. */
  readonly games?: ReactNode;
  /** Set for a guest, whose grids live on this device only. */
  readonly onSignIn?: () => void;
}

export function PlayerSections({ model, games, onSignIn }: PlayerSectionsProps) {
  const { title, grids, total, more } = gridList(model);
  const waiting = model.listsLoading;
  const waited = useWaited(waiting);
  return (
    <div className={rows}>
      <section className={week} aria-busy={model.listsLoading || undefined}>
        <div className={sectionHead}>
          <h2 className={sectionTitle}>{t('home.week.title')}</h2>
          <Link to="/grilles" className={sectionLink}>{t('home.week.calendar')}<Caret /></Link>
        </div>
        <div className={weekCard}><WeekStrip days={model.week} /></div>
      </section>
      {games}
      {waiting || grids.length > 0 ? (
        <section className={list} aria-busy={waiting || undefined}>
          <div className={sectionHead}>
            <h2 className={sectionTitle}>{waiting ? t('home.list.started') : title}</h2>
            {more > 1 ? <SeeAllLink to="/grilles/a-finir" count={total} state={model.count} className={cx(more <= SHOWN && phoneOnly)} /> : null}
          </div>
          {waiting ? (
            <div className={cx(placeholder, breathes)} />
          ) : (
            <ul className={cx(cards, waited && appears)}>
              {grids.map((grid) => (
                <li key={grid.kind === 'daily' ? grid.date : grid.puzzleId} className={cardItem}><StartedGridCard grid={grid} /></li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
      {onSignIn ? <div className={account} data-beside=""><AccountCard onSignIn={onSignIn} /></div> : null}
    </div>
  );
}

function AccountCard({ onSignIn }: { readonly onSignIn: () => void }) {
  return (
    <button type="button" data-early="account" className={cx(accountCard, focusable, raised)} onClick={onSignIn}>
      <span className={accountTile}><UserCircle size={25} weight="fill" aria-hidden="true" /></span>
      <span className={css({ flex: 1 })}>
        <span className={accountTitle}>{t('home.account.title')}</span>
        <span className={accountText}>{t('home.account.text')}</span>
      </span>
      <Caret />
    </button>
  );
}

export function VisitorSections({ onSignIn }: { readonly onSignIn: () => void }) {
  return (
    <div className={visitorMain}>
      <AccountCard onSignIn={onSignIn} />
      <div className={howTo}><Link to="/aide" className={cx(sectionWords, veil, raised, howToLink)}>{t('home.howTo')}<Caret /></Link></div>
    </div>
  );
}

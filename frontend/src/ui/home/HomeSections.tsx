import { Link } from '@tanstack/react-router';
import { CaretRight, UserCircle } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { t } from '@/ui/i18n';
import type { StartedGrid } from './homeModel';
import { focusable, pressable, sectionHead, sectionLink, sectionTitle } from './homeStyles';
import { StartedGridCard } from './StartedGridCard';
import type { HomeModel } from './useHomeModel';
import { WeekStrip } from './WeekStrip';

// One layout for the two columns, shared by the page and the newcomer's row.
export const columns = css({ lg: { display: 'grid', gridTemplateColumns: 'minmax(0, 660fr) minmax(0, 352fr)', columnGap: '28px' } });
const main = css({ display: 'flex', flexDirection: 'column', gap: '20px', minWidth: 0 });
const visitorMain = css({ display: 'flex', flexDirection: 'column', gap: '20px', minWidth: 0, order: 1, lg: { gridColumn: '1 / -1' } });
const weekCard = css({ lg: { order: 1, bg: 'ws.surface', borderRadius: '22px', padding: '8px 22px 18px', boxShadow: 'wsCard' } });
const weekRow = css({ lg: { paddingInline: '20px' } });
const cards = css({ listStyle: 'none', margin: 0, padding: 0, lg: { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '14px' } });
// A phone shows the latest grid only; the link above leads to the others.
const cardItem = css({ '&:not(:first-child)': { display: 'none' }, lg: { '&:not(:first-child)': { display: 'block' } } });
const placeholder = css({ height: '77px', borderRadius: '18px', bg: 'ws.surface', opacity: 0.5, lg: { height: '94px' } });
const accountCard = css({ display: 'flex', alignItems: 'center', gap: '14px', width: '100%', padding: '18px', border: 0, borderRadius: '22px', bg: 'ws.surface', color: 'ws.text', fontFamily: 'wsUi', textAlign: 'left', cursor: 'pointer', boxShadow: 'wsCard' });
const accountTile = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '46px', height: '46px', flex: 'none', borderRadius: '15px', bg: 'ws.actionSoft', color: 'ws.onAvatar', _dark: { bg: 'ws.avatar' } });
const accountTitle = css({ display: 'block', fontSize: '16px', fontWeight: 'black', lineHeight: '22px' });
const accountText = css({ display: 'block', fontSize: '13px', fontWeight: 'bold', lineHeight: '22px', color: 'ws.textMuted' });
const howTo = css({ display: 'flex', justifyContent: 'center' });
const howToLink = css({ lg: { flex: 1, justifyContent: 'space-between', padding: '18px 22px', borderRadius: '22px', bg: 'ws.surface', fontSize: '16px', boxShadow: 'wsCard' } });
const phoneOnly = css({ lg: { display: 'none' } });
const SHOWN = 3;

function Caret() {
  return <CaretRight size={16} weight="bold" aria-hidden="true" />;
}

/** Unfinished grids, or grids to catch up on; the one the main button opens is not repeated, but counts in the full list. */
function gridList({ started, catchUp, action, today }: HomeModel) {
  const unfinished = action.kind === 'finish-other' ? started.slice(1) : started;
  if (unfinished.length > 0) return { title: t('home.list.started'), grids: unfinished.slice(0, SHOWN), total: started.length + (today.status === 'started' ? 1 : 0), more: unfinished.length };
  const offered = today.status === 'solved' && started.length === 0 ? 1 : 0;
  const grids = catchUp.slice(offered, offered + SHOWN).map(({ date, title }): StartedGrid => ({ kind: 'daily', date, title, pct: 0 }));
  return { title: t('home.list.catchUp'), grids, total: 0, more: 0 };
}

export function PlayerSections({ model }: { readonly model: HomeModel }) {
  const { title, grids, total, more } = gridList(model);
  const waiting = model.listsLoading && grids.length === 0;
  return (
    <div className={main}>
      <section className={weekCard} aria-busy={model.listsLoading || undefined}>
        <div className={sectionHead}>
          <h2 className={sectionTitle}>{t('home.week.title')}</h2>
          <Link to="/grilles" className={sectionLink}>{t('home.week.calendar')}<Caret /></Link>
        </div>
        <div className={weekRow}><WeekStrip days={model.week} /></div>
      </section>
      {waiting || grids.length > 0 ? (
        <section aria-busy={waiting || undefined}>
          <div className={sectionHead}>
            <h2 className={sectionTitle}>{waiting ? t('home.list.started') : title}</h2>
            {more > 1 ? <Link to="/grilles/a-finir" className={cx(sectionLink, more <= SHOWN && phoneOnly)}>{t('home.list.seeAll', { count: total })}<Caret /></Link> : null}
          </div>
          {waiting ? (
            <div className={placeholder} />
          ) : (
            <ul className={cards}>
              {grids.map((grid) => (
                <li key={grid.kind === 'daily' ? grid.date : grid.puzzleId} className={cardItem}><StartedGridCard grid={grid} /></li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}

export function VisitorSections({ onSignIn }: { readonly onSignIn: () => void }) {
  return (
    <div className={cx(visitorMain, columns)}>
      <button type="button" className={cx(accountCard, focusable, pressable)} onClick={onSignIn}>
        <span className={accountTile}><UserCircle size={25} weight="fill" aria-hidden="true" /></span>
        <span className={css({ flex: 1 })}>
          <span className={accountTitle}>{t('home.account.title')}</span>
          <span className={accountText}>{t('home.account.text')}</span>
        </span>
        <Caret />
      </button>
      <div className={howTo}><Link to="/aide" className={cx(sectionLink, howToLink)}>{t('home.howTo')}<Caret /></Link></div>
    </div>
  );
}

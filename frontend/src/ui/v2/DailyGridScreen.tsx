import { Link } from '@tanstack/react-router';
import { css } from 'styled-system/css';
import type { Puzzle } from '@/domain';
import { orderClues, type OrderedClue } from '@/ui/components/grid/orderClues';
import { t } from '@/ui/i18n';
import { fullDateFr, hasDailyPages, isPublishedDay, shiftIsoDate } from '@/ui/seo';
import { AppShell } from './AppShell';
import { BackHeader } from './BackHeader';
import { contentCard, lede, sectionBody, sectionHeading } from './contentPage';

const stack = css({ display: 'flex', flexDirection: 'column', gap: '14px' });
const title = css({ fontFamily: 'wsDisplay', fontWeight: 'semibold', fontSize: '26px', lineHeight: '1.1', color: 'ws.jadeInk', margin: '0 0 4px' });
const cta = css({
  display: 'block',
  textAlign: 'center',
  textDecoration: 'none',
  bg: 'ws.sakuraDark',
  color: 'ws.onAction',
  fontFamily: 'wsUi',
  fontWeight: 'black',
  fontSize: '16px',
  padding: '14px',
  borderRadius: 'wsButton',
  _focusVisible: { outline: '3px solid token(colors.ws.sakuraRose)', outlineOffset: '2px' },
});
const clueList = css({ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '4px' });
const dayNav = css({ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: '12px' });
const allDays = css({ flexBasis: '100%', display: 'flex', justifyContent: 'center' });
const dayLink = css({ fontFamily: 'wsUi', fontSize: '14px', fontWeight: 'bold', color: 'ws.jadeInk', textDecoration: 'underline', display: 'inline-flex', alignItems: 'center', minHeight: '44px' });

function ClueSection({ heading, clues }: { readonly heading: string; readonly clues: ReadonlyArray<OrderedClue> }) {
  return (
    <section className={contentCard}>
      <h2 className={sectionHeading}>{heading}</h2>
      <ul className={clueList}>
        {clues.map((clue) => (
          <li key={clue.key} className={sectionBody}>
            {t('v2.dailyGrid.clue', { clue: clue.text, length: clue.cells.length })}
          </li>
        ))}
      </ul>
    </section>
  );
}

export interface DailyGridScreenProps {
  readonly date: string;
  readonly today: string;
  readonly puzzle: Puzzle;
}

export function DailyGridScreen({ date, today, puzzle }: DailyGridScreenProps) {
  const clues = orderClues(puzzle);
  const details = [
    puzzle.gridNumber == null ? null : t('v2.dailyGrid.number', { number: puzzle.gridNumber }),
    puzzle.difficulty == null ? null : t(`v2.dailyGrid.difficulty.${puzzle.difficulty}`),
  ].filter((detail) => detail !== null);
  const previous = shiftIsoDate(date, -1);
  const next = shiftIsoDate(date, 1);
  return (
    <AppShell variant="flow" topBar={<BackHeader to="/" />} backTo="/">
      <article className={stack}>
        <header>
          <h1 className={title}>{t('v2.dailyGrid.title', { date: fullDateFr(date) })}</h1>
          {details.length > 0 ? <p className={lede}>{details.join(' · ')}</p> : null}
          <p className={lede}>
            {t('v2.dailyGrid.lede', { width: puzzle.width, height: puzzle.height, count: clues.length })}
          </p>
        </header>
        <Link to="/play" search={{ date }} className={cta}>
          {t('v2.dailyGrid.cta')}
        </Link>
        <ClueSection heading={t('v2.dailyGrid.across')} clues={clues.filter((c) => c.across)} />
        <ClueSection heading={t('v2.dailyGrid.down')} clues={clues.filter((c) => !c.across)} />
        <nav className={dayNav} aria-label={t('v2.dailyGrid.nav')}>
          {isPublishedDay(previous, today) ? (
            <Link to="/mots-fleches/$date" params={{ date: previous }} className={dayLink}>{t('v2.dailyGrid.previous')}</Link>
          ) : <span />}
          {isPublishedDay(next, today) ? (
            <Link to="/mots-fleches/$date" params={{ date: next }} className={dayLink}>{t('v2.dailyGrid.next')}</Link>
          ) : null}
          {hasDailyPages(today) ? <span className={allDays}><Link to="/mots-fleches" activeOptions={{ exact: true }} className={dayLink}>{t('v2.dailyGrids.title')}</Link></span> : null}
        </nav>
      </article>
    </AppShell>
  );
}

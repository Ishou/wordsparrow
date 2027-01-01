import { Link } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import { touchRoom } from '@/design-system/touchRoom';
import type { Puzzle } from '@/domain';
import { orderClues, type OrderedClue } from '@/ui/components/grid/orderClues';
import { focusRing } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { fullDateFr, hasDailyPages, isPublishedDay, shiftIsoDate } from '@/ui/seo';
import { button, primary } from '@/ui/page/pageStyles';
import { SkyPage } from '@/ui/page/SkyPage';
import { Ground } from '@/ui/page/Ground';
import { textCard, TextSection } from '@/ui/texts/TextPage';

const title = css({ maxWidth: '16em', margin: '18px auto 0', fontFamily: 'wsDisplay', fontSize: '29px', fontWeight: 'semibold', lineHeight: '1.12', color: 'ws.skyText', textAlign: 'center', textWrap: 'balance' });
const onGround = css({ marginTop: '60px' });
const facts = css({ margin: '0 0 18px 2px', fontSize: '17px', fontWeight: 'bold', lineHeight: '25px', '& p': { margin: 0 } });
const cards = css({ marginTop: '18px' });
const clueList = css({ '&&': { listStyle: 'none', padding: 0 } });
const dayNav = css({ '--under': '0px', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: '18px', marginTop: '12px' });
const allDays = css({ flexBasis: '100%', display: 'flex', justifyContent: 'center' });
const dayLink = cx(touchRoom, focusRing, css({ display: 'inline-flex', alignItems: 'center', minHeight: '44px', fontSize: '15px', fontWeight: 'bold', color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '3px', borderRadius: 'wsControlSmall' }));

function ClueSection({ heading, clues }: { readonly heading: string; readonly clues: ReadonlyArray<OrderedClue> }) {
  return (
    <TextSection heading={heading}>
      <ul className={clueList}>
        {clues.map((clue) => (
          <li key={clue.key}>
            {t('v2.dailyGrid.clue', { clue: clue.text, length: clue.cells.length })}
          </li>
        ))}
      </ul>
    </TextSection>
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
    <SkyPage backTo="/">
      <h1 className={title}>{t('v2.dailyGrid.title', { date: fullDateFr(date) })}</h1>
      <Ground className={onGround}>
        <div className={facts}>
          {details.length > 0 ? <p>{details.join(' · ')}</p> : null}
          <p>
            {t('v2.dailyGrid.lede', { width: puzzle.width, height: puzzle.height, count: clues.length })}
          </p>
        </div>
        <Link to="/play" search={{ date }} className={cx(button, primary)}>
          {t('v2.dailyGrid.cta')}
        </Link>
        <article className={cx(textCard, cards)}>
          <ClueSection heading={t('v2.dailyGrid.across')} clues={clues.filter((c) => c.across)} />
          <ClueSection heading={t('v2.dailyGrid.down')} clues={clues.filter((c) => !c.across)} />
        </article>
        <nav className={dayNav} aria-label={t('v2.dailyGrid.nav')}>
          {isPublishedDay(previous, today) ? (
            <Link to="/mots-fleches/$date" params={{ date: previous }} className={dayLink}>{t('v2.dailyGrid.previous')}</Link>
          ) : <span />}
          {isPublishedDay(next, today) ? (
            <Link to="/mots-fleches/$date" params={{ date: next }} className={dayLink}>{t('v2.dailyGrid.next')}</Link>
          ) : null}
          {hasDailyPages(today) ? <span className={allDays}><Link to="/mots-fleches" activeOptions={{ exact: true }} className={dayLink}>{t('v2.dailyGrids.title')}</Link></span> : null}
        </nav>
      </Ground>
    </SkyPage>
  );
}

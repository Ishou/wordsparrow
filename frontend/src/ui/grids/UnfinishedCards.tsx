import { Link } from '@tanstack/react-router';
import { CaretRight, Ruler, Sun } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { StartedGrid } from '@/ui/home/homeModel';
import { focusable, pressable, sectionLink } from '@/ui/home/homeStyles';
import { playSearch, startedKind, Thumb } from '@/ui/home/StartedGridCard';
import { t } from '@/ui/i18n';
import { sectionHead, sectionTitle } from './gridsStyles';
import { fullDay, shortDay } from './gridsText';

// The row bleeds to the edge of a phone so that a cut card tells there is more; its padding leaves room for shadows and focus rings.
const row = css({ display: 'flex', gap: '12px', listStyle: 'none', margin: '0 -20px -14px', padding: '4px 20px 20px', overflowX: 'auto', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' }, lg: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '14px', margin: 0, padding: '4px 0 0', overflow: 'visible' } });
const item = css({ flex: 'none', width: '156px', lg: { width: 'auto', '&:nth-child(n + 5)': { display: 'none' } } });
const card = css({ display: 'flex', flexDirection: 'column', gap: '12px', padding: '14px', borderRadius: '20px', bg: 'ws.surface', color: 'ws.text', fontFamily: 'wsUi', textDecoration: 'none', boxShadow: 'wsCard' });
const line = css({ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' });
const name = css({ fontSize: '16px', fontWeight: 'black', lineHeight: '22px' });
const progress = css({ fontSize: '14px', fontWeight: 'black', lineHeight: '22px', color: 'ws.action' });
const tile = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '30px', height: '30px', flex: 'none', borderRadius: '10px' });
const dailyTile = css({ bg: 'ws.marker', color: 'ws.onMarker' });
const customTile = css({ bg: 'ws.modeCustom', color: 'white' });
const phoneOnly = css({ lg: { display: 'none' } });

const SHOWN = 6;
const SHOWN_WIDE = 4;

/** The latest unfinished grids, as a row to browse on a phone and four cards on a computer. */
export function UnfinishedCards({ grids, todayIso }: { readonly grids: ReadonlyArray<StartedGrid>; readonly todayIso: string }) {
  return (
    <section>
      <div className={sectionHead}>
        <h2 className={sectionTitle}>{t('home.list.started')}</h2>
        {grids.length > 2 ? (
          <Link to="/grilles/a-finir" className={cx(sectionLink, grids.length <= SHOWN_WIDE && phoneOnly)}>
            {t('home.list.seeAll', { count: grids.length })}<CaretRight size={16} weight="bold" aria-hidden="true" />
          </Link>
        ) : null}
      </div>
      <ul className={row}>
        {grids.slice(0, SHOWN).map((grid) => {
          const daily = grid.kind === 'daily';
          const Kind = daily ? Sun : Ruler;
          return (
            <li key={daily ? grid.date : grid.puzzleId} className={item}>
              <Link
                to="/play"
                search={playSearch(grid)}
                preload="intent"
                className={cx(card, focusable, pressable)}
                aria-label={t('home.started.aria', { title: daily ? fullDay(grid.date, todayIso) : grid.title, kind: startedKind(grid).toLowerCase(), progress: `${grid.pct} %` })}
              >
                <span className={line}><Thumb pct={grid.pct} /><span className={cx(tile, daily ? dailyTile : customTile)}><Kind size={17} weight="fill" aria-hidden="true" /></span></span>
                <span className={line}><span className={name}>{daily ? shortDay(grid.date, todayIso) : grid.title}</span><span className={progress}>{grid.pct} %</span></span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

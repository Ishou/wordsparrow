import { Link } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import type { DailySummary } from '@/application';
import { focusable, lineVeil } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { SkyPage } from '@/ui/page/SkyPage';
import { cardTitle, settingsCard } from '@/ui/player/SettingsRow';
import { fullDateFr } from '@/ui/seo';

const intro = css({ margin: '0 0 18px 2px', fontSize: '17px', fontWeight: 'bold', lineHeight: '25px' });
const months = css({ display: 'flex', flexDirection: 'column', gap: '22px' });
const capital = css({ _firstLetter: { textTransform: 'uppercase' } });
const day = css({ display: 'flex', flexDirection: 'column', justifyContent: 'center', minHeight: '56px', padding: '7px 0', borderRadius: 'wsControlSmall', color: 'inherit', textDecoration: 'none' });
const name = css({ fontSize: '16px', fontWeight: 'black', lineHeight: '22px' });
const detail = css({ fontSize: '13.5px', fontWeight: 'bold', lineHeight: '18px', color: 'ws.textMuted' });
const message = css({ margin: '0 0 0 2px', fontSize: '15px', fontWeight: 'bold', lineHeight: '21px' });

const LEVELS = { facile: 'v2.dailyGrid.difficulty.facile', moyen: 'v2.dailyGrid.difficulty.moyen', difficile: 'v2.dailyGrid.difficulty.difficile' } as const;
const isLevel = (difficulty: string | null): difficulty is keyof typeof LEVELS => difficulty !== null && difficulty in LEVELS;

const monthOf = (date: string): string => new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));

function byMonth(days: ReadonlyArray<DailySummary>): ReadonlyArray<readonly [string, ReadonlyArray<DailySummary>]> {
  const found = new Map<string, DailySummary[]>();
  for (const one of days) found.set(monthOf(one.date), [...(found.get(monthOf(one.date)) ?? []), one]);
  return [...found];
}

/** Every day that has a page, newest first (ADR-0124). `days` is absent while they load, null when they cannot be read. */
export function DailyGridsScreen({ days }: { readonly days?: ReadonlyArray<DailySummary> | null }) {
  return (
    <SkyPage title={t('v2.dailyGrids.title')} backTo="/">
      <p className={intro}>{t('v2.dailyGrids.lede')}</p>
      {days?.length ? (
        <div className={months}>
          {byMonth(days).map(([month, ofMonth]) => (
            <section key={month}>
              <h2 className={cx(cardTitle, capital)}>{month}</h2>
              <ul className={settingsCard}>
                {ofMonth.map(({ date, gridNumber, difficulty }) => (
                  <li key={date}>
                    <Link to="/mots-fleches/$date" params={{ date }} className={cx(day, lineVeil, focusable)}>
                      <span className={name}>{t('v2.dailyGrid.title', { date: fullDateFr(date) })}</span>{' '}
                      <span className={detail}>{[t('v2.dailyGrid.number', { number: gridNumber }), ...(isLevel(difficulty) ? [t(LEVELS[difficulty])] : [])].join(' · ')}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : <p className={message} role="status" {...(days === undefined && { 'data-live': '' })}>{t(days === undefined ? 'common.loading' : days === null ? 'grids.unavailable' : 'v2.dailyGrids.none')}</p>}
    </SkyPage>
  );
}

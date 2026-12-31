import { Link } from '@tanstack/react-router';
import { cx } from 'styled-system/css';
import type { PuzzleRepository } from '@/application';
import type { SoloEntriesStore } from '@/application/solo/SoloEntriesStore';
import { Skeleton } from '@/design-system';
import { useSubscriber } from '@/ui/components/billing';
import { t } from '@/ui/i18n';
import { button, primary } from '@/ui/page/pageStyles';
import { useNextDaily, type FinishedDaily } from './useNextDaily';
import { nextGridLabel } from './winText';

/** Where to go once a daily is over: today's grid first, then the newest one left to play. */
export function NextGridLink({ next, loading, upToDate, todayIso }: Pick<FinishedDaily, 'next' | 'loading' | 'upToDate' | 'todayIso'>) {
  if (next !== null) return <Link to="/play" search={next.today ? {} : { date: next.summary.date }} preload="intent" replace state={{ goesOn: true }} className={cx(button, primary)}>{nextGridLabel(next, todayIso)}</Link>;
  if (loading) return <button type="button" className={cx(button, primary)} disabled aria-busy="true" aria-label={t('common.loading')}><Skeleton width={150} height={18} style={{ background: 'color-mix(in srgb, currentColor 45%, transparent)' }} /></button>;
  return <Link to="/grilles" className={cx(button, primary)}>{t(upToDate ? 'home.play.cta.browse' : 'play.win.browse')}</Link>;
}

/** The same way out, once the player has seen the solution instead of finishing. */
export function NextGrid({ puzzleId, puzzleRepository, soloEntriesStore }: { readonly puzzleId: string; readonly puzzleRepository: PuzzleRepository; readonly soloEntriesStore: SoloEntriesStore }) {
  return <NextGridLink {...useNextDaily({ puzzleId, isSubscriber: useSubscriber(), puzzleRepository, soloEntriesStore })} />;
}

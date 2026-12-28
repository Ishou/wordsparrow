import { css, cx } from 'styled-system/css';
import { Skeleton } from '@/design-system';
import { useGridLists, type GridListsDeps } from '@/ui/grids/useGridLists';
import { playTime } from '@/ui/home/homeText';
import { t } from '@/ui/i18n';
import { plainCard } from './SettingsRow';

const card = css({ display: 'flex', margin: 0, padding: '16px 10px', textAlign: 'center' });
const figure = css({ flex: 1, display: 'flex', flexDirection: 'column-reverse' });
const value = css({ margin: 0, fontFamily: 'wsDisplay', fontSize: '26px', fontWeight: 'semibold', lineHeight: '32px', color: 'ws.skyAccent' });
const label = css({ fontSize: '13.5px', fontWeight: 'bold', lineHeight: '18px', color: 'ws.textMuted' });

export function averageTime(times: ReadonlyArray<number>): string | null {
  const known = times.filter((seconds) => seconds > 0);
  if (known.length === 0) return null;
  const mean = known.reduce((sum, seconds) => sum + seconds, 0) / known.length;
  return mean < 3600 ? t('home.duration.minutes', { count: Math.max(1, Math.round(mean / 60)) }) : playTime(mean);
}

/** What the player has done, from the progress kept on this device. */
export function PlayerStats(deps: GridListsDeps) {
  const { started, finished, startedLoading } = useGridLists(deps);
  if (startedLoading) return <div role="status" aria-busy="true" aria-label={t('player.stats.loading')}><Skeleton tone="onCard" height={82} radius={22} /></div>;
  if (started.length + finished.length === 0) return null;
  const average = averageTime(finished.map((id) => deps.soloEntriesStore.loadElapsed(id)));
  const figures = [
    [t('player.stats.finished', { count: finished.length }), finished.length],
    ...(average === null ? [] : [[t('player.stats.average'), average] as const]),
    [t('player.stats.started'), started.length],
  ] as const;
  return (
    <dl className={cx(plainCard, card)}>
      {figures.map(([name, figureValue]) => (
        <div key={name} className={figure}><dt className={label}>{name}</dt><dd className={value}>{figureValue}</dd></div>
      ))}
    </dl>
  );
}

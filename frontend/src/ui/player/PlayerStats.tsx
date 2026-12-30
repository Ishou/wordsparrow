import { useState } from 'react';
import { css, cx } from 'styled-system/css';
import { Skeleton } from '@/design-system';
import { useGridLists, type GridListsDeps } from '@/ui/grids/useGridLists';
import { playTime } from '@/ui/home/homeText';
import { t } from '@/ui/i18n';
import { useWaited } from '@/ui/lib/useWaited';
import { appears } from '@/ui/page/pageStyles';
import { plainCard } from './SettingsRow';

const card = css({ display: 'flex', margin: 0, padding: '16px 10px', textAlign: 'center' });
const figure = css({ flex: 1, display: 'flex', flexDirection: 'column-reverse' });
const value = css({ margin: 0, fontFamily: 'wsDisplay', fontSize: '26px', fontWeight: 'semibold', lineHeight: '32px', color: 'ws.skyAccent' });
const srOnly = css({ srOnly: true });
const waiting = css({ margin: '5px auto' });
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
  const waited = useWaited(startedLoading);
  // Figures that only another device knows wait for the next visit: they would push the settings down.
  const [expected] = useState(() => deps.soloEntriesStore.hasAnyProgress?.() ?? true);
  if (!expected || (started.length + finished.length === 0 && !(startedLoading && deps.soloEntriesStore.hasAnyProgress?.()))) return null;
  const figures = [
    [t('player.stats.finished', { count: startedLoading ? 2 : finished.length }), finished.length],
    [t('player.stats.average'), averageTime(finished.filter((id) => !deps.soloEntriesStore.isHelped?.(id)).map((id) => deps.soloEntriesStore.loadElapsed(id))) ?? '–'],
    [t('player.stats.started'), started.length],
  ] as const;
  return (
    <div className={plainCard} aria-busy={startedLoading || undefined}>
      {startedLoading ? <p role="status" className={srOnly}>{t('player.stats.loading')}</p> : null}
      <dl className={card}>
        {figures.map(([name, figureValue]) => (
          <div key={name} className={figure}>
            <dt className={label}>{name}</dt>
            <dd className={value}>{startedLoading ? <Skeleton tone="onCard" width={38} height={22} radius={8} className={waiting} /> : <span className={cx(waited && appears)}>{figureValue}</span>}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

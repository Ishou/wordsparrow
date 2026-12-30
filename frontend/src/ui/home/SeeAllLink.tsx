import { useState } from 'react';
import { Link, type LinkProps } from '@tanstack/react-router';
import { CaretRight } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { Skeleton } from '@/design-system';
import { t } from '@/ui/i18n';
import { sectionLink } from './homeStyles';

export interface SeeAllLinkProps {
  readonly to: LinkProps['to'];
  readonly count: number;
  readonly state: 'waiting' | 'known' | 'late';
  readonly className?: string;
  /** Drawn as a button of its own instead of underlined words. */
  readonly pill?: string;
}

// Two digits: what is written before the number must not move when it comes.
const room = css({ display: 'inline-block', minWidth: '2ch' });

/** "Voir les 25"; the number is only written once it can no longer change. */
export function SeeAllLink({ to, count, state, className, pill }: SeeAllLinkProps) {
  const [waited] = useState(state === 'waiting');
  return (
    <Link to={to} className={pill ?? cx(sectionLink, className)} aria-label={state === 'waiting' ? t('home.list.seeEverything') : undefined}>
      {state === 'known' ? <>{t('home.list.seeAll')} <span className={cx(waited && room)}>{count}</span></> : null}
      {state === 'late' ? t('home.list.seeEverything') : null}
      {state === 'waiting' ? <>{t('home.list.seeAll')}<Skeleton width="2ch" height={14} radius={5} /></> : null}
      <CaretRight size={16} weight="bold" aria-hidden="true" />
    </Link>
  );
}

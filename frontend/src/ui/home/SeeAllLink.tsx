import { Link, type LinkProps } from '@tanstack/react-router';
import { CaretRight } from '@phosphor-icons/react';
import { cx } from 'styled-system/css';
import { Skeleton } from '@/design-system';
import { t } from '@/ui/i18n';
import { sectionLink } from './homeStyles';

export interface SeeAllLinkProps {
  readonly to: LinkProps['to'];
  /** While waiting, only its number of digits is used. */
  readonly count: number;
  readonly state: 'waiting' | 'known' | 'late';
  readonly className?: string;
}

/** "Voir les 25"; the number is only written once it can no longer change. */
export function SeeAllLink({ to, count, state, className }: SeeAllLinkProps) {
  return (
    <Link to={to} className={cx(sectionLink, className)} aria-label={state === 'waiting' ? t('home.list.seeEverything') : undefined}>
      {state === 'known' ? t('home.list.seeAll', { count }) : null}
      {state === 'late' ? t('home.list.seeEverything') : null}
      {state === 'waiting' ? <>{t('home.list.seeAllWaiting')}<Skeleton width={`${String(count).length}ch`} height={14} radius={5} /></> : null}
      <CaretRight size={16} weight="bold" aria-hidden="true" />
    </Link>
  );
}

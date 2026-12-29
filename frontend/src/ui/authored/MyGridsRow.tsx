import { GridNine } from '@phosphor-icons/react';
import { cx } from 'styled-system/css';
import type { AuthoredPuzzles } from '@/application';
import { Skeleton } from '@/design-system';
import { t } from '@/ui/i18n';
import { settingsCard, SettingsRow } from '@/ui/player/SettingsRow';
import { useMyGrids } from './useMyGrids';

/** The way to the grids already made; its place is kept until they are known. */
export function MyGridsRow({ authoredPuzzles, className }: { readonly authoredPuzzles?: AuthoredPuzzles; readonly className?: string }) {
  const { grids, status } = useMyGrids(authoredPuzzles);
  if (status === 'loading') return <ul className={cx(settingsCard, className)} aria-busy="true"><li><Skeleton tone="onCard" height={64} radius={12} /></li></ul>;
  if (grids.length === 0) return null;
  return <ul className={cx(settingsCard, className)}><SettingsRow icon={GridNine} tone="rose" label={t('authored.mine.title')} sub={t('authored.mine.count', { count: grids.length })} to="/mes-grilles" /></ul>;
}

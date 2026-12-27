// Multiplayer-gated `/join` code entry; `/join/$code` resolves the code (ADR-0018 §10).

import { createRoute } from '@tanstack/react-router';
import { JoinScreen } from '@/ui/v2/multiplayer/JoinScreen';
import { noindexHead } from '@/ui/seo';
import { t } from '@/ui/i18n';
import { Route as AppLayoutRoute } from './app-layout';

export const Route = createRoute({
  getParentRoute: () => AppLayoutRoute,
  path: 'join',
  component: JoinScreen,
  head: () => noindexHead(t('seo.shell.join.title'), t('seo.shell.join.description')),
});

import { createRoute, Link } from '@tanstack/react-router';
import { cx } from 'styled-system/css';
import { button, primary } from '@/ui/page/pageStyles';
import { SkyPage } from '@/ui/page/SkyPage';
import { noindexHead } from '@/ui/seo';
import { t } from '@/ui/i18n';
import { Route as AppLayoutRoute } from './app-layout';

// No grid belongs to this address: a finished grid shows its result on /play.
function FinishScreen() {
  return (
    <SkyPage title={t('play.win.aria.dialog')} ends="garden" backTo="/">
      <Link to="/play" className={cx(button, primary)}>{t('home.play.cta.today')}</Link>
    </SkyPage>
  );
}

export const Route = createRoute({
  getParentRoute: () => AppLayoutRoute,
  path: 'finish',
  component: FinishScreen,
  head: () => noindexHead(t('seo.noindex.finish.title'), t('seo.noindex.finish.description')),
});

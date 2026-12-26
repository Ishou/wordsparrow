import { createRoute, useNavigate } from '@tanstack/react-router';
import { css } from 'styled-system/css';
// Sanctioned app→module bridge (ADR-0072).
import { WinScreen } from '@/ui/play/WinScreen';
import { SITE_BASE_URL, noindexHead } from '@/ui/seo';
import { t } from '@/ui/i18n';
import { Route as AppLayoutRoute } from './app-layout';

// Phone-shaped jade field giving the absolute-positioned WinScreen overlay a positioned ancestor.
const shell = css({ position: 'relative', width: '100%', maxWidth: '440px', marginInline: 'auto', height: '100dvh', overflow: 'hidden', bgImage: 'linear-gradient(180deg, var(--colors-ws-hero-top), var(--colors-ws-hero-bottom))' });

function FinishScreen() {
  const navigate = useNavigate();
  return (
    <div className={shell} lang="fr">
      <WinScreen time="04:12" nextLabel={t('play.win.browse')} onNext={() => void navigate({ to: '/grilles' })} share={{ url: SITE_BASE_URL, text: t('seo.noindex.finish.title') }} onReplay={() => void navigate({ to: '/play' })} onDismiss={() => void navigate({ to: '/play' })} />
    </div>
  );
}

export const Route = createRoute({
  getParentRoute: () => AppLayoutRoute,
  path: 'finish',
  component: FinishScreen,
  head: () => noindexHead(t('seo.noindex.finish.title'), t('seo.noindex.finish.description')),
});

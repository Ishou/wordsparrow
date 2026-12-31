import { type LinkProps } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import { t } from '@/ui/i18n';
import { SkyPage } from '@/ui/page/SkyPage';
import { plainCard } from '@/ui/player/SettingsRow';

const card = cx(plainCard, css({ marginTop: '26px', padding: '18px', fontSize: '16px', fontWeight: 'bold' }));

// No page <h1>: a `denied` resolve flips this to the 404, so showing the page title here would flash the page identity to a non-eligible visitor.
export function GateLoadingScreen({ backTo = '/reglages' }: { readonly backTo?: LinkProps['to'] } = {}) {
  return (
    <SkyPage ends="garden" backTo={backTo}>
      <p className={card} data-live role="status">{t('common.loading')}</p>
    </SkyPage>
  );
}

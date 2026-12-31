import { css } from 'styled-system/css';
import { t } from '@/ui/i18n';

const tag = css({ position: 'absolute', bottom: 'calc(100% - 12px)', right: '14px', maxWidth: 'calc(100% - 14px)', padding: '3px 10px', borderRadius: 'wsTagOnSky', fontFamily: 'wsUi', fontSize: '13px', fontWeight: 'black', lineHeight: '1.3', bg: 'ws.onAction', color: 'ws.action' });

/** Said on the button itself, so that the one beside it is read as needing nothing. The button is described by `id`. */
export function AccountTag({ id }: { readonly id: string }) {
  return <span id={id} className={tag} aria-hidden="true">{t('home.together.page.account')}</span>;
}

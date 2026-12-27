import { Link } from '@tanstack/react-router';
import { css } from 'styled-system/css';
import { t } from '@/ui/i18n';
import { focusRing } from './homeStyles';

const nav = css({ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', columnGap: '16px', marginInline: '-10px', lg: { columnGap: '28px' } });
const link = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: '44px', minHeight: '44px', fontFamily: 'wsUi', fontSize: '13px', fontWeight: 'bold', color: 'ws.text', textDecoration: 'none', borderRadius: '8px', _hover: { textDecoration: 'underline' }, _focusVisible: focusRing });

// Google's sign-in review requires the privacy policy to be linked from the home page.
export function HomeFooterLinks() {
  return (
    <footer>
      <nav className={nav} aria-label={t('home.legalNav.aria.label')}>
        <Link className={link} to="/confidentialite">{t('home.legalNav.privacy')}</Link>
        <Link className={link} to="/mentions-legales">{t('home.legalNav.terms')}</Link>
        <Link className={link} to="/conditions-abonnement">{t('home.legalNav.conditions')}</Link>
        <Link className={link} to="/aide">{t('home.legalNav.help')}</Link>
      </nav>
    </footer>
  );
}

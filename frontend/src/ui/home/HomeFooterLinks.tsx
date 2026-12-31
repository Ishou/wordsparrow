import { Link } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import { touchRoom } from '@/design-system/touchRoom';
import { t } from '@/ui/i18n';
import { hasDailyPages } from '@/ui/seo';
import { isoUtcDate } from '@/ui/v2/dailyCalendarModel';
import { focusRing } from './homeStyles';

const nav = css({ '--under': '0px', display: 'flex', flexWrap: 'wrap', justifyContent: 'center', columnGap: '16px', marginInline: '-10px', lg: { columnGap: '28px' } });
const link = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: '44px', minHeight: '44px', fontFamily: 'wsUi', fontSize: '13px', fontWeight: 'bold', color: 'ws.skyText', textDecoration: 'none', borderRadius: '8px', _hover: { textDecoration: 'underline' } });
const linkClass = cx(touchRoom, link, focusRing);

// Google's sign-in review requires the privacy policy to be linked from the home page.
export function HomeFooterLinks({ onHome = true }: { readonly onHome?: boolean }) {
  return (
    <footer>
      <nav className={nav} aria-label={t('home.legalNav.aria.label')}>
        <Link className={linkClass} to="/confidentialite">{t('home.legalNav.privacy')}</Link>
        <Link className={linkClass} to="/mentions-legales">{t('home.legalNav.terms')}</Link>
        <Link className={linkClass} to="/conditions-abonnement">{t('home.legalNav.conditions')}</Link>
        {onHome ? <Link className={linkClass} to="/aide">{t('home.legalNav.help')}</Link> : null}
        {onHome && hasDailyPages(isoUtcDate(new Date())) ? <Link className={linkClass} to="/mots-fleches">{t('v2.dailyGrids.title')}</Link> : null}
      </nav>
    </footer>
  );
}

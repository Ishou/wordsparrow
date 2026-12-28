import { Link } from '@tanstack/react-router';
import { User } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { Lockup } from '@/design-system';
import { t } from '@/ui/i18n';
import { column, focusable } from './homeStyles';

// The plain top of the sky, so nothing shows where the bar ends until the page scrolls; it then sticks with a smaller margin.
const bar = css({ position: 'sticky', top: '-14px', zIndex: 10, flex: 'none', paddingTop: 'calc(env(safe-area-inset-top) + 22px)', paddingBottom: '8px', marginBottom: '-8px', bg: 'ws.skyTop', color: 'ws.skyText', _after: { content: '""', position: 'absolute', insetInline: 0, top: '100%', height: '14px', bgImage: 'linear-gradient(token(colors.ws.skyTop), transparent)', pointerEvents: 'none' } });
const row = css({ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' });
const brand = css({ display: 'inline-flex', alignItems: 'center', minHeight: '44px', marginLeft: '-2px', textDecoration: 'none', borderRadius: '12px' });
const account = css({ display: 'inline-flex', alignItems: 'center', gap: '12px', minHeight: '44px', color: 'inherit', textDecoration: 'none', fontFamily: 'wsUi', fontSize: '16px', fontWeight: 'black', borderRadius: '22px' });
const accountName = css({ display: 'none', lg: { display: 'inline', maxWidth: '280px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } });
const avatar = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '44px', height: '44px', flex: 'none', borderRadius: '50%', bg: 'ws.avatar', color: 'ws.onAvatar', fontFamily: 'wsDisplay', fontSize: '21px', fontWeight: 'semibold', boxShadow: '0 0 0 3px rgba(255,255,255,0.55)' });
const guest = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '44px', height: '44px', borderRadius: '50%', bg: 'ws.surface', color: 'ws.text', opacity: 0.85 });

/** Stays at the top while the page scrolls: the way home and the way to the player's page. */
export function HomeBar({ playerName }: { readonly playerName?: string }) {
  return (
    <header className={bar}>
      <div className={cx(column, row)}>
        <Link to="/" className={cx(brand, focusable)} aria-label={t('home.sky.brandAria')}>
          <Lockup tone="sky" iconSize={33} textSize={20} gap={7} />
        </Link>
        <Link to="/reglages" className={cx(account, focusable)} aria-label={playerName ? t('home.sky.accountNamed', { name: playerName }) : t('home.sky.account')}>
          {playerName ? (
            <>
              <span className={accountName}>{playerName}</span>
              <span className={avatar}>{playerName.charAt(0).toUpperCase()}</span>
            </>
          ) : (
            <span className={guest}><User size={22} weight="bold" aria-hidden="true" /></span>
          )}
        </Link>
      </div>
    </header>
  );
}

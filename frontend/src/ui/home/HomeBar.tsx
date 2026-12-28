import { Link } from '@tanstack/react-router';
import { User } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { Lockup } from '@/design-system';
import { t } from '@/ui/i18n';
import { floatingBar, floatingItem } from '@/ui/page/floating';
import { backdrop, column, focusable, sinks } from './homeStyles';

const bar = css({ top: '-14px', flex: 'none', paddingTop: 'calc(env(safe-area-inset-top) + 22px)', color: 'ws.skyText' });
// The same sky once more over the content: words vanish into it instead of passing behind the buttons.
const sameSky = css({ position: 'absolute', insetInline: 0, top: 0, bottom: '-18px', zIndex: -1, overflow: 'hidden', opacity: 0, transition: 'opacity 160ms', _motionReduce: { transition: 'none' }, maskImage: 'linear-gradient(#000 55%, transparent)', '[data-scrolled=true] > &': { opacity: 1 }, '& > div': { top: '14px', height: '1160px' } });
const row = css({ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' });
const brand = css({ display: 'inline-flex', alignItems: 'center', minHeight: '44px', marginLeft: '-12px', paddingInline: '10px 14px', textDecoration: 'none', borderRadius: '22px' });
const account = css({ display: 'inline-flex', alignItems: 'center', gap: '12px', minHeight: '44px', color: 'inherit', textDecoration: 'none', fontFamily: 'wsUi', fontSize: '16px', fontWeight: 'black', borderRadius: '22px' });
const named = css({ lg: { paddingLeft: '18px' } });
const accountName = css({ display: 'none', lg: { display: 'inline', maxWidth: '280px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } });
const avatar = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '44px', height: '44px', flex: 'none', borderRadius: '50%', bg: 'ws.avatar', color: 'ws.onAvatar', fontFamily: 'wsDisplay', fontSize: '21px', fontWeight: 'semibold', boxShadow: '0 0 0 3px rgba(255,255,255,0.55)' });
const guest = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '44px', height: '44px', borderRadius: '50%', bg: 'ws.surface', color: 'ws.text', opacity: 0.85 });

/** Stays at the top while the page scrolls: the way home and the way to the player's page. */
export function HomeBar({ playerName, scrolled = false }: { readonly playerName?: string; readonly scrolled?: boolean }) {
  return (
    <header className={cx(floatingBar, bar)} data-scrolled={scrolled}>
      <div className={sameSky} aria-hidden="true"><div className={backdrop} /></div>
      <div className={cx(column, row)}>
        <Link to="/" className={cx(brand, floatingItem, focusable)} aria-label={t('home.sky.brandAria')}>
          <Lockup tone="sky" iconSize={33} textSize={20} gap={7} />
        </Link>
        <Link to="/reglages" className={cx(account, playerName !== undefined && named, floatingItem, focusable, sinks)} aria-label={playerName ? t('home.sky.accountNamed', { name: playerName }) : t('home.sky.account')}>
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

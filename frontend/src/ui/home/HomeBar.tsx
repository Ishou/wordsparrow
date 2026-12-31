import { Link } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import { Wordmark } from '@/design-system';
import { t } from '@/ui/i18n';
import { floatingBar, floatingItem } from '@/ui/page/floating';
import { SkySheet } from '@/ui/page/SkySheet';
import { PlayerPortrait } from '@/ui/player/PlayerPortrait';
import { column, focusable, sinks } from './homeStyles';

const bar = css({ top: '-14px', flex: 'none', paddingTop: 'calc(env(safe-area-inset-top) + 22px)', color: 'ws.skyText' });
const row = css({ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px' });
const brand = css({ display: 'inline-flex', minWidth: 0, alignItems: 'center', minHeight: '44px', marginLeft: '-12px', paddingInline: '10px 14px', textDecoration: 'none', borderRadius: 'wsTouchPill' });
const account = css({ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: '12px', minHeight: '44px', color: 'inherit', textDecoration: 'none', fontFamily: 'wsUi', fontSize: '16px', fontWeight: 'black', borderRadius: 'wsTouchPill' });
// Blossom may hang behind it.
const named = css({ lg: { paddingLeft: '18px', bg: 'ws.surface', color: 'ws.text', boxShadow: 'wsFloating' } });
const accountName = css({ display: 'none', lg: { display: 'inline', maxWidth: '280px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } });
const avatar = css({ boxShadow: '0 0 0 3px rgba(255,255,255,0.55)' });
const guest = css({ bg: 'ws.surface' });

/** Stays at the top while the page scrolls: the way home and the way to the player's page. */
export function HomeBar({ playerName, scrolled = false }: { readonly playerName?: string; readonly scrolled?: boolean }) {
  return (
    <header className={cx(floatingBar, bar)} data-scrolled={scrolled}>
      <SkySheet />
      <div className={cx(column, row)}>
        <Link to="/" className={cx(brand, floatingItem, focusable)} aria-label={t('home.sky.brandAria')}>
          <Wordmark tone="sky" size={20} />
        </Link>
        <Link to="/reglages" className={cx(account, playerName !== undefined && named, floatingItem, focusable, sinks)} aria-label={playerName ? t('home.sky.accountNamed', { name: playerName }) : t('home.sky.account')}>
          {playerName ? (
            <>
              <span className={accountName}>{playerName}</span>
              <PlayerPortrait name={playerName} size="bar" className={avatar} />
            </>
          ) : (
            <PlayerPortrait size="bar" className={guest} />
          )}
        </Link>
      </div>
    </header>
  );
}

import { useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { List } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { t } from '@/ui/i18n';
import { Lockup } from '@/design-system';
import { MenuSheet } from './MenuSheet';

// Single desktop top bar: lockup · nav · trailing slot + menu. Hidden below lg.
const bar = css({
  display: 'none',
  lg: {
    // Sticky full-bleed (100vw via negative margins) so the frosted band spans the viewport; content capped inside.
    position: 'sticky',
    top: 0,
    zIndex: 50,
    display: 'block',
    width: '100vw',
    marginInline: 'calc(50% - 50vw)',
    paddingBlock: '14px',
    bg: 'color-mix(in srgb, color-mix(in srgb, var(--colors-ws-hero-top), white) 72%, transparent)',
    _dark: { bg: 'color-mix(in srgb, var(--colors-ws-hero-top) 82%, transparent)' },
    backdropFilter: 'blur(12px)',
  },
});
// Caps the bar content at the frame width so the lockup/menu align with the page below.
const barInner = css({ position: 'relative', display: 'flex', alignItems: 'center', width: '100%', maxWidth: '1140px', marginInline: 'auto', paddingInline: '36px' });
const brand = css({ display: 'inline-flex', alignItems: 'center', textDecoration: 'none', borderRadius: '12px', cursor: 'pointer', _focusVisible: { outline: '3px solid token(colors.ws.sakuraRose)', outlineOffset: '4px' } });
const nav = css({ position: 'absolute', left: '50%', transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: '26px' });
const link = css({ fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'bold', color: 'ws.jadeInk', opacity: 0.6, textDecoration: 'none', cursor: 'pointer', padding: '4px 2px', borderRadius: '8px', _hover: { opacity: 1 }, _focusVisible: { outline: '3px solid token(colors.ws.sakuraRose)', outlineOffset: '2px' } });
const linkActive = css({ color: 'ws.navAccent', opacity: 1 });
const right = css({ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '14px' });
const menuBtn = css({ flex: 'none', width: '44px', height: '44px', borderRadius: '50%', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', bg: 'ws.glass', color: 'ws.jadeInk', cursor: 'pointer', boxShadow: '0 1px 2px rgba(33,75,64,0.08)', _hover: { bg: 'ws.glassHover' }, _focusVisible: { outline: '3px solid token(colors.ws.sakuraRose)', outlineOffset: '2px' } });

export interface DesktopAppBarProps {
  readonly active?: 'accueil' | 'grilles';
  // Optional right-side slot rendered before the menu button (e.g. the play timer).
  readonly trailing?: ReactNode;
  // Feeds the menu header's streak subline; absent outside the home screen.
  readonly streak?: number;
}

export function DesktopAppBar({ active, trailing, streak }: DesktopAppBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <header className={bar}>
      <div className={barInner}>
      <Link to="/" className={brand} aria-label={t('v2.nav.brandAria')}>
        <Lockup orientation="horizontal" tone="jade" iconSize={28} textSize={20} gap={9} />
      </Link>
      <nav className={nav} aria-label={t('v2.nav.aria')}>
        <Link
          to="/"
          className={active === 'accueil' ? cx(link, linkActive) : link}
          aria-current={active === 'accueil' ? 'page' : undefined}
        >
          {t('v2.nav.accueil')}
        </Link>
        <Link
          to="/grilles"
          className={active === 'grilles' ? cx(link, linkActive) : link}
          aria-current={active === 'grilles' ? 'page' : undefined}
        >
          {t('v2.nav.grilles')}
        </Link>
      </nav>
      <div className={right}>
        {trailing}
        <button type="button" className={menuBtn} aria-label={t('v2.nav.menuOpen')} aria-haspopup="dialog" onClick={() => setMenuOpen(true)}>
          <List size={22} weight="bold" aria-hidden="true" />
        </button>
      </div>
      </div>
      <MenuSheet open={menuOpen} onClose={() => setMenuOpen(false)} streak={streak} />
    </header>
  );
}

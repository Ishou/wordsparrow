import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { User } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { Lockup } from '@/design-system';
import { t } from '@/ui/i18n';
import { HomeSkyArt } from './HomeSkyArt';
import type { DayStatus } from './homeModel';
import { column, focusable } from './homeStyles';

const sky = css({
  position: 'relative', flex: 'none', color: 'ws.skyText', borderRadius: '0 0 30px 30px', boxShadow: 'wsCard',
  bgImage: 'linear-gradient(token(colors.ws.skyTop), token(colors.ws.skyMid) 55%, token(colors.ws.skyBottom))',
  _soir: { bgImage: 'linear-gradient(token(colors.ws.skyTop), token(colors.ws.skyMid) 55%, token(colors.ws.skyBottom) 86%)' },
  paddingTop: 'calc(env(safe-area-inset-top) + 22px)', paddingBottom: '90px', lg: { borderRadius: '0 0 40px 40px', paddingBottom: '141px' },
});
const content = css({ position: 'relative' });
const head = css({ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' });
const brand = css({ display: 'inline-flex', alignItems: 'center', minHeight: '44px', marginLeft: '-2px', textDecoration: 'none', borderRadius: '12px' });
const account = css({ display: 'inline-flex', alignItems: 'center', gap: '12px', minHeight: '44px', color: 'inherit', textDecoration: 'none', fontFamily: 'wsUi', fontSize: '16px', fontWeight: 'black', borderRadius: '22px' });
const accountName = css({ display: 'none', lg: { display: 'inline', maxWidth: '280px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } });
const avatar = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '44px', height: '44px', flex: 'none', borderRadius: '50%', bg: 'ws.avatar', color: 'ws.onAvatar', fontFamily: 'wsDisplay', fontSize: '21px', fontWeight: 'semibold', boxShadow: '0 0 0 3px rgba(255,255,255,0.55)' });
const guest = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '44px', height: '44px', borderRadius: '50%', bg: 'ws.surface', color: 'ws.text', opacity: 0.85 });
const greeting = css({ margin: '14px 0 2px -0.07em', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'black', lineHeight: '20px', lg: { marginTop: '26px', marginBottom: '4px', fontSize: '18px', lineHeight: '25px' } });
const title = css({ margin: '0 0 16px -0.04em', fontFamily: 'wsDisplay', fontSize: '30px', fontWeight: 'semibold', lineHeight: '1.12', whiteSpace: 'pre-line', lg: { marginBottom: '22px', fontSize: '44px', lineHeight: '1.08' } });
const intro = css({ margin: '29px 0 7px -0.04em', fontFamily: 'wsDisplay', fontSize: '27px', fontWeight: 'semibold', lineHeight: '1.12', whiteSpace: 'pre-line', lg: { marginTop: '26px', marginBottom: '10px', fontSize: '44px', lineHeight: '1.08' } });
const lead = css({ margin: '0 0 17px', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'bold', lineHeight: '20px', lg: { fontSize: '18px', lineHeight: '25px', marginBottom: '16px' } });
const chipRow = css({ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '15px', lg: { marginBottom: '18px' } });
// A newcomer's text sits lower in a sky of the same height.
const introAction = css({ marginBottom: '-14px', lg: { marginBottom: 0 } });
const chip = css({ display: 'inline-flex', alignItems: 'center', gap: '6px', borderRadius: '12px', padding: '7px 12px', fontFamily: 'wsUi', fontSize: '14px', fontWeight: 'black', lineHeight: '20px', bg: 'color-mix(in srgb, token(colors.ws.surface) 55%, transparent)', _dark: { bg: 'color-mix(in srgb, token(colors.ws.skyText) 14%, transparent)' } });
const srOnly = css({ srOnly: true });

export interface SkyChip {
  readonly key: string;
  readonly icon?: ReactNode;
  readonly text: string;
  /** Said in full where the icon alone gives the meaning. */
  readonly label?: string;
}

export interface HomeSkyProps {
  /** Gives the moon its phase. */
  readonly now: Date;
  readonly week: ReadonlyArray<DayStatus>;
  readonly playerName?: string;
  readonly hello?: string;
  /** A line break in the title is kept. */
  readonly title: string;
  readonly lead?: string;
  readonly chips?: ReadonlyArray<SkyChip>;
  readonly action: ReactNode;
}

export function HomeSky({ now, week, playerName, hello, title: heading, lead: leadText, chips = [], action }: HomeSkyProps) {
  return (
    <section className={sky}>
      <HomeSkyArt now={now} week={week} />
      <div className={cx(column, content)}>
        <header className={head}>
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
        </header>
        {hello ? <p className={greeting}>{hello}</p> : null}
        <h1 className={hello ? title : intro}>{heading}</h1>
        {leadText ? <p className={lead}>{leadText}</p> : null}
        {chips.length > 0 ? (
          <div className={chipRow}>
            {chips.map((c) => <span key={c.key} className={chip}>{c.icon}{c.label ? <><span className={srOnly}>{c.label}</span><span aria-hidden="true">{c.text}</span></> : c.text}</span>)}
          </div>
        ) : null}
        {hello ? action : <div className={introAction}>{action}</div>}
      </div>
    </section>
  );
}

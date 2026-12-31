import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import { touchRoom } from '@/design-system/touchRoom';
import { focusRing } from '@/ui/home/homeStyles';
import { t, type MessageKey } from '@/ui/i18n';
import { SkyPage } from '@/ui/page/SkyPage';
import { plainCard } from '@/ui/player/SettingsRow';

const intro = css({ margin: '0 0 18px 2px', fontSize: '17px', fontWeight: 'bold', lineHeight: '25px' });
export const textCard = cx(plainCard, css({
  display: 'flex', flexDirection: 'column', gap: '26px', padding: '20px', fontSize: '16.5px', lineHeight: '25px', overflowWrap: 'break-word',
  '& h2': { margin: '0 0 6px', fontFamily: 'wsDisplay', fontSize: '21px', fontWeight: 'semibold', lineHeight: '27px' },
  '& p': { margin: 0 }, '& p + p, & p + ul, & ul + p': { marginTop: '10px' },
  '& ul': { margin: 0, paddingLeft: '20px', listStyle: 'disc' }, '& li + li': { marginTop: '6px' },
  '& strong': { fontWeight: 'black' },
  '& a': { fontWeight: 'bold', color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '3px', borderRadius: '3px', _focusVisible: { outline: '3px solid token(colors.ws.focus)', outlineOffset: '2px' } },
}));
const below = css({ marginTop: '18px', _empty: { display: 'none' } });
const others = css({ '--under': '0px', display: 'flex', flexWrap: 'wrap', columnGap: '18px', marginTop: '12px' });
const other = css({ display: 'flex', alignItems: 'center', minHeight: '44px', marginLeft: '2px', fontSize: '15px', fontWeight: 'bold', color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '3px', borderRadius: 'wsControlSmall' });

const TEXTS = [
  ['/confidentialite', 'home.legalNav.privacy'],
  ['/mentions-legales', 'home.legalNav.terms'],
  ['/conditions-abonnement', 'v2.reglages.about.terms'],
  ['/a-propos', 'v2.reglages.about'],
] as const satisfies ReadonlyArray<readonly [string, MessageKey]>;

/** A page to read, often reached from outside the site: its way back is the home. */
export function TextPage({ path, title, lede, after, children }: {
  readonly path: (typeof TEXTS)[number][0];
  readonly title: string;
  readonly lede: ReactNode;
  readonly after?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <SkyPage title={title} backTo="/">
      <p className={intro}>{lede}</p>
      <article className={textCard}>{children}</article>
      {after ? <div className={below}>{after}</div> : null}
      <nav className={others} aria-label={t('home.legalNav.aria.label')}>
        {TEXTS.filter(([to]) => to !== path).map(([to, label]) => <Link key={to} to={to} className={cx(touchRoom, other, focusRing)}>{t(label)}</Link>)}
      </nav>
    </SkyPage>
  );
}

export function TextSection({ heading, children }: { readonly heading: string; readonly children: ReactNode }) {
  return <section><h2>{heading}</h2>{children}</section>;
}

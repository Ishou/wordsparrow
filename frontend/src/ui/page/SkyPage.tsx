import type { ReactNode } from 'react';
import { Link, type LinkProps } from '@tanstack/react-router';
import { ArrowLeft } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { Lockup } from '@/design-system';
import { focusable } from '@/ui/home/homeStyles';
import { nightOnly, SkyBody } from '@/ui/home/SkyBody';
import { t } from '@/ui/i18n';
import { BackLink } from '@/ui/v2/BackLink';
import { SkipLink } from '@/ui/v2/SkipLink';
import { roundButton } from './pageStyles';

const shell = css({ height: '100%', minHeight: 0, bg: 'ws.pageBottom', fontFamily: 'wsUi', color: 'ws.text' });
// The page's only scroller: the document itself never scrolls.
const scroller = css({ height: '100%', overflowY: 'auto', outline: 'none' });
const page = css({
  position: 'relative', minHeight: '100%', paddingBottom: 'calc(env(safe-area-inset-bottom) + 32px)',
  bgImage: 'linear-gradient(token(colors.ws.skyTop), token(colors.ws.skyMid) 90px, token(colors.ws.pageTop) 200px, token(colors.ws.pageBottom))',
});
const column = css({ position: 'relative', width: '100%', maxWidth: '600px', marginInline: 'auto', paddingInline: '20px' });
const body = css({ position: 'absolute', top: 'calc(env(safe-area-inset-top) + 1px)', right: '3px', width: '98px', height: '98px' });
const stars = css({ position: 'absolute', top: 0, left: 0, width: '100%', height: '120px' });
const header = css({ display: 'flex', alignItems: 'center', gap: '12px', paddingTop: 'calc(env(safe-area-inset-top) + 20px)', minHeight: '104px', paddingBottom: '40px', paddingRight: '84px' });
const wideColumn = css({ lg: { maxWidth: '1088px', paddingInline: '24px' } });
const bareHeader = css({ '&&': { minHeight: '78px', paddingBottom: '14px' } });
// On a computer the title of a wide page goes under the logo.
const wideHeader = css({ lg: { flexWrap: 'wrap', '& > h1': { order: 1, flexBasis: '100%', marginLeft: '-0.04em', fontSize: '36px' } } });
const brand = css({ display: 'none', lg: { display: 'inline-flex', alignItems: 'center', minHeight: '44px', borderRadius: '12px', textDecoration: 'none' } });
const heading = css({ margin: 0, fontFamily: 'wsDisplay', fontSize: '29px', fontWeight: 'semibold', lineHeight: '1.12', color: 'ws.skyText' });

const STARS = [['38%', 14, 1.4], ['59%', 9, 2], ['67%', 30, 1.4], ['73%', 64, 2], ['49%', 71, 1.4], ['95%', 24, 1.4], ['12%', 90, 1.4]] as const;

/** A page away from the home: a strip of sky, a way back and a title. */
export function SkyPage({ title, backTo, wide = false, children }: {
  /** Absent where the page's own content holds the title. */
  readonly title?: string;
  /** Two columns on a computer, with the logo beside the way back. */
  readonly wide?: boolean;
  readonly backTo: LinkProps['to'];
  readonly children: ReactNode;
}) {
  return (
    <div className={shell} lang="fr">
      <SkipLink />
      <main id="main-content" tabIndex={-1} className={scroller}>
        <div className={page}>
          <svg className={cx(stars, nightOnly)} aria-hidden="true">
            {STARS.map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} fill="#E9E2BD" />)}
          </svg>
          <div className={cx(column, wide && wideColumn)}>
            <SkyBody now={new Date()} className={body} />
            <header className={cx(header, title === undefined && bareHeader, wide && title !== undefined && wideHeader)}>
              <BackLink to={backTo} className={cx(roundButton, focusable)}>
                <ArrowLeft size={21} weight="bold" role="img" aria-label={t('common.back')} />
              </BackLink>
              {title === undefined ? null : <h1 className={heading}>{title}</h1>}
              {wide ? <Link to="/" className={cx(brand, focusable)} aria-label={t('home.sky.brandAria')}><Lockup tone="sky" iconSize={33} textSize={20} gap={7} /></Link> : null}
            </header>
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}

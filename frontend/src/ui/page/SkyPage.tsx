import type { ReactNode, Ref } from 'react';
import { Link, type LinkProps } from '@tanstack/react-router';
import { ArrowLeft } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { Lockup } from '@/design-system';
import { focusable } from '@/ui/home/homeStyles';
import { nightOnly, SkyBody } from '@/ui/home/SkyBody';
import { t } from '@/ui/i18n';
import { useArrives } from '@/ui/lib/pageMoves';
import { BackLink } from '@/ui/v2/BackLink';
import { SkipLink } from '@/ui/v2/SkipLink';
import { floatingBar, floatingItem, leavesOnScroll, useScrolled } from './floating';
import { roundButton } from './pageStyles';

const shell = css({ height: '100%', minHeight: 0, bg: 'ws.pageBottom', fontFamily: 'wsUi', color: 'ws.text' });
// The page's only scroller: the document itself never scrolls.
const scroller = css({ height: '100%', overflowX: 'hidden', overflowY: 'auto', outline: 'none', scrollPaddingTop: 'calc(env(safe-area-inset-top) + 84px)' });
const page = css({
  position: 'relative', minHeight: '100%', paddingBottom: 'calc(env(safe-area-inset-bottom) + 32px)',
  bgImage: 'linear-gradient(token(colors.ws.skyTop), token(colors.ws.skyMid) 90px, token(colors.ws.pageTop) 200px, token(colors.ws.pageBottom))',
});
const column = css({ position: 'relative', width: '100%', maxWidth: '600px', marginInline: 'auto', paddingInline: '20px' });
// The words come in alone: the sky they stand on is already there.
const arrival = css({ '&[data-arrives]': { animation: 'wsPageIn token(durations.passage) token(easings.arrive)' } });
const body = css({ position: 'absolute', top: 'calc(env(safe-area-inset-top) + 1px)', right: '3px', width: '98px', height: '98px' });
// The sun leaves with the page: under the veil of the bar, it would blur as soon as the page moves.
const overVeil = css({ zIndex: 11, pointerEvents: 'none' });
const stars = css({ position: 'absolute', top: 0, left: 0, width: '100%', height: '120px' });
const bar = css({ top: '-10px', paddingTop: 'calc(env(safe-area-inset-top) + 20px)', paddingBottom: '8px' });
const row = css({ display: 'flex', alignItems: 'center', gap: '12px', minHeight: '44px' });
const besideBody = css({ paddingRight: '104px' });
// Its white ground would melt into the card under it: it stands in the margin as soon as there is one, 12 px from the content.
const back = css({ marginLeft: '-4px', '@media (min-width: 740px)': { marginLeft: '-56px' } });
const wideBack = css({ marginLeft: '-4px', '@media (min-width: 740px) and (max-width: 1023px), (min-width: 1220px)': { marginLeft: '-56px' } });
const besideBack = css({ '@media (min-width: 740px)': { marginLeft: 'calc(3px - 0.04em)' } });
const underTitle = css({ marginBottom: '32px' });
const underBack = css({ marginBottom: '6px' });
const wideColumn = css({ lg: { maxWidth: '1088px', paddingInline: '24px' } });
// On a computer the title of a wide page goes under the logo, out of the bar; on a phone the bar shows it.
const wideTitle = css({ srOnly: true, lg: { srOnly: false, '& > h1': { margin: '-10px 0 24px calc(3px - 0.04em)', fontSize: '36px' } } });
const phoneOnly = css({ lg: { display: 'none' } });
const brand = css({ display: 'none', lg: { display: 'inline-flex', alignItems: 'center', minHeight: '44px', marginLeft: '-8px', paddingInline: '8px 13px', borderRadius: '22px', textDecoration: 'none' } });
const heading = css({ margin: 0, fontFamily: 'wsDisplay', fontSize: '29px', fontWeight: 'semibold', lineHeight: '1.12', color: 'ws.skyText' });

const STARS = [['38%', 14, 1.4], ['59%', 9, 2], ['67%', 30, 1.4], ['73%', 64, 2], ['49%', 71, 1.4], ['95%', 24, 1.4], ['4%', 90, 1.4]] as const;

/** A page away from the home: a strip of sky, a way back and a title. */
export function SkyPage({ title, backTo, wide = false, inDialog = false, children }: {
  /** Absent where the page's own content holds the title. */
  readonly title?: string;
  /** Two columns on a computer, with the logo beside the way back. */
  readonly wide?: boolean;
  /** The screen under it already holds the page's landmark. */
  readonly inDialog?: boolean;
  readonly backTo: LinkProps['to'];
  readonly children: ReactNode;
}) {
  const { scroller: main, scrolled, onScroll } = useScrolled();
  const arrives = useArrives() && !inDialog;
  const Scroller = inDialog ? 'div' : 'main';
  const arriving = arrives ? { 'data-arrives': '' } : {};
  return (
    <div className={shell} lang="fr">
      {inDialog ? null : <SkipLink />}
      <Scroller ref={main as Ref<HTMLDivElement>} {...(inDialog ? {} : { id: 'main-content', tabIndex: -1 })} className={scroller} onScroll={onScroll}>
        <div className={page}>
          <svg className={cx(stars, nightOnly)} aria-hidden="true">
            {STARS.map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} fill="#E9E2BD" />)}
          </svg>
          <div className={cx(column, wide && wideColumn, overVeil)}><SkyBody now={new Date()} className={body} /></div>
          <header className={cx(floatingBar, bar, title === undefined ? underBack : underTitle)} data-scrolled={scrolled}>
            <div className={cx(column, wide && wideColumn, row, besideBody, arrival)} {...arriving}>
              <BackLink to={backTo} className={cx(roundButton, wide ? wideBack : back, floatingItem, focusable)}>
                <ArrowLeft size={21} weight="bold" role="img" aria-label={t('common.back')} />
              </BackLink>
              {title === undefined ? null : wide ? <span className={cx(heading, besideBack, phoneOnly, leavesOnScroll)} aria-hidden="true">{title}</span> : <h1 className={cx(heading, besideBack, leavesOnScroll)}>{title}</h1>}
              {wide ? <Link to="/" className={cx(brand, leavesOnScroll, focusable)} aria-label={t('home.sky.brandAria')}><Lockup tone="sky" iconSize={33} textSize={20} gap={7} /></Link> : null}
            </div>
          </header>
          <div className={cx(column, wide && wideColumn, arrival)} {...arriving}>
            {wide && title !== undefined ? <div className={wideTitle}><h1 className={heading}>{title}</h1></div> : null}
            {children}
          </div>
        </div>
      </Scroller>
    </div>
  );
}

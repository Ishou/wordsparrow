import type { ReactNode, Ref } from 'react';
import { Link, type LinkProps } from '@tanstack/react-router';
import { ArrowLeft } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { Lockup, Wordmark } from '@/design-system';
import { focusable, scrolls } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { useArrives } from '@/ui/lib/pageMoves';
import { BackLink } from '@/ui/v2/BackLink';
import { SkipLink } from '@/ui/v2/SkipLink';
import { floatingBar, floatingItem, leavesOnScroll, useScrolled } from './floating';
import { Ground } from './Ground';
import { GroundFoot, PageFoot, type GardenFrom } from './PageGround';
import { PageSky } from './PageSky';
import { SkySheet } from './SkySheet';
import { roundButton } from './pageStyles';

// A finished grid has the sun, the tree and the bird in its own card: the sky of the page keeps none.
const shell = css({ '&:has([data-floor]) :is([data-sky-body], [data-branch], [data-foot])': { display: 'none' }, position: 'relative', overflow: 'hidden', height: '100%', minHeight: 0, bg: 'ws.skyTop', fontFamily: 'wsUi', color: 'ws.text' });
// The page's only scroller: the document itself never scrolls.
const scroller = css({ position: 'relative', height: '100%', overflowX: 'hidden', overflowY: 'auto', outline: 'none', scrollPaddingTop: 'calc(env(safe-area-inset-top) + 84px)', scrollPaddingBottom: '12px' });
const page = css({
  position: 'relative', isolation: 'isolate', display: 'flex', flexDirection: 'column', minHeight: '100%', overflow: 'clip',
});
const content = css({ flex: 'none', paddingBottom: 'calc(env(safe-area-inset-bottom) + 32px)' });
const column = css({ position: 'relative', width: '100%', maxWidth: '600px', marginInline: 'auto', paddingInline: '20px' });
// The words come in alone: the sky they stand on is already there.
const arrival = css({ '&[data-arrives]': { animation: 'wsPageIn token(durations.passage) token(easings.arrive)' } });
const bar = css({ top: '-10px', paddingTop: 'calc(env(safe-area-inset-top) + 20px)', paddingBottom: '8px' });
const row = css({ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px', minHeight: '44px' });
const besideBody = css({ paddingRight: '104px' });
// Its white ground would melt into the card under it: it stands in the margin as soon as there is one, 12 px from the content.
const back = css({ marginLeft: '-4px', '@media (min-width: 740px)': { marginLeft: '-56px' } });
const wideBack = css({ marginLeft: '-4px', '@media (min-width: 740px) and (max-width: 1023px), (min-width: 1220px)': { marginLeft: '-56px' } });
// Under the way back once large text leaves it less than 4.3 times its size, which the usual size never does.
const besideBack = css({ flex: '1 1 4.3em', minWidth: 0, overflowWrap: 'normal', '@media (min-width: 740px)': { marginLeft: 'calc(3px - 0.04em)' } });
// Text twice as large reaches the branch: a title brings its piece of sky, and breaks a word only where the screen ends.
const onItsSky = css({ display: 'inline-block', verticalAlign: 'top', maxWidth: 'calc(100vw - 36px)', margin: '-5px -2px', padding: '5px 2px', bg: 'ws.skyTop', overflowWrap: 'break-word' });
const underTitle = css({ marginBottom: '32px' });
// The bird on its branch stands clear of the hills.
const underSky = css({ marginBottom: '62px' });
const wideUnderSky = css({ lg: { marginBottom: '32px' } });
const underBack = css({ marginBottom: '6px' });
const wideColumn = css({ lg: { maxWidth: '1088px', paddingInline: '24px' } });
// On a computer the title of a wide page goes under the logo, out of the bar; on a phone the bar shows it.
const wideTitle = css({ srOnly: true, lg: { srOnly: false, '& > h1': { margin: '-10px 0 40px calc(3px - 0.04em)', fontSize: '36px' } } });
const phoneOnly = css({ lg: { display: 'none' } });
const brand = css({ display: 'none', lg: { display: 'inline-flex', alignItems: 'center', minHeight: '44px', marginLeft: '-8px', paddingInline: '8px 13px', borderRadius: 'wsTouchPill', textDecoration: 'none' } });
const name = css({ display: 'inline-flex', alignItems: 'center', minHeight: '44px', marginLeft: '-10px', paddingInline: '10px', borderRadius: 'wsTouchPill' });
const heading = css({ margin: 0, fontFamily: 'wsDisplay', fontSize: '29px', fontWeight: 'semibold', '@media (max-width: 343px)': { fontSize: '26px' }, lineHeight: '1.12', color: 'ws.skyText', outline: 'none' });

/** A page away from the home: a strip of sky, a way back and a title. */
export function SkyPage({ title, titleRef, backTo, wide = false, inDialog = false, ends = 'ground', gardenFrom = 'any', children }: {
  /** Absent where the page's own content holds the title. */
  readonly title?: string;
  /** For a title that takes the focus. */
  readonly titleRef?: Ref<HTMLHeadingElement>;
  /** Two columns on a computer, with the logo beside the way back. */
  readonly wide?: boolean;
  /** The screen under it already holds the page's landmark. */
  readonly inDialog?: boolean;
  /** Absent where a link from outside leads: the name of the site takes its place. */
  readonly backTo?: LinkProps['to'];
  /** Under the title, the ground of the page, and the garden at the bottom of a phone where the page is always short; a short page, all in one card, keeps the sky down to the garden at its foot. */
  readonly ends?: 'ground' | 'groundThenGarden' | 'garden';
  /** The height of screen from which there is room for the garden both while the page waits and once its content is there: otherwise it would come or go with it. */
  readonly gardenFrom?: GardenFrom;
  readonly children: ReactNode;
}) {
  const { scroller: main, scrolled, onScroll } = useScrolled();
  const arrives = useArrives() && !inDialog;
  const Scroller = inDialog ? 'div' : 'main';
  const arriving = arrives ? { 'data-arrives': '' } : {};
  const words = <div className={cx(column, wide && wideColumn, content, arrival)} {...arriving}>{children}</div>;
  return (
    <div className={shell} lang="fr">
      <PageSky />
      {inDialog ? null : <SkipLink />}
      <Scroller ref={main as Ref<HTMLDivElement>} {...(inDialog ? {} : { id: 'main-content', tabIndex: -1 })} className={cx(scroller, scrolls)} onScroll={onScroll}>
        <div className={page}>
          <header className={cx(floatingBar, bar, title === undefined ? underBack : ends === 'garden' ? underTitle : underSky, title !== undefined && wide && wideUnderSky)} data-scrolled={scrolled}>
            <SkySheet />
            <div className={cx(column, wide && wideColumn, row, besideBody, arrival)} {...arriving}>
              {backTo === undefined ? <Link to="/" className={cx(name, leavesOnScroll, focusable)} aria-label={t('home.sky.brandAria')}><Wordmark /></Link> : (
                <BackLink to={backTo} className={cx(roundButton, wide ? wideBack : back, floatingItem, focusable)}>
                  <ArrowLeft size={21} weight="bold" role="img" aria-label={t('common.back')} />
                </BackLink>
              )}
              {title === undefined ? null : wide ? <span className={cx(heading, besideBack, phoneOnly, leavesOnScroll)} aria-hidden="true"><span className={onItsSky}>{title}</span></span> : <h1 ref={titleRef} tabIndex={titleRef ? -1 : undefined} className={cx(heading, besideBack, leavesOnScroll)}><span className={onItsSky}>{title}</span></h1>}
              {wide && backTo !== undefined ? <Link to="/" className={cx(brand, leavesOnScroll, focusable)} aria-label={t('home.sky.brandAria')}><Lockup /></Link> : null}
            </div>
          </header>
          {wide && title !== undefined ? <div className={cx(column, wideColumn, arrival)} {...arriving}><div className={wideTitle}><h1 ref={titleRef} tabIndex={titleRef ? -1 : undefined} className={heading}>{title}</h1></div></div> : null}
          {title === undefined || ends === 'garden' ? words : <Ground>{words}</Ground>}
          {ends === 'garden' ? <PageFoot /> : ends === 'groundThenGarden' ? <GroundFoot from={gardenFrom} /> : null}
        </div>
      </Scroller>
    </div>
  );
}

import type { ReactNode } from 'react';
import { css, cx } from 'styled-system/css';
import { HomeSkyArt } from './HomeSkyArt';
import type { DayStatus } from './homeModel';
import { column } from './homeStyles';

const sky = css({
  position: 'relative', flex: 'none', color: 'ws.skyText', paddingBottom: 'calc(117 * max(1px, 100cqw / 390))', '@media (min-width: 480px)': { paddingBottom: '156px' }, lg: { paddingBottom: '164px' },
});
// The bird behind it can be touched beside the words.
const content = css({ position: 'relative', pointerEvents: 'none', '& > *': { width: 'fit-content', pointerEvents: 'auto' } });
const greeting = css({ margin: '14px 0 2px -0.07em', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'black', lineHeight: '20px', lg: { marginTop: '26px', marginBottom: '4px', fontSize: '18px', lineHeight: '25px' } });
// It takes the focus only from a section that goes away.
const focusTarget = css({ outline: 'none' });
// Text twice as large breaks its lines before it reaches the bird, the sun or the moon.
const clearOfBird = css({ hyphens: 'auto', maxWidth: '244px', '@media (min-width: 375px)': { maxWidth: '250px' }, '@media (min-width: 604px)': { maxWidth: '310px' }, lg: { maxWidth: '420px' } });
const title = css({ margin: '0 0 16px -0.04em', fontFamily: 'wsDisplay', fontSize: '30px', fontWeight: 'semibold', lineHeight: '1.12', whiteSpace: 'pre-line', lg: { marginBottom: '22px', fontSize: '44px', lineHeight: '1.08' } });
const intro = css({ margin: '29px 0 7px -0.04em', fontFamily: 'wsDisplay', fontSize: '27px', fontWeight: 'semibold', lineHeight: '1.12', whiteSpace: 'pre-line', lg: { marginTop: '26px', marginBottom: '10px', fontSize: '44px', lineHeight: '1.08' } });
const lead = css({ margin: '0 0 17px', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'bold', lineHeight: '20px', lg: { fontSize: '18px', lineHeight: '25px', marginBottom: '16px' } });
const chipRow = css({ display: 'flex', flexWrap: 'wrap', gap: '8px', margin: '0 0 15px -3px', lg: { marginBottom: '18px', marginLeft: '-4px' } });
// A newcomer's text sits lower in a sky of the same height.
const introAction = css({ marginBottom: '-14px', lg: { marginBottom: 0 } });
const chip = css({ display: 'inline-flex', alignItems: 'center', gap: '6px', borderRadius: 'wsTagOnSky', padding: '7px 12px', fontFamily: 'wsUi', fontSize: '14px', fontWeight: 'black', lineHeight: '20px', bg: 'color-mix(in srgb, token(colors.ws.surface) 55%, transparent)', _dark: { bg: 'color-mix(in srgb, token(colors.ws.skyText) 14%, transparent)' } });
const srOnly = css({ srOnly: true });

export interface SkyChip {
  readonly key: string;
  readonly icon?: ReactNode;
  readonly text: string;
  /** Said in full where the icon alone gives the meaning. */
  readonly label?: string;
}

export interface HomeSkyProps {
  readonly week: ReadonlyArray<DayStatus>;
  readonly hello?: string;
  /** A line break in the title is kept. */
  readonly title: string;
  readonly lead?: string;
  readonly chips?: ReadonlyArray<SkyChip>;
  readonly action: ReactNode;
}

export function HomeSky({ week, hello, title: heading, lead: leadText, chips = [], action }: HomeSkyProps) {
  return (
    <section className={sky}>
      <HomeSkyArt week={week} highSky={hello !== undefined} />
      <div className={cx(column, content)}>
        {hello ? <p className={greeting}>{hello}</p> : null}
        <h1 tabIndex={-1} className={cx(hello ? title : intro, clearOfBird, focusTarget)}>{heading}</h1>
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

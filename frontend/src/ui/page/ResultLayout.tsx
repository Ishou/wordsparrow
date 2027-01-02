import { useLayoutEffect, useRef, type ReactNode, type Ref } from 'react';
import { css, cx } from 'styled-system/css';
import { groundPlace } from './Ground';
import { PageGround } from './PageGround';

// On a computer the picture stands beside the words instead of between them.
const layout = css({ position: 'relative', isolation: 'isolate', display: 'flex', flexDirection: 'column', lg: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 460px', gridTemplateRows: 'auto 1fr', columnGap: '44px', paddingTop: '24px' } });
// On a phone a long title reaches under the sun, whose glow comes lower than the bar.
const head = css({ paddingTop: '16px', textAlign: 'center', color: 'ws.skyText', lg: { gridColumn: '2', paddingTop: 0 } });
const heading = css({ margin: 0, outline: 'none', fontFamily: 'wsDisplay', fontSize: 'calc(33px * var(--fit, 1))', fontWeight: 'semibold', lineHeight: '1.15', '@media (max-width: 359px)': { fontSize: 'calc(27px * var(--fit, 1))' }, lg: { fontSize: 'calc(40px * var(--fit, 1))' } });
const line = css({ margin: '6px 0 0', fontFamily: 'wsUi', fontSize: '16px', fontWeight: 'bold', lineHeight: '22px', fontVariantNumeric: 'tabular-nums' });
const frame = css({ position: 'relative', alignSelf: 'center', '--picture-max': '56dvh', lg: { gridColumn: '1', gridRow: '1 / 3', alignSelf: 'start', width: '100%', '--picture-max': 'calc(100dvh - 160px)' } });
// The grid of a solo result goes into the margins, as wide as the board it was played on.
const large = css({ width: 'calc(100% + 22px)', marginTop: '14px', lg: { marginTop: 0 } });
const small = css({ width: '66%', maxWidth: '300px', marginTop: '20px', lg: { maxWidth: 'none', marginTop: 0 } });
const rest = css({ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '22px', lg: { gridColumn: '2' } });
// On a phone the ground starts behind the grid; on a computer the words stand beside it, on the sky, and the ground comes under both.
const restOnGround = css({ '--ring': { base: 'token(colors.ws.groundFocus)', lg: 'token(colors.ws.focus)' }, color: { base: 'ws.groundText', lg: 'ws.skyText' }, bg: { base: 'ws.ground', lg: 'transparent' } });
const behindGrid = css({ '&&': { top: 'calc(100% - 12px)' }, lg: { display: 'none' } });
const underAll = css({ '&&': { top: 'calc(100% + 28px)' }, display: 'none', lg: { display: 'block' } });

// Two sets of words in one place, as tall as the one that is not shown.
const held = css({ display: 'grid', '& > *': { gridArea: '1 / 1', minWidth: 0 } });
const unseen = css({ alignSelf: 'start', visibility: 'hidden' });
const words = css({ alignSelf: 'center', overflowWrap: 'anywhere', '& > h1': { textWrap: 'balance' } });

// Smaller, a name is hard to read: it then takes one more line.
const SMALLEST_PERCENT = 65;

/** A title of the player's own, in the room that `holds` would take: a long one is written smaller, so that nothing under it moves. */
function HeldTitle({ title, holds, facts }: { readonly title: string; readonly holds: string; readonly facts: ReactNode }) {
  const room = useRef<HTMLDivElement>(null);
  const shown = useRef<HTMLDivElement>(null);
  const name = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const fit = () => {
      const { style } = name.current!;
      style.removeProperty('--fit');
      for (let percent = 95; percent >= SMALLEST_PERCENT && shown.current!.offsetHeight > room.current!.offsetHeight; percent -= 5) style.setProperty('--fit', `${percent / 100}`);
    };
    fit();
    const resized = new ResizeObserver(fit);
    resized.observe(room.current!);
    return () => resized.disconnect();
  }, [title, holds]);
  return (
    <div className={held}>
      <div ref={room} className={unseen} aria-hidden="true"><p className={heading}>{holds}</p><ResultLine>{'\u00a0'}</ResultLine></div>
      <div ref={shown} className={words}><h1 ref={name} className={heading}>{title}</h1>{facts}</div>
    </div>
  );
}

/** The end of a game: a title and its facts, the grid, then what comes next. */
export function ResultLayout({ title, facts, picture, prominent = false, titleRef, holds, children }: {
  readonly title: string;
  readonly facts: ReactNode;
  /** Null leaves the words alone, in a single column. */
  readonly picture: ReactNode;
  /** The grid is the main thing to see. */
  readonly prominent?: boolean;
  /** Lets the page put the focus on its title. */
  readonly titleRef?: Ref<HTMLHeadingElement>;
  /** The title whose room this one keeps to, when a player wrote it. */
  readonly holds?: string;
  readonly children: ReactNode;
}) {
  return (
    <div className={picture === null ? undefined : layout}>
      <div className={head}>
        {holds === undefined ? <><h1 ref={titleRef} tabIndex={titleRef ? -1 : undefined} className={heading}>{title}</h1>{facts}</> : <HeldTitle {...{ title, holds, facts }} />}
      </div>
      {picture === null ? null : <div className={cx(frame, prominent ? large : small)}><PageGround className={cx(groundPlace, behindGrid)} />{picture}</div>}
      <div className={cx(rest, picture !== null && restOnGround)} data-after="">{children}</div>
      {picture === null ? null : <PageGround className={cx(groundPlace, underAll)} />}
    </div>
  );
}

export function ResultLine({ children }: { readonly children: ReactNode }) {
  return <p className={line}>{children}</p>;
}

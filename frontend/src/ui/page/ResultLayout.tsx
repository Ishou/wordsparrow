import type { ReactNode, Ref } from 'react';
import { css, cx } from 'styled-system/css';

// On a computer the picture stands beside the words instead of between them.
const layout = css({ display: 'flex', flexDirection: 'column', lg: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 460px', gridTemplateRows: 'auto 1fr', columnGap: '44px', paddingTop: '24px' } });
// On a phone a long title reaches under the sun, whose glow comes lower than the bar.
const head = css({ paddingTop: '16px', textAlign: 'center', color: 'ws.skyText', lg: { gridColumn: '2', paddingTop: 0 } });
const heading = css({ margin: 0, outline: 'none', fontFamily: 'wsDisplay', fontSize: '33px', fontWeight: 'semibold', lineHeight: '1.15', lg: { fontSize: '40px' } });
const line = css({ margin: '6px 0 0', fontFamily: 'wsUi', fontSize: '16px', fontWeight: 'bold', lineHeight: '22px', fontVariantNumeric: 'tabular-nums' });
const frame = css({ alignSelf: 'center', '--picture-max': '56dvh', lg: { gridColumn: '1', gridRow: '1 / 3', alignSelf: 'start', width: '100%', '--picture-max': 'calc(100dvh - 160px)' } });
// The grid of a solo result goes into the margins, as wide as the board it was played on.
const large = css({ width: 'calc(100% + 22px)', marginTop: '14px', lg: { marginTop: 0 } });
const small = css({ width: '66%', maxWidth: '300px', marginTop: '20px', lg: { maxWidth: 'none', marginTop: 0 } });
const rest = css({ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '22px', lg: { gridColumn: '2' } });

/** The end of a game: a title and its facts, the grid, then what comes next. */
export function ResultLayout({ title, facts, picture, prominent = false, titleRef, children }: {
  readonly title: string;
  readonly facts: ReactNode;
  /** Null leaves the words alone, in a single column. */
  readonly picture: ReactNode;
  /** The grid is the main thing to see. */
  readonly prominent?: boolean;
  /** Lets the page put the focus on its title. */
  readonly titleRef?: Ref<HTMLHeadingElement>;
  readonly children: ReactNode;
}) {
  return (
    <div className={picture === null ? undefined : layout}>
      <div className={head}>
        <h1 ref={titleRef} tabIndex={titleRef ? -1 : undefined} className={heading}>{title}</h1>
        {facts}
      </div>
      {picture === null ? null : <div className={cx(frame, prominent ? large : small)}>{picture}</div>}
      <div className={rest} data-after="">{children}</div>
    </div>
  );
}

export function ResultLine({ children }: { readonly children: ReactNode }) {
  return <p className={line}>{children}</p>;
}

import type { ReactNode } from 'react';
import { css, cx } from 'styled-system/css';

// On a computer the picture stands beside the words instead of between them.
const layout = css({ display: 'flex', flexDirection: 'column', lg: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 460px', gridTemplateRows: 'auto 1fr', columnGap: '44px', paddingTop: '24px' } });
const head = css({ textAlign: 'center', color: 'ws.skyText', lg: { gridColumn: '2' } });
const heading = css({ margin: 0, fontFamily: 'wsDisplay', fontSize: '33px', fontWeight: 'semibold', lineHeight: '1.15', lg: { fontSize: '40px' } });
const line = css({ margin: '6px 0 0', fontFamily: 'wsUi', fontSize: '16px', fontWeight: 'bold', lineHeight: '22px', fontVariantNumeric: 'tabular-nums' });
const frame = css({ alignSelf: 'center', '--picture-max': '56dvh', lg: { gridColumn: '1', gridRow: '1 / 3', alignSelf: 'start', width: '100%', '--picture-max': 'calc(100dvh - 160px)' } });
// The grid of a solo result goes into the margins, as wide as the board it was played on.
const large = css({ width: 'calc(100% + 22px)', marginTop: '14px', lg: { marginTop: 0 } });
const small = css({ width: '66%', maxWidth: '300px', marginTop: '20px', lg: { maxWidth: 'none', marginTop: 0 } });
const rest = css({ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '22px', lg: { gridColumn: '2' } });

/** The end of a game: a title and its facts, the grid, then what comes next. */
export function ResultLayout({ title, facts, picture, prominent = false, children }: {
  readonly title: string;
  readonly facts: ReactNode;
  readonly picture: ReactNode;
  /** The grid is the main thing to see. */
  readonly prominent?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <div className={layout}>
      <div className={head}>
        <h1 className={heading}>{title}</h1>
        {facts}
      </div>
      <div className={cx(frame, prominent ? large : small)}>{picture}</div>
      <div className={rest} data-after="">{children}</div>
    </div>
  );
}

export function ResultLine({ children }: { readonly children: ReactNode }) {
  return <p className={line}>{children}</p>;
}

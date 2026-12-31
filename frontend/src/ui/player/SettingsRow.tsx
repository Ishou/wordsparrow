import { type ReactNode } from 'react';
import { Link, type LinkProps } from '@tanstack/react-router';
import { CaretRight, type Icon } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { wordsNotReady } from '@/design-system/notReady';
import { focusable, lineVeil } from '@/ui/home/homeStyles';

export const plainCard = css({ '--ring': 'token(colors.ws.focus)', borderRadius: 'wsCard', bg: 'ws.surface', color: 'ws.text', fontFamily: 'wsUi', boxShadow: 'wsCard' });
const lines = css({ listStyle: 'none', margin: 0, padding: '6px 18px', '& > :not(:last-child)': { borderBottom: '1px solid token(colors.ws.line)' }, '& > li:only-child > *': { '--veil-inset': '-6px -18px', '--veil-radius': 'token(radii.wsCard)' } });
export const settingsCard = cx(plainCard, lines);
// Over a card: the card's edge goes 3 px past the title, as on the home.
export const cardTitle = css({ margin: '0 0 8px calc(3px - 0.07em)', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'black', lineHeight: '20px', color: 'inherit' });

const row = css({ display: 'flex', alignItems: 'center', gap: '14px', width: '100%', minHeight: '64px', padding: '8px 0', border: 0, borderRadius: '12px', bg: 'transparent', color: 'inherit', fontFamily: 'inherit', textAlign: 'left', textDecoration: 'none' });
const pressed = cx(css({ cursor: 'pointer' }), wordsNotReady);
// 3 px past the lines and titles of the card, like the switch on the right.
const tile = css({ marginLeft: '-3px', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '42px', height: '42px', flex: 'none', borderRadius: 'wsIconSetting' });
const words = css({ flex: 1, minWidth: 0 });
const name = css({ display: 'block', fontSize: '16px', fontWeight: 'black', lineHeight: '22px' });
const detail = css({ display: 'block', fontSize: '13.5px', fontWeight: 'bold', lineHeight: '18px', color: 'ws.textMuted', overflowWrap: 'anywhere' });
const caret = css({ flex: 'none' });

// One pastel per kind of row, the same day and night.
const TONES = {
  rose: css({ bg: 'ws.tileRose', color: 'ws.onTileRose' }),
  or: css({ bg: 'ws.markerSoft', color: 'ws.onMarkerSoft' }),
  ciel: css({ bg: 'ws.tileSky', color: 'ws.onTileSky' }),
  vert: css({ bg: 'ws.tileGreen', color: 'ws.onTileGreen' }),
  sable: css({ bg: 'ws.tileSand', color: 'ws.onTileSand' }),
};

export interface RowFaceProps {
  readonly icon: Icon;
  readonly tone: keyof typeof TONES;
  readonly label: ReactNode;
  readonly sub?: ReactNode;
}

export function RowFace({ icon: RowIcon, tone, label, sub }: RowFaceProps) {
  return (
    <>
      <span className={cx(tile, TONES[tone])}><RowIcon size={21} weight="bold" aria-hidden="true" /></span>
      <span className={words}>
        <span className={name}>{label}</span>
        {sub != null ? <span className={detail}>{sub}</span> : null}
      </span>
    </>
  );
}

export interface SettingsRowProps extends RowFaceProps {
  readonly to?: LinkProps['to'];
  readonly href?: string;
  readonly onClick?: () => void;
  readonly disabled?: boolean;
  /** False for an action that stays on the page. */
  readonly chevron?: boolean;
}

/** One line of a settings card: a link, a button, or plain information. */
export function SettingsRow({ to, href, onClick, disabled, chevron = true, ...face }: SettingsRowProps) {
  const cls = cx(row, pressed, focusable, lineVeil);
  const content = <><RowFace {...face} />{chevron ? <CaretRight className={caret} size={17} weight="bold" aria-hidden="true" /> : null}</>;
  if (to != null) return <li><Link to={to} className={cls}>{content}</Link></li>;
  if (href != null) return <li><a href={href} className={cls}>{content}</a></li>;
  if (onClick != null) return <li><button type="button" className={cls} onClick={onClick} disabled={disabled}>{content}</button></li>;
  return <li><div className={row}><RowFace {...face} /></div></li>;
}

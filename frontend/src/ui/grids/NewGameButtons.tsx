import { useId } from 'react';
import { Link } from '@tanstack/react-router';
import { Hash, LockSimple, Plus } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { wordsNotReady } from '@/design-system/notReady';
import { AccountTag } from '@/ui/home/AccountTag';
import { focusable, sinks } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';

const pair = css({ display: 'flex', gap: '10px' });
const button = cx(css({ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '9px', minHeight: '54px', padding: '8px 12px', border: 0, borderRadius: '18px', fontFamily: 'wsUi', fontSize: '17px', fontWeight: 'black', textDecoration: 'none', cursor: 'pointer' }), wordsNotReady);
const create = css({ bg: 'ws.modeMulti', color: 'white' });
const locked = css({ '--veil': 'token(colors.ws.action)', bg: 'color-mix(in srgb, token(colors.ws.marker) 45%, white)', color: 'ws.onMarker' });
const join = css({ '--veil': 'token(colors.ws.action)', bg: 'ws.surface', color: 'ws.text', boxShadow: 'wsCard' });

export interface NewGameProps {
  readonly onCreate: () => void;
  readonly pending: boolean;
  /** The player already runs the one game included without the subscription (ADR-0098). */
  readonly locked: boolean;
  /** The player is signed out (ADR-0083). */
  readonly needsAccount: boolean;
}

const createProps = ({ onCreate, pending, locked: isLocked }: NewGameProps) => ({
  type: 'button' as const,
  'data-early': 'new-game',
  onClick: () => { if (!pending) onCreate(); },
  // Never `disabled`: a sheet that opens meanwhile could not give the focus back.
  'aria-disabled': pending || undefined,
  'aria-busy': pending || undefined,
  'aria-label': t(isLocked ? 'grids.games.new.locked' : 'grids.games.new.aria'),
});

export function NewGameButtons(props: NewGameProps) {
  const tagId = useId();
  const Icon = props.locked ? LockSimple : Plus;
  return (
    <div className={pair}>
      <button {...createProps(props)} aria-describedby={props.needsAccount ? tagId : undefined} className={cx(button, props.locked ? locked : create, focusable, sinks)}><Icon size={19} weight="bold" aria-hidden="true" />{t('grids.games.new')}{props.needsAccount ? <AccountTag id={tagId} /> : null}</button>
      <Link to="/join" className={cx(button, join, focusable, sinks)}><Hash size={19} weight="bold" aria-hidden="true" />{t('grids.games.join')}</Link>
    </div>
  );
}

import { Link } from '@tanstack/react-router';
import { Hash, LockSimple, Plus } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { focusable } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';

const pair = css({ display: 'flex', gap: '10px' });
const button = css({ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '9px', minHeight: '54px', padding: '8px 12px', border: 0, borderRadius: '18px', fontFamily: 'wsUi', fontSize: '17px', fontWeight: 'black', textDecoration: 'none', cursor: 'pointer', _disabled: { cursor: 'progress', opacity: 0.8 } });
const create = css({ bg: 'ws.modeMulti', color: 'white' });
const locked = css({ bg: 'color-mix(in srgb, token(colors.ws.marker) 45%, white)', color: 'ws.onMarker' });
const join = css({ bg: 'ws.surface', color: 'ws.text', boxShadow: 'wsCard' });
const joinOnCard = css({ bg: 'color-mix(in srgb, token(colors.ws.modeJoin) 18%, token(colors.ws.surface))', color: 'ws.text', _dark: { bg: 'ws.surfaceSoft' } });
const pill = css({ display: 'flex', alignItems: 'center', gap: '6px', minHeight: '44px', marginRight: '-4px', padding: '0 14px 0 11px', border: 0, borderRadius: '22px', fontFamily: 'wsUi', fontSize: '14px', fontWeight: 'black', cursor: 'pointer', _disabled: { cursor: 'progress', opacity: 0.8 } });
const pillCreate = css({ bg: '#E1DDF0', color: '#3B315A' });

export interface NewGameProps {
  readonly onCreate: () => void;
  readonly pending: boolean;
  /** The player already runs the one game included without the subscription (ADR-0098). */
  readonly locked: boolean;
}

const createProps = ({ onCreate, pending, locked: isLocked }: NewGameProps) => ({
  type: 'button' as const,
  onClick: onCreate,
  disabled: pending,
  'aria-busy': pending || undefined,
  'aria-label': t(isLocked ? 'grids.games.new.locked' : 'grids.games.new.aria'),
});

export function NewGamePill(props: NewGameProps) {
  const Icon = props.locked ? LockSimple : Plus;
  return <button {...createProps(props)} className={cx(pill, props.locked ? locked : pillCreate, focusable)}><Icon size={16} weight="bold" aria-hidden="true" />{t('grids.games.new')}</button>;
}

export function NewGameButtons({ onCard, ...props }: NewGameProps & { readonly onCard?: boolean }) {
  const Icon = props.locked ? LockSimple : Plus;
  return (
    <div className={pair}>
      <button {...createProps(props)} className={cx(button, props.locked ? locked : create, focusable)}><Icon size={19} weight="bold" aria-hidden="true" />{t('grids.games.new')}</button>
      <Link to="/join" className={cx(button, onCard ? joinOnCard : join, focusable)}><Hash size={19} weight="bold" aria-hidden="true" />{t('home.modes.join')}</Link>
    </div>
  );
}

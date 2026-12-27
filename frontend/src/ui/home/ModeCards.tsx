import type { ReactNode } from 'react';
import { Link, type LinkProps } from '@tanstack/react-router';
import { CaretRight, Hash, LockSimple, Ruler, UsersThree, type Icon } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { t } from '@/ui/i18n';
import { focusable, pressable, sectionTitle } from './homeStyles';

const wrap = css({ display: 'flex', flexDirection: 'column', gap: '10px', lg: { gap: '4px', bg: 'ws.surface', borderRadius: '24px', padding: '20px 22px', boxShadow: 'wsCard', '&[data-wide]': { gridColumn: '1 / -1', gap: '10px', bg: 'transparent', padding: 0, boxShadow: 'none' } } });
const list = css({ display: 'flex', gap: '10px', lg: { flexDirection: 'column', gap: 0, '[data-wide] &': { flexDirection: 'row', gap: '14px' } } });
const card = css({
  position: 'relative', flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', padding: '14px 8px 12px', border: 0, borderRadius: '18px',
  bg: 'ws.surface', color: 'ws.text', fontFamily: 'wsUi', textAlign: 'center', textDecoration: 'none', cursor: 'pointer', boxShadow: 'wsCard', _disabled: { cursor: 'progress' },
  lg: { flexDirection: 'row', gap: '14px', padding: '13px 0', borderRadius: 0, textAlign: 'left', boxShadow: 'none', '&:not(:last-child)': { borderBottom: '1px solid token(colors.ws.line)' }, '[data-wide] &': { padding: '20px 22px', borderRadius: '22px', borderBottom: 'none', boxShadow: 'wsCard' } },
});
const tile = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '46px', height: '46px', flex: 'none', borderRadius: '15px', color: 'white' });
const text = css({ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', maxWidth: '100%', lg: { flex: 1, alignItems: 'flex-start', gap: '2px' } });
const name = css({ fontSize: '14px', fontWeight: 'black', lineHeight: '1.15', lg: { fontSize: '16px', lineHeight: '22px' } });
const detail = css({ fontSize: '12px', fontWeight: 'bold', lineHeight: '1.25', color: 'ws.textMuted', lg: { fontSize: '13px', lineHeight: '18px' } });
const phoneOnly = css({ lg: { display: 'none' } });
const desktopOnly = css({ display: 'none', lg: { display: 'inline' } });
const caret = css({ display: 'none', lg: { display: 'block', flex: 'none' } });
const lock = css({ position: 'absolute', top: '-7px', right: '-5px', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '28px', height: '28px', borderRadius: '50%', bg: 'ws.marker', color: 'ws.onMarker', boxShadow: '0 0 0 3px token(colors.ws.pageBottom)', lg: { position: 'static', boxShadow: 'none' } });

const HUES = { multi: css({ bg: 'ws.modeMulti' }), join: css({ bg: 'ws.modeJoin' }), custom: css({ bg: 'ws.modeCustom' }) };

interface FaceProps {
  readonly hue: keyof typeof HUES;
  readonly icon: Icon;
  readonly title: ReactNode;
  readonly short: string;
  readonly long: string;
  readonly locked?: boolean;
}

function Face({ hue, icon: ModeIcon, title, short, long, locked }: FaceProps) {
  return (
    <>
      <span className={cx(tile, HUES[hue])}><ModeIcon size={25} weight={hue === 'join' ? 'bold' : 'fill'} aria-hidden="true" /></span>
      <span className={text}>
        <span className={name}>{title}</span>
        <span className={detail}><span className={phoneOnly}>{short}</span><span className={desktopOnly}>{long}</span></span>
      </span>
      {locked ? (
        <span className={lock} role="img" aria-label={t('home.modes.locked')}><LockSimple size={15} weight="bold" aria-hidden="true" /></span>
      ) : (
        <CaretRight className={caret} size={16} weight="bold" aria-hidden="true" />
      )}
    </>
  );
}

export interface ModeCardsProps {
  /** Absent when multiplayer is off: neither card is shown. */
  readonly multiplayer?: { readonly onCreate: () => void; readonly pending: boolean; readonly joinTo: LinkProps['to'] };
  /** Set when the player lacks the subscription: the card opens the offer. */
  readonly onCustomLocked?: () => void;
  /** On a wide screen, three cards across the page instead of one list in the side column. */
  readonly wide?: boolean;
}

export function ModeCards({ multiplayer, onCustomLocked, wide }: ModeCardsProps) {
  const cls = cx(card, focusable, pressable);
  const custom = <Face hue="custom" icon={Ruler} title={t('home.modes.custom')} short={t('home.modes.custom.short')} long={t('home.modes.custom.long')} locked={onCustomLocked !== undefined} />;
  return (
    <section className={wrap} data-wide={wide || undefined}>
      <h2 className={sectionTitle}>{t('home.modes.title')}</h2>
      <div className={list}>
        {multiplayer ? (
          <>
            <button type="button" className={cls} onClick={multiplayer.onCreate} disabled={multiplayer.pending} aria-busy={multiplayer.pending || undefined}>
              <Face hue="multi" icon={UsersThree} title={multiplayer.pending ? t('home.coop.cta.creating') : t('home.modes.multi')} short={t('home.modes.multi.short')} long={t('home.modes.multi.long')} />
            </button>
            <Link to={multiplayer.joinTo} className={cls}>
              <Face hue="join" icon={Hash} title={<>{t('home.modes.join')}<span className={desktopOnly}>{t('home.modes.join.suffix')}</span></>} short={t('home.modes.join.short')} long={t('home.modes.join.long')} />
            </Link>
          </>
        ) : null}
        {onCustomLocked ? (
          <button type="button" className={cls} onClick={onCustomLocked}>{custom}</button>
        ) : (
          <Link to="/sur-mesure" className={cls}>{custom}</Link>
        )}
      </div>
    </section>
  );
}

import { Link } from '@tanstack/react-router';
import { CaretRight, Hash, Infinity as Endless, LockSimple, PencilLine, UsersThree, type Icon, type IconWeight } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { t } from '@/ui/i18n';
import { focusable, raised, sectionHead, sectionTitle } from './homeStyles';

// Rows while the words are large for the width, tiles as soon as three fit side by side: in em, so that both follow the size of the text.
const wrap = css({ order: 1, containerType: 'inline-size', fontSize: '14px' });
const TILES = '@container (min-width: 18.4em)';
// On a computer, four in a row until large words need two rows of two.
const FOUR = '@container (min-width: 60em)';
// Where « Compose ta grille » keeps one line beside an arrow.
const ARROWS = '@container (min-width: 74em)';
const list = css({ display: 'grid', gridAutoRows: '1fr', gap: '10px', [TILES]: { gridAutoFlow: 'column', gridAutoColumns: 'minmax(0, 1fr)' }, lg: { gridAutoFlow: 'row', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '16px', [FOUR]: { gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' } } });
const card = css({
  position: 'relative', flex: 1, minWidth: 0, alignItems: 'center', gap: '14px', padding: '10px 16px 10px 12px', border: 0, borderRadius: '18px',
  bg: 'ws.surface', color: 'ws.text', fontFamily: 'wsUi', textAlign: 'left', textDecoration: 'none', cursor: 'pointer', boxShadow: 'wsCard', _disabled: { cursor: 'progress' },
  [TILES]: { flexDirection: 'column', gap: '10px', padding: '16px 4px 14px', textAlign: 'center' },
  lg: { flexDirection: 'row', gap: '12px', padding: '18px 14px 18px 16px', borderRadius: '22px', textAlign: 'left' },
});
const everywhere = css({ display: 'flex' });
// A phone finds it behind « Joue à plusieurs »; undrawn, it is there for neither the keyboard nor a screen reader.
const onComputers = css({ display: 'none', lg: { display: 'flex' } });
const tile = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '46px', height: '46px', flex: 'none', borderRadius: '15px', '& > svg': { width: '25px', height: '25px' }, '@media (max-width: 359px)': { width: '38px', height: '38px', borderRadius: '13px', [TILES]: { width: '52px', height: '52px', borderRadius: '17px' } }, [TILES]: { width: '52px', height: '52px', borderRadius: '17px', '& > svg': { width: '29px', height: '29px' } }, lg: { width: '46px', height: '46px', borderRadius: '15px', '& > svg': { width: '25px', height: '25px' } } });
// On a tile the first word stands alone, so that the lines of the three are level.
const name = css({ flex: 1, minWidth: 0, fontSize: '14px', fontWeight: 'black', lineHeight: '1.15', '@media (max-width: 359px)': { fontSize: '13px' }, [TILES]: { flex: 'none', width: 'min-content', '& > span': { whiteSpace: 'nowrap' } }, lg: { flex: 1, width: 'auto', fontSize: '16px', lineHeight: '1.375' } });
const caret = css({ flex: 'none', marginRight: '-4px', [TILES]: { display: 'none' }, lg: { [ARROWS]: { display: 'block' } } });
// At the end of a row on a phone; elsewhere, on the corner of the icon.
const lock = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', width: '28px', height: '28px', borderRadius: '50%', bg: 'ws.marker', color: 'ws.onMarker', [TILES]: { position: 'absolute', top: '10px', left: 'calc(50% + 14px)', width: '24px', height: '24px', boxShadow: '0 0 0 3px token(colors.ws.surface)' }, '@media (max-width: 359px)': { [TILES]: { width: '20px', height: '20px' } }, lg: { top: 'calc(50% - 31px)', left: '46px' } });

const HUES = { multi: css({ bg: 'ws.modeMulti', color: 'white' }), custom: css({ bg: 'ws.modeCustom', color: 'white' }), words: css({ bg: 'ws.marker', color: 'ws.onMarker' }) };

interface FaceProps {
  readonly hue: keyof typeof HUES;
  readonly icon: Icon;
  readonly title: string;
  /** Filled, except for a drawing that is a line. */
  readonly weight?: IconWeight;
  readonly locked?: boolean;
}

function Face({ hue, icon: ModeIcon, title, weight = 'fill', locked }: FaceProps) {
  const [first, ...rest] = title.split(' ');
  return (
    <>
      <span className={cx(tile, HUES[hue])}><ModeIcon weight={weight} aria-hidden="true" /></span>
      <span className={name}>{first} <span>{rest.join(' ')}</span></span>
      {locked ? (
        <span className={lock} role="img" aria-label={t('home.modes.locked')}><LockSimple size={15} weight="bold" aria-hidden="true" /></span>
      ) : (
        <CaretRight className={caret} size={16} weight="bold" aria-hidden="true" />
      )}
    </>
  );
}

export interface ModeCardsProps {
  /** Absent when multiplayer is off: its card is not shown. */
  readonly onTogether?: () => void;
  /** Set when the player lacks the subscription: the card opens the offer. */
  readonly onCustomLocked?: () => void;
}

export function ModeCards({ onTogether, onCustomLocked }: ModeCardsProps) {
  const shape = cx(card, focusable, raised);
  const cls = cx(shape, everywhere);
  const solo = <Face hue="custom" icon={Endless} weight="bold" title={t('v2.custom.title')} locked={onCustomLocked !== undefined} />;
  return (
    <section className={wrap}>
      <div className={sectionHead}><h2 className={sectionTitle}>{t('home.modes.title')}</h2></div>
      <div className={list}>
        {onTogether ? (
          <>
            <button type="button" data-early="new-game" className={cls} onClick={onTogether}>
              <Face hue="multi" icon={UsersThree} title={t('home.modes.multi')} />
            </button>
            <Link to="/join" className={cx(shape, onComputers)}><Face hue="multi" icon={Hash} weight="bold" title={t('home.together.join')} /></Link>
          </>
        ) : null}
        {onCustomLocked ? (
          <button type="button" data-early="custom" className={cls} onClick={onCustomLocked}>{solo}</button>
        ) : (
          <Link to="/sur-mesure" data-early="custom" className={cls}>{solo}</Link>
        )}
        <Link to="/creer" className={cls}>
          <Face hue="words" icon={PencilLine} title={t('authored.title')} locked={onCustomLocked !== undefined} />
        </Link>
      </div>
    </section>
  );
}

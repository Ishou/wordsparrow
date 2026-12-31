import { useId } from 'react';
import { Check } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { DisplayStore } from '@/application/session/DisplayStore';
import { t } from '@/ui/i18n';
import { changeDisplay, useDisplay } from '@/ui/lib/display';
import { mark, option } from './pictureTiles';

const block = css({ padding: '12px 0 14px' });
const heading = css({ margin: '0 0 10px', fontSize: '16px', fontWeight: 'black' });
const tiles = css({ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '12px', maxWidth: '360px' });
const tile = css({ fontSize: '14px', lineHeight: '18px', textAlign: 'center' });
const frame = css({ marginBottom: '6px', '& > svg': { display: 'block', width: '100%', borderRadius: 'wsPicture' } });
const ground = css({ fill: 'ws.surfaceSoft' });
const paper = css({ fill: 'ws.surface', stroke: 'ws.text', strokeWidth: 0.6 });
const word = css({ fill: 'ws.text' });
const face = css({ fill: 'ws.action' });

const ACROSS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const CELL = 8;

/** A tablet laid down, its grid and its three rows of keys. */
function Tablet({ thumbs, large }: { readonly thumbs: boolean; readonly large: boolean }) {
  const across = large && !thumbs;
  const [columns, rows, left] = thumbs ? [6, 8, 36] : large ? [9, 5, 8] : [9, 4, 22.8];
  const wide = across ? 10.4 : 5.4;
  const start = thumbs ? 2.6 : large ? 5 : 30.5;
  const place = (i: number) => (thumbs && i > 4 ? 90.6 + (i - 5) * (wide + 1) : start + i * (wide + 1));
  const clue = thumbs ? { x: 2.6, y: 6, width: 31, height: 22 } : large ? { x: 92, y: 6, width: 27, height: 22 } : { x: 30.5, y: 43, width: 63, height: 8.5 };
  return (
    <svg viewBox="0 0 124 84" aria-hidden="true">
      <rect width="124" height="84" className={ground} />
      {Array.from({ length: columns * rows }, (_, i) => <rect key={i} x={left + (i % columns) * (CELL + 0.8)} y={6 + Math.floor(i / columns) * (CELL + 0.8)} width={CELL} height={CELL} rx="1.2" className={i % columns === 2 && i < columns * 4 ? word : paper} />)}
      <rect {...clue} rx="4" className={paper} />
      {[0, 1, 2].map((row) => ACROSS.map((i) => (row === 2 && (i === 0 || i === 9) ? null : <rect key={`${row}-${i}`} x={place(i)} y={54 + row * 9} width={wide} height="7.6" rx="1.6" className={face} />)))}
    </svg>
  );
}

/** Where the keys of a tablet go: the same two pictures in the settings and in the menu of a grid. */
export function KeysTiles({ store }: { readonly store: DisplayStore }) {
  const id = useId();
  const chosen = useDisplay('thumbKeys');
  const large = useDisplay('largeText');
  return (
    <div className={block}>
      <h3 id={`${id}-title`} className={heading}>{t('v2.reglages.clavier')}</h3>
      <div role="radiogroup" aria-labelledby={`${id}-title`} className={tiles}>
        {([false, true] as const).map((thumbs) => (
          <label key={String(thumbs)} className={cx(option, tile)}>
            <input type="radio" name={id} checked={chosen === thumbs} onChange={() => changeDisplay(store, 'thumbKeys', thumbs)} />
            <div data-frame className={frame}>
              <Tablet thumbs={thumbs} large={large} />
              <span data-mark className={mark}><Check size={14} weight="bold" aria-hidden="true" /></span>
            </div>
            {t(thumbs ? 'v2.reglages.clavier.thumbs' : 'v2.reglages.clavier.bottom')}
          </label>
        ))}
      </div>
    </div>
  );
}

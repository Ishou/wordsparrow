import { css, cx } from 'styled-system/css';

const corner = css({ position: 'absolute', top: '7%', right: '7%', width: '21%', height: '21%', pointerEvents: 'none', '[data-in-hand] > &': { top: '14%', right: '14%' }, _strongContrast: { width: '27%', height: '27%', '[data-in-hand] > &': { top: '18%', right: '18%', width: '21%', height: '21%' } } });
// Only where the shades of two faces are not enough: the clue already flowers once its word is found.
const leaf = css({ display: 'none', _strongContrast: { display: 'block' }, transformOrigin: '10% 95%', '--leaf': 'token(colors.ws.leaf)', '@media (forced-colors: active)': { display: 'block', '--leaf': 'CanvasText' } });
const seatLeaf = css({ '&&': { '--leaf': 'token(colors.ws.onSeat)', '@media (forced-colors: active)': { '--leaf': 'CanvasText' } } });
const blade = css({ fill: 'var(--leaf)' });
const vein = css({ fill: 'none', stroke: 'var(--face)', strokeWidth: '1.1', strokeLinecap: 'round', '@media (forced-colors: active)': { stroke: 'Canvas' } });
const diamond = css({ fill: 'ws.cellGivenEdge', '@media (forced-colors: active)': { fill: 'CanvasText' } });
const sheet = css({ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' });
const frame = css({ fill: 'none', stroke: 'ws.cellWrongEdge', strokeWidth: '2.5', _strongContrast: { strokeWidth: '3' }, '@media (forced-colors: active)': { stroke: 'CanvasText' } });
const fold = css({ fill: 'ws.cellWrongInk', '@media (forced-colors: active)': { fill: 'CanvasText' } });
const flap = css({ fill: 'ws.cellWrongFlap', '@media (forced-colors: active)': { fill: 'Canvas', stroke: 'CanvasText' } });
const crossed = css({ fill: 'none', strokeLinecap: 'round', stroke: 'ws.cell', '@media (forced-colors: active)': { stroke: 'Canvas' } });
const crossOnActive = css({ fill: 'none', strokeLinecap: 'round', stroke: 'ws.onCellAction', '@media (forced-colors: active)': { stroke: 'HighlightText' } });

/** A found letter shows by its shape too, not by its colour alone. */
export function Leaf({ onSeat }: { readonly onSeat: boolean }) {
  return <svg viewBox="0 0 12 12" aria-hidden="true" data-leaf="" className={cx(corner, leaf, onSeat && seatLeaf)}><path className={blade} d="M1 11C1 4.5 4.5 1 11 1 11 7.5 7.5 11 1 11Z" /><path className={vein} d="M2.5 9.5 8 4" /></svg>;
}

/** A letter of the solution, which the player did not find (ADR-0135). */
export function Diamond() {
  return <svg viewBox="0 0 12 12" aria-hidden="true" data-given="" className={cx(corner, diamond)}><path d="M6 .5 11.5 6 6 11.5.5 6Z" /></svg>;
}

/** A line inside the cell and its corner folded over a cross; on the cursor, the cross alone. */
export function Cross({ active }: { readonly active: boolean }) {
  if (active) return <svg viewBox="0 0 12 12" aria-hidden="true" data-cross="" className={cx(corner, crossOnActive)}><path strokeWidth="2.6" d="M2 2 10 10M10 2 2 10" /></svg>;
  return (
    <svg viewBox="0 0 56 56" aria-hidden="true" data-cross="" className={sheet}>
      <rect className={frame} x="5.25" y="5.25" width="45.5" height="45.5" rx="3" />
      <g transform="translate(37.5) scale(.84)">
        <path className={fold} d="M0 0H15Q22 0 22 7V22Z" />
        <path className={flap} d="M0 0 22 22 6 19Q3.5 18.5 3 16Z" />
        <path className={crossed} strokeWidth="2.2" d="M12.2 3.8 18 9.6M18 3.8 12.2 9.6" />
      </g>
    </svg>
  );
}

import { css, cx } from 'styled-system/css';
import { breathes } from '@/design-system';

const CELL = 24;
const PITCH = 25;
const PERCH = 24;
const picture = css({ display: 'block', width: '100%', maxHeight: 'var(--picture-max, none)' });
const blank = css({ fill: 'ws.skeletonDeep' });

/** The place of a grid that is on its way, cell for cell where `GridPicture` will draw it. */
export function WaitingPicture({ columns, rows }: { readonly columns: number; readonly rows: number }) {
  return (
    <svg className={cx(picture, breathes)} viewBox={`0 ${-PERCH} ${columns * PITCH - 1} ${rows * PITCH + PERCH}`} aria-hidden="true">
      {Array.from({ length: columns * rows }, (_, i) => <rect key={i} className={blank} x={(i % columns) * PITCH} y={Math.floor(i / columns) * PITCH} width={CELL} height={CELL} rx="3.5" />)}
    </svg>
  );
}

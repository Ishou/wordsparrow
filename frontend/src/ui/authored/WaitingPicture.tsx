import { css } from 'styled-system/css';
import { breathes } from '@/design-system';
import { FlatBoard } from '@/ui/page/FlatBoard';

const COLUMNS = 6;
const CELLS = 30;
const blank = css({ aspectRatio: '1', borderRadius: '1.6cqw', bg: 'ws.skeletonDeep' });

/** The place of a grid that is on its way, cell for cell where `GridPicture` will draw it. */
export function WaitingPicture() {
  return <FlatBoard columns={COLUMNS} bird="awaited" className={breathes}>{Array.from({ length: CELLS }, (_, i) => <span key={i} className={blank} />)}</FlatBoard>;
}

import { css } from 'styled-system/css';
import { SmallGrid } from '@/ui/v2/SmallGrid';

const thumb = css({ flex: 'none' });
const SHAPE = ['#...', '....', '..#.', '....'];
const PLACES = 14;

/** A small grid, as full as the one it stands for. */
export function Thumb({ pct }: { readonly pct: number }) {
  let left = Math.round((pct / 100) * PLACES);
  const rows = SHAPE.map((row) => row.replaceAll('.', () => (left-- > 0 ? 'o' : '-')));
  return <svg className={thumb} width="53" height="53" viewBox="0 0 53 53" aria-hidden="true"><SmallGrid rows={rows} width={53} /></svg>;
}

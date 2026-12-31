import { css } from 'styled-system/css';
import type { DefinitionCell } from '@/domain';
import { stacked } from '@/ui/components/grid/playLayout';

const clue = css({ fill: 'ws.popSlot' });
const authorClue = css({ fill: 'ws.authorClue' });
const authorCorner = css({ fill: 'ws.authorClueDone' });

/** A cell without a letter in the picture of a grid: violet, with a folded corner, on the half of a clue its author chose. */
export function ClueFace({ clues, x, y, size, radius: r }: { readonly clues?: DefinitionCell['clues']; readonly x: number; readonly y: number; readonly size: number; readonly radius: number }) {
  const [first, second] = (clues ? stacked(clues) : []).map(({ byAuthor }) => (byAuthor ? 'author' : 'site'));
  const middle = y + size / 2;
  const fold = +(size * 0.26).toFixed(1);
  return (
    <>
      <rect data-clue={first} className={first === 'author' ? authorClue : clue} x={x} y={y} width={size} height={size} rx={r} />
      {second && second !== first ? <path data-clue={second} className={second === 'author' ? authorClue : clue} d={`M${x} ${middle}h${size}v${size / 2 - r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - size}a${r} ${r} 0 0 1 ${-r} ${-r}z`} /> : null}
      {first === 'author' ? <path className={authorCorner} d={`M${x} ${y + r}a${r} ${r} 0 0 1 ${r} ${-r}H${x + fold}L${x} ${y + fold}z`} /> : null}
      {second === 'author' && first !== 'author' ? <path className={authorCorner} d={`M${x} ${middle}h${fold}l${-fold} ${fold}z`} /> : null}
    </>
  );
}

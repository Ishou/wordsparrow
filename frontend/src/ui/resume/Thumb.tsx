import { css } from 'styled-system/css';

const thumb = css({ flex: 'none' });
const clueFill = css({ fill: '#4F6E5C', _dark: { fill: '#7FA08E' } });
const letterFill = css({ fill: '#E586A4' });
const emptyFill = css({ fill: '#F2EDDA', _dark: { fill: '#46557E' } });

const CLUES = [0, 2, 4, 10, 13, 17, 20];
const LETTERS = Array.from({ length: 25 }, (_, i) => i).filter((i) => !CLUES.includes(i));

/** A small grid, as full as the one it stands for. */
export function Thumb({ pct }: { readonly pct: number }) {
  const filled = LETTERS.slice(0, Math.round((pct / 100) * LETTERS.length));
  return (
    <svg className={thumb} width="53" height="53" viewBox="0 0 53 53" aria-hidden="true">
      {Array.from({ length: 25 }, (_, i) => (
        <rect key={i} x={(i % 5) * 11} y={Math.floor(i / 5) * 11} width="9" height="9" rx="2" className={CLUES.includes(i) ? clueFill : filled.includes(i) ? letterFill : emptyFill} />
      ))}
    </svg>
  );
}

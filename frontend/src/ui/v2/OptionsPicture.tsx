import { useId } from 'react';
import { css } from 'styled-system/css';
import { Defs } from '@/ui/home/HomeGreetingArt';
import { t } from '@/ui/i18n';
import { DrawnSize, GRID_SIZES } from './GridSizePicker';

const WIDTH = 250;
const GROUND = 108;
const LETTER = 30;

const picture = css({ display: 'block', overflow: 'visible', width: '100%', maxHeight: 'var(--picture-max, none)', userSelect: 'none' });
const caption = css({ fill: { base: 'ws.groundText', lg: 'ws.skyText' }, fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'black', textAnchor: 'middle' });
const ink = css({ fill: 'ws.onSample', fontFamily: 'wsDisplay', fontSize: '18px', fontWeight: 'semibold', textAnchor: 'middle' });
const paper = css({ fill: 'ws.sample' });
const paperEdge = css({ fill: 'ws.sampleEdge' });
const right = css({ fill: 'ws.sampleFound' });
const rightEdge = css({ fill: 'ws.sampleFoundEdge' });

const sheet = css({ fill: 'ws.dayTile' });

// A small, a middle and the largest one: together they take the whole width.
const SHOWN = [7, 11, 28].map((width) => GRID_SIZES.find((size) => size.width === width)!);
const LEFT = [3, 58, 141];
const SIZES = [39, 67, 106];

function Word({ x, green, text }: { readonly x: number; readonly green: boolean; readonly text: string }) {
  return (
    <g transform={`translate(${x} 150)`}>
      {['N', 'I', 'D'].map((letter, i) => (
        <g key={letter} transform={`translate(${i * (LETTER + 3)} 0)`}>
          <rect className={green ? rightEdge : paperEdge} y="2.5" width={LETTER} height={LETTER} rx="6" />
          <rect className={green ? right : paper} width={LETTER} height={LETTER} rx="6" />
          <text className={ink} x={LETTER / 2} y="21.5">{letter}</text>
        </g>
      ))}
      <text className={caption} x={LETTER * 1.5 + 3} y="51">{text}</text>
    </g>
  );
}

/** The two choices of a solo grid, its size and when its words are checked. Decoration: the words around it carry the facts. */
export function OptionsPicture() {
  const id = `${useId().replace(/:/g, '')}-`;
  return (
    <svg data-picture="" className={picture} viewBox={`0 -8 ${WIDTH} 214`} aria-hidden="true">
      {SHOWN.map(({ width, height }, i) => {
        const size = SIZES[i]!;
        const tall = width > height ? (size * 5) / 7 : size;
        return (
          <g key={width}>
            <g transform={`translate(${LEFT[i]} ${GROUND - 4 - tall})`}>
              <rect className={sheet} x={-4} y={-4} width={size + 8} height={tall + 8} rx={6} />
              <DrawnSize width={width} size={size} />
            </g>
            <text className={caption} x={LEFT[i]! + size / 2} y={GROUND + 18}>{width} × {height}</text>
          </g>
        );
      })}
      <Word x={7} green text={t('v2.custom.confirm.live')} />
      <Word x={147} green={false} text={t('v2.custom.confirm.end')} />
      <Defs p={id} />
      <use href={`#${id}bird`} width={46} height={46} transform={`translate(${WIDTH - 22} -9) scale(-1 1)`} />
    </svg>
  );
}

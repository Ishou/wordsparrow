import { useId } from 'react';
import { css, cx } from 'styled-system/css';
import { Defs } from '@/ui/home/HomeGreetingArt';

const LIMBS = [
  'M0.1 311.5C4.1 309 15.1 302.5 24.4 296.6C33.7 290.7 46.3 283.3 55.8 276C65.2 268.6 73 260.3 81.2 252.2C89.4 244.1 97.2 235.6 105.2 227.4C113.2 219.1 121 210.6 129 202.7C137 194.9 144.9 186.9 153.2 180.3C161.5 173.6 169.8 168 178.6 162.8C187.5 157.6 195.6 153.1 206.1 149.2C216.6 145.3 230.8 142.1 241.4 139.5C252.1 136.9 265.5 134.5 270.3 133.5L269.7 130.5C264.9 131.2 251.4 132.7 240.4 134.7C229.5 136.8 214.9 139.4 203.9 142.8C192.9 146.2 184 150.4 174.5 155.2C165 160 155.8 165.4 146.8 171.7C137.8 178.1 129 185.8 120.4 193.3C111.7 200.8 103.3 208.9 94.8 216.6C86.3 224.3 78 232.3 69.5 239.5C61.1 246.8 53.6 253.8 44.2 260C34.9 266.3 22.7 272.4 13.3 277.2C3.9 281.9 -7.8 286.6 -12.1 288.5Z',
  'M68.2 260C69.3 256 72.6 244.9 75 235.9C77.4 226.9 81.2 214.8 82.7 205.9C84.1 197 83.3 190 83.7 182.6C84.2 175.1 83.4 168.6 85.4 160.9C87.3 153.3 91.9 144.8 95.4 136.8C98.9 128.7 103.6 120.5 106.2 112.8C108.8 105.1 109.9 96.8 111.1 90.4C112.3 83.9 112.9 76.9 113.2 74.2L110.8 73.8C110.2 76.4 109.1 83.4 107.6 89.6C106.1 95.9 104.7 103.7 101.8 111.2C98.9 118.7 94 126.4 90.1 134.4C86.3 142.3 81.1 151.1 78.6 159.1C76.2 167 76.4 174.3 75.5 181.8C74.6 189.3 75.2 195.6 73.3 204.1C71.5 212.6 67.4 224.1 64.5 232.7C61.6 241.4 57.3 252.1 55.8 256Z',
  'M154 178.1C155.6 174.8 159.7 165.5 163.8 158.1C167.8 150.7 172.8 141.1 178.4 133.9C183.9 126.8 190.8 121.3 197 115.2C203.1 109.1 210.2 103.6 215.5 97.3C220.8 91 225 83.4 228.6 77.6C232.2 71.8 235.5 65 236.9 62.5L235.1 61.5C233.6 63.9 229.9 70.4 226.1 75.9C222.4 81.5 218 88.8 212.5 94.7C207.1 100.6 200 105.7 193.5 111.6C187.1 117.5 179.6 122.9 173.6 130.1C167.6 137.2 162.1 147.1 157.5 154.4C152.9 161.7 147.9 170.6 146 173.9Z',
  'M99.5 226C103.2 226.3 113.4 227.7 121.9 228.1C130.3 228.6 141.5 229.9 150.3 228.7C159.1 227.6 166.9 223.7 174.5 221.2C182.2 218.7 189.2 214.9 196.2 213.8C203.3 212.7 210.8 214 216.7 214.5C222.6 215.1 229.3 216.6 231.8 217L232.2 215C229.7 214.5 223.1 212.5 217 211.7C211 210.9 203.1 209.3 195.8 210.2C188.4 211 180.9 214.6 173.2 216.8C165.5 219 158.2 222.5 149.7 223.3C141.2 224.1 130.6 222.5 122.4 221.6C114.2 220.7 104.2 218.6 100.5 218Z',
  'M87.9 147.7C85.5 145.9 78.5 141.1 73.4 137C68.3 132.8 61.6 127.7 57.4 122.8C53.3 118 50.8 112.3 48.4 107.7C46 103.2 43.8 97.6 42.9 95.6L41.1 96.4C41.9 98.5 43.6 104.2 45.9 109C48.1 113.8 50.5 119.9 54.6 125.2C58.6 130.4 65.4 136 70.3 140.5C75.3 145 81.8 150.4 84.1 152.3Z',
];
// Where each one stands on the wood, then its size; a leaf also has its angle.
const FLOWERS = [[104, 196, 78], [82, 150, 65], [158, 168, 70], [112, 82, 58], [206, 102, 62], [214, 142, 55], [40, 98, 50], [196, 212, 52]] as const;
const BUDS = [[237, 54, 26], [273, 126, 28], [235, 212, 22], [114, 56, 24]] as const;
const LEAVES = [[79.4, 193.3, 1, -135], [92.8, 135.6, 0.87, -15], [190.1, 117.8, 0.93, -89], [224.4, 81.6, 0.8, -10], [143.6, 226.3, 0.87, 47], [179.7, 216.7, 0.8, -69], [56, 124, 0.73, -177], [249.9, 135.5, 0.73, -58]] as const;
const PETALS = [[250, 268, 20], [176, 292, -30]] as const;

const whole = css({ position: 'absolute', left: 0, bottom: 0, maxWidth: '300px', aspectRatio: '300 / 330' });
// Nothing under a page still empty or waiting for its content: the room there would not last.
const foot = css({ position: 'relative', flex: '1 1 20px', marginTop: '-20px', containerType: 'size', visibility: 'hidden', pointerEvents: 'none', '@media (min-width: 1100px)': { display: 'none' }, '*:is(:empty, :has([aria-busy="true"]:not(button, a))) + &': { display: 'none' } });
const atFoot = css({ display: 'none', '@container (min-height: 170px)': { display: 'block', visibility: 'visible', width: 'min(230px, 60cqw, (100cqh - 12px) * 0.9)' } });
const besideColumn = css({ width: 'calc(50% - 340px)', '@media (max-width: 1099px)': { display: 'none' } });
const besideWideColumn = css({ width: 'calc(50% - 540px)', '@media (max-width: 1399px)': { display: 'none' } });
const wood = css({ fill: '#5A3C2C' });
const leaf = css({ fill: 'ws.leaf' });

/** The tree outside the window, in the margin of a page on a computer. */
export function BoughBeside({ prefixId, wideContent }: { readonly prefixId: string; readonly wideContent: boolean }) {
  return <Bough prefixId={prefixId} className={wideContent ? besideWideColumn : besideColumn} />;
}

/** The same tree under a page that ends early, where there is no margin; takes what is left of the height. */
export function BoughAtFoot() {
  const prefixId = `${useId().replace(/:/g, '')}-`;
  return <div className={foot} aria-hidden="true"><Bough prefixId={prefixId} className={atFoot} /></div>;
}

function Bough({ prefixId, className }: { readonly prefixId: string; readonly className: string }) {
  return (
    <svg className={cx(whole, className)} viewBox="0 0 300 330">
      <Defs p={prefixId} />
      <g className={leaf}>{LEAVES.map(([x, y, size, angle]) => <path key={x} transform={`translate(${x} ${y}) rotate(${angle}) scale(${size})`} d="M0 0C6 -9 18 -11 28 -3C20 6 8 7 0 0Z" />)}</g>
      <g className={wood}>{LIMBS.map((d) => <path key={d} d={d} />)}</g>
      {BUDS.map(([x, y, size]) => <use key={x} href={`#${prefixId}bud`} x={x - size / 2} y={y - size / 2} width={size} height={size} />)}
      {FLOWERS.map(([x, y, size], i) => <use key={x} href={`#${prefixId}bl`} x={x - size / 2} y={y - size / 2} width={size} height={size} transform={`rotate(${(i * 41) % 72} ${x} ${y})`} />)}
      {PETALS.map(([x, y, angle]) => <use key={x} href={`#${prefixId}blp`} x={x - 15} y={y - 15} width="30" height="30" transform={`rotate(${angle} ${x} ${y})`} />)}
    </svg>
  );
}

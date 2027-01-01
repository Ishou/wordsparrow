import { css, cx } from 'styled-system/css';
import { PaperCloud, PaperStars, type Star, type Strip } from '@/ui/paper-look/PaperHeavens';
import { nightOnly } from './SkyBody';

const COMPUTER = '@media (min-width: 64rem)';
// Measured from the top right corner on a phone, and from the middle of the page on anything wider, like the sun and the moon.
// The last two stars stand where a narrow phone has its title.
const phone = css({ '@media (max-width: 374px)': { '& > :first-child > :nth-child(n + 4)': { display: 'none' } }, position: 'absolute', right: 0, top: 0, width: '390px', height: '120px', overflow: 'visible', '@media (min-width: 480px)': { right: 'auto', left: 'calc(50% - 188px)' }, [COMPUTER]: { display: 'none' } });
const wide = css({ display: 'none', [COMPUTER]: { display: 'block', position: 'absolute', left: '50%', top: 0, width: '1px', height: '1px', overflow: 'visible' } });
const hours = {
  matin: css({ display: 'none', _matin: { display: 'block' } }),
  apresMidi: css({ _matin: { display: 'none' }, _soir: { display: 'none' }, _dark: { display: 'none' } }),
  soir: css({ display: 'none', _soir: { display: 'block' } }),
};
type Clouds = Readonly<Record<keyof typeof hours, ReadonlyArray<ReadonlyArray<Strip>>>>;

// Clear of the title, the sun and the branch; above the name of the site, which narrow phones bring under them.
const PHONE: { readonly stars: ReadonlyArray<Star>; readonly clouds: Clouds } = {
  stars: [[190, -52, 5, 14], [212, -41, 3, 40], [240, -20, 3.6, 8], [310, 70, 4, 24], [290, 94, 2.8, 50]],
  clouds: {
    matin: [[[166, -54, 66, 9], [180, -48, 72, 9]], [[322, 10, 70, 8], [344, 16, 90, 8]]],
    apresMidi: [[[180, -62, 46, 9], [168, -56, 78, 10], [186, -49, 50, 8]], [[336, 8, 90, 9], [318, 14, 84, 10]]],
    soir: [[[166, -51, 84, 7], [184, -45, 52, 6]], [[306, 14, 120, 7], [330, 20, 130, 7]]],
  },
};
const WIDE: typeof PHONE = {
  stars: [[232, 46, 8, 14], [262, 74, 5, 40], [206, 92, 6, 8], [-210, -18, 6, 24], [-178, 2, 4.4, 50], [-700, 60, 7, 18], [-664, 92, 4.6, 36]],
  clouds: {
    matin: [[[120, 24, 190, 18], [170, 38, 210, 18]], [[-130, -8, 120, 14], [-100, 3, 130, 14]], [[-860, 60, 200, 18], [-800, 74, 190, 18]]],
    apresMidi: [[[176, 18, 110, 22], [140, 34, 210, 24], [186, 52, 140, 20]], [[-210, 6, 80, 14], [-236, 16, 130, 15]], [[-880, 70, 190, 22], [-820, 86, 200, 22]]],
    soir: [[[60, 30, 300, 14], [130, 42, 200, 13]], [[-170, 0, 200, 13]], [[-900, 50, 280, 14], [-830, 62, 220, 13]]],
  },
};

function Sky({ className, stars, clouds }: typeof PHONE & { readonly className: string }) {
  return (
    <svg className={className} aria-hidden="true">
      <g className={nightOnly}><PaperStars stars={stars} /></g>
      {(Object.keys(hours) as ReadonlyArray<keyof typeof hours>).map((hour) => <g key={hour} className={cx(hours[hour])} data-clouds={hour}>{clouds[hour].map((strips) => <PaperCloud key={strips.join()} strips={strips} />)}</g>)}
    </svg>
  );
}

/** What the sky holds besides the sun or the moon: stars by night, clouds by day. It never moves. */
export function Heavens() {
  return <><Sky className={phone} {...PHONE} /><Sky className={wide} {...WIDE} /></>;
}

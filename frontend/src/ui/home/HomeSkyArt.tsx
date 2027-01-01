import { css } from 'styled-system/css';
import { LivingGarden } from '@/ui/paper-look/LivingGarden';
import { PaperBranch } from '@/ui/paper-look/PaperBranch';
import { PaperPetal } from '@/ui/paper-look/PaperFlowers';
import { Heavens } from './Heavens';
import { HomeBird } from './HomeBird';
import type { DayStatus } from './homeModel';
import { SkyBody } from './SkyBody';

const PHONE = '@media (min-width: 375px)';
/** From here on, the garden of the computer at its own size, cut on both sides. */
const WIDE = '@media (min-width: 480px)';
const COMPUTER = '@media (min-width: 64rem)';

// The bird flies in from beyond the edge, which must not let the page scroll sideways. `--u`: one unit of the phone's garden.
const layer = css({ position: 'absolute', inset: 0, overflowX: 'clip', pointerEvents: 'none', '--u': 'max(1px, 100cqw / 390)' });
const phoneGarden = css({ position: 'absolute', right: 0, bottom: 0, width: 'calc(390 * var(--u))', height: 'calc(196 * var(--u))', [WIDE]: { display: 'none' } });
const wideGarden = css({ display: 'none', [WIDE]: { display: 'block', position: 'absolute', left: 'calc(50% - 690px)', bottom: 0, width: '1280px', height: '186px' }, [COMPUTER]: { left: 'calc(50% - 640px)' } });

// Low hours are set on the hills, which follow the foot of the sky; high ones hang from its top, clear of the longest title.
const body = css({
  position: 'absolute', left: 'calc(var(--x) - 2.5 * var(--r))', top: 'calc(var(--y) - 2.5 * var(--r))', width: 'calc(5 * var(--r))', height: 'calc(5 * var(--r))',
  '--x': 'calc(100% - 113px)', '--y': '-22px', '--r': '13px',
  [PHONE]: {
    '&[data-high]': { '--x': 'calc(100% - 132px)', '--y': '32px', '--r': '16px' },
    _matin: { '--x': 'calc(100% - 119 * var(--u))', '--y': 'calc(100% - 178 * var(--u))', '--r': 'calc(20 * var(--u))' },
    _soir: { '--x': 'calc(100% - 92 * var(--u))', '--y': 'calc(100% - 180 * var(--u))', '--r': 'calc(30 * var(--u))' },
  },
  [WIDE]: {
    '&, &[data-high]': { '--x': 'calc(50% + 70px)', '--y': '36px', '--r': '20px' },
    _matin: { '--x': 'calc(50% + 60px)', '--y': 'calc(100% - 160px)', '--r': '30px' },
    _soir: { '--x': 'calc(50% + 140px)', '--y': 'calc(100% - 164px)', '--r': '38px' },
  },
  [COMPUTER]: {
    '&, &[data-high]': { '--x': '50%', '--y': '72px', '--r': '32px' },
    _matin: { '--x': 'calc(50% - 160px)', '--y': 'calc(100% - 136px)', '--r': '46px' },
    _soir: { '--x': 'calc(50% + 330px)', '--y': 'calc(100% - 150px)', '--r': '58px' },
    _dark: { '--y': '92px', '--r': '40px' },
  },
  'html[data-arrival] &': { animation: 'wsBodyIn token(durations.eclosion) token(easings.arrive) calc(0ms - var(--arrived-for, 0ms)) backwards' }, _motionReduce: { animation: 'none!' },
});

// Hangs from the top right corner, whatever the words do to the height of the sky. Its parts are placed in shares of it.
const tree = css({
  position: 'absolute', right: '-17px', top: '-84px', width: '320px', height: '246px', [PHONE]: { right: 0, top: '-74px', width: '390px', height: '300px' }, [WIDE]: { top: '-96px', width: '468px', height: '360px' }, [COMPUTER]: { top: '-66px', width: '1280px', height: '330px' },
  '& > *': { position: 'absolute', overflow: 'visible' }, '& > [data-branch]': { inset: 0, width: '100%', height: '100%' },
  '& [data-bloom]': { transformBox: 'fill-box', transformOrigin: 'center' },
  'html[data-arrival] &': { '& [data-bloom]': { animation: 'wsFlowerIn token(durations.eclosion) token(easings.rebond) calc(60ms * var(--i) - var(--arrived-for, 0ms)) backwards' } },
  '[data-blooms] &': { '& [data-bloom]:last-of-type': { animation: 'wsFlowerIn token(durations.eclosion) token(easings.rebond) 160ms backwards' } },
  _motionReduce: { '& [data-bloom]': { animation: 'none!' } },
});
const onPhone = css({ lg: { display: 'none' } });
const onComputer = css({ display: 'none', lg: { display: 'block' } });
const petal = css({ left: '69.2%', top: '78.3%', width: '7.2%', aspectRatio: '1', lg: { left: '82.5%', top: '84.5%', width: '3.2%' }, opacity: 0, '[data-blooms] &': { animation: 'wsPetalFalls token(durations.fete) token(easings.part) 420ms' }, _motionReduce: { animation: 'none!' } });
const bird = css({
  left: '74.2%', top: '62.4%', width: '20.3%', aspectRatio: '60 / 48', lg: { left: '85.9%', top: '62.4%', width: '8.8%', '--from-today': '-80px', '--k': '-3.2' }, pointerEvents: 'auto', '--from-today': '-45px', '--k': '-1.4',
  'html[data-arrival] &': { animation: 'wsBirdIn token(durations.eclosion) token(easings.arrive) calc(180ms - var(--arrived-for, 0ms)) backwards' },
  '[data-blooms] &': { animation: 'wsBirdMoves token(durations.eclosion) token(easings.arrive) backwards' },
  _motionReduce: { animation: 'none!' },
});

/** The garden, the hour and the branch (ADR-0138), decoration only: the week strip says the same in words. */
export function HomeSkyArt({ week, highSky }: { readonly week: ReadonlyArray<DayStatus>; /** The title leaves room for the sun beside it. */ readonly highSky: boolean }) {
  // Nothing to look at on the branch yet: it sings.
  const sings = !week.some((status) => status !== 'none');
  return (
    <div className={layer} aria-hidden="true">
      <Heavens />
      <SkyBody className={body} high={highSky} />
      <LivingGarden view="phone" className={phoneGarden} />
      <LivingGarden view="wide" className={wideGarden} />
      <div className={tree}>
        <svg data-branch="" className={onPhone} viewBox="0 0 390 300"><PaperBranch scene="phone" week={week} /></svg>
        <svg data-branch="" className={onComputer} viewBox="0 0 1280 330"><PaperBranch scene="computer" week={week} /></svg>
        {week[6] === 'solved' ? <svg className={petal} viewBox="-14 -14 28 28"><PaperPetal x={0} y={5} r={10} /></svg> : null}
        <HomeBird className={bird} mirrored pose={sings ? 'singing' : 'perched'} />
      </div>
    </div>
  );
}

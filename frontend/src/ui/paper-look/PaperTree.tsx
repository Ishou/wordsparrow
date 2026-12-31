import { awayFromLight, castAt, SHADOWS } from '@/design-system';
import { PaperBlossom, PaperBud } from './PaperFlowers';
import { useDrawingId } from './PaperSheet';

const TWIG = 'M3.8-50.6Q4.9-55.1 5.8-58.4Q6.6-61.8 8.2-65.5Q9.7-69.2 12.2-72.7Q14.8-76.2 17.8-79.8Q20.8-83.4 23.1-87Q25.3-90.7 26.5-94.7Q27.7-98.8 28.2-103.2Q28.8-107.5 28.8-111.7Q28.9-115.9 28.3-120.1Q27.6-124.2 26.5-128.3Q25.4-132.3 24.5-135.1L24.3-138.1Q26.4-132.6 27.8-128.6Q29.2-124.6 30.2-120.4Q31.1-116.1 31.3-111.8Q31.4-107.4 31.1-102.8Q30.8-98.2 29.7-93.8Q28.7-89.3 26.4-85.2Q24.2-81.1 21.3-77.3Q18.5-73.5 16.4-70.2Q14.3-66.8 13.5-63.6Q12.8-60.3 12.6-57.1Q12.4-53.9 12.3-51.7z';
const TRUNKS = {
  whole: 'M-8 5.5Q-7.8 4.4-7.6 3.3Q-7.4 2.2-6.7-0.2Q-6-2.6-4.5-6.9Q-3-11.2-1-16.8Q0.9-22.3 2.2-28.4Q3.5-34.5 4.1-41.4Q4.6-48.3 4.5-55.8Q4.5-63.3 3.4-70.2Q2.4-77 0.1-83.2Q-2.2-89.4-5.5-95.2Q-8.9-100.9-12.4-105.4Q-16-109.8-19.7-112.4Q-23.4-115-27.6-116.5Q-31.7-117.9-36-118.8Q-40.3-119.7-44.6-120.2Q-48.8-120.7-53.1-120.5Q-57.5-120.4-61.6-120Q-65.7-119.5-69.9-118.7Q-74.1-117.8-78.2-116.6Q-82.2-115.4-85-114.5L-88.1-114.4Q-82.7-116.7-78.7-118.3Q-74.8-119.9-70.5-121.2Q-66.3-122.5-62-123.2Q-57.8-124-53.3-124.4Q-48.8-124.8-44.2-124.5Q-39.7-124.3-35.1-123.6Q-30.5-122.8-25.7-121.4Q-21-120-16.5-117.1Q-12-114.2-7.8-109.4Q-3.6-104.7 0.2-98.6Q4-92.5 6.8-85.7Q9.6-79 10.9-71.5Q12.3-64 12.6-56.1Q12.9-48.2 12.7-40.8Q12.5-33.5 11.6-26.8Q10.7-20.1 9.4-14.1Q8-8.1 7-3.7Q6 0.6 5.8 2.5Q5.6 4.5 5.7 4.8Q5.8 5.2 5.9 5.3z',
  // Drawn in where it leaves the ground, for a slot narrower than itself.
  slim: 'M-6.7 3.7Q-6.5 0.8-6.3-1.5Q-6.1-3.9-5.5-7.1Q-4.9-10.3-3.4-13.9Q-2-17.5-0.4-21.3Q1.3-25.2 2.4-29.9Q3.5-34.5 4-41.1Q4.5-47.7 4.5-55.3Q4.4-63 3.4-70Q2.4-77 0.1-83.2Q-2.2-89.4-5.5-95.2Q-8.9-100.9-12.4-105.4Q-16-109.8-19.7-112.4Q-23.4-115-27.6-116.5Q-31.7-117.9-36-118.8Q-40.3-119.7-44.6-120.2Q-48.8-120.7-53.1-120.5Q-57.5-120.4-61.6-120Q-65.7-119.5-69.9-118.7Q-74.1-117.8-78.2-116.6Q-82.2-115.4-85-114.5L-88.1-114.4Q-82.7-116.7-78.7-118.3Q-74.8-119.9-70.5-121.2Q-66.3-122.5-62-123.2Q-57.8-124-53.3-124.4Q-48.8-124.8-44.2-124.5Q-39.7-124.3-35.1-123.6Q-30.5-122.8-25.7-121.4Q-21-120-16.5-117.1Q-12-114.2-7.8-109.4Q-3.6-104.7 0.2-98.6Q4-92.5 6.8-85.7Q9.6-79 10.9-71.3Q12.3-63.7 12.7-55.7Q13-47.6 12.7-40.5Q12.5-33.5 11.4-28Q10.3-22.5 8.7-18.2Q7.1-13.9 6-10.8Q4.9-7.7 4.6-5.2Q4.4-2.8 4.4-0.9Q4.5 1 4.6 2.4z',
};
// Close enough to read as one shadow, even along the thin end of the twig.
const STEPS = Array.from({ length: 14 }, (_, i) => ((i + 1) / 14) * 1.3);

export interface PaperTreeProps {
  /** Of the flowers, whose shapes the drawing holds already. */
  readonly prefix: string;
  readonly slim: boolean;
  readonly inBud: boolean;
}

/** The cherry tree of a finished grid, up from a slot at 0 0; a bird stands on it at `TREE_PERCH`. */
export function PaperTree({ prefix, slim, inBud }: PaperTreeProps) {
  const id = useDrawingId();
  const slot = slim ? 0.68 : 1;
  const wood = [TRUNKS[slim ? 'slim' : 'whole'], TWIG].map((d, i) => <use key={d} href={`#${id}${i}`} />);
  return (
    <>
      <defs><path id={`${id}0`} d={TRUNKS[slim ? 'slim' : 'whole']} /><path id={`${id}1`} d={TWIG} /></defs>
      <path d="M-14-1Q-13-6 0-6T14-1Q13 5 0 5T-14-1z" fill="#062A20" transform={`scale(${slot})`} />
      <g style={SHADOWS}>{STEPS.map((step) => <g key={step} style={castAt(+step.toFixed(2))}>{wood}</g>)}</g>
      <g style={{ fill: 'var(--colors-ws-scene-bark-edge)' }}>{wood}</g>
      <g style={{ fill: 'var(--colors-ws-scene-bark)', ...awayFromLight(0.8, 0.8) }}>{wood}</g>
      {inBud ? (
        <>
          <PaperBud prefix={prefix} x={-68} y={-122} r={8} angle={-24} />
          <PaperBud prefix={prefix} x={29} y={-104} r={8} angle={48} />
          <PaperBud prefix={prefix} x={9} y={-62} r={6} angle={62} />
        </>
      ) : (
        <>
          <PaperBlossom prefix={prefix} x={-72} y={-120} r={11} angle={14} tone="petal" />
          <PaperBlossom prefix={prefix} x={30} y={-112} r={8.5} angle={10} />
        </>
      )}
      <PaperBud prefix={prefix} x={-89} y={-113.5} r={inBud ? 7 : 4.2} angle={-104} />
      <PaperBud prefix={prefix} x={23.5} y={-139} r={inBud ? 7 : 4.2} angle={-14} />
      {/* The front lip of the slot goes over the foot. */}
      <g transform={`scale(${slot})`}>
        <path d="M-14-1Q-13 5 0 5T14-1L14.5 5.2H-14.5z" style={{ fill: 'var(--colors-ws-pop-slot)' }} />
        <path d="M-14-1Q-13 5 0 5T14-1" fill="none" strokeWidth="1.1" style={{ stroke: 'var(--colors-ws-clue-sheet-edge)' }} />
      </g>
    </>
  );
}

/** Where the feet of a bird go. */
export const TREE_PERCH = { x: -36, y: -122 };

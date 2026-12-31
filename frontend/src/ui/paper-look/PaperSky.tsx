import { PaperSheet } from './PaperSheet';

const HALO = 'M-19.8-43.6L32.3-35.4Q45.8-33.3 43.6-19.8L35.4 32.3Q33.3 45.8 19.8 43.6L-32.3 35.4Q-45.8 33.3-43.6 19.8L-35.4-32.3Q-33.3-45.8-19.8-43.6z';
const SUN = 'M-18.8-24.5L14.3-27.4Q23.6-28.2 24.5-18.8L27.4 14.3Q28.2 23.6 18.8 24.5L-14.3 27.4Q-23.6 28.2-24.5 18.8L-27.4-14.3Q-28.2-23.6-18.8-24.5z';
const MOON = 'M7.7-25.4L-0.2-29.5Q-10.8-35.2-16.4-24.6L-29.5 0.2Q-35.2 10.8-24.6 16.4L0.2 29.5Q10.8 35.2 16.4 24.6L20.5 16.7Q13.1 19.6 3.2 14.4Q-15.1 4.6-5.4-13.7Q-0.1-23.6 7.7-25.4z';
const STARS = 'M-32.6-68.6L-28.3-67.5Q-27.4-67.3-27.6-66.4L-28.7-62.1Q-28.9-61.2-29.8-61.4L-34.1-62.5Q-35-62.7-34.8-63.6L-33.7-67.9Q-33.5-68.8-32.6-68.6zM73.9-68.9L78.5-67.7Q79.5-67.5 79.3-66.5L78.1-61.9Q77.9-60.9 76.9-61.1L72.3-62.3Q71.3-62.5 71.5-63.5L72.7-68.1Q72.9-69.1 73.9-68.9zM58.7-29L62.2-28.1Q63-27.9 62.8-27.1L61.9-23.6Q61.7-22.8 60.9-23L57.4-23.9Q56.6-24.1 56.8-24.9L57.7-28.4Q57.9-29.2 58.7-29z';
const byNight = { opacity: 'var(--paper-night)' };

/** The square that tells the hour, around its own centre, 26 from middle to side: the sun of the day, or the crescent and its stars. */
export function PaperSkyShapes({ dozing = false }: { /** Awake for a moment, the moon is whole and closes its eyes: a crescent has no room for a face. */ readonly dozing?: boolean }) {
  return (
    <>
      <path d={HALO} style={{ fill: 'var(--colors-ws-scene-halo)' }} />
      <g data-wink="body">
        <g style={{ opacity: 'calc(1 - var(--paper-night))' }}><PaperSheet d={SUN} fill="var(--colors-ws-scene-sun)" edge="var(--colors-ws-scene-sun-edge)" height={0.3} /></g>
        <g style={byNight}><PaperSheet d={MOON} fill="var(--colors-ws-scene-sun)" edge="var(--colors-ws-scene-sun-edge)" height={0.3} /></g>
        {dozing ? (
          <g data-wink="dozes" opacity="0">
            <path d={SUN} style={{ fill: 'var(--colors-ws-scene-sun)' }} />
            <path d="M-17-2q5 5.5 10 0M7-2q5 5.5 10 0M-4 9q4 3.5 8 0" fill="none" stroke="#14402F" strokeWidth="2.4" strokeLinecap="round" />
          </g>
        ) : null}
      </g>
      <path d={STARS} style={{ fill: 'var(--colors-ws-scene-sun)', ...byNight }} />
    </>
  );
}

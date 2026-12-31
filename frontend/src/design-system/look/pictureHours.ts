import { PAPER_LIGHT } from './paperLight.ts';
import { AMBIENCES, colourOf, ROLES } from './paperRoles.ts';

const SHOWN = {
  'sky-top': 'skyTop', 'scene-halo': 'sceneHalo', 'scene-sun': 'sceneSun', 'scene-sun-edge': 'sceneSunEdge', 'scene-hill-mid': 'sceneHillMid', 'scene-bank': 'sceneBank',
  'scene-bark': 'sceneBark', 'scene-roof': 'sceneRoof', 'scene-wall': 'sceneWall',
} as const satisfies Record<string, keyof typeof ROLES>;

/** A picture of one hour keeps the light and the colours of that hour, whatever the ambience of the page. */
export const pictureHoursCss = Object.fromEntries(AMBIENCES.map((hour) => [
  `[data-picture-hour=${hour}]`,
  { ...PAPER_LIGHT[hour], ...Object.fromEntries(Object.entries(SHOWN).map(([name, role]) => [`--colors-ws-${name}`, colourOf(ROLES[role], hour)])) },
]));

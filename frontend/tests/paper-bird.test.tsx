import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { SparrowShapes, type SparrowPose } from '@/design-system';
import { Bird } from '@/ui/page/Bird';
import { expectSoundDrawing } from './paper-drawing';

const POSES: SparrowPose[] = ['perched', 'searching', 'singing', 'carrying', 'puffed', 'sleeping', 'peeking', 'glancing'];

it.each(POSES)('draws the bird %s the same way twice on a page', async (pose) => {
  await expectSoundDrawing(<SparrowShapes perched tail="#143F30" pose={pose} />);
  await expectSoundDrawing(<SparrowShapes perched tail="#143F30" pose={pose} mirrored />);
});

it('keeps feet and feathers out of the logo, where they are too fine', () => {
  const logo = renderToStaticMarkup(<svg><SparrowShapes tail="#143F30" /></svg>);
  expect(logo).not.toMatch(/<pattern|#E8931A" stroke-width="6.5"/);
  expect(logo).toContain('#143F30');
});

it('keeps the light on its side when the bird looks the other way', () => {
  const shapes = (mirrored: boolean) => renderToStaticMarkup(<svg><SparrowShapes tail="#143F30" mirrored={mirrored} /></svg>);
  expect(shapes(true)).toContain('--paper-mirror:-1');
  expect(shapes(false)).not.toContain('--paper-mirror:');
});

it('stands in the room it always had, out of the reach of a screen reader', () => {
  expect(renderToStaticMarkup(<Bird width={60} />)).toMatch(/^<svg width="60" height="48" viewBox="-30 -24 60 48"[^>]*aria-hidden="true"/);
});

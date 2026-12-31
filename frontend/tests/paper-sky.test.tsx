import { expect, it } from 'vitest';
import { PAPER_LIGHT } from '@/design-system';
import { PaperSkyBody } from '@/ui/paper-look/PaperSky';
import { expectSoundDrawing } from './paper-drawing';

it('draws the sky the same way twice on a page, with the marks that a touch looks for', async () => {
  const html = await expectSoundDrawing(<PaperSkyBody />);
  expect(html).toContain('data-sky-body=""');
  expect(html).toContain('data-wink="swells"');
});

it('shows the moon at night only', () => {
  expect(Object.entries(PAPER_LIGHT).filter(([, light]) => light['--paper-night'] === '1').map(([hour]) => hour)).toEqual(['nuit']);
});

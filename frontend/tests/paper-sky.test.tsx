import { expect, it } from 'vitest';
import { PAPER_LIGHT } from '@/design-system';
import { SkyBody } from '@/ui/home/SkyBody';
import { expectSoundDrawing } from './paper-drawing';

it('draws the sky the same way twice on a page, with the marks that a touch looks for', async () => {
  const html = await expectSoundDrawing(<SkyBody className="" />);
  expect(html).toContain('data-sky-body=""');
  expect(html).toContain('data-wink="body"');
});

it('shows the moon at night only', () => {
  expect(Object.entries(PAPER_LIGHT).filter(([, light]) => light['--paper-night'] === '1').map(([hour]) => hour)).toEqual(['nuit']);
});

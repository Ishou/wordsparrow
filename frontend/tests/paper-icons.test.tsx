import { expect, it } from 'vitest';
import { PaperModeIcon } from '@/ui/paper-look/PaperModeIcon';
import { expectSoundDrawing } from './paper-drawing';

it.each(['together', 'join', 'infinite', 'compose'] as const)('draws « %s » the same way twice on a page, out of the reach of a screen reader', async (mode) => {
  expect(await expectSoundDrawing(<PaperModeIcon mode={mode} />)).toContain('aria-hidden="true"');
});

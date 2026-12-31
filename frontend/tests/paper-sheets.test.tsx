import { expect, it } from 'vitest';
import { PAPER_LIGHT } from '@/design-system';
import { PaperPattern } from '@/ui/paper-look/PaperPattern';
import { PaperSheet, useDrawingId } from '@/ui/paper-look/PaperSheet';
import { expectSoundDrawing } from './paper-drawing';

it('casts the shadow of a sheet away from its light edge at every hour', () => {
  for (const light of Object.values(PAPER_LIGHT)) {
    expect(Math.sign(parseFloat(light['--paper-cast-x']))).toBe(Number(light['--paper-side']));
    expect(parseFloat(light['--paper-cast-y'])).toBeGreaterThan(0);
  }
});

it('draws a sheet the same way twice on a page', async () => {
  await expectSoundDrawing(<PaperSheet d="M0 0H10V10z" fill="#FFF" />);
});

it('casts nothing from a sheet that lies flat', async () => {
  expect(await expectSoundDrawing(<PaperSheet d="M0 0H10V10z" fill="#FFF" height={0} />)).not.toContain('--paper-cast');
});

it.each(['waves', 'hemp', 'feathers', 'rings'] as const)('scales the %s to the size asked for', async (name) => {
  const html = await expectSoundDrawing(<PaperPatternOnce name={name} />);
  const [, width, scale] = /width="(\d+)".*?scale\(([\d.]+)\)/.exec(html)!;
  expect(Number(width) * Number(scale)).toBeCloseTo(30, 1);
});

function PaperPatternOnce({ name }: { readonly name: 'waves' | 'hemp' | 'feathers' | 'rings' }) {
  return <PaperPattern id={`${name}${useDrawingId()}`} name={name} size={30} />;
}

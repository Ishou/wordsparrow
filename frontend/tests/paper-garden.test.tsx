import { describe, expect, it } from 'vitest';
import { Garden } from '@/ui/paper-look/Garden';
import { GARDENS } from '@/ui/paper-look/gardenShapes';
import { expectSoundDrawing } from './paper-drawing';

describe.each(['phone', 'wide'] as const)('the garden, %s', (view) => {
  it('is drawn the same way twice on a page, by colours that follow the hour', async () => {
    const html = await expectSoundDrawing(<Garden view={view} />);
    expect(html).toContain('var(--colors-ws-scene-hill)');
    expect(html).toContain('aria-hidden="true"');
  });

  it('carries its path over the water on the bridge', () => {
    const order = GARDENS[view].pieces.map(([paint]) => paint);
    expect(order.indexOf('water')).toBeLessThan(order.indexOf('sand'));
    expect(order.indexOf('sand')).toBeLessThan(order.indexOf('bridge'));
  });
});

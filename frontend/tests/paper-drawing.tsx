import type { ReactNode } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { act } from 'react';
import { renderToString } from 'react-dom/server';
import { expect, vi } from 'vitest';
import { PAPER_LIGHT } from '@/design-system';

/** What every drawing of the paper look keeps: checked on two copies in one page, as prerendered. */
export async function expectSoundDrawing(drawing: ReactNode): Promise<string> {
  const page = <><svg>{drawing}</svg><svg>{drawing}</svg></>;
  const html = renderToString(page);
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id);
  expect(new Set(ids).size, 'ids of two copies').toBe(ids.length);
  for (const [, id] of html.matchAll(/(?:href="|url\()#([^")]+)/g)) expect(ids).toContain(id);
  for (const light of Object.values(PAPER_LIGHT)) {
    // `--paper-mirror` comes from a mirrored group, never from the hour.
    for (const [, name] of html.matchAll(/var\((--paper-(?!mirror)[\w-]+)/g)) expect(light).toHaveProperty(name!);
  }
  expect(html).not.toMatch(/filter|blend/);

  const host = document.createElement('div');
  host.innerHTML = html;
  const errors = vi.fn();
  const root = await act(async () => hydrateRoot(host, page, { onRecoverableError: errors }));
  expect(errors).not.toHaveBeenCalled();
  act(() => root.unmount());
  return html;
}

// Where a pixel is a dot, Chrome gives a scroller no layer by itself: its words were painted again at each step.
import { expect, test } from '@playwright/test';

import { settled } from './lib/play';

test.use({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });

for (const path of ['/', '/aide']) {
  test(`the words of ${path} move without being painted again`, async ({ page }) => {
    await page.goto(path);
    await settled(page);
    const chrome = await page.context().newCDPSession(page);
    let layers: ReadonlyArray<{ readonly layerId: string; readonly backendNodeId?: number }> = [];
    chrome.on('LayerTree.layerTreeDidChange', (tree) => { layers = tree.layers ?? layers; });
    await chrome.send('DOM.getDocument');
    await chrome.send('LayerTree.enable');
    await page.getByRole('main').evaluate((main) => main.scrollTo(0, 40));
    const { node } = await chrome.send('DOM.describeNode', { objectId: (await chrome.send('Runtime.evaluate', { expression: 'document.querySelector("main")' })).result.objectId });
    await expect.poll(async () => {
      const ofMain = layers.filter(({ backendNodeId }) => backendNodeId === node.backendNodeId);
      return (await Promise.all(ofMain.map(({ layerId }) => chrome.send('LayerTree.compositingReasons', { layerId }).then((why) => why.compositingReasonIds, () => [])))).flat();
    }).toContain('OverflowScrolling');
  });
}

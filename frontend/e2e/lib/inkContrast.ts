import { expect, type Page } from '@playwright/test';

interface Reading { readonly words: string; readonly ratio: number; readonly needs: number }

/** Every line of words in view, the logo and the letters of drawings aside, against the least favourable point drawn behind it: how many were read, and those that fall short. */
async function readInk(page: Page): Promise<{ read: number; faint: Reading[] }> {
  const lines = await page.evaluate(() => {
    const found: { words: string; ink: number[]; needs: number; x: number; y: number; width: number; height: number }[] = [];
    const bar = document.querySelector('main header[data-scrolled=true]');
    const under = bar?.firstElementChild!.getBoundingClientRect().bottom ?? 0;
    const walk = document.createTreeWalker(document.querySelector('main')!, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const el = walk.currentNode.parentElement!;
      const words = walk.currentNode.nodeValue!.trim();
      if (!words || el.closest('svg, :disabled, [aria-hidden=true], header a[href="/"]') || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const { color, fontSize, fontWeight } = getComputedStyle(el);
      const size = parseFloat(fontSize);
      const range = document.createRange();
      range.selectNodeContents(walk.currentNode);
      for (const { left, top, right, bottom } of range.getClientRects()) {
        // Half under the bar that stays: on its way out, not read.
        if (!bar?.contains(el) && top < under) continue;
        const [x, y] = [Math.max(0, left), Math.max(0, top)];
        const [width, height] = [Math.min(innerWidth, right) - x, Math.min(innerHeight, bottom) - y];
        const middle = document.elementFromPoint(x + width / 2, y + height / 2);
        if (width < 2 || height < 2 || !middle || !(el.contains(middle) || middle.contains(el))) continue;
        found.push({ words, ink: color.match(/[\d.]+/g)!.map(Number), needs: size >= 24 || (size >= 18.66 && Number(fontWeight) >= 700) ? 3 : 4.5, x, y, width, height });
      }
    }
    return found;
  });
  const bare = await page.addStyleTag({ content: 'main *:not(svg, svg *) { -webkit-text-fill-color: transparent !important; text-decoration-color: transparent !important; }' });
  const image = (await page.screenshot({ scale: 'css', animations: 'disabled' })).toString('base64');
  await bare.evaluate((style) => (style as HTMLElement).remove());
  const faint = await page.evaluate(async ({ image, lines }) => {
    const drawn = await createImageBitmap(await (await fetch(`data:image/png;base64,${image}`)).blob());
    const canvas = new OffscreenCanvas(drawn.width, drawn.height).getContext('2d')!;
    canvas.drawImage(drawn, 0, 0);
    const light = (rgb: ArrayLike<number>) => [0.2126, 0.7152, 0.0722].reduce((sum, part, i) => { const v = rgb[i]! / 255; return sum + part * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }, 0);
    return lines.map(({ words, ink, needs, x, y, width, height }) => {
      const { data } = canvas.getImageData(Math.floor(x), Math.floor(y), Math.ceil(width), Math.ceil(height));
      let ratio = 21;
      for (let i = 0; i < data.length; i += 4) {
        const [one, other] = [light(ink), light(data.subarray(i, i + 3))];
        ratio = Math.min(ratio, (Math.max(one, other) + 0.05) / (Math.min(one, other) + 0.05));
      }
      return { words, ratio: Number(ratio.toFixed(2)), needs };
    }).filter(({ ratio, needs }) => ratio < needs);
  }, { image, lines });
  return { read: lines.length, faint };
}

/** Every line in view reads well, and at least `lines` of them were there to be read. */
export async function expectReadable(page: Page, where: string, lines: number): Promise<void> {
  const { read, faint } = await readInk(page);
  expect(faint, where).toEqual([]);
  expect(read, `${where}, lines read`).toBeGreaterThanOrEqual(lines);
}

/** As a player who asked the device for twice the size sees it. */
export async function twiceTheText(page: Page): Promise<void> {
  await page.evaluate(() => {
    const all = [...document.querySelectorAll<HTMLElement>('main *')].map((el) => [el, parseFloat(getComputedStyle(el).fontSize), parseFloat(getComputedStyle(el).lineHeight)] as const);
    for (const [el, size, line] of all) { el.style.fontSize = `${size * 2}px`; if (line) el.style.lineHeight = `${line * 2}px`; }
  });
}

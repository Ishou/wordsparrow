import type { Page } from '@playwright/test';

/** Chosen before the first page opens, as on a later visit. */
export const choose = (page: Page, ...settings: ReadonlyArray<'strongContrast' | 'largeText' | 'thumbKeys'>): Promise<unknown> => page.addInitScript((all) => {
  for (const setting of all) localStorage.setItem(`wordsparrow.${setting}`, 'on');
}, settings);

export const atNight = (page: Page): Promise<unknown> => page.addInitScript(() => localStorage.setItem('wordsparrow.theme', 'nuit'));

/** The width of the line of an element and its contrast with the ground it is on, with that of its text. */
export const looks = (page: Page, selector: string): Promise<{ line: number; lineOnGround: number; textOnGround: number; ground: string }> => page.locator(selector).first().evaluate((el) => {
  const luminance = (colour: string) => {
    const [r, g, b] = colour.match(/[\d.]+/g)!.slice(0, 3).map((part) => Number(part) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
    return (high + 0.05) / (low + 0.05);
  };
  const { backgroundColor: own, boxShadow, borderTopWidth, borderTopColor, color, backgroundImage } = getComputedStyle(el);
  // A ticket is painted by a picture; its colour is in a property, resolved here to rgb.
  const probe = el.appendChild(document.createElement('i'));
  probe.style.color = 'var(--ticket)';
  const backgroundColor = backgroundImage === 'none' ? own : getComputedStyle(probe).color;
  probe.remove();
  const border = parseFloat(borderTopWidth) > 0;
  const colour = border ? borderTopColor : (/rgba?\([^)]+\)/.exec(boxShadow)?.[0] ?? backgroundColor);
  const line = border ? parseFloat(borderTopWidth) : parseFloat(boxShadow.replace(/rgba?\([^)]+\)/, '').split('px')[3] ?? '0');
  return { line, lineOnGround: contrast(colour, backgroundColor), textOnGround: contrast(color, backgroundColor), ground: backgroundColor };
});

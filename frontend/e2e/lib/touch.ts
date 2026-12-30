import type { Page } from '@playwright/test';

export interface TouchZone {
  readonly name: string;
  readonly drawn: readonly [width: number, height: number];
  /** What answers a finger, measured across the middle of what is drawn. */
  readonly answers: readonly [width: number, height: number];
  /** Share of a square of 44 px on its middle that answers, corners included. */
  readonly square: number;
  readonly nearest: { readonly name: string; readonly gap: number } | null;
  /** Controls whose room runs into this one. */
  readonly overlaps: ReadonlyArray<string>;
}

/** Every link, button and control of the page, or of what is open over it, with the room that really answers around it; links in a sentence are left out. */
export function touchZones(page: Page, except = ''): Promise<TouchZone[]> {
  return page.evaluate(async (exceptions) => {
    const CONTROLS = 'a[href], button, input, select, textarea, summary, label:has(input), [role=button], [role=menuitem]';
    const REACH = 60;
    const HALF = 21;
    const owner = (el: Element | null) => el?.closest('label:has(input)') ?? el?.closest(CONTROLS) ?? null;
    const nameOf = (el: Element) => (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 48) || el.tagName.toLowerCase();
    const inSentence = (el: Element) => getComputedStyle(el).display === 'inline' && [...(el.parentElement?.childNodes ?? [])].some((node) => node.nodeType === Node.TEXT_NODE && /\p{L}/u.test(node.textContent ?? ''));
    const roomOf = (el: Element) => {
      const { left, right, top, bottom } = el.getBoundingClientRect();
      const room = getComputedStyle(el, '::before');
      const [l, r, t, b] = [room.left, room.right, room.top, room.bottom].map((side) => (room.position === 'absolute' ? Math.max(0, -parseFloat(side) || 0) : 0));
      return { left: left - l, right: right + r, top: top - t, bottom: bottom + b };
    };
    const over = document.querySelector('[role=dialog][data-state=open], [role=alertdialog][data-state=open], [role=menu][data-state=open]');
    const shown = [...(over ?? document).querySelectorAll(CONTROLS)].filter((el) => {
      const { width, height } = el.getBoundingClientRect();
      return owner(el) === el && width > 1 && height > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !inSentence(el) && !(exceptions && el.matches(exceptions));
    });
    const zones: TouchZone[] = [];
    for (const el of shown) {
      el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      await new Promise(requestAnimationFrame);
      if (!el.isConnected) throw new Error(`« ${nameOf(el)} » left the page while it was measured: wait for what comes after it`);
      const box = el.getBoundingClientRect();
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      const mine = (dx: number, dy: number) => owner(document.elementFromPoint(x + dx, y + dy)) === el;
      const run = (dx: number, dy: number) => {
        let n = 0;
        while (n < Math.max(box.width, box.height) + REACH && mine(dx * (n + 1), dy * (n + 1))) n += 1;
        return n;
      };
      const steps = [-HALF, -HALF / 2, 0, HALF / 2, HALF];
      const square = steps.flatMap((dx) => steps.map((dy) => mine(dx, dy)));
      const others = shown.filter((other) => other !== el && !el.contains(other) && !other.contains(el));
      const near = others.map((other) => {
        const b = other.getBoundingClientRect();
        return { name: nameOf(other), gap: Math.round(10 * Math.hypot(Math.max(0, b.left - box.right, box.left - b.right), Math.max(0, b.top - box.bottom, box.top - b.bottom))) / 10 };
      }).sort((a, b) => a.gap - b.gap)[0];
      const room = roomOf(el);
      const overlaps = others.filter((other) => {
        const b = roomOf(other);
        return Math.min(room.right, b.right) - Math.max(room.left, b.left) > 0.6 && Math.min(room.bottom, b.bottom) - Math.max(room.top, b.top) > 0.6;
      }).map(nameOf);
      zones.push({
        name: nameOf(el), drawn: [Math.round(box.width * 10) / 10, Math.round(box.height * 10) / 10],
        answers: mine(0, 0) ? [run(-1, 0) + run(1, 0) + 1, run(0, -1) + run(0, 1) + 1] : [0, 0],
        square: square.filter(Boolean).length / square.length, nearest: near ?? null, overlaps,
      });
    }
    return zones;
  }, except);
}

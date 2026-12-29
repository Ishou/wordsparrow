import { vi } from 'vitest';

export interface Played {
  readonly element: Element;
  readonly frames: Keyframe[];
  readonly options: KeyframeAnimationOptions;
  readonly finish: () => void;
  /** Set once the code itself has gone to the end. */
  skipped: boolean;
}

/** The tokens and `Element.animate`, which jsdom does not have; records what is played. */
export function recordAnimations({ reduced = false } = {}): Played[] {
  const played: Played[] = [];
  const tokens = { '--durations-geste': '120ms', '--durations-passage': '220ms', '--durations-eclosion': '420ms', '--durations-fete': '1600ms' };
  for (const [name, value] of Object.entries(tokens)) document.documentElement.style.setProperty(name, value);
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduced && query.includes('reduced-motion'), addEventListener: () => {}, removeEventListener: () => {} }));
  Element.prototype.animate = function animate(this: Element, frames, options) {
    let finish = () => {};
    const finished = new Promise<void>((resolve) => { finish = resolve; });
    const one: Played = { element: this, frames: frames as Keyframe[], options: options as KeyframeAnimationOptions, finish, skipped: false };
    played.push(one);
    return { cancel: () => {}, finish: () => { one.skipped = true; finish(); }, playState: 'running', finished } as unknown as Animation;
  };
  return played;
}

export function forgetAnimations(): void {
  vi.unstubAllGlobals();
  delete (Element.prototype as Partial<Element>).animate;
}

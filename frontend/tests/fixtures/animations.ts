import { vi } from 'vitest';

export interface Played {
  readonly element: Element;
  readonly frames: Keyframe[];
  readonly options: KeyframeAnimationOptions;
  readonly finish: () => void;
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
    played.push({ element: this, frames: frames as Keyframe[], options: options as KeyframeAnimationOptions, finish });
    return { cancel: () => {}, finished } as unknown as Animation;
  };
  return played;
}

export function forgetAnimations(): void {
  vi.unstubAllGlobals();
  delete (Element.prototype as Partial<Element>).animate;
}

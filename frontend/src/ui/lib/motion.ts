// Animations started by an event of the game, on the tokens of ADR-0129 « Motion ».
export type Duration = 'geste' | 'passage' | 'eclosion' | 'fete';
export type Easing = 'arrive' | 'part' | 'rebond' | 'linear';

/** A keyframe whose easing, up to the next one, is a token too. */
export interface Frame {
  readonly transform?: string;
  readonly opacity?: number;
  /** Only to hold one still: a colour that changes is repainted at each frame. */
  readonly color?: string;
  readonly offset?: number;
  readonly easing?: Easing;
}

export interface Timing {
  readonly duration: Duration;
  /** What comes in slows down, unless said otherwise. */
  readonly easing?: Easing;
  readonly delayMs?: number;
  /** So many times the duration, for a little scene or for what drifts. */
  readonly times?: number;
}

const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const deviceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)');
export function watchDeviceMotion(onChange: () => void): () => void {
  const media = deviceMotion();
  media?.addEventListener('change', onChange);
  return () => media?.removeEventListener('change', onChange);
}
/** What the player chose, otherwise what the device asks for; `_motionReduce` says the same in styles. */
export function reducedMotion(): boolean {
  const chosen = document.documentElement.dataset.motion;
  return chosen ? chosen === 'reduced' : (deviceMotion()?.matches ?? false);
}

// Read once: asking for a style at each letter would make the browser lay the page out again.
const durations = new Map<Duration, number>();
const easings = new Map<Easing, string>();

/** A duration token in milliseconds, 0 when nothing may move. */
export function ms(duration: Duration): number {
  if (reducedMotion()) return 0;
  const known = durations.get(duration);
  if (known !== undefined) return known;
  const value = token(`--durations-${duration}`);
  const read = value.endsWith('ms') ? parseFloat(value) : parseFloat(value) * 1000;
  if (!(read > 0)) return 0;
  durations.set(duration, read);
  return read;
}

function curve(easing: Easing): string {
  if (easing === 'linear') return easing;
  const value = easings.get(easing) ?? token(`--easings-${easing}`);
  easings.set(easing, value);
  return value || 'ease';
}

const running = new WeakMap<Element, Map<string, Animation>>();

/** Plays once and leaves nothing behind; the same `name` on the same element starts over. */
export function play(element: Element | null | undefined, name: string, frames: ReadonlyArray<Frame>, { duration, easing = 'arrive', delayMs = 0, times = 1 }: Timing): Animation | null {
  const length = ms(duration);
  if (!length || !element?.animate) return null;
  const names = running.get(element) ?? new Map<string, Animation>();
  running.set(element, names);
  names.get(name)?.cancel();
  const animation = element.animate(frames.map((frame) => ({ ...frame, easing: curve(frame.easing ?? easing) })), { duration: length * times, delay: delayMs, fill: 'backwards' });
  names.set(name, animation);
  return animation;
}

/** Shows a decoration for the time of its animation. */
export function playAndRemove(parent: Element, decoration: HTMLElement | SVGElement, frames: ReadonlyArray<Frame>, timing: Timing): void {
  if (!ms(timing.duration)) return;
  decoration.setAttribute('aria-hidden', 'true');
  parent.prepend(decoration);
  const remove = () => decoration.remove();
  const animation = play(decoration, 'once', frames, timing);
  if (animation) animation.finished.then(remove, remove);
  else remove();
}

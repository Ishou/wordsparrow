const MIN_PX = 5;
const MAX_PX = 24;
// Sizes are shared rungs: each new one costs the browser a font setup, so a size per clue is slow.
const RUNG_PX = 0.25;
const TOP_RUNG = (MAX_PX - MIN_PX) / RUNG_PX;
const STEPS = Math.ceil(Math.log2(TOP_RUNG + 1));

const sizeOf = (rung: number): number => MIN_PX + rung * RUNG_PX;
const middle = ({ lo, hi }: Fit): number => Math.ceil((lo + hi) / 2);

interface Fit {
  readonly span: HTMLElement;
  readonly width: number;
  readonly height: number;
  // Rungs still possible, both included.
  lo: number;
  hi: number;
}

// Box each clue was last fitted to: a resize report for the same box needs no new search.
const fittedTo = new WeakMap<HTMLElement, { readonly width: number; readonly height: number }>();

// Sizes already found, so reopening a grid measures nothing.
const knownSizes = new Map<string, number>();
const MAX_KNOWN_SIZES = 2_000;

const sizeKey = ({ span, width, height }: Fit): string => `${width}|${height}|${span.textContent}`;

function apply({ span, width, height }: Fit, size: number): void {
  span.style.fontSize = `${size}px`;
  fittedTo.set(span, { width, height });
}

function measure(span: HTMLElement): Fit | null {
  const box = span.parentElement;
  if (!box) return null;
  const cs = getComputedStyle(box);
  const width = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const height = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  return width <= 1 || height <= 1 ? null : { span, width, height, lo: 0, hi: TOP_RUNG };
}

function prepare({ span, width }: Fit): void {
  span.style.display = 'block';
  span.style.width = `${width}px`;
  span.style.whiteSpace = 'normal';
  span.style.overflowWrap = 'normal';
  span.style.wordBreak = 'normal';
  // Hyphenate only longer words (≥8 letters, ≥4 before / ≥3 after) via fr patterns, so the font stays readable.
  span.style.hyphens = 'auto';
  span.style.setProperty('-webkit-hyphens', 'auto');
  span.style.setProperty('hyphenate-limit-chars', '8 4 3');
  span.style.lineHeight = '1.04';
}

/** Binary-searches the largest font size that keeps each clue inside its cell. */
export function fitClues(spans: readonly HTMLElement[]): void {
  const measured = spans.map(measure).filter((fit): fit is Fit => fit !== null);
  measured.forEach(prepare);
  const fits = measured.filter((fit) => {
    const known = knownSizes.get(sizeKey(fit));
    if (known !== undefined) apply(fit, known);
    return known === undefined;
  });
  if (fits.length === 0) return;
  // All writes then all reads: one layout per step for the whole grid instead of one per clue.
  for (let step = 0; step < STEPS; step += 1) {
    for (const fit of fits) fit.span.style.fontSize = `${sizeOf(middle(fit))}px`;
    const fitting = fits.map(
      ({ span, width, height }) => span.scrollHeight <= height + 0.5 && span.scrollWidth <= width + 0.5,
    );
    fits.forEach((fit, i) => {
      const tried = middle(fit);
      if (fitting[i]) fit.lo = tried;
      else fit.hi = Math.max(fit.lo, tried - 1);
    });
  }
  if (knownSizes.size > MAX_KNOWN_SIZES) knownSizes.clear();
  for (const fit of fits) {
    const size = sizeOf(fit.lo);
    apply(fit, size);
    knownSizes.set(sizeKey(fit), size);
  }
}

const watched = new Set<HTMLElement>();
const pending = new Set<HTMLElement>();

function flush(): void {
  const spans = [...pending].filter((span) => watched.has(span));
  pending.clear();
  fitClues(spans);
}

// A microtask runs after every clue of the commit has mounted and still before the browser paints.
function schedule(span: HTMLElement): void {
  if (pending.size === 0) queueMicrotask(flush);
  pending.add(span);
}

function hasNewBox(span: HTMLElement): boolean {
  const now = measure(span);
  const before = fittedTo.get(span);
  return now !== null && (now.width !== before?.width || now.height !== before.height);
}

let observer: ResizeObserver | undefined;

function observe(box: Element): void {
  if (typeof ResizeObserver === 'undefined') return;
  // One observer for every clue, so a grid resize is reported, and fitted, in one go.
  observer ??= new ResizeObserver((entries) => {
    const boxes = new Set(entries.map((entry) => entry.target));
    [...watched].filter((span) => span.parentElement && boxes.has(span.parentElement) && hasNewBox(span)).forEach(schedule);
  });
  observer.observe(box);
}

function refitOnceFontLoads(span: HTMLElement): void {
  const fonts = document.fonts as FontFaceSet | undefined;
  if (!fonts?.load) return;
  const { fontWeight, fontFamily } = getComputedStyle(span);
  const font = `${fontWeight} 14px ${fontFamily}`;
  if (fonts.check(font)) return;
  fonts
    .load(font)
    .then(() => {
      // Sizes found with the fallback font are wrong for the real one.
      if (pending.size === 0) knownSizes.clear();
      schedule(span);
    })
    .catch(() => {});
}

/** Keeps one clue fitted to its cell until the returned function is called. */
export function keepClueFitted(span: HTMLElement): () => void {
  const box = span.parentElement;
  watched.add(span);
  schedule(span);
  if (box) observe(box);
  refitOnceFontLoads(span);
  return () => {
    watched.delete(span);
    if (box) observer?.unobserve(box);
  };
}

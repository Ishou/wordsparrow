const MIN_PX = 5;
const MAX_PX = 24;
// Sizes are shared rungs: each new one costs the browser a font setup, so a size per clue is slow.
const RUNG_PX = 0.25;
const LINE_HEIGHT = 1.04;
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
  span.style.lineHeight = String(LINE_HEIGHT);
}

/** Raises every fit to its largest rung for which `fitting` holds. */
function search(fits: readonly Fit[], fitting: (fits: readonly Fit[]) => readonly boolean[]): void {
  if (fits.length === 0) return;
  // All writes then all reads: one layout per step for the whole grid instead of one per clue.
  for (let step = 0; step < STEPS; step += 1) {
    for (const fit of fits) fit.span.style.fontSize = `${sizeOf(middle(fit))}px`;
    const results = fitting(fits);
    fits.forEach((fit, i) => {
      const tried = middle(fit);
      if (results[i]) fit.lo = tried;
      else fit.hi = Math.max(fit.lo, tried - 1);
    });
  }
}

const fitsAcross = ({ span, width }: Fit): boolean => span.scrollWidth <= width + 0.5;
const fitsOwnBox = (fits: readonly Fit[]): boolean[] =>
  fits.map((fit) => fit.span.scrollHeight <= fit.height + 0.5 && fitsAcross(fit));

const LINKING_WORDS = new Set(
  'à a y le la les un une des du de en et ou où au aux par sur sous se ne il on ce sa son ses pour dans sans chez'.split(' '),
);
// A clue may shrink to this share of its size, but not below READABLE_PX, to avoid an awkward line break.
const TIDY_FLOOR = 0.7;
const READABLE_PX = 9;
const SHORTEST_CUT_WORD = 8;

/** Whether a long word is cut in two, or a word such as « à » sits alone on a line. */
function breaksAwkwardly(span: HTMLElement): boolean {
  const text = span.firstChild;
  const words = [...(text?.textContent ?? '').matchAll(/\S+/g)].map(({ 0: word, index }) => ({
    index,
    end: index + word.length,
    linking: LINKING_WORDS.has(word.toLowerCase()),
    cuttable: word.length >= SHORTEST_CUT_WORD && !word.includes('-'),
  }));
  if (!text || !words.some(({ linking, cuttable }) => cuttable || (linking && words.length > 1))) return false;
  const lines = words.map(({ index, end }) => {
    const range = document.createRange();
    range.setStart(text, index);
    range.setEnd(text, end);
    const rects = range.getClientRects();
    return { first: rects[0]?.top, last: rects[rects.length - 1]?.top };
  });
  return words.some(({ linking, cuttable }, i) => {
    const { first, last } = lines[i];
    const alone = words.length > 1 && lines[i - 1]?.last !== first && lines[i + 1]?.first !== last;
    return (cuttable && first !== last) || (linking && alone);
  });
}

/** Raises each fit to its largest size, or a little less where that gives tidier lines. */
function fitOwnBoxes(fits: readonly Fit[]): void {
  search(fits, fitsOwnBox);
  for (const fit of fits) fit.span.style.fontSize = `${sizeOf(fit.lo)}px`;
  const awkward = fits.filter(({ span }) => breaksAwkwardly(span));
  const smaller = awkward.map((fit): Fit => {
    const px = Math.max(sizeOf(fit.lo) * TIDY_FLOOR, READABLE_PX);
    // One rung under the smallest size allowed, so that size itself gets tried.
    const floor = Math.min(fit.lo, Math.ceil((px - MIN_PX) / RUNG_PX) - 1);
    return { ...fit, lo: floor, hi: fit.lo };
  });
  const floors = smaller.map(({ lo }) => lo);
  search(smaller, (tried) => {
    const fitting = fitsOwnBox(tried);
    return tried.map(({ span }, i) => fitting[i] && !breaksAwkwardly(span));
  });
  // Still at the floor means no size in reach is tidier.
  awkward.forEach((fit, i) => {
    if (smaller[i].lo > floors[i]) fit.lo = smaller[i].lo;
  });
}

const TOP_SHARE = '--top-share';
// A smaller half would leave no room for its arrow tab.
const MIN_SHARE = 0.35;
// Below this size ratio the cell keeps its divider in the middle.
const UNEVEN = 1.25;

interface Pair {
  readonly cell: HTMLElement;
  readonly key: string;
  readonly top: Fit;
  readonly bottom: Fit;
}

const knownShares = new Map<string, number>();

function splitCellOf(span: HTMLElement): HTMLElement | null {
  const cell = span.parentElement?.parentElement;
  return cell?.dataset.defcell === 'split' ? cell : null;
}

const cluesOf = (cell: HTMLElement): HTMLElement[] => [...cell.querySelectorAll<HTMLElement>(':scope > div > span')];

function setShare(cell: HTMLElement, share: number): void {
  if (share === 0.5) cell.style.removeProperty(TOP_SHARE);
  else cell.style.setProperty(TOP_SHARE, String(share));
}

function findShares(pairs: readonly Pair[]): void {
  const fits = pairs.flatMap(({ top, bottom }) => [top, bottom]);
  fitOwnBoxes(fits);
  const lopsided = pairs.filter(
    ({ top, bottom }) => sizeOf(Math.max(top.lo, bottom.lo)) >= UNEVEN * sizeOf(Math.min(top.lo, bottom.lo)),
  );
  const smaller = ({ top, bottom }: Pair): Fit => (top.lo < bottom.lo ? top : bottom);
  for (const fit of lopsided.map(smaller)) fit.span.style.fontSize = `${sizeOf(fit.lo)}px`;
  // More height would only make a one-line clue grow until its word is cut.
  const uneven = lopsided.filter((pair) => {
    const { span, lo } = smaller(pair);
    return span.scrollHeight > 1.5 * LINE_HEIGHT * sizeOf(lo);
  });
  for (const { top, bottom } of uneven) {
    const [lo, hi] = [Math.min(top.lo, bottom.lo), Math.max(top.lo, bottom.lo)];
    Object.assign(top, { lo, hi });
    Object.assign(bottom, { lo, hi });
  }
  // Both clues share one size here, so they only have to fit the two halves put together.
  search(uneven.flatMap(({ top, bottom }) => [top, bottom]), () =>
    uneven.flatMap(({ top, bottom }) => {
      const fit =
        top.span.scrollHeight + bottom.span.scrollHeight <= top.height + bottom.height + 0.5 &&
        fitsAcross(top) &&
        fitsAcross(bottom);
      return [fit, fit];
    }),
  );
  for (const { top, bottom } of uneven) {
    for (const fit of [top, bottom]) fit.span.style.fontSize = `${sizeOf(fit.lo)}px`;
  }
  const shares = uneven.map(({ top, bottom }) => {
    const spare = top.height + bottom.height - top.span.scrollHeight - bottom.span.scrollHeight;
    const boxes = top.span.parentElement!.clientHeight + bottom.span.parentElement!.clientHeight;
    const topBox = top.span.parentElement!.clientHeight - top.height + top.span.scrollHeight + spare / 2;
    return Math.min(1 - MIN_SHARE, Math.max(MIN_SHARE, topBox / boxes));
  });
  if (knownShares.size > MAX_KNOWN_SIZES) knownShares.clear();
  for (const { key } of pairs) knownShares.set(key, 0.5);
  const moved = new Set(uneven);
  for (const { top, bottom } of pairs.filter((pair) => !moved.has(pair))) {
    for (const fit of [top, bottom]) knownSizes.set(sizeKey(fit), sizeOf(fit.lo));
  }
  uneven.forEach(({ key }, i) => knownShares.set(key, shares[i]));
}

/** Moves the divider of each two-clue cell toward the clue that needs less room. */
function shareCells(cells: readonly HTMLElement[]): void {
  for (const cell of cells) setShare(cell, 0.5);
  const pairs = cells.flatMap((cell): Pair[] => {
    const [top, bottom] = cluesOf(cell).map(measure);
    return top && bottom ? [{ cell, key: `${sizeKey(top)}|${sizeKey(bottom)}`, top, bottom }] : [];
  });
  const unknown = pairs.filter(({ key }) => !knownShares.has(key));
  unknown.forEach(({ top, bottom }) => [top, bottom].forEach(prepare));
  if (unknown.length > 0) findShares(unknown);
  for (const { cell, key } of pairs) setShare(cell, knownShares.get(key) ?? 0.5);
}

/** Gives each clue the largest font size that keeps it inside its cell. */
export function fitClues(asked: readonly HTMLElement[]): void {
  const cells = [...new Set(asked.map(splitCellOf).filter((cell) => cell !== null))];
  shareCells(cells);
  const spans = [...new Set([...asked, ...cells.flatMap(cluesOf)])];
  const measured = spans.map(measure).filter((fit): fit is Fit => fit !== null);
  measured.forEach(prepare);
  const fits = measured.filter((fit) => {
    const known = knownSizes.get(sizeKey(fit));
    if (known !== undefined) apply(fit, known);
    return known === undefined;
  });
  fitOwnBoxes(fits);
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
      if (pending.size === 0) {
        knownSizes.clear();
        knownShares.clear();
      }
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

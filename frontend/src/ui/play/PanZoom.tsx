import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, type ReactNode } from 'react';
import { css, cx } from 'styled-system/css';
import type { GridView } from '@/application/session/GridPlaceStore';
import { reducedMotion } from '@/ui/lib/motion';
import { approach, boardSize, bound, CLOSE_SCALE, crisp, follow, frameOn, gapOf, isSingleView, reach, reopen, showsCell, tooSmallToPress, wholeScale, wholeView, zoomBy, type Board, type Camera, type Frame, type Move, type Word } from './camera';

export interface BoardView {
  /** All the grid is in view. */
  readonly whole: boolean;
  /** The whole grid is readable as it is, so there is no close view to go to. */
  readonly single: boolean;
}

export interface PanZoomHandle {
  /** From the whole grid to a close view of that word, or back. */
  toggle: (word: Word) => void;
  /** Keeps the cell in hand in view, moving as little as possible. */
  follow: (word: Word, move: Move) => void;
  /** Brings the cell in hand into view where the page itself scrolls. */
  scrollPage: () => void;
  /** Comes close to that point of the screen; false when it is close enough already. */
  approach: (clientX: number, clientY: number) => boolean;
  /** What the grid shows, for `openAt`. */
  view: () => GridView | null;
}

export interface PanZoomProps {
  readonly board: Board;
  /** What the close view opens on. */
  readonly openOn?: Word;
  /** The view to come back to, with `openOn` in hand; read once. */
  readonly openAt?: GridView;
  readonly maxScale?: number;
  // Gap (px) left around the grid once at its edge.
  readonly padTop?: number;
  readonly padBottom?: number;
  readonly padX?: number;
  // Soft vignette so bleeding edge cells dissolve into the field.
  readonly edgeFade?: boolean;
  readonly onViewChange?: (view: BoardView) => void;
  readonly className?: string;
  readonly children: ReactNode;
}

// Framing-free: the consumer supplies size + any background via className.
const viewport = css({
  position: 'relative',
  overflow: 'hidden',
  touchAction: 'none',
  cursor: 'grab',
  userSelect: 'none',
  _active: { cursor: 'grabbing' },
});
// No permanent will-change: promote during gesture only so the browser re-paints crisply at rest.
// Far away the clues are a blur, so only their cells show; opacity leaves their text to screen readers.
const stage = css({ position: 'absolute', top: 0, left: 0, transformOrigin: '0 0' });
const fade = css({ position: 'absolute', inset: 0, pointerEvents: 'none', borderRadius: 'inherit', zIndex: 2 });
// Distance (px) over which a cut-off side edge softens into the field — kept narrow so the fade doesn't eat board width on a phone.
const EDGE_FADE_PX = 18;

// Left around the cell in hand when the page scrolls to it.
const PAGE_EDGE_PX = 4;

const TAP_SLOP = 6;
const ALMOST_WHOLE = 1.02;
const GLIDE_MS = 240;
const GLIDE = `transform ${GLIDE_MS}ms cubic-bezier(0.25, 0.1, 0.25, 1)`;
// Exponential in normalized scroll distance so mouse notch ≈ trackpad swipe; higher = faster.
const WHEEL_ZOOM_K = 0.003;
const WHEEL_ZOOM_MAX = 0.3; // cap one event at ~±30% so a fast flick can't jump
const PINCH_ZOOM_BOOST = 6; // ctrlKey wheel = trackpad pinch; its deltas are tiny

const PAGE = '[data-page-scroll]';
/** The page around the grid, where it scrolls and is too low for all it holds. */
function scrollingPage(vp: HTMLElement | null): Element | null {
  const page = vp?.closest(PAGE);
  return page && page.scrollHeight > page.clientHeight && getComputedStyle(page).overflowY === 'auto' ? page : null;
}

/** Where the stage is on screen at this instant, halfway through a glide included. */
function cameraOnScreen(stage: HTMLElement): Camera | null {
  const [scale, , , , x, y] = getComputedStyle(stage).transform.match(/^matrix\((.+)\)$/)?.[1]?.split(',').map(Number) ?? [];
  return scale === undefined || x === undefined || y === undefined ? null : { scale, x, y };
}

export const PanZoom = forwardRef<PanZoomHandle, PanZoomProps>(function PanZoom(
  { board, openOn, openAt, maxScale = 3, padTop = 0, padBottom = 0, padX = 0, edgeFade = false, onViewChange, className, children },
  ref,
) {
  const { width: contentWidth, height: contentHeight } = boardSize(board);
  const vpRef = useRef<HTMLDivElement>(null);
  const stRef = useRef<HTMLDivElement>(null);
  const fadeRef = useRef<HTMLDivElement>(null);
  // Where the grid is, or is gliding to.
  const camera = useRef<Camera>({ scale: 1, x: 0, y: 0 });
  const gliding = useRef(false);
  // Where it was before any change of size, which adds no empty space and may be undone.
  const left = useRef({ camera: camera.current, gap: { x: 0, y: 0 } });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchDist = useRef(0);
  const moved = useRef(0);
  const idle = useRef(0);
  const view = useRef<BoardView | null>(null);
  const paintedScale = useRef(0);
  const word = useRef(openOn);
  const openOnRef = useRef(openOn);
  openOnRef.current = openOn;
  // Until a first move, a change of size opens the grid again; until the player picks a scale, it picks one for them.
  const touched = useRef(false);
  const scaleChosen = useRef(false);
  const lastFrame = useRef<Frame | null>(null);
  const lastBoard = useRef(board);
  const fadeShown = useRef('');
  // Until the player does something, the page may still be finding its size: each one is given the view they left.
  const reopening = useRef(openAt);
  const onViewChangeRef = useRef(onViewChange);
  onViewChangeRef.current = onViewChange;

  const frame = useCallback((): Frame => {
    const { clientWidth = 0, clientHeight = 0 } = vpRef.current ?? {};
    return { width: clientWidth, height: clientHeight, side: padX, top: padTop, bottom: padBottom };
  }, [padX, padTop, padBottom]);

  const drawFade = useCallback(({ width, height }: Frame) => {
    const [el, vp] = [fadeRef.current, vpRef.current];
    if (!el || !vp) return;
    const { scale, x, y } = camera.current;
    const masks: string[] = [];
    if (x < -1) masks.push(`linear-gradient(to right, #000, transparent ${EDGE_FADE_PX}px)`);
    if (x + contentWidth * scale > width + 1) masks.push(`linear-gradient(to left, #000, transparent ${EDGE_FADE_PX}px)`);
    if (y < -1) masks.push(`linear-gradient(to bottom, #000, transparent ${EDGE_FADE_PX}px)`);
    if (y + contentHeight * scale > height + 1) masks.push(`linear-gradient(to top, #000, transparent ${EDGE_FADE_PX}px)`);
    const m = masks.join(', ');
    // Repainting it at each step of a drag would cost more than the drag.
    if (m === fadeShown.current) return;
    fadeShown.current = m;
    if (m) {
      // The page's own sky, lined up with it, so the edges dissolve into what is behind.
      el.style.background = `var(--play-sky) 0 ${-vp.getBoundingClientRect().top}px / 100% ${window.innerHeight}px`;
      el.style.setProperty('mask-image', m);
      el.style.setProperty('-webkit-mask-image', m);
      el.style.setProperty('mask-composite', 'add');
      el.style.setProperty('-webkit-mask-composite', 'source-over');
    } else {
      el.style.background = 'none';
      el.style.removeProperty('mask-image');
      el.style.removeProperty('-webkit-mask-image');
    }
  }, [contentWidth, contentHeight]);

  // Promote to a GPU layer while gesturing; drop it on settle to re-paint sharp.
  const promote = useCallback(() => {
    if (stRef.current) stRef.current.style.willChange = 'transform';
  }, []);
  // The zoom under way: the scale it started from, its last point, and whether it tried to go past the whole grid.
  const zoom = useRef<{ readonly from: number; readonly at: { readonly x: number; readonly y: number }; readonly pastWhole: boolean } | null>(null);
  const rest = useRef(() => {});
  const settle = useCallback((glideMs = 0) => {
    window.clearTimeout(idle.current);
    idle.current = window.setTimeout(() => {
      gliding.current = false;
      rest.current();
      // A layer kept across moves costs nothing to move again; only another scale needs a sharp repaint.
      if (stRef.current && paintedScale.current !== camera.current.scale) stRef.current.style.willChange = 'auto';
      paintedScale.current = camera.current.scale;
    }, glideMs + 180);
  }, []);
  useEffect(() => () => window.clearTimeout(idle.current), []);

  // Snap viewport scroll to 0: focus triggers a browser scroll that shifts the transform-positioned stage.
  useEffect(() => {
    const vp = vpRef.current;
    if (!vp) return;
    const onScroll = () => {
      if (vp.scrollLeft !== 0 || vp.scrollTop !== 0) {
        vp.scrollLeft = 0;
        vp.scrollTop = 0;
      }
    };
    vp.addEventListener('scroll', onScroll, { passive: true });
    return () => vp.removeEventListener('scroll', onScroll);
  }, []);

  /** Where the page itself scrolls, brings the cell in hand between the top and the clue. */
  const scrollPage = useCallback(() => {
    const vp = vpRef.current;
    const page = scrollingPage(vp);
    if (!vp || !page || !word.current) return;
    if (reopening.current?.pageHeight === page.clientHeight) {
      page.scrollTop = reopening.current.pageTop;
      return;
    }
    const { across, line, at } = word.current;
    const { top, bottom } = page.getBoundingClientRect();
    const { scale, y } = camera.current;
    const cellTop = vp.getBoundingClientRect().top + y + (across ? line : at) * board.stride * scale;
    const over = cellTop - PAGE_EDGE_PX - top;
    const under = cellTop + board.cell * scale + PAGE_EDGE_PX - (page.querySelector('[data-over-grid]')?.getBoundingClientRect().top ?? bottom);
    if (over < 0) page.scrollTop += over;
    else if (under > 0) page.scrollTop += Math.min(under, over);
  }, [board]);

  const show = useCallback(
    (next: Camera, glide = false) => {
      const st = stRef.current;
      if (!st) return;
      const now = frame();
      camera.current = next;
      left.current = { camera: next, gap: gapOf(next, now, board) };
      gliding.current = glide && !reducedMotion();
      if (gliding.current) {
        promote();
        settle(GLIDE_MS);
      }
      st.style.transition = gliding.current ? GLIDE : 'none';
      // Whole device pixels, or the letters of a kept layer look soft.
      const snap = (px: number) => Math.round(px * window.devicePixelRatio) / window.devicePixelRatio;
      st.style.transform = `translate(${snap(next.x)}px, ${snap(next.y)}px) scale(${next.scale})`;
      drawFade(now);
      const whole = next.scale <= wholeScale(now, board) * ALMOST_WHOLE;
      const single = isSingleView(now, board);
      if (whole === view.current?.whole && single === view.current.single) return;
      view.current = { whole, single };
      onViewChangeRef.current?.(view.current);
    },
    [board, drawFade, frame, promote, settle],
  );

  // A pinch or a wheel stops at any scale; at rest the gaps are all drawn the same.
  rest.current = () => {
    // A finger still down settles the grid when it leaves.
    if (pointers.current.size > 0) return;
    const { scale } = camera.current;
    const now = frame();
    // Without a zoom, a glide may have been stopped midway.
    const { from = scale, at = { x: now.width / 2, y: now.height / 2 }, pastWhole = false } = zoom.current ?? {};
    zoom.current = null;
    // Fingers that brought the whole grid open a little as they leave.
    const backToWhole = pastWhole && crisp(scale, board, Math.floor) <= wholeScale(now, board);
    // On in the direction of the gesture: a slow one would be undone at each pause.
    const round = backToWhole || scale < from ? Math.floor : scale > from ? Math.ceil : Math.round;
    const next = Math.min(crisp(scale, board, round), crisp(maxScale, board, Math.floor));
    if (Math.abs(next - scale) > 1e-6) show(zoomBy(camera.current, next, at, now, board));
  };

  /** Stops a glide where it is, for the finger to take over. */
  const catchGlide = useCallback(() => {
    if (!gliding.current || !stRef.current) return;
    show(cameraOnScreen(stRef.current) ?? camera.current);
  }, [show]);

  const zoomTo = useCallback(
    (scale: number, x: number, y: number) => {
      const now = frame();
      scaleChosen.current = true;
      const whole = wholeScale(now, board);
      zoom.current = { from: zoom.current?.from ?? camera.current.scale, at: { x, y }, pastWhole: scale < whole || (zoom.current?.pastWhole ?? false) };
      show(zoomBy(camera.current, Math.min(maxScale, Math.max(whole, scale)), { x, y }, now, board));
    },
    [board, frame, maxScale, show],
  );

  // Layout effect so the first view is in place before the browser paints.
  useLayoutEffect(() => {
    const vp = vpRef.current;
    if (!vp) return;
    if (lastBoard.current.columns !== board.columns || lastBoard.current.rows !== board.rows) {
      touched.current = false;
      scaleChosen.current = false;
      word.current = openOnRef.current;
      reopening.current = undefined;
    }
    const resized = (from: Camera, scale: number, now: Frame) => bound(approach(from, scale, { x: now.width / 2, y: now.height / 2 }, now, board, reach), now, board, left.current.gap);
    // Said before the cells change size, for one at the edge of the grid goes far then.
    let sawWord = lastFrame.current && word.current ? showsCell(camera.current, word.current, lastFrame.current, lastBoard.current) : null;
    const k = board.stride / lastBoard.current.stride;
    if (k !== 1 || board.dpr !== lastBoard.current.dpr) {
      const { scale, x, y } = left.current.camera;
      const now = frame();
      // Another zoom of the browser, or another screen: the same cells stay where the player left them.
      camera.current = resized({ scale, x: x * k, y: y * k }, crisp(scale, board), now);
      left.current = { ...left.current, camera: camera.current };
    }
    lastBoard.current = board;
    const fit = () => {
      const now = frame();
      const before = lastFrame.current;
      const held = word.current;
      lastFrame.current = now;
      fadeShown.current = '';
      if (reopening.current) {
        const { camera: reopened, chosen } = reopen(reopening.current, held, now, board);
        touched.current = true;
        scaleChosen.current = chosen;
        sawWord = null;
        return show(reopened);
      }
      const single = isSingleView(now, board);
      if (view.current && single !== view.current.single) scaleChosen.current = false;
      const scale = scaleChosen.current ? Math.max(camera.current.scale, wholeScale(now, board)) : single ? wholeScale(now, board) : CLOSE_SCALE;
      if (scaleChosen.current ? view.current?.whole : single) return show(wholeView(now, board));
      const inView = before !== null && held !== undefined && (sawWord ?? showsCell(camera.current, held, before, board));
      sawWord = null;
      if (held && (!touched.current || (inView && scale !== camera.current.scale))) return show(frameOn(held, scale, now, board));
      const slid = left.current;
      const kept = resized(slid.camera, scale, now);
      const next = held && inView ? follow(kept, held, 'write', now, board) : kept;
      show(next);
      if (next === kept && scale === slid.camera.scale) left.current = slid;
    };
    fit();
    if (reopening.current) scrollPage();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const { width, height } = frame();
      if (width !== lastFrame.current?.width || height !== lastFrame.current.height) fit();
      // The page may get lower around a grid that keeps its height.
      scrollPage();
    });
    ro.observe(vp);
    const page = vp.closest(PAGE);
    if (page) ro.observe(page);
    return () => ro.disconnect();
  }, [board, frame, scrollPage, show]);

  useEffect(() => {
    if (!reopening.current) return;
    const stay = () => { reopening.current = undefined; };
    const acts = ['pointerdown', 'wheel', 'keydown'] as const;
    for (const act of acts) window.addEventListener(act, stay, { capture: true, passive: true });
    return () => { for (const act of acts) window.removeEventListener(act, stay, { capture: true }); };
  }, []);

  // The faded edges are drawn in line with the sky, which does not scroll.
  useEffect(() => {
    const page = vpRef.current?.closest(PAGE);
    if (!page) return;
    const redraw = () => {
      fadeShown.current = '';
      drawFade(frame());
    };
    page.addEventListener('scroll', redraw, { passive: true });
    return () => page.removeEventListener('scroll', redraw);
  }, [drawFade, frame]);

  // Wheel must be a non-passive native listener so preventDefault stops page scroll.
  useEffect(() => {
    const vp = vpRef.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      // Nothing else would scroll the page, which the grid fills; a pinch comes with `ctrlKey`.
      if (!e.ctrlKey && scrollingPage(vp)) return;
      e.preventDefault();
      touched.current = true;
      catchGlide();
      promote();
      const rect = vp.getBoundingClientRect();
      // Normalize to pixels: one notch fires one big delta; trackpad fires a stream of tiny ones.
      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 16; // lines → px
      else if (e.deltaMode === 2) dy *= vp.clientHeight; // pages → px
      const k = e.ctrlKey ? WHEEL_ZOOM_K * PINCH_ZOOM_BOOST : WHEEL_ZOOM_K;
      const factor = Math.exp(Math.max(-WHEEL_ZOOM_MAX, Math.min(WHEEL_ZOOM_MAX, -dy * k)));
      zoomTo(camera.current.scale * factor, e.clientX - rect.left, e.clientY - rect.top);
      settle();
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, [catchGlide, promote, settle, zoomTo]);

  useImperativeHandle(
    ref,
    () => ({
      toggle: (held) => {
        const now = frame();
        const whole = view.current?.whole;
        // A screen reader or a voice presses it without a pointer nor a key.
        reopening.current = undefined;
        word.current = held;
        touched.current = true;
        scaleChosen.current = true;
        show(whole ? frameOn(held, CLOSE_SCALE, now, board) : wholeView(now, board), true);
        scrollPage();
      },
      follow: (held, move) => {
        if (reopening.current && held.across === word.current?.across && held.line === word.current.line && held.at === word.current.at) {
          scrollPage();
          return;
        }
        reopening.current = undefined;
        const next = follow(camera.current, held, move, frame(), board);
        word.current = held;
        const opening = !touched.current;
        touched.current = true;
        if (next !== camera.current) show(next, !opening);
        scrollPage();
      },
      scrollPage,
      approach: (clientX, clientY) => {
        const vp = vpRef.current;
        if (!vp || !view.current) return false;
        const { whole, single } = view.current;
        if (!(whole && !single) && !tooSmallToPress(camera.current.scale, board)) return false;
        const { left, top } = vp.getBoundingClientRect();
        reopening.current = undefined;
        touched.current = true;
        scaleChosen.current = true;
        show(approach(camera.current, CLOSE_SCALE, { x: clientX - left, y: clientY - top }, frame(), board), true);
        return true;
      },
      view: () => {
        // A pinch or a wheel under way comes to rest first.
        if (zoom.current) rest.current();
        const [vp, seen] = [vpRef.current, view.current];
        if (!vp || !seen) return null;
        const { scrollTop = 0, clientHeight = 0 } = scrollingPage(vp) ?? {};
        const { cell, stride, dpr } = board;
        const { width, height } = frame();
        return { ...camera.current, whole: seen.whole, single: seen.single, chosen: scaleChosen.current, width, height, cell, stride, dpr, pageTop: scrollTop, pageHeight: clientHeight };
      },
    }),
    [board, frame, scrollPage, show],
  );

  // Capture only after a drag starts, so a tap's click still reaches the cell.
  const grab = (id: number) => {
    try {
      vpRef.current?.setPointerCapture(id);
    } catch {
      /* no active pointer (e.g. synthetic events) — panning still works */
    }
  };

  const onPointerDown = (e: React.PointerEvent) => {
    // Capture only once a drag exceeds the tap threshold, not on down, so taps still reach the cell.
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) moved.current = 0;
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const pts = pointers.current;
    const prev = pts.get(e.pointerId);
    if (!prev) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) {
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      moved.current += Math.abs(dx) + Math.abs(dy);
      if (moved.current <= TAP_SLOP) return;
      touched.current = true;
      catchGlide();
      const { scale, x, y } = camera.current;
      show(reach({ scale, x: x + dx, y: y + dy }, frame(), board));
      promote();
      grab(e.pointerId);
    } else if (pts.size === 2) {
      touched.current = true;
      catchGlide();
      grab(e.pointerId);
      promote();
      const [a, b] = [...pts.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const rect = vpRef.current!.getBoundingClientRect();
      const cx0 = (a.x + b.x) / 2 - rect.left;
      const cy0 = (a.y + b.y) / 2 - rect.top;
      if (pinchDist.current) zoomTo(camera.current.scale * (dist / pinchDist.current), cx0, cy0);
      pinchDist.current = dist;
      moved.current = TAP_SLOP + 1;
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinchDist.current = 0;
    if (pointers.current.size === 0) settle();
  };

  // Swallow the click that follows a drag so a pan doesn't also focus a cell.
  const onClickCapture = (e: React.MouseEvent) => {
    if (moved.current > TAP_SLOP) {
      e.preventDefault();
      e.stopPropagation();
      moved.current = 0;
    }
  };

  // A pointerup released outside the browser window never reaches the element; window listeners end the phantom drag.
  useEffect(() => {
    const drop = (e: PointerEvent) => {
      if (!pointers.current.has(e.pointerId)) return;
      pointers.current.delete(e.pointerId);
      if (pointers.current.size < 2) pinchDist.current = 0;
      if (pointers.current.size === 0) settle();
    };
    const clear = () => {
      if (pointers.current.size === 0) return;
      pointers.current.clear();
      pinchDist.current = 0;
      settle();
    };
    window.addEventListener('pointerup', drop);
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('pointerup', drop);
      window.removeEventListener('blur', clear);
    };
  }, [settle]);

  return (
    <div
      ref={vpRef}
      data-grid-view=""
      className={cx(viewport, className)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onClickCapture={onClickCapture}
    >
      <div ref={stRef} className={stage} style={{ width: contentWidth, height: contentHeight }}>
        {children}
      </div>
      {edgeFade ? <div ref={fadeRef} aria-hidden="true" className={fade} /> : null}
    </div>
  );
});

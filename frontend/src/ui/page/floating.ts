import { useLayoutEffect, useState, type UIEvent } from 'react';
import { css, cx } from 'styled-system/css';
import { answers } from '@/ui/home/homeStyles';
import { useKeptScroll } from '@/ui/lib/pageMoves';

const ground = {
  bg: 'ws.surfaceFloating', boxShadow: 'wsFloating',
  // Said for the night too: without it, the ground a button has on the sky would win.
  _dark: { bg: 'ws.surfaceFloating' },
} as const;

/** What stays in view while a page scrolls; only its links take the pointer. */
export const floatingBar = css({
  position: 'sticky', zIndex: 10, pointerEvents: 'none', '& a': { pointerEvents: 'auto' },
});
export const floatingItem = cx(answers, css({ '[data-scrolled=true] &': ground }));
/** Words with no ground of their own leave instead of lying over the page. */
export const leavesOnScroll = css({ transition: 'opacity 120ms, visibility 120ms', _motionReduce: { transition: 'none' }, '[data-scrolled=true] &': { opacity: 0, visibility: 'hidden' } });

export function useScrolled() {
  const { scroller, height, keep } = useKeptScroll<HTMLElement>();
  const [scrolled, setScrolled] = useState(false);
  useLayoutEffect(() => setScrolled(height > 6), [height]);
  const onScroll = ({ currentTarget: { scrollTop } }: UIEvent<HTMLElement>) => {
    keep(scrollTop);
    setScrolled(scrollTop > 6);
  };
  return { scroller, scrolled, onScroll };
}

import { useLayoutEffect, useState, type UIEvent } from 'react';
import { css, cx } from 'styled-system/css';
import { answers } from '@/ui/home/homeStyles';
import { useKeptScroll } from '@/ui/lib/pageMoves';

// No band behind the controls: it would cut the page in two. The page dissolves under them, and each gets its own ground.
const ground = { bg: 'ws.surface', boxShadow: '0 6px 18px -6px rgba(33,75,64,0.35), 0 0 0 1px rgba(33,75,64,0.06)', _dark: { bg: '#3F4C74', boxShadow: '0 6px 18px -6px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.10)' } } as const;

/** What stays in view while a page scrolls; only its links take the pointer. */
export const floatingBar = css({
  position: 'sticky', zIndex: 10, pointerEvents: 'none', '& a': { pointerEvents: 'auto' },
  _before: {
    content: '""', position: 'absolute', insetInline: 0, top: 0, bottom: '-18px', zIndex: -1, opacity: 0, transition: 'opacity 160ms', _motionReduce: { transition: 'none' },
    backdropFilter: 'blur(12px)', maskImage: 'linear-gradient(#000 45%, transparent)',
  },
  '&[data-scrolled=true]::before': { opacity: 1 },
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

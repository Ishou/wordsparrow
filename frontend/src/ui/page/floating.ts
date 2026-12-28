import { useState, type UIEvent } from 'react';
import { css } from 'styled-system/css';

// No band behind the controls: it would cut the page in two. Each one gets its own ground once the page moves under it.
const ground = { bg: 'ws.surface', boxShadow: '0 6px 18px -6px rgba(33,75,64,0.35), 0 0 0 1px rgba(33,75,64,0.06)', _dark: { bg: '#3F4C74', boxShadow: '0 6px 18px -6px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.10)' } } as const;

/** What stays in view while a page scrolls; only its links take the pointer. */
export const floatingBar = css({ position: 'sticky', zIndex: 10, pointerEvents: 'none', '& a': { pointerEvents: 'auto' } });
export const floatingItem = css({ transition: 'background-color 160ms, box-shadow 160ms', _motionReduce: { transition: 'none' }, '[data-scrolled=true] &': ground });
/** Words with no ground of their own leave instead of lying over the page. */
export const leavesOnScroll = css({ transition: 'opacity 120ms, visibility 120ms', _motionReduce: { transition: 'none' }, '[data-scrolled=true] &': { opacity: 0, visibility: 'hidden' } });

export function useScrolled() {
  const [scrolled, setScrolled] = useState(false);
  return { scrolled, onScroll: (e: UIEvent<HTMLElement>) => setScrolled(e.currentTarget.scrollTop > 6) };
}

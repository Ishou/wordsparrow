import { useEffect, type RefObject } from 'react';

// Less than this is a bar of the browser, or a rounding.
const KEYBOARD_MIN_PX = 80;

/** Tells the frame of a sheet, as `--keyboard`, the height the phone's keyboard takes: the page is not told, and lies under it. */
export function useKeyboardRoom(sheet: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const frame = sheet.current?.parentElement;
    const seen = window.visualViewport;
    if (!frame || !seen) return;
    const measure = () => {
      // Zoomed in, what is out of sight is not under a keyboard.
      const hidden = seen.scale > 1 ? 0 : window.innerHeight - seen.height - seen.offsetTop;
      frame.style.setProperty('--keyboard', `${hidden > KEYBOARD_MIN_PX ? Math.round(hidden) : 0}px`);
    };
    measure();
    seen.addEventListener('resize', measure);
    seen.addEventListener('scroll', measure);
    return () => {
      seen.removeEventListener('resize', measure);
      seen.removeEventListener('scroll', measure);
    };
  }, [sheet]);
}

import { useEffect, useMemo, useState } from 'react';
import { boardGeometry, type BoardGeometry } from './playLayout';

const pixels = () => window.devicePixelRatio || 1;

/** The geometry of the grid on this screen; follows the zoom of the browser and a move to another screen. */
export function useBoardGeometry(): BoardGeometry {
  const [dpr, setDpr] = useState(pixels);
  useEffect(() => {
    const read = () => setDpr(pixels());
    // A move to another screen can leave the size of the window as it is.
    const screen = window.matchMedia?.(`(resolution: ${dpr}dppx)`);
    screen?.addEventListener('change', read);
    window.addEventListener('resize', read);
    return () => {
      screen?.removeEventListener('change', read);
      window.removeEventListener('resize', read);
    };
  }, [dpr]);
  return useMemo(() => boardGeometry(dpr), [dpr]);
}

import { useEffect, useMemo, useState } from 'react';
import { useLargeText } from '@/ui/lib/display';
import { matches } from '@/ui/lib/useIsDesktop';
import { boardGeometry, largeCell, type BoardGeometry } from './playLayout';

const pixels = () => window.devicePixelRatio || 1;
const inWindow = () => largeCell({ width: window.innerWidth, height: window.innerHeight, mouse: matches('(pointer: fine)') });

/** The geometry of the grid on this screen; follows the zoom of the browser and a move to another screen. */
export function useBoardGeometry(): BoardGeometry {
  const [dpr, setDpr] = useState(pixels);
  const [larger, setLarger] = useState(inWindow);
  const large = useLargeText();
  useEffect(() => {
    const read = () => {
      setDpr(pixels());
      setLarger(inWindow());
    };
    // A move to another screen can leave the size of the window as it is.
    const screen = window.matchMedia?.(`(resolution: ${dpr}dppx)`);
    screen?.addEventListener('change', read);
    window.addEventListener('resize', read);
    return () => {
      screen?.removeEventListener('change', read);
      window.removeEventListener('resize', read);
    };
  }, [dpr]);
  const cell = large ? larger : undefined;
  return useMemo(() => boardGeometry(dpr, cell), [dpr, cell]);
}

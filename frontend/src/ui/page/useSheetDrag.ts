import { useRef, type PointerEvent } from 'react';
import { follow, letsGo, speed, type Point } from './sheetDrag';

const WINDOW_QUERY = '(min-width: 1024px)';

/** Lets the finger take the sheet by its head; the scrim lightens as it goes down. */
export function useSheetDrag(onClose: () => void) {
  const sheet = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const points = useRef<Point[]>([]);

  const move = (event: PointerEvent) => {
    if (!sheet.current || points.current.length === 0) return;
    points.current.push({ y: event.clientY, at: event.timeStamp });
    const pulled = follow(event.clientY - points.current[0].y);
    sheet.current.style.setProperty('--pull', `${pulled}px`);
    scrim.current?.style.setProperty('--lit', String(1 - Math.max(0, pulled) / sheet.current.offsetHeight));
  };

  const release = (event: PointerEvent, cancelled: boolean) => {
    const box = sheet.current;
    if (!box || points.current.length === 0) return;
    if (!cancelled) points.current.push({ y: event.clientY, at: event.timeStamp });
    const pulled = follow(event.clientY - points.current[0].y);
    const closes = !cancelled && letsGo({ pulled, height: box.offsetHeight, speed: speed(points.current) });
    points.current = [];
    for (const [node, name, from] of [[box, '--pull', '--pull-from'], [scrim.current, '--lit', '--lit-from']] as const) {
      if (!node) continue;
      if (closes) node.style.setProperty(from, node.style.getPropertyValue(name));
      node.style.removeProperty(name);
      node.style.removeProperty('transition');
      // A screen that is busy refuses to close: its next way out then starts from the top.
      if (closes) requestAnimationFrame(() => { if (box.dataset.state === 'open') node.style.removeProperty(from); });
    }
    if (closes) onClose();
  };

  return {
    sheet,
    scrim,
    head: {
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        if (!event.isPrimary || event.button !== 0 || window.matchMedia?.(WINDOW_QUERY).matches) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        points.current = [{ y: event.clientY, at: event.timeStamp }];
        sheet.current?.style.setProperty('transition', 'none');
        scrim.current?.style.setProperty('transition', 'none');
      },
      onPointerMove: move,
      onPointerUp: (event: PointerEvent) => release(event, false),
      onPointerCancel: (event: PointerEvent) => release(event, true),
    },
  };
}

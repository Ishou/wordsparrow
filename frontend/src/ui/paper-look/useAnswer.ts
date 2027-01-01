import { useEffect, useRef, useState, type RefObject } from 'react';
import { play, reducedMotion, type Timing } from '@/ui/lib/motion';
import { onSpot, useTouched } from '@/ui/lib/useTouched';
import type { Moves } from './sceneMoves';

/** How long the calm picture stays where nothing may move. */
const CALM_MS = 2400;
type Answer<Kind extends string> = { readonly kind: Kind; readonly calm: boolean } | null;

/** What a spot of the garden answers to a touch, one at a time; nothing is drawn before, nor left behind. */
export function useAnswer<Kind extends string>(spot: RefObject<SVGRectElement | null>, pick: () => Kind, moves: Moves, times: (kind: Kind) => number): readonly [Answer<Kind>, RefObject<SVGGElement | null>] {
  const [answer, setAnswer] = useState<Answer<Kind>>(null);
  const shown = useRef<SVGGElement>(null);
  useTouched(spot, onSpot, () => setAnswer((now) => now ?? { kind: pick(), calm: reducedMotion() }));
  useEffect(() => {
    if (!answer) return;
    const over = () => setAnswer(null);
    if (answer.calm) {
      const timer = setTimeout(over, CALM_MS);
      return () => clearTimeout(timer);
    }
    const timing: Timing = { duration: 'fete', times: times(answer.kind) };
    const parts = [...(shown.current?.querySelectorAll<SVGElement>('[data-move]') ?? [])];
    void Promise.allSettled(parts.map((part) => play(part, 'wink', moves[part.dataset.move!]!.frames, timing)?.finished)).then(over);
  }, [answer, moves, times]);
  return [answer, shown];
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { css } from 'styled-system/css';
import { ms, play } from '@/ui/lib/motion';

// Time to read a few words.
const READ_MS = 2200;

// Over the foot of the grid, where it hides neither the clue nor its letters; on a computer, in line with the other messages.
const place = css({ position: 'absolute', left: 0, right: 0, bottom: 'calc(100% - 4px)', zIndex: 2, display: 'flex', justifyContent: 'center', pointerEvents: 'none', '@media (min-width: 1024px) and (pointer: fine)': { position: 'static', width: '100%' }, _thumbKeys: { _lyingTablet: { insetInline: 'calc(var(--half) + 20px)', bottom: '10px' } }, _lying: { right: 'var(--beside-grid)', bottom: '10px' } });
const pill = css({ maxWidth: 'calc(100% - 24px)', margin: 0, padding: '9px 16px', borderRadius: '18px', bg: 'ws.surface', color: 'ws.text', fontSize: '15px', fontWeight: 'bold', lineHeight: '20px', textAlign: 'center', boxShadow: '0 6px 16px -8px rgba(20,40,50,0.6)' });

/** A few words to the player, which go away by themselves. */
export function useNotice() {
  const [said, setSaid] = useState<{ readonly text: string; readonly turn: number; readonly readMs: number } | null>(null);
  const pillRef = useRef<HTMLParagraphElement>(null);
  const say = useCallback((text: string, readMs: number = READ_MS) => setSaid((before) => ({ text, readMs, turn: (before?.turn ?? 0) + 1 })), []);
  useEffect(() => {
    if (!said) return;
    play(pillRef.current, 'said', [{ opacity: 0 }, { opacity: 1 }], { duration: 'geste' });
    let gone = 0;
    const read = window.setTimeout(() => {
      play(pillRef.current, 'said', [{ opacity: 1 }, { opacity: 0 }], { duration: 'geste', easing: 'part' });
      gone = window.setTimeout(() => setSaid(null), ms('geste'));
    }, said.readMs);
    return () => {
      window.clearTimeout(read);
      window.clearTimeout(gone);
    };
  }, [said]);
  const notice = <div className={place} role="status">{said ? <p key={said.turn} ref={pillRef} className={pill}>{said.text}</p> : null}</div>;
  return { notice, say };
}

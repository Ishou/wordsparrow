import { useEffect, useRef, useState } from 'react';
import { css } from 'styled-system/css';
import { BLOSSOM } from '@/design-system';
import { play } from '@/ui/lib/motion';

// A flower gains its petals while « Vérifier » rests.

const containerStyles = css({
  display: 'inline-flex',
  alignItems: 'center',
  gap: '5px',
  fontFamily: 'wsUi',
  fontWeight: 'black',
  fontSize: '13px',
  lineHeight: '15px',
  color: 'ws.text',
  userSelect: 'none',
  whiteSpace: 'nowrap',
  '@media (min-width: 1024px) and (pointer: fine)': { fontSize: '15px', lineHeight: 'inherit' },
});

const flower = css({ width: '22px', height: '22px', flexShrink: 0, overflow: 'visible', '@media (max-width: 359px)': { display: 'none' } });
const bare = css({ fill: 'color-mix(in srgb, currentColor 18%, transparent)' });
const grown = css({ fill: 'ws.sakura' });
const heart = css({ fill: 'ws.or' });
const PETALS = [0, 72, 144, 216, 288];

// Visually hidden but announced; carries only transition-level text, never the per-second countdown.
const srOnlyStyles = css({
  position: 'absolute',
  width: '1px',
  height: '1px',
  padding: 0,
  margin: '-1px',
  overflow: 'hidden',
  clip: 'rect(0,0,0,0)',
  whiteSpace: 'nowrap',
  border: 0,
});

export interface AssistCooldownProps {
  readonly visible: boolean;
  /** Live seconds until the next allowed action. */
  readonly secondsRemaining: number | null;
  /** Cooldown duration in seconds; shared out between the petals. */
  readonly intervalSeconds: number;
  /** The time left, e.g. "Dans 12 min". */
  readonly label: string;
  /** What comes back then, for those who do not see the button go. */
  readonly what?: string;
  /** SR announcement once `secondsRemaining` reaches 0. */
  readonly availableAnnouncement: string;
}

/** Minutes still to wait: a clock that runs would call for the eye for half an hour. */
export const minutesLeft = (seconds: number | null): number => Math.max(1, Math.ceil((seconds ?? 0) / 60));

export function AssistCooldown({
  visible,
  secondsRemaining,
  intervalSeconds,
  label,
  what,
  availableAnnouncement,
}: AssistCooldownProps) {
  const available = (secondsRemaining ?? 0) <= 0;

  // Announce only at meaningful transitions (appears / becomes available), never on each ticker second (ADR-0050).
  const [announcement, setAnnouncement] = useState('');
  useEffect(() => {
    if (!visible) {
      setAnnouncement('');
      return;
    }
    setAnnouncement(available ? availableAnnouncement : '');
  }, [visible, available, availableAnnouncement]);

  const waited = Math.min(1, Math.max(0, 1 - (secondsRemaining ?? 0) / intervalSeconds));
  // The last petal opens before the wait ends, or nobody would see the whole flower.
  const petals = Math.min(PETALS.length, Math.floor(waited * (PETALS.length + 1)));
  const lastPetal = useRef<SVGPathElement>(null);
  const shown = useRef(petals);
  useEffect(() => {
    if (petals > shown.current) play(lastPetal.current, 'grow', [{ transform: 'scale(0)' }, { transform: 'none' }], { duration: 'eclosion', easing: 'rebond' });
    shown.current = petals;
  }, [petals]);

  if (!visible) return null;

  return (
    <span className={containerStyles} data-testid="assist-cooldown">
      {available ? null : (
        <>
          <svg className={flower} viewBox="-12 -12 24 24" aria-hidden="true">
            {PETALS.map((angle, i) => (
              <g key={angle} transform={`rotate(${angle})`}>
                <path className={bare} d={BLOSSOM.petal} />
                {i < petals ? <path ref={i === petals - 1 ? lastPetal : undefined} data-petal="" className={grown} d={BLOSSOM.petal} /> : null}
              </g>
            ))}
            <path className={heart} d={BLOSSOM.heart} />
          </svg>
          <span>{what ? <span className={srOnlyStyles}>{what} </span> : null}{label}</span>
        </>
      )}
      <span
        className={srOnlyStyles}
        data-testid="assist-cooldown-status"
        role="status"
        aria-live="polite"
      >
        {announcement}
      </span>
    </span>
  );
}

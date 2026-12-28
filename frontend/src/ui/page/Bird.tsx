import { css } from 'styled-system/css';

// Its dark green would vanish on a card at night.
const tail = css({ fill: 'ws.text' });

/** The site's bird, standing still. Decoration only. */
export function Bird({ width }: { readonly width: number }) {
  return (
    <svg width={width} height={width * 0.8} viewBox="-30 -20 60 40" aria-hidden="true">
      <path d="M-23 -2 L-8 1 L-12 12 Z" className={tail} />
      <path d="M-10 12 C-16 9 -16 -2 -11 -8 C-6 -14 3 -15 10 -11 C14 -9 17 -5 17 -1 L25 -3 L17 2 C17 9 11 15 3 15 C-2 15 -7 14 -10 12 Z" fill="#D45D83" />
      <path d="M-4 -2 C3 -3 9 1 10 8 C3 9 -3 6 -4 -2 Z" fill="#BE4970" />
      <path d="M-8 10 C-5 13 0 13 4 12 C1 15 -5 15 -8 10 Z" fill="#F6C9D7" />
      <path d="M17 -2 L26 -.5 L17 1.5 Z" fill="#D8C77A" />
      <circle cx="12.5" cy="-2.5" r="2.4" fill="#fff" />
      <circle cx="13" cy="-2.3" r="1.3" fill="#214B40" />
    </svg>
  );
}

import type { CSSProperties } from 'react';
import { Garden } from './Garden';
import { PaperPavilion } from './PaperPavilion';
import { HOUSES } from './pavilionMoves';

/** The garden with what lives in it, for whoever touches the house. */
export function LivingGarden({ view, className, style }: { readonly view: 'phone' | 'wide'; readonly className?: string; readonly style?: CSSProperties }) {
  return <Garden view={view} className={className} style={style}><PaperPavilion house={HOUSES[view]} /></Garden>;
}

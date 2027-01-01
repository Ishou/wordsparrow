import type { CSSProperties } from 'react';
import { Garden } from './Garden';
import { PaperPavilion } from './PaperPavilion';
import { PaperStream } from './PaperStream';
import { HOUSES } from './pavilionMoves';
import { STREAMS } from './streamMoves';

/** The garden with what lives in it, for whoever touches the house or the water. */
export function LivingGarden({ view, className, style }: { readonly view: 'phone' | 'wide'; readonly className?: string; readonly style?: CSSProperties }) {
  return <Garden view={view} className={className} style={style}><PaperPavilion house={HOUSES[view]} /><PaperStream stream={STREAMS[view]} /></Garden>;
}

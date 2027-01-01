import type { ReactNode } from 'react';
import { css, cx } from 'styled-system/css';
import { BirdShapes } from './Bird';

// With the bird, as tall as the screen leaves it and no more: a scrollbar that comes or goes would move the page.
const place = css({ position: 'relative', width: 'min(100%, calc(var(--picture-max, 100dvh) * 1.04))', marginInline: 'auto', containerType: 'inline-size', userSelect: 'none' });
const board = css({ display: 'grid', gap: '0.9cqw', padding: '1.5cqw', borderRadius: '2.4cqw', bg: 'ws.popBoard', fontSize: '4.3cqw', boxShadow: 'wsCard' });
const underBird = css({ paddingTop: '12cqw' });
const standing = css({ position: 'absolute', zIndex: 1, top: 0, right: '5cqw', width: '17cqw', overflow: 'visible' });

/** A few large cells on their board, seen from above, with room for the bird on its edge. Decoration: the words around it carry the facts. */
export function FlatBoard({ columns, bird, className, children }: { readonly columns: number; readonly bird: 'stands' | 'awaited' | 'none'; readonly className?: string; readonly children: ReactNode }) {
  return (
    <div data-picture="" className={cx(place, className)} aria-hidden="true">
      <div className={cx(bird !== 'none' && underBird)}>
        {bird === 'stands' ? <svg className={standing} viewBox="-30 -24 60 48"><BirdShapes mirrored /></svg> : null}
        <div className={board} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>{children}</div>
      </div>
    </div>
  );
}

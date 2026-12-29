import { SparrowShapes } from '@/design-system';

/** The bird's shapes, around its own centre, to place in any drawing. */
export function BirdShapes() {
  return <SparrowShapes perched tail="var(--colors-ws-text)" />;
}

/** The site's bird, standing still. Decoration only. */
export function Bird({ width }: { readonly width: number }) {
  return (
    <svg width={width} height={width * 0.8} viewBox="-30 -24 60 48" aria-hidden="true">
      <BirdShapes />
    </svg>
  );
}

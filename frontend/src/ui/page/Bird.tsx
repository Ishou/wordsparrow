import { SparrowShapes, type SparrowShapesProps } from '@/design-system';

type BirdShapesProps = Pick<SparrowShapesProps, 'pose' | 'mirrored'>;

/** The bird's shapes, around its own centre, to place in any drawing. */
export function BirdShapes(props: BirdShapesProps) {
  return <SparrowShapes perched tail="var(--colors-ws-text)" {...props} />;
}

/** The site's bird, never in a frame (ADR-0138). Decoration only. */
export function Bird({ width, ...shapes }: BirdShapesProps & { readonly width: number }) {
  return (
    <svg width={width} height={width * 0.8} viewBox="-30 -24 60 48" overflow="visible" aria-hidden="true">
      <BirdShapes {...shapes} />
    </svg>
  );
}

import { useId } from 'react';
import { awayFromLight, castAt, litEdge, SHADOWS } from '@/design-system';

// A low sun casts far: copies close enough to read as one thick sheet, not as steps.
const STEPS = [0.25, 0.5, 0.75, 1];

export interface PaperLayerProps {
  /** Id of a path without a fill. */
  readonly shape: string;
  readonly fill: string;
  /** Distance to the sheet behind: 0 lies flat, 1 is a card, more is close to us. */
  readonly height?: number;
  /** Places the shape without turning or scaling its light. */
  readonly transform?: string;
  /** Another colour for the edge in the light. */
  readonly edge?: string;
}

/** A sheet cut in a shape already in the drawing: its shadow, its light edge, its flat colour. */
export function PaperLayer({ shape, fill, height = 1, transform, edge = litEdge(fill) }: PaperLayerProps) {
  const cut = <use href={`#${shape}`} transform={transform} />;
  return (
    <>
      {height > 0 ? <g style={SHADOWS}>{STEPS.map((step) => <g key={step} style={castAt(step * height)}>{cut}</g>)}</g> : null}
      <g style={{ fill: edge }}>{cut}</g>
      <g style={{ fill, ...awayFromLight(0.9, 0.9) }}>{cut}</g>
    </>
  );
}

/** The same with a shape of its own. */
export function PaperSheet({ d, ...layer }: Omit<PaperLayerProps, 'shape'> & { readonly d: string }) {
  const id = useDrawingId();
  return (
    <>
      <defs><path id={id} d={d} /></defs>
      <PaperLayer shape={id} {...layer} />
    </>
  );
}

/** Starts the ids of one drawing: two copies on a page never share one. */
export function useDrawingId(): string {
  return `p${useId().replace(/\W/g, '')}`;
}

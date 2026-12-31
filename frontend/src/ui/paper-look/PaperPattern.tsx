// One matter, one pattern (ADR-0138): waves are water, the hemp leaf is ground, arrow feathers are the bird's wing, rings are left for cards.
const PATTERNS = {
  waves: { width: 24, height: 12, line: 1.1, d: 'M-10.5 6.1A12 12 0 0 1 10.5 6.1M-6.6 7.3A8.2 8.2 0 0 1 6.6 7.3M-3.5 9.5A4.3 4.3 0 0 1 3.5 9.5M13.5 6.1A12 12 0 0 1 34.5 6.1M17.4 7.3A8.2 8.2 0 0 1 30.6 7.3M20.5 9.5A4.3 4.3 0 0 1 27.5 9.5M1.5 0.1A12 12 0 0 1 22.5 0.1M5.4 1.3A8.2 8.2 0 0 1 18.6 1.3M8.5 3.5A4.3 4.3 0 0 1 15.5 3.5M1.5 12.1A12 12 0 0 1 22.5 12.1M5.4 13.3A8.2 8.2 0 0 1 18.6 13.3' },
  hemp: { width: 26, height: 45, line: 1, d: 'M0 0H26M0 22.5H26M0 0L26 45M26 0L0 45M0 0V45M26 0V45M13 7.5V37.5M0 0L13 7.5L26 0M0 45L13 37.5L26 45M0 15L13 22.5L0 30M26 15L13 22.5L26 30' },
  feathers: { width: 20, height: 20, line: 0, d: 'M0 0L5 4V14L0 10zM10 0L5 4V14L10 10zM10-10L15-6V4L10 0zM20-10L15-6V4L20 0zM10 10L15 14V24L10 20zM20 10L15 14V24L20 20z' },
  rings: { width: 24, height: 24, line: 0.7, d: 'M12 0A12 12 0 0 1 0 12M12 0A12 12 0 0 0 24 12M12 24A12 12 0 0 0 0 12M12 24A12 12 0 0 1 24 12M12 0A12 12 0 0 0 0 12A12 12 0 0 0 12 24A12 12 0 0 0 24 12A12 12 0 0 0 12 0' },
} as const;

export type PaperPatternName = keyof typeof PATTERNS;

export interface PaperPatternProps {
  readonly id: string;
  readonly name: PaperPatternName;
  /** Width of one motif, in units of the drawing. */
  readonly size: number;
  readonly color?: string;
  /** How much of the veil shows; follows the hour when left out. */
  readonly veil?: number;
}

/** A pattern to fill a shape with, over its sheet; `color` is a veil, so that one drawing suits every ground. */
export function PaperPattern({ id, name, size, color = '#FFF', veil }: PaperPatternProps) {
  const { width, height, line, d } = PATTERNS[name];
  return (
    <pattern id={id} width={width} height={height} patternUnits="userSpaceOnUse" patternTransform={`scale(${+(size / width).toFixed(3)})`}>
      <path d={d} fill={line ? 'none' : color} stroke={line ? color : undefined} strokeWidth={line || undefined} style={{ opacity: veil ?? (name === 'waves' ? 'var(--paper-water-motif)' : 'var(--paper-motif)') }} />
    </pattern>
  );
}

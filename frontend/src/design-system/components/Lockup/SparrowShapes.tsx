const INK = '#214B40';

export interface SparrowShapesProps {
  /** Any CSS colour. Follow the text beside the bird: a dark tail vanishes at night. */
  readonly tail: string;
  /** Standing somewhere, with its feet and pale belly, too fine for the logo. */
  readonly perched?: boolean;
}

/** The sparrow, a grid cell with a beak, around its own centre. The one drawing behind the logo and the mascot. */
export function SparrowShapes({ tail, perched = false }: SparrowShapesProps) {
  return (
    <>
      {perched ? <path d="M-3.6 11 V15 M-5.8 15.2 H-1.2 M4.6 10 V15 M2.4 15.2 H7" fill="none" stroke="#D9B44A" strokeWidth="1.7" strokeLinecap="round" /> : null}
      <g transform="translate(0 -1.6) rotate(-8)">
        <path d="M-24.5 -3.5 L-11 -1 L-11 8.6 Z" strokeWidth="2" strokeLinejoin="round" style={{ fill: tail, stroke: tail }} />
        <path d="M13 -6.9 L22.6 -2.5 L13 1.9 Z" fill="#E3C65A" stroke="#E3C65A" strokeWidth="1.4" strokeLinejoin="round" />
        <rect x="-14" y="-14.5" width="28" height="28" rx="8" fill="#D45D83" />
        {perched ? <path d="M-6.5 9.8 C-2 11.9 6 11.6 10.6 6 C9.8 10.4 7.6 12 4.6 12 H-1 C-3.6 12 -5.4 11.2 -6.5 9.8 Z" fill="#F6C9D7" /> : null}
        <path d="M5.4 1.4 C5.4 6 0.6 8.6 -11 8 C-9 2 -5 -3 0.4 -3 C3.6 -3 5.4 -1.2 5.4 1.4 Z" fill="#B5416A" />
        <circle cx="7.6" cy="-6.4" r="3.3" fill="#fff" />
        <circle cx="8.2" cy="-6.2" r="1.9" fill={INK} />
      </g>
    </>
  );
}

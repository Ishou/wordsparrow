// Inline SVG icon set used by the toolbar / pills.
//
// Hand-rolled (no icon-library dep) so we keep the brand brief's exact
// stroke weights and the icons stay single-colour via `currentColor`. All
// icons take a 24×24 viewBox; the rendered size is driven by the parent
// (IconButton sets a 1em font-size; pills set width/height directly).

export interface IconProps {
  readonly className?: string;
}

const baseSvgProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  focusable: false as const,
};

export function HamburgerIcon({ className }: IconProps) {
  // Three stacked horizontal lines — mobile nav trigger.
  return (
    <svg {...baseSvgProps} className={className}>
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </svg>
  );
}

export function MoreIcon({ className }: IconProps) {
  // Three horizontal dots — overflow menu trigger.
  return (
    <svg {...baseSvgProps} className={className}>
      <circle cx="5" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

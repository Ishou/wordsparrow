import type { CSSProperties } from 'react';

type Hour = 'matin' | 'apresMidi' | 'soir' | 'nuit';
type LightVar =
  | '--paper-cast' | '--paper-cast-opacity' | '--paper-cast-x' | '--paper-cast-y' | '--paper-side' | '--paper-edge'
  | '--paper-petal' | '--paper-petal-fold' | '--paper-rose' | '--paper-rose-fold' | '--paper-cloud-0' | '--paper-cloud-1' | '--paper-cloud-2'
  | '--paper-tail-fold' | '--paper-motif' | '--paper-water-motif' | '--paper-night';

const DAY = {
  '--paper-side': '-1', '--paper-edge': '50%', '--paper-motif': '0.12', '--paper-water-motif': '0.5', '--paper-night': '0',
  '--paper-petal': '#FFF7F3', '--paper-petal-fold': '#FFDCE2', '--paper-rose': '#FFB6C5', '--paper-rose-fold': '#FF97AD',
  '--paper-cloud-0': '#E8708F', '--paper-cloud-1': '#F290A8', '--paper-cloud-2': '#FBBECB', '--paper-tail-fold': '#3C8A66',
};

/** What an ambience changes in the drawings besides the `scene*` colours: the light first, in units of the drawing. */
export const PAPER_LIGHT: Readonly<Record<Hour, Readonly<Record<LightVar, string>>>> = {
  matin: { ...DAY, '--paper-cast': '#0B3B33', '--paper-cast-opacity': '0.24', '--paper-cast-x': '7px', '--paper-cast-y': '3.9px', '--paper-side': '1' },
  apresMidi: { ...DAY, '--paper-cast': '#06332B', '--paper-cast-opacity': '0.3', '--paper-cast-x': '-3.4px', '--paper-cast-y': '4px' },
  soir: {
    ...DAY, '--paper-cast': '#3A0F2B', '--paper-cast-opacity': '0.34', '--paper-cast-x': '-7px', '--paper-cast-y': '2.8px',
    '--paper-petal': '#FFF0EC', '--paper-petal-fold': '#FFC9CF', '--paper-cloud-0': '#C2305B', '--paper-cloud-1': '#D94C74', '--paper-cloud-2': '#F08CA3',
  },
  nuit: {
    ...DAY, '--paper-cast': '#01100D', '--paper-cast-opacity': '0.5', '--paper-cast-x': '-4px', '--paper-cast-y': '4.4px', '--paper-edge': '30%', '--paper-motif': '0.08', '--paper-water-motif': '0.2',
    '--paper-petal': '#FFE6EA', '--paper-petal-fold': '#F9BFCB', '--paper-rose': '#F9A3B8', '--paper-rose-fold': '#EC7F9B', '--paper-cloud-0': '#A33A62', '--paper-cloud-1': '#C65479', '--paper-cloud-2': '#E07F9D',
    '--paper-tail-fold': '#A9CDB0', '--paper-night': '1',
  },
};

/** The afternoon wherever no other hour is set. */
export const paperLightCss = {
  ':root': PAPER_LIGHT.apresMidi,
  '[data-ambiance=matin]': PAPER_LIGHT.matin,
  '[data-ambiance=soir]': PAPER_LIGHT.soir,
  '[data-theme=dark]': PAPER_LIGHT.nuit,
};

/** A group of cast shadows: one opacity for all of them, so that they do not add up where they cross. */
export const SHADOWS: CSSProperties = { fill: 'var(--paper-cast)', opacity: 'var(--paper-cast-opacity)' };

/** Moves a shape to where it casts its shadow; `height` is its distance to the sheet behind. */
export function castAt(height: number): CSSProperties {
  return { transform: `translate(calc(var(--paper-cast-x) * ${height}), calc(var(--paper-cast-y) * ${height}))` };
}

/** Moves a shape away from the light by a fixed distance. A mirrored group sets `--paper-mirror` to -1, so that its light does not turn with it. */
export function awayFromLight(x: number, y: number): CSSProperties {
  return { transform: `translate(calc(var(--paper-side) * var(--paper-mirror, 1) * ${x}px), ${y}px)` };
}

/** The colour of a sheet where its edge takes the light. */
export function litEdge(fill: string): string {
  return `color-mix(in srgb, ${fill}, #FFFBEA var(--paper-edge))`;
}

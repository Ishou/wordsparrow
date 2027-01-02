import type { ReactElement } from 'react';
import type { DayBucket } from '@/domain/session/dayBucket';
import { t } from '@/ui/i18n';
import { BirdShapes } from '@/ui/page/Bird';

// ADR-0072: moon phase is deterministic (synodic formula, no network).

export function greetingForBucket(bucket: DayBucket): string {
  switch (bucket) {
    case 'matin':
      return t('home.greeting.matin.hi');
    case 'apresMidi':
      return t('home.greeting.apresMidi.hi');
    case 'soir':
      return t('home.greeting.soir.hi');
    case 'nuit':
      return t('home.greeting.nuit.hi');
  }
}

const SYNODIC = 29.530588853;
const KNOWN_NEW = Date.UTC(2000, 0, 6, 18, 14);

export function moonPhase(date: Date): number {
  const days = (date.getTime() - KNOWN_NEW) / 86400000;
  return (((days % SYNODIC) / SYNODIC) + 1) % 1;
}

// SVG path of the LIT portion of a moon of radius R at the given phase (0=new..0.5=full..1=new).
export function litPath(R: number, phase: number): string {
  const f = (1 - Math.cos(2 * Math.PI * phase)) / 2;
  const waxing = phase < 0.5;
  const rx = (R * Math.abs(2 * f - 1)).toFixed(2);
  const limbSweep = waxing ? 1 : 0;
  const termSweep = waxing ? (f > 0.5 ? 1 : 0) : f > 0.5 ? 0 : 1;
  return `M0 ${-R} A ${R} ${R} 0 0 ${limbSweep} 0 ${R} A ${rx} ${R} 0 0 ${termSweep} 0 ${-R} Z`;
}

// `p` prefix keeps SVG symbol ids unique when multiple banners coexist in the same document.
export function Defs({ p }: { readonly p: string }): ReactElement {
  return (
    <defs>
      <symbol id={`${p}bird`} viewBox="-32 -32 64 64">
        <BirdShapes />
      </symbol>
    </defs>
  );
}

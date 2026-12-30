import type { ReactElement } from 'react';
import { css } from 'styled-system/css';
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

// Whoever draws a flower where words pass over it may give it lighter or darker colours.
const petal = css({ fill: 'var(--petal, #F9E3EA)' });
const flush = css({ fill: 'var(--flush, #F3B6CC)' });
const heart = css({ fill: 'var(--heart, #D45D83)' });
const threads = css({ stroke: 'var(--heart, #B0466B)' });
const pollen = css({ fill: 'var(--pollen, #E9C84A)' });
const bud = css({ fill: 'var(--bud, #DE6E95)' });
const budTip = css({ fill: 'var(--petal, #F3B9CD)' });
const budCup = css({ fill: 'var(--wood, #7C5740)' });

// `p` prefix keeps SVG symbol ids unique when multiple banners coexist in the same document.
export function Defs({ p }: { readonly p: string }): ReactElement {
  return (
    <defs>
      <symbol id={`${p}bird`} viewBox="-32 -32 64 64">
        <BirdShapes />
      </symbol>
      <symbol id={`${p}blp`} viewBox="0 0 28 28">
        <path d="M14 13.5 C11.6 12.8 10 9.8 10.8 7 C11.3 5.2 12.6 5.8 14 6.8 C15.4 5.8 16.7 5.2 17.2 7 C18 9.8 16.4 12.8 14 13.5 Z" className={petal} />
      </symbol>
      <symbol id={`${p}bl`} viewBox="0 0 28 28">
        <use href={`#${p}blp`} />
        <use href={`#${p}blp`} transform="rotate(72 14 14)" />
        <use href={`#${p}blp`} transform="rotate(144 14 14)" />
        <use href={`#${p}blp`} transform="rotate(216 14 14)" />
        <use href={`#${p}blp`} transform="rotate(288 14 14)" />
        <circle cx="14" cy="14" r="4.4" className={flush} />
        <circle cx="14" cy="14" r="2.2" className={heart} />
        <g className={threads} strokeWidth="0.7" strokeLinecap="round">
          <line x1="14" y1="14" x2="14" y2="10.6" />
          <line x1="14" y1="14" x2="16.7" y2="12.4" />
          <line x1="14" y1="14" x2="15.9" y2="16.4" />
          <line x1="14" y1="14" x2="12.1" y2="16.4" />
          <line x1="14" y1="14" x2="11.3" y2="12.4" />
        </g>
        <g className={pollen}>
          <circle cx="14" cy="10.4" r="0.75" />
          <circle cx="16.8" cy="12.3" r="0.75" />
          <circle cx="15.9" cy="16.6" r="0.75" />
          <circle cx="12.1" cy="16.6" r="0.75" />
          <circle cx="11.2" cy="12.3" r="0.75" />
        </g>
      </symbol>
      <symbol id={`${p}bud`} viewBox="0 0 16 16">
        <ellipse cx="8" cy="6.6" rx="3.4" ry="4.4" className={bud} />
        <path d="M8 3.4 C6.4 3.4 5.2 5 5.2 7.4 C5.2 5.6 6.4 4.2 8 4.2 C9.6 4.2 10.8 5.6 10.8 7.4 C10.8 5 9.6 3.4 8 3.4 Z" className={budTip} opacity="0.7" />
        <path d="M5.7 8.8 C5.7 11.3 6.8 12.3 8 12.6 C9.2 12.3 10.3 11.3 10.3 8.8 Z" className={budCup} />
      </symbol>
      <symbol id={`${p}leaf`} viewBox="0 0 20 20">
        <path d="M2 18 C10 15 16 9 13 1 C5 4 -1 10 2 18 Z" fill="#B7DDC8" />
        <path d="M3 16 L12 3" stroke="#8FB6A1" strokeWidth="0.8" opacity="0.7" />
      </symbol>
    </defs>
  );
}

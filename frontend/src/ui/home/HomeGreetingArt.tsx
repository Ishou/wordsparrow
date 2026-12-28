import type { ReactElement } from 'react';
import type { DayBucket } from '@/domain/session/dayBucket';
import { t } from '@/ui/i18n';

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
      <symbol id={`${p}bird`} viewBox="0 0 64 64">
        <path d="M9 30 L24 33 L20 44 Z" fill="#214B40" />
        <path d="M22 44 C16 41 16 30 21 24 C26 18 35 17 42 21 C46 23 49 27 49 31 L57 29 L49 34 C49 41 43 47 35 47 C30 47 25 46 22 44 Z" fill="#D45D83" />
        <path d="M28 30 C35 29 41 33 42 40 C35 41 29 38 28 30 Z" fill="#BE4970" />
        <path d="M24 42 C27 45 32 45 36 44 C33 47 27 47 24 42 Z" fill="#F6C9D7" />
        <path d="M49 30 L58 31.5 L49 33.5 Z" fill="#D8C77A" />
        <circle cx="44.5" cy="29.5" r="2.4" fill="#fff" />
        <circle cx="45" cy="29.7" r="1.3" fill="#214B40" />
      </symbol>
      <symbol id={`${p}blp`} viewBox="0 0 28 28">
        <path d="M14 13.5 C11.6 12.8 10 9.8 10.8 7 C11.3 5.2 12.6 5.8 14 6.8 C15.4 5.8 16.7 5.2 17.2 7 C18 9.8 16.4 12.8 14 13.5 Z" fill="#F9E3EA" />
      </symbol>
      <symbol id={`${p}bl`} viewBox="0 0 28 28">
        <use href={`#${p}blp`} />
        <use href={`#${p}blp`} transform="rotate(72 14 14)" />
        <use href={`#${p}blp`} transform="rotate(144 14 14)" />
        <use href={`#${p}blp`} transform="rotate(216 14 14)" />
        <use href={`#${p}blp`} transform="rotate(288 14 14)" />
        <circle cx="14" cy="14" r="4.4" fill="#F3B6CC" />
        <circle cx="14" cy="14" r="2.2" fill="#D45D83" />
        <g stroke="#B0466B" strokeWidth="0.7" strokeLinecap="round">
          <line x1="14" y1="14" x2="14" y2="10.6" />
          <line x1="14" y1="14" x2="16.7" y2="12.4" />
          <line x1="14" y1="14" x2="15.9" y2="16.4" />
          <line x1="14" y1="14" x2="12.1" y2="16.4" />
          <line x1="14" y1="14" x2="11.3" y2="12.4" />
        </g>
        <g fill="#E9C84A">
          <circle cx="14" cy="10.4" r="0.75" />
          <circle cx="16.8" cy="12.3" r="0.75" />
          <circle cx="15.9" cy="16.6" r="0.75" />
          <circle cx="12.1" cy="16.6" r="0.75" />
          <circle cx="11.2" cy="12.3" r="0.75" />
        </g>
      </symbol>
      <symbol id={`${p}bud`} viewBox="0 0 16 16">
        <ellipse cx="8" cy="6.6" rx="3.4" ry="4.4" fill="#DE6E95" />
        <path d="M8 3.4 C6.4 3.4 5.2 5 5.2 7.4 C5.2 5.6 6.4 4.2 8 4.2 C9.6 4.2 10.8 5.6 10.8 7.4 C10.8 5 9.6 3.4 8 3.4 Z" fill="#F3B9CD" opacity="0.7" />
        <path d="M5.7 8.8 C5.7 11.3 6.8 12.3 8 12.6 C9.2 12.3 10.3 11.3 10.3 8.8 Z" fill="#7C5740" />
      </symbol>
      <symbol id={`${p}leaf`} viewBox="0 0 20 20">
        <path d="M2 18 C10 15 16 9 13 1 C5 4 -1 10 2 18 Z" fill="#B7DDC8" />
        <path d="M3 16 L12 3" stroke="#8FB6A1" strokeWidth="0.8" opacity="0.7" />
      </symbol>
    </defs>
  );
}

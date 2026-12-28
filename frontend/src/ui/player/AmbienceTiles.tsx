import { useId, type ReactNode } from 'react';
import { Check } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { ThemePreference } from '@/application/session/ThemeStore';
import type { DayBucket } from '@/domain/session/dayBucket';
import { cardPastWords } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';

const block = css({ padding: '8px 0 16px' });
const heading = css({ margin: '0 0 12px', fontSize: '16px', fontWeight: 'black' });
const tiles = css({ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '12px 10px' });
const option = css({
  position: 'relative',
  cursor: 'pointer',
  fontWeight: 'black',
  '& input': { position: 'absolute', inset: 0, width: '100%', height: '100%', margin: 0, opacity: 0, cursor: 'pointer' },
  '& [data-frame]': { position: 'relative', borderRadius: '14px', transition: 'box-shadow {durations.geste} {easings.arrive}' },
  '& [data-mark]': { display: 'none' },
  '@media (hover: hover) and (pointer: fine)': { '&:hover input:not(:checked) ~ [data-frame]': { boxShadow: '0 0 0 2.5px color-mix(in srgb, token(colors.ws.action) 45%, transparent)' } },
  '& input:checked ~ [data-frame]': { boxShadow: '0 0 0 2.5px token(colors.ws.action)' },
  '& input:checked ~ [data-frame] [data-mark]': { display: 'flex' },
  '& input:focus-visible ~ [data-frame]': { outline: '3px solid token(colors.ws.focus)', outlineOffset: '4px' },
});
const hourOption = css({ gridColumn: '1 / -1', fontSize: '15px', '& input:checked ~ [data-frame]': { bg: 'transparent' } });
const hourFrame = css({ display: 'flex', alignItems: 'center', gap: '12px', padding: '6px', borderRadius: '16px!', bg: 'ws.surfaceSoft' });
const strip = css({ display: 'flex', flex: 'none', width: '116px', height: '40px', borderRadius: '11px', overflow: 'hidden', '& svg': { flex: 1, minWidth: 0 } });
const skyOption = css({ fontSize: '12.5px', textAlign: 'center', whiteSpace: 'nowrap' });
const skyFrame = css({ height: '52px', marginBottom: '5px', '& > svg': { display: 'block', width: '100%', height: '100%', borderRadius: '14px' } });
const mark = css({ position: 'absolute', right: '-5px', top: '-5px', width: '22px', height: '22px', borderRadius: '50%', bg: 'ws.action', color: 'ws.onAction', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 0 2px token(colors.ws.surface)' });

const SKIES: Readonly<Record<DayBucket, ReadonlyArray<readonly [string, string]>>> = {
  matin: [['0', '#FBE3C4'], ['.56', '#FCEFD8'], ['1', '#DCEFE1']],
  apresMidi: [['0', '#8CC1E8'], ['.54', '#B4D9EF'], ['1', '#DDEFF2']],
  soir: [['0', '#E79C6E'], ['.55', '#D98A8E'], ['.86', '#C7A9C4']],
  nuit: [['0', '#1F3550'], ['1', '#2B2742']],
};

const RAYS = Array.from({ length: 8 }, (_, i) => i * 45);
const STARS = [[7, 16, 2], [48, 16, 1.4], [63, 29, 1.4], [52, 32, 2], [35, 35, 1.4], [67, 12, 1.4], [42, 5, 2]] as const;

const BODIES: Readonly<Record<DayBucket, ReactNode>> = {
  matin: (
    <g fill="#F7C877">
      <circle cx="35" cy="26" r="21" opacity=".18" />
      <circle cx="35" cy="26" r="15.5" opacity=".34" />
      <circle cx="35" cy="26" r="11" fill="#F8CE86" />
    </g>
  ),
  apresMidi: (
    <g transform="translate(35 26)">
      <g stroke="#F0B65A" strokeWidth="1.7" strokeLinecap="round" opacity=".7">
        {RAYS.map((angle) => <line key={angle} x1="14.7" x2="18.9" transform={`rotate(${angle})`} />)}
      </g>
      <circle r="11.8" fill="#F4B048" />
    </g>
  ),
  soir: (
    <g fill="#F6C98C">
      <circle cx="35" cy="26" r="24.4" opacity=".22" />
      <circle cx="35" cy="26" r="16" opacity=".95" />
    </g>
  ),
  nuit: (
    <>
      {STARS.map(([x, y, r]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="#E9E2BD" />)}
      <circle cx="35" cy="26" r="17.6" fill="#F2ECD6" opacity=".07" />
      <path transform="translate(35 26)" d="M0 -11.3 A11.3 11.3 0 0 0 0 11.3 A8 11.3 0 0 0 0 -11.3Z" fill="#F2ECD6" />
    </>
  ),
};

function Sky({ ambience, children }: { readonly ambience: DayBucket; readonly children?: ReactNode }) {
  const id = useId();
  return (
    <svg viewBox="0 0 70 52" preserveAspectRatio={children ? 'xMidYMid meet' : 'none'} aria-hidden="true">
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="52">
        {SKIES[ambience].map(([offset, color]) => <stop key={offset} offset={offset} stopColor={color} />)}
      </linearGradient>
      <rect x="-70" y="-52" width="210" height="156" fill={`url(#${id})`} />
      {children}
    </svg>
  );
}

const AMBIENCES = ['matin', 'apresMidi', 'soir', 'nuit'] as const;

export interface AmbienceTilesProps {
  readonly value: ThemePreference;
  readonly onChange: (pref: ThemePreference) => void;
}

export function AmbienceTiles({ value, onChange }: AmbienceTilesProps) {
  const id = useId();
  const radio = (pref: ThemePreference) => (
    <input type="radio" name={id} value={pref} checked={value === pref} onChange={() => onChange(pref)} />
  );
  const checkMark = <span data-mark className={mark}><Check size={13} weight="bold" aria-hidden="true" /></span>;
  return (
    <div className={block}>
      <h3 id={`${id}-title`} className={heading}>{t('v2.reglages.ambience')}</h3>
      <div role="radiogroup" aria-labelledby={`${id}-title`} className={cx(tiles, cardPastWords)}>
        <label className={cx(option, hourOption)}>
          {radio('heure')}
          <div data-frame className={hourFrame}>
            <span className={strip}>{AMBIENCES.map((ambience) => <Sky key={ambience} ambience={ambience} />)}</span>
            {t('v2.reglages.ambience.heure')}
            {checkMark}
          </div>
        </label>
        {AMBIENCES.map((ambience) => (
          <label key={ambience} className={cx(option, skyOption)}>
            {radio(ambience)}
            <div data-frame className={skyFrame}>
              <Sky ambience={ambience}>{BODIES[ambience]}</Sky>
              {checkMark}
            </div>
            {t(`v2.reglages.ambience.${ambience}`)}
          </label>
        ))}
      </div>
    </div>
  );
}

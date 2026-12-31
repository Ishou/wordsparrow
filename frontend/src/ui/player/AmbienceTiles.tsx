import { useId, type ReactNode } from 'react';
import { Check } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { ThemePreference } from '@/application/session/ThemeStore';
import type { DayBucket } from '@/domain/session/dayBucket';
import { cardPastWords } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { mark, option } from './pictureTiles';

const block = css({ padding: '8px 0 16px' });
const heading = css({ margin: '0 0 12px', fontSize: '16px', fontWeight: 'black' });
// Four in a row, fewer once the text is large: their width follows the size of the names.
const tiles = css({ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(max(4.3em, 25% - 8px), 1fr))', fontSize: '12.5px', gap: '12px 10px' });
const hourOption = css({ gridColumn: '1 / -1', fontSize: '15px', '& input:checked ~ [data-frame]': { bg: 'transparent' } });
const hourFrame = css({ display: 'flex', alignItems: 'center', gap: '12px', padding: '6px', borderRadius: 'wsPictureLarge!', bg: 'ws.surfaceSoft' });
const strip = css({ display: 'flex', flex: 'none', width: '116px', height: '40px', borderRadius: '11px', overflow: 'hidden', '& svg': { flex: 1, minWidth: 0 } });
const skyOption = css({ textAlign: 'center', whiteSpace: 'nowrap' });
const skyFrame = css({ height: '52px', marginBottom: '5px', '& > svg': { display: 'block', width: '100%', height: '100%', borderRadius: 'wsPicture' } });

const SKIES: Readonly<Record<DayBucket, ReadonlyArray<readonly [string, string]>>> = {
  matin: [['0', 'var(--colors-ws-picture-matin-top)'], ['.56', 'var(--colors-ws-picture-matin-mid)'], ['1', 'var(--colors-ws-picture-matin-bottom)']],
  apresMidi: [['0', 'var(--colors-ws-picture-apres-midi-top)'], ['.54', 'var(--colors-ws-picture-apres-midi-mid)'], ['1', 'var(--colors-ws-picture-apres-midi-bottom)']],
  soir: [['0', 'var(--colors-ws-picture-soir-top)'], ['.55', 'var(--colors-ws-picture-soir-mid)'], ['.86', 'var(--colors-ws-picture-soir-bottom)']],
  nuit: [['0', 'var(--colors-ws-picture-nuit-top)'], ['1', 'var(--colors-ws-picture-nuit-bottom)']],
};

const RAYS = Array.from({ length: 8 }, (_, i) => i * 45);
const STARS = [[7, 16, 2], [48, 16, 1.4], [63, 29, 1.4], [52, 32, 2], [35, 35, 1.4], [67, 12, 1.4], [42, 5, 2]] as const;

const BODIES: Readonly<Record<DayBucket, ReactNode>> = {
  matin: (
    <g fill="var(--colors-ws-sun-low-halo)">
      <circle cx="35" cy="26" r="21" opacity=".18" />
      <circle cx="35" cy="26" r="15.5" opacity=".34" />
      <circle cx="35" cy="26" r="11" fill="var(--colors-ws-sun-low)" />
    </g>
  ),
  apresMidi: (
    <g transform="translate(35 26)">
      <g stroke="var(--colors-ws-sun-rays)" strokeWidth="1.7" strokeLinecap="round" opacity=".7">
        {RAYS.map((angle) => <line key={angle} x1="14.7" x2="18.9" transform={`rotate(${angle})`} />)}
      </g>
      <circle r="11.8" fill="var(--colors-ws-sun-high)" />
    </g>
  ),
  soir: (
    <g fill="var(--colors-ws-sun-setting)">
      <circle cx="35" cy="26" r="24.4" opacity=".22" />
      <circle cx="35" cy="26" r="16" opacity=".95" />
    </g>
  ),
  nuit: (
    <>
      {STARS.map(([x, y, r]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="var(--colors-ws-star)" />)}
      <circle cx="35" cy="26" r="17.6" fill="var(--colors-ws-moon)" opacity=".07" />
      <path transform="translate(35 26)" d="M0 -11.3 A11.3 11.3 0 0 0 0 11.3 A8 11.3 0 0 0 0 -11.3Z" fill="var(--colors-ws-moon)" />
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

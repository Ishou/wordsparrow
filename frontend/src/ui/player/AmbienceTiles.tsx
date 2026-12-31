import { useId } from 'react';
import { Check } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { ThemePreference } from '@/application/session/ThemeStore';
import type { DayBucket } from '@/domain/session/dayBucket';
import { cardPastWords } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { PaperSheet } from '@/ui/paper-look/PaperSheet';
import { PaperSkyShapes } from '@/ui/paper-look/PaperSky';
import { mark, option } from './pictureTiles';

const block = css({ padding: '8px 0 16px' });
const heading = css({ margin: '0 0 12px', fontSize: '16px', fontWeight: 'black' });
// Four in a row, fewer once the text is large: their width follows the size of the names.
const tiles = css({ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(max(4.3em, 25% - 8px), 1fr))', fontSize: '12.5px', gap: '12px 10px' });
const hourOption = css({ gridColumn: '1 / -1', fontSize: '15px', '& input:checked ~ [data-frame]': { bg: 'transparent' } });
const hourFrame = css({ display: 'flex', alignItems: 'center', gap: '12px', padding: '6px', borderRadius: 'wsPictureLarge!', bg: 'ws.surfaceSoft' });
const strip = css({ display: 'flex', flex: 'none', width: '116px', height: '40px', borderRadius: 'wsPicture', overflow: 'hidden', '& svg': { flex: 1, minWidth: 0 } });
const skyOption = css({ textAlign: 'center', whiteSpace: 'nowrap' });
const skyFrame = css({ height: '52px', marginBottom: '5px', '& > svg': { display: 'block', width: '100%', height: '100%', borderRadius: 'wsPicture' } });

const HILLS = {
  tile: { far: 'M-60 34C-46.5 34-43.5 36-30 36C-18.3 36-15.7 37.4-4 37.4C7.5 37.4 10.1 32.2 21.6 32.2C34.6 32.2 37.4 38.5 50.4 38.5C61.9 38.5 64.5 31.2 76 31.2C89.5 31.2 92.5 36 106 36C121.3 36 124.7 33 140 33V60H-60z', near: 'M-60 43C-46.5 43-43.5 41-30 41C-18.3 41-15.7 44.7-4 44.7C9.1 44.7 12.1 41.6 25.2 41.6C36.5 41.6 39.1 37.4 50.4 37.4C61.9 37.4 64.5 40.6 76 40.6C89.5 40.6 92.5 42 106 42C121.3 42 124.7 40 140 40V60H-60z' },
  strip: { far: 'M-4 28.8C1.7 28.8 3 24.8 8.7 24.8C13.9 24.8 15.1 29.6 20.3 29.6C26 29.6 27.3 24 33 24V44H-4z', near: 'M-4 34.4C2.4 34.4 3.8 32 10.1 32C14.7 32 15.7 28.8 20.3 28.8C26 28.8 27.3 31.2 33 31.2V44H-4z' },
};
// Told apart by height, size and shape before colour: rising, high, setting on the other side, a crescent.
const BODIES: Readonly<Record<DayBucket, Readonly<Record<keyof typeof HILLS, string>>>> = {
  matin: { tile: 'translate(21.6 32.2) scale(0.38)', strip: 'translate(8.7 24.8) scale(0.29)' },
  apresMidi: { tile: 'translate(32.4 12.5) scale(0.23)', strip: 'translate(13 9.6) scale(0.17)' },
  soir: { tile: 'translate(62 32.2) scale(0.48)', strip: 'translate(17.4 24.8) scale(0.37)' },
  nuit: { tile: 'translate(26 18.7) scale(0.34)', strip: 'translate(10.4 14.4) scale(0.26)' },
};

function Pavilion() {
  return (
    <>
      <path d="M41.8 31.5h18.7v7H41.8z" style={{ fill: 'var(--colors-ws-scene-wall)' }} />
      <path d="M41.8 33v5.6M48 33v5.6M54.3 33v5.6M60.5 33v5.6" fill="none" strokeWidth="0.7" style={{ stroke: 'var(--colors-ws-scene-bark)' }} />
      <path d="M40.5 38h21.3v1.6H40.5z" style={{ fill: 'var(--colors-ws-scene-bark)' }} />
      <PaperSheet d="M39.4 33.3Q44 32.4 46.3 28.9V27.6H56V28.9Q58.3 32.4 62.9 33.3Q60.5 34 57.9 34H44.4Q41.8 34 39.4 33.3z" fill="var(--colors-ws-scene-roof)" height={0.2} />
    </>
  );
}

/** The garden at one hour, whose light and colours it keeps (`pictureHours`). */
function Moment({ hour, format }: { readonly hour: DayBucket; readonly format: keyof typeof HILLS }) {
  const { far, near } = HILLS[format];
  return (
    <svg data-picture-hour={hour} viewBox={format === 'tile' ? '0 0 72 52' : '0 0 29 40'} aria-hidden="true">
      <rect x="-60" y="-52" width="200" height="156" style={{ fill: 'var(--colors-ws-sky-top)' }} />
      <g transform={BODIES[hour][format]}><PaperSkyShapes /></g>
      <PaperSheet d={far} fill="var(--colors-ws-scene-hill-mid)" height={0.15} />
      <PaperSheet d={near} fill="var(--colors-ws-scene-bank)" height={0.15} />
      {format === 'tile' ? <Pavilion /> : null}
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
  const checkMark = <span data-mark className={mark}><Check size={14} weight="bold" aria-hidden="true" /></span>;
  return (
    <div className={block}>
      <h3 id={`${id}-title`} className={heading}>{t('v2.reglages.ambience')}</h3>
      <div role="radiogroup" aria-labelledby={`${id}-title`} className={cx(tiles, cardPastWords)}>
        <label className={cx(option, hourOption)}>
          {radio('heure')}
          <div data-frame className={hourFrame}>
            <span className={strip}>{AMBIENCES.map((ambience) => <Moment key={ambience} hour={ambience} format="strip" />)}</span>
            {t('v2.reglages.ambience.heure')}
            {checkMark}
          </div>
        </label>
        {AMBIENCES.map((ambience) => (
          <label key={ambience} className={cx(option, skyOption)}>
            {radio(ambience)}
            <div data-frame className={skyFrame}>
              <Moment hour={ambience} format="tile" />
              {checkMark}
            </div>
            {t(`v2.reglages.ambience.${ambience}`)}
          </label>
        ))}
      </div>
    </div>
  );
}

import { useId, useState } from 'react';
import { Vibrate } from '@phosphor-icons/react';
import { css } from 'styled-system/css';
import { VIBRATION_CHOICES, type Vibration, type VibrationChoice } from '@/application/session/Vibration';
import { t } from '@/ui/i18n';
import { RowFace } from './SettingsRow';

const block = css({ padding: '11px 0 16px' });
const face = css({ display: 'flex', alignItems: 'center', gap: '14px' });
const track = css({ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '4px', marginTop: '10px', padding: '4px', borderRadius: 'wsTrack', bg: 'ws.surfaceSoft' });
const option = css({
  position: 'relative', display: 'flex', minHeight: '44px', cursor: 'pointer', fontSize: '13.5px', fontWeight: 'black', lineHeight: '17px', textAlign: 'center',
  '& input': { position: 'absolute', inset: 0, width: '100%', height: '100%', margin: 0, opacity: 0, cursor: 'pointer' },
  '& > span': { flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '4px', borderRadius: 'wsPicture', transition: 'background-color {durations.geste} {easings.arrive}' },
  '& input:checked + span': { bg: 'ws.action', color: 'ws.onAction', boxShadow: 'calc(var(--paper-side) * 2px) 2px 0 token(colors.ws.shade)' },
  '& input:focus-visible + span': { outline: '3px solid token(colors.ws.focus)', outlineOffset: '2px' },
});

/** What vibrates while playing; applies and is kept at once. */
export function VibrationRow({ vibration }: { readonly vibration: Vibration }) {
  const id = useId();
  const [chosen, setChosen] = useState(() => vibration.load());
  const change = (choice: VibrationChoice) => {
    vibration.set(choice);
    setChosen(choice);
  };
  return (
    <div className={block}>
      <div className={face}><RowFace icon={Vibrate} tone="or" label={<span id={id}>{t('v2.reglages.vibration.label')}</span>} /></div>
      <div role="radiogroup" aria-labelledby={id} className={track}>
        {VIBRATION_CHOICES.map((choice) => (
          <label key={choice} className={option}>
            <input type="radio" name={id} value={choice} checked={chosen === choice} onChange={() => change(choice)} />
            <span>{t(`v2.reglages.vibration.${choice}`)}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

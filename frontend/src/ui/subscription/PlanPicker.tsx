import { useRef } from 'react';
import { Check } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { focusable, sinks } from '@/ui/home/homeStyles';
import { t, type MessageKey } from '@/ui/i18n';

export type Cadence = 'mensuel' | 'annuel';

interface CadenceOption {
  readonly id: Cadence;
  readonly labelKey: MessageKey;
  readonly noteKey: MessageKey;
  readonly price: string;
  readonly suffixKey: MessageKey;
}

// Round prices only, TTC (ADR-0080); 20 €/an = two months off the monthly rate.
const CADENCES: ReadonlyArray<CadenceOption> = [
  { id: 'mensuel', labelKey: 'v2.abonnement.cadence.mensuel.label', noteKey: 'v2.abonnement.cadence.mensuel.note', price: '2 €', suffixKey: 'v2.abonnement.cadence.mensuel.suffix' },
  { id: 'annuel', labelKey: 'v2.abonnement.cadence.annuel.label', noteKey: 'v2.abonnement.cadence.annuel.note', price: '20 €', suffixKey: 'v2.abonnement.cadence.annuel.suffix' },
];

const selector = css({ display: 'flex', flexDirection: 'column', gap: '12px' });
// The veil also covers the border, which is there unseen until the plan is chosen.
const option = css({ '--veil-inset': '-3px', position: 'relative', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px', width: '100%', minHeight: '68px', padding: '10px 18px', border: '3px solid transparent', borderRadius: 'wsCard', bg: 'ws.surfaceSoft', color: 'ws.text', fontFamily: 'wsUi', textAlign: 'left', cursor: 'pointer' });
const chosen = css({ borderColor: 'ws.action', bg: 'ws.actionSoft' });
// The price goes under the words when large text leaves them less than this.
const words = css({ display: 'flex', flex: '1 1 5em', minWidth: 0, flexDirection: 'column' });
const label = css({ fontSize: '16.5px', fontWeight: 'black', lineHeight: '22px' });
const detail = css({ fontSize: '14px', fontWeight: 'bold', lineHeight: '19px', color: 'ws.textMuted' });
const price = css({ display: 'flex', flex: 'none', alignItems: 'baseline' });
const amount = css({ fontFamily: 'wsDisplay', fontSize: '23px', fontWeight: 'semibold' });
const tick = css({ position: 'absolute', top: '-10px', right: '-10px', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '26px', height: '26px', borderRadius: 'wsControlSmall', border: '2px solid token(colors.ws.surface)', bg: 'ws.action', color: 'ws.onAction' });

export function PlanPicker({ value, onChange }: { readonly value: Cadence; readonly onChange: (cadence: Cadence) => void }) {
  const buttonsRef = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndex = CADENCES.findIndex((option) => option.id === value);

  function focusIndex(next: number): void {
    const clamped = Math.max(0, Math.min(CADENCES.length - 1, next));
    buttonsRef.current[clamped]?.focus();
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number): void {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      const nextIndex = index === 0 ? CADENCES.length - 1 : index - 1;
      onChange(CADENCES[nextIndex].id);
      focusIndex(nextIndex);
      return;
    }
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      const nextIndex = index === CADENCES.length - 1 ? 0 : index + 1;
      onChange(CADENCES[nextIndex].id);
      focusIndex(nextIndex);
      return;
    }
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      onChange(CADENCES[index].id);
    }
  }

  return (
    <div className={selector} role="radiogroup" aria-label={t('v2.abonnement.selector.aria.group')}>
      {CADENCES.map((plan, index) => {
        const on = plan.id === value;
        return (
          <button
            key={plan.id}
            ref={(el) => { buttonsRef.current[index] = el; }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={index === activeIndex ? 0 : -1}
            className={cx(option, on && chosen, focusable, sinks)}
            onClick={() => onChange(plan.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            <span className={words}>
              <span className={label}>{t(plan.labelKey)}</span>
              <span className={detail}>{t(plan.noteKey)}</span>
            </span>
            <span className={price}>
              <span className={amount}>{plan.price}</span>
              <span className={detail}>{t(plan.suffixKey)}</span>
            </span>
            {on ? <span className={tick}><Check size={13} weight="bold" aria-hidden="true" /></span> : null}
          </button>
        );
      })}
    </div>
  );
}

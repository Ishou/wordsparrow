import { css } from 'styled-system/css';
import { DayCell } from './DayCell';
import type { WeekDay } from './homeModel';

// On the narrowest phones the row runs into the page margins so that each day stays 44 px wide.
const row = css({ display: 'flex', justifyContent: 'space-between', listStyle: 'none', margin: 0, padding: 0, '@media (max-width: 343px)': { marginInline: '-13px' } });
const col = css({ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', fontFamily: 'wsUi', fontSize: '12px', fontWeight: 'black', lineHeight: '16px', color: 'ws.skyText' });

export function WeekStrip({ days }: { readonly days: ReadonlyArray<WeekDay> }) {
  return (
    <ul className={row}>
      {days.map((day) => (
        <li key={day.iso} className={col}>
          <span aria-hidden="true">{day.letter}</span>
          <DayCell day={day} roomy />
        </li>
      ))}
    </ul>
  );
}

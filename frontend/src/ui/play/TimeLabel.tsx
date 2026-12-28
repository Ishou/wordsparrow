import { css } from 'styled-system/css';
import { t } from '@/ui/i18n';

const time = css({ flex: 'none', fontFamily: 'wsUi', fontWeight: 'black', fontVariantNumeric: 'tabular-nums', color: 'inherit' });

export function TimeLabel({ label }: { readonly label: string }) {
  return <span className={time} role="timer" aria-label={t('play.aria.timer', { time: label })}>{label}</span>;
}

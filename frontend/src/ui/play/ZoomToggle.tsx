import { ArrowsIn, ArrowsOut } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { focusable } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';

const round = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', width: '44px', height: '44px', marginLeft: 'auto', padding: 0, border: 0, borderRadius: '50%', bg: 'ws.surface', color: 'ws.text', cursor: 'pointer', '@media (min-width: 1024px) and (pointer: fine)': { bg: 'ws.surfaceSoft' } });

/** From the whole grid to a close view and back, for those who cannot pinch. */
export function ZoomToggle({ whole, onToggle }: { readonly whole: boolean; readonly onToggle: () => void }) {
  const Icon = whole ? ArrowsIn : ArrowsOut;
  return (
    <button
      type="button"
      className={cx(round, focusable)}
      aria-label={t(whole ? 'play.zoom.close' : 'play.zoom.whole')}
      // The cell keeps its cursor.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onToggle}
    >
      <Icon size={20} weight="bold" aria-hidden="true" />
    </button>
  );
}

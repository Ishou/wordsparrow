import { CornersIn, CornersOut } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { KeyboardKey } from '@/design-system';
import { focusable } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';

// Off a computer it lies on the dark ground, where the usual ring is lost.
const round = css({ '@media (max-width: 1023.98px), (pointer: coarse)': { '--ring': 'token(colors.ws.groundFocus)' }, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', width: '44px', height: '44px', padding: 0, border: 0, borderRadius: 'wsPlayButton', boxShadow: 'wsOnCard', bg: 'ws.surface', color: 'ws.text', cursor: 'pointer', '@media (min-width: 1024px) and (pointer: fine)': { marginLeft: 'auto', bg: 'ws.surfaceSoft' } });

export interface ZoomProps {
  readonly whole: boolean;
  readonly onToggle: () => void;
}

const labelOf = (whole: boolean) => t(whole ? 'play.zoom.close' : 'play.zoom.whole');

function ViewIcon({ whole, size }: { readonly whole: boolean; readonly size?: number }) {
  return whole ? <CornersIn size={size} weight="bold" aria-hidden="true" /> : <CornersOut size={size} weight="bold" aria-hidden="true" />;
}

/** From the whole grid to a close view and back, for those who cannot pinch. */
export function ZoomToggle({ whole, onToggle }: ZoomProps) {
  return (
    <button
      type="button"
      className={cx(round, focusable)}
      aria-label={labelOf(whole)}
      // The cell keeps its cursor.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onToggle}
    >
      <ViewIcon whole={whole} size={20} />
    </button>
  );
}

/** The same under the thumb, among the letters. */
export function ZoomKey({ whole, onToggle }: ZoomProps) {
  return <KeyboardKey type="icon" label={labelOf(whole)} icon={<ViewIcon whole={whole} />} onPress={onToggle} />;
}

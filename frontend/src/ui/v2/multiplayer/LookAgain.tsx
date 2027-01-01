import { useEffect, useRef } from 'react';
import { css, cx } from 'styled-system/css';
import { t } from '@/ui/i18n';
import { button as paper, onSky } from '@/ui/page/pageStyles';

// On a phone the main button stays over the foot of the screen: lower down, this one would be hidden.
const underPicture = css({ alignSelf: 'center', '&&': { width: { base: 'auto', lg: '100%' } } });

/** The way from the result of a shared game to its finished grid; who comes back from there is found on it. */
export function LookAgain({ onLook, returned }: { readonly onLook: () => void; readonly returned: boolean }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (returned) button.current?.focus();
  }, [returned]);
  return <button ref={button} type="button" className={cx(paper, onSky, underPicture)} onClick={onLook}>{t('play.win.look')}</button>;
}

import { useEffect, useRef } from 'react';
import { css, cx } from 'styled-system/css';
import { focusable } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { textButton } from '@/ui/page/pageStyles';

const place = css({ display: 'flex', justifyContent: 'center' });

/** The way from the result of a shared game to its finished grid; who comes back from there is found on it. */
export function LookAgain({ onLook, returned }: { readonly onLook: () => void; readonly returned: boolean }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (returned) button.current?.focus();
  }, [returned]);
  return <div className={place}><button ref={button} type="button" className={cx(textButton, focusable)} onClick={onLook}>{t('play.win.look')}</button></div>;
}

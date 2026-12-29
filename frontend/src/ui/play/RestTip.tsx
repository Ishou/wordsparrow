import { useState } from 'react';
import { Popover } from '@ark-ui/react/popover';
import { Portal } from '@ark-ui/react/portal';
import { Link } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import { useLastCell } from '@/ui/components/grid/useLastCell';
import { focusable } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { textButton } from '@/ui/page/pageStyles';
import { TIPS } from '@/ui/texts/tips';
import { menuPanel } from './menuPanel';

const over = css({ position: 'absolute', inset: 0, display: 'flex' });
const whole = css({ flex: 1, padding: 0, border: 0, bg: 'transparent', borderRadius: '22px', cursor: 'pointer', '@media (min-width: 1024px) and (pointer: fine)': { borderRadius: '16px' } });
const words = css({ width: 'min(300px, calc(100vw - 24px))', padding: '14px 18px 6px', fontSize: '15.5px', lineHeight: '22px', _dark: { border: '1px solid token(colors.ws.line)' }, '& h2': { margin: 0, fontSize: '16.5px', fontWeight: 'black' }, '& p': { margin: '2px 0 0' } });
const about = css({ color: 'ws.textMuted', fontSize: '13.5px', fontWeight: 'bold', lineHeight: '18px' });
const more = cx(textButton, focusable, css({ display: 'flex', alignItems: 'center', width: 'fit-content', marginLeft: '-10px' }));

/** Laid over the time left before the next check: a tip, another one each time it is opened. */
export function RestTip({ wait }: { readonly wait: string }) {
  const [turn, setTurn] = useState(() => Math.floor(Math.random() * TIPS.length));
  const lastCell = useLastCell();
  const [title, text] = TIPS[turn % TIPS.length];
  return (
    <Popover.Root lazyMount unmountOnExit onOpenChange={({ open }) => { if (open) setTurn((n) => n + 1); }} positioning={{ placement: 'bottom', gutter: 6 }} finalFocusEl={lastCell}>
      <span className={over}><Popover.Trigger type="button" className={cx(whole, focusable)} aria-label={t('play.tip.open', { wait })} /></span>
      <Portal>
        <Popover.Positioner>
          <Popover.Content className={cx(menuPanel, words)}>
            <p className={about}>{t('play.tip.about')}</p>
            <Popover.Title asChild><h2>{t(title)}</h2></Popover.Title>
            <p>{t(text)}</p>
            <Link to="/aide" className={more}>{t('play.tip.all')}</Link>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}

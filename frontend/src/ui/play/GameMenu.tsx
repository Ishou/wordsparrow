import { useRef, useState } from 'react';
import { Popover } from '@ark-ui/react/popover';
import { Portal } from '@ark-ui/react/portal';
import { DotsThree, Flag, Question, SpeakerHigh, UserPlus } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { SoundStore } from '@/application/session/SoundStore';
import { useLastCell } from '@/ui/components/grid/useLastCell';
import { focusable } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { roundButton } from '@/ui/page/pageStyles';
import { SettingsRow } from '@/ui/player/SettingsRow';
import { SwitchRow } from '@/ui/player/SwitchRow';

const panel = css({ width: '250px', padding: '4px 16px', borderRadius: '22px', bg: 'ws.surface', color: 'ws.text', fontFamily: 'wsUi', boxShadow: '0 20px 44px -14px rgba(20,40,50,0.5)', outline: 'none', zIndex: 20, animation: 'wsFade 150ms ease-out', _motionReduce: { animation: 'none' }, '&[hidden]': { display: 'none' } });
const rows = css({ listStyle: 'none', margin: 0, padding: 0, '& > :not(:last-child)': { borderBottom: '1px solid token(colors.ws.line)' } });

/** What a player reaches for now and then; closing it gives the grid its cursor back. */
export function GameMenu({ soundStore, onInvite, onReport, reportsGrid = false }: { readonly soundStore?: SoundStore; readonly onInvite?: () => void; readonly onReport?: () => void; readonly reportsGrid?: boolean }) {
  const [open, setOpen] = useState(false);
  const lastCell = useLastCell();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const reports = useRef(false);
  const report = () => {
    reports.current = true;
    setOpen(false);
  };
  // At once: the browser only lets a page share or copy right after a press.
  const invite = () => {
    onInvite?.();
    setOpen(false);
  };
  // Two open dialogs fight over the focus, so the report waits for the menu to be gone.
  const afterClosing = () => {
    if (!reports.current) return;
    reports.current = false;
    onReport?.();
  };
  return (
    <Popover.Root open={open} onOpenChange={(d) => setOpen(d.open)} onExitComplete={afterClosing} modal lazyMount unmountOnExit positioning={{ placement: 'bottom-end', gutter: 6 }} finalFocusEl={() => lastCell() ?? triggerRef.current}>
      <Popover.Trigger ref={triggerRef} type="button" className={cx(roundButton, focusable)} aria-label={t('play.menu')}>
        <DotsThree size={24} weight="bold" aria-hidden="true" />
      </Popover.Trigger>
      <Portal>
        <Popover.Positioner>
          <Popover.Content className={panel} aria-label={t('play.menu')}>
            <ul className={rows}>
              {onInvite ? <SettingsRow icon={UserPlus} tone="vert" label={t('grids.games.invite')} onClick={invite} chevron={false} /> : null}
              {soundStore ? <li><SwitchRow icon={SpeakerHigh} tone="ciel" store={soundStore} label={t('v2.reglages.sound.label')} /></li> : null}
              {onReport ? <SettingsRow icon={Flag} tone="rose" label={t('signalement.trigger')} sub={t(reportsGrid ? 'play.menu.report.grid' : 'play.menu.report.sub')} onClick={report} chevron={false} /> : null}
              <SettingsRow icon={Question} tone="sable" label={t('play.menu.help')} to="/aide" chevron={false} />
            </ul>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}

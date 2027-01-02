import { useRef, useState } from 'react';
import { Popover } from '@ark-ui/react/popover';
import { Portal } from '@ark-ui/react/portal';
import { DotsThree, Flag, PencilSimple, Question, SpeakerHigh, UserPlus } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { DisplayStore } from '@/application/session/DisplayStore';
import type { SoundStore } from '@/application/session/SoundStore';
import { useLastCell } from '@/ui/components/grid/useLastCell';
import { focusable } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { useTablet } from '@/ui/lib/display';
import { headerButton } from './headerButton';
import { DISPLAY_SETTINGS, DisplayRow } from '@/ui/player/DisplayRow';
import { KeysTiles } from '@/ui/player/KeysTiles';
import { SettingsRow, type SettingsRowProps } from '@/ui/player/SettingsRow';
import { SwitchRow } from '@/ui/player/SwitchRow';

const panel = css({ width: '280px', maxHeight: 'var(--available-height)', overflowY: 'auto', padding: '4px 16px', borderRadius: 'wsPlaySheet', bg: 'ws.surface', color: 'ws.text', fontFamily: 'wsUi', boxShadow: 'wsPlayMenu', outline: 'none', zIndex: 20, animation: 'wsFade 150ms ease-out', _motionReduce: { animation: 'none' }, '&[hidden]': { display: 'none' } });
const rows = css({ listStyle: 'none', margin: 0, padding: 0, '& > :not(:last-child)': { borderBottom: '1px solid token(colors.ws.line)' } });

// Taller than the line it ends, without making it higher.
const besideTitle = css({ alignSelf: 'center', margin: '-11px -12px -11px 0', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '44px', height: '44px', flex: 'none', padding: 0, border: 0, borderRadius: 'wsPlayButton', bg: 'ws.surfaceSoft', color: 'inherit', boxShadow: 'wsOnCard', cursor: 'pointer' });

/** One more thing to do in this game, which may ask a question first. */
export type GameAction = Pick<SettingsRowProps, 'icon' | 'sub' | 'disabled'> & {
  readonly label: string;
  readonly onClick: () => void;
  /** Among the first lines, right under the invitation it answers. */
  readonly withInvite?: boolean;
};

export interface GameMenuProps {
  readonly soundStore?: SoundStore;
  readonly displayStore?: DisplayStore;
  readonly onInvite?: () => void;
  readonly onReport?: () => void;
  readonly reportsGrid?: boolean;
  readonly onCorrect?: () => void;
  readonly actions?: readonly GameAction[];
  /** On a computer the card shows all the rest: only this is left. */
  readonly onCard?: boolean;
}

/** What a player reaches for now and then; closing it gives the grid its cursor back. */
export function GameMenu({ soundStore, displayStore, onInvite, onReport, reportsGrid = false, onCorrect, actions = [], onCard = false }: GameMenuProps) {
  const [open, setOpen] = useState(false);
  const lastCell = useLastCell();
  const tablet = useTablet();
  const name = t('play.menu');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const next = useRef<(() => void) | null>(null);
  const closeThen = (action: () => void) => () => {
    next.current = action;
    setOpen(false);
  };
  // At once: the browser only lets a page share or copy right after a press.
  const invite = () => {
    onInvite?.();
    setOpen(false);
  };
  // Two open dialogs fight over the focus, so what the player chose waits for the menu to be gone.
  const afterClosing = () => {
    const chosen = next.current;
    next.current = null;
    chosen?.();
  };
  const line = ({ onClick, withInvite, ...action }: GameAction) => <SettingsRow key={action.label} {...action} tone={withInvite ? 'vert' : 'sable'} onClick={closeThen(onClick)} chevron={false} />;
  return (
    <Popover.Root open={open} onOpenChange={(d) => setOpen(d.open)} onExitComplete={afterClosing} modal lazyMount unmountOnExit positioning={{ placement: 'bottom-end', gutter: 6 }} finalFocusEl={() => lastCell() ?? triggerRef.current}>
      <Popover.Trigger ref={triggerRef} type="button" className={cx(onCard ? besideTitle : headerButton, focusable)} aria-label={name}>
        <DotsThree size={24} weight="bold" aria-hidden="true" />
      </Popover.Trigger>
      <Portal>
        <Popover.Positioner>
          <Popover.Content className={panel} aria-label={name}>
            <ul className={rows}>
              {onCard ? null : <SettingsRow icon={Question} tone="sable" label={t('home.howTo')} to="/aide" chevron={false} />}
              {onInvite ? <SettingsRow icon={UserPlus} tone="vert" label={t('grids.games.invite')} onClick={invite} chevron={false} /> : null}
              {actions.filter((a) => a.withInvite).map(line)}
              {soundStore ? <li><SwitchRow icon={SpeakerHigh} tone="ciel" store={soundStore} label={t('v2.reglages.sound.label')} /></li> : null}
              {displayStore ? DISPLAY_SETTINGS.map((setting) => <li key={setting}><DisplayRow store={displayStore} setting={setting} /></li>) : null}
              {displayStore && tablet ? <li><KeysTiles store={displayStore} /></li> : null}
              {onReport ? <SettingsRow icon={Flag} tone="rose" label={t('signalement.trigger')} sub={t(reportsGrid ? 'play.menu.report.grid' : 'play.menu.report.sub')} onClick={closeThen(onReport)} chevron={false} /> : null}
              {onCorrect ? <SettingsRow icon={PencilSimple} tone="rose" label={t('reports.correct')} sub={t('play.menu.report.sub')} onClick={closeThen(onCorrect)} chevron={false} /> : null}
              {actions.filter((a) => !a.withInvite).map(line)}
            </ul>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}

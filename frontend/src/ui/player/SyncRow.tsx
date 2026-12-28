import { useState } from 'react';
import { ArrowsClockwise, Check, CircleNotch, WarningCircle, type Icon } from '@phosphor-icons/react';
import { css } from 'styled-system/css';
import type { ProgressSyncService } from '@/application/progress';
import { useAnnouncer } from '@/ui/components/a11y/Announcer';
import { t, type MessageKey } from '@/ui/i18n';
import { SettingsRow, type RowFaceProps } from './SettingsRow';

const failed = css({ color: 'ws.danger' });

type SyncState = 'idle' | 'syncing' | 'done' | 'error';
const FACES: Readonly<Record<SyncState, { readonly icon: Icon; readonly tone: RowFaceProps['tone']; readonly sub: MessageKey; readonly said?: MessageKey }>> = {
  idle: { icon: ArrowsClockwise, tone: 'vert', sub: 'v2.compte.sync.idle.sub' },
  syncing: { icon: CircleNotch, tone: 'vert', sub: 'v2.compte.sync.syncing.sub', said: 'v2.compte.sync.syncing.announce' },
  done: { icon: Check, tone: 'vert', sub: 'v2.compte.sync.done.sub', said: 'v2.compte.sync.done.announce' },
  error: { icon: WarningCircle, tone: 'sable', sub: 'v2.compte.sync.error.sub', said: 'v2.compte.sync.error.announce' },
};

export function SyncRow({ service }: { readonly service: ProgressSyncService }) {
  const announcer = useAnnouncer();
  const [state, setState] = useState<SyncState>('idle');
  const { icon, tone, sub } = FACES[state];
  const enter = (next: SyncState) => {
    setState(next);
    const { said } = FACES[next];
    if (said) announcer.say(t(said));
  };
  const sync = () => {
    if (state === 'syncing') return;
    enter('syncing');
    service.sync({ full: true }).then(() => enter('done'), () => enter('error'));
  };
  return <SettingsRow icon={icon} tone={tone} label={t('v2.compte.sync.action')} sub={state === 'error' ? <span className={failed}>{t(sub)}</span> : t(sub)} onClick={sync} chevron={false} />;
}

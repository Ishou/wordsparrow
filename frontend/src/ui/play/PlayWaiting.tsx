import type { ReactNode } from 'react';
import { css } from 'styled-system/css';
import { useGoBack } from '@/ui/lib/useBackNavigation';
import { AppShell } from '@/ui/v2/AppShell';
import { PlayBar, PlayTitle } from './PlayHeader';

const middle = css({ margin: 'auto', padding: '0 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '22px' });
const line = css({ margin: 0, fontFamily: 'wsUi', fontSize: '17px', fontWeight: 'black', textAlign: 'center', color: 'ws.text' });

export interface PlayWaitingProps {
  readonly text: string;
  /** The game's title, as soon as it is known. */
  readonly title?: string;
  /** False where something else already speaks for the wait. */
  readonly announced?: boolean;
  readonly children?: ReactNode;
}

/** Every wait before a grid or a game is there: the play screen's sky and way back, and one line in the middle. */
export function PlayWaiting({ text, title, announced = true, children }: PlayWaitingProps) {
  return (
    <AppShell variant="overlay" topBar={<PlayBar onBack={useGoBack()}>{title === undefined ? null : <PlayTitle title={title} />}</PlayBar>}>
      <div className={middle}>
        <p className={line} role={announced ? 'status' : undefined}>{text}</p>
        {children}
      </div>
    </AppShell>
  );
}

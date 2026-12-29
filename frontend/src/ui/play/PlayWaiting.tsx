import type { ReactNode } from 'react';
import { css } from 'styled-system/css';
import { useGoBack } from '@/ui/lib/useBackNavigation';
import { useIsDesktop } from '@/ui/lib/useIsDesktop';
import { AppShell } from '@/ui/v2/AppShell';
import { PlayBar, PlayTitle } from './PlayHeader';

const middle = css({ margin: 'auto', padding: '0 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '22px' });
const heading = css({ margin: '0 0 -12px', fontFamily: 'wsDisplay', fontSize: '28px', fontWeight: 'semibold', color: 'ws.text' });
const line = css({ margin: 0, fontFamily: 'wsUi', fontSize: '17px', fontWeight: 'black', textAlign: 'center', color: 'ws.text' });

export interface PlayWaitingProps {
  readonly text: string;
  /** The game's title, as soon as it is known. */
  readonly title?: string;
  /** True where no progress will come under the title. */
  readonly titleAlone?: boolean;
  /** False where something else already speaks for the wait. */
  readonly announced?: boolean;
  readonly children?: ReactNode;
}

/** Every wait before a grid or a game is there: the play screen's sky and way back, and one line in the middle. */
export function PlayWaiting({ text, title, titleAlone, announced = true, children }: PlayWaitingProps) {
  const isDesktop = useIsDesktop();
  return (
    <AppShell variant="overlay" topBar={<PlayBar onBack={useGoBack()}>{title === undefined || isDesktop ? null : <PlayTitle title={title} alone={titleAlone} />}</PlayBar>}>
      <div className={middle}>
        {title !== undefined && isDesktop ? <h1 className={heading} data-live>{title}</h1> : null}
        <p className={line} role={announced ? 'status' : undefined}>{text}</p>
        {children}
      </div>
    </AppShell>
  );
}

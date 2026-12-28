import { css } from 'styled-system/css';
import { useGoBack } from '@/ui/lib/useBackNavigation';
import { AppShell } from '@/ui/v2/AppShell';
import { PlayBar } from './PlayHeader';

const line = css({ margin: 'auto', padding: '0 24px', fontFamily: 'wsUi', fontSize: '17px', fontWeight: 'black', textAlign: 'center', color: 'ws.text' });

/** The play screen before its grid is there: same sky, same way back. */
export function PlayWaiting({ text }: { readonly text: string }) {
  return (
    <AppShell variant="overlay" topBar={<PlayBar onBack={useGoBack()} />}>
      <p className={line} role="status">{text}</p>
    </AppShell>
  );
}

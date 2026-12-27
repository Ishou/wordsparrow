import { useEffect, useRef, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { css } from 'styled-system/css';
import { CustomPuzzleError, type CustomPuzzleErrorKind, type CustomPuzzles, type CustomPuzzleSettings } from '@/application';
import { t, type MessageKey } from '@/ui/i18n';
import { AbonnementSheet } from './AbonnementSheet';
import { AppShell } from './AppShell';
import { BackHeader } from './BackHeader';
import { PrimaryButton } from './Buttons';
import { GridSizePicker } from './GridSizePicker';
import { SegmentedControl } from './SegmentedControl';
import { useCapabilityGate } from './useCapabilityGate';

const title = css({ fontFamily: 'wsDisplay', fontWeight: 'semibold', fontSize: '26px', lineHeight: '1.1', color: 'ws.jadeInk', margin: '0 0 18px' });
const card = css({ bg: 'ws.card', borderRadius: '18px', padding: '14px', marginBottom: '16px', boxShadow: '0 1px 2px rgba(33,75,64,0.05)' });
const cardTitle = css({ fontFamily: 'wsUi', fontWeight: 'black', fontSize: '14px', color: 'ws.jadeInk', margin: '0 0 10px' });
const note = css({ fontFamily: 'wsUi', fontWeight: 'bold', fontSize: '12.5px', lineHeight: '1.4', color: 'ws.khaki', margin: '10px 2px 0' });
const errorText = css({ fontFamily: 'wsUi', fontWeight: 'bold', fontSize: '13px', color: 'ws.sakuraDark', textAlign: 'center', margin: '12px 0 0', _dark: { color: 'ws.sakuraRose' } });

const CONFIRM_OPTIONS = [
  { id: 'live', label: t('v2.custom.confirm.live') },
  { id: 'end', label: t('v2.custom.confirm.end') },
] as const;

const ERRORS: Record<Exclude<CustomPuzzleErrorKind, 'subscription-required'>, MessageKey> = {
  'signed-out': 'v2.custom.error.signedOut',
  'already-generating': 'v2.custom.error.alreadyGenerating',
  failed: 'v2.custom.error.failed',
};

const DEFAULTS: CustomPuzzleSettings = { width: 11, height: 11, confirmWords: true };

/** Where a subscriber chooses the size and the rules of a solo grid, then starts it (ADR-0128). */
export function CustomGridScreen({ customPuzzles }: { readonly customPuzzles?: CustomPuzzles }) {
  const navigate = useNavigate();
  const gate = useCapabilityGate('grilles:generate');
  const [chosen, setChosen] = useState<CustomPuzzleSettings | null>(null);
  const [last, setLast] = useState<CustomPuzzleSettings | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const settings = chosen ?? last ?? DEFAULTS;

  // Start from what the player chose last time, on any device, unless they were quicker.
  useEffect(() => {
    if (gate !== 'allowed') return;
    customPuzzles?.list().then((grids) => setLast(grids[0] ?? null), () => {});
  }, [gate, customPuzzles]);

  const leftRef = useRef(false);
  useEffect(() => {
    leftRef.current = false;
    return () => {
      leftRef.current = true;
    };
  }, []);

  const start = async () => {
    if (gate !== 'allowed' || !customPuzzles) {
      setSheetOpen(true);
      return;
    }
    setPending(true);
    setError(null);
    try {
      const { id } = await customPuzzles.create(settings);
      // Someone who went elsewhere meanwhile finds the grid under "À finir".
      if (!leftRef.current) await navigate({ to: '/play', search: { grille: id } });
    } catch (e) {
      const kind = e instanceof CustomPuzzleError ? e.kind : 'failed';
      if (kind === 'subscription-required') setSheetOpen(true);
      else setError(ERRORS[kind]);
    } finally {
      setPending(false);
    }
  };

  return (
    <AppShell variant="flow" topBar={<BackHeader to="/grilles" />}>
      <h1 className={title}>{t('v2.custom.title')}</h1>
      <section className={card}>
        <h2 className={cardTitle}>{t('lobby.waitingRoom.gridSizeLabel')}</h2>
        <GridSizePicker value={settings} onChange={({ width, height }) => setChosen({ ...settings, width, height })} />
      </section>
      <section className={card}>
        <h2 className={cardTitle}>{t('v2.custom.confirm.title')}</h2>
        <SegmentedControl
          mode="group"
          ariaLabel={t('v2.custom.confirm.title')}
          options={CONFIRM_OPTIONS}
          value={settings.confirmWords ? 'live' : 'end'}
          onChange={(id) => setChosen({ ...settings, confirmWords: id === 'live' })}
        />
        <p className={note} aria-live="polite">{t(settings.confirmWords ? 'v2.custom.confirm.live.note' : 'v2.custom.confirm.end.note')}</p>
      </section>
      <PrimaryButton onClick={() => void start()} disabled={pending || gate === 'loading'} aria-busy={pending || undefined}>
        {t(pending ? 'v2.custom.starting' : 'v2.custom.start')}
      </PrimaryButton>
      {error ? <p className={errorText} role="alert">{t(error)}</p> : null}
      <AbonnementSheet open={sheetOpen} context="generate" onClose={() => setSheetOpen(false)} />
    </AppShell>
  );
}

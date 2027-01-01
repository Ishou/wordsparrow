import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import { CustomPuzzleError, type CustomPuzzleErrorKind, type CustomPuzzles, type CustomPuzzleSettings } from '@/application';
import { cellEdge, onCellFace } from '@/design-system';
import type { AuthClient } from '@/application/auth';
import { t, type MessageKey } from '@/ui/i18n';
import { ChoiceTile, tiles } from '@/ui/page/ChoiceTile';
import { button, errorOnSky, primary } from '@/ui/page/pageStyles';
import { SkyPage } from '@/ui/page/SkyPage';
import { useLate } from '@/ui/lib/useLate';
import { cardTitle, plainCard } from '@/ui/player/SettingsRow';
import { OfferPage } from '@/ui/subscription/OfferPage';
import { AbonnementSheet } from './AbonnementSheet';
import { GateLoadingScreen } from './GateLoadingScreen';
import { GridSizePicker, type GridSize } from './GridSizePicker';
import { OptionsPicture } from './OptionsPicture';
import { useCapabilityGate } from './useCapabilityGate';
import { useCustomGrids } from './useCustomGrids';

const section = css({ marginBottom: '20px' });
const card = cx(plainCard, css({ padding: '16px' }));
const pair = css({ gridTemplateColumns: '1fr 1fr' });
const letters = css({ display: 'flex', gap: '3px' });
const letter = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '34px', height: '34px', borderRadius: 'wsLetter', color: 'ws.onSample', fontFamily: 'wsDisplay', fontSize: '20px', fontWeight: 'semibold' });
const plain = css({ bg: 'ws.sample', '--edge': 'token(colors.ws.sampleEdge)' });
const right = css({ bg: 'ws.sampleFound', '--edge': 'token(colors.ws.sampleFoundEdge)' });
const alert = css({ marginTop: '12px' });
const srOnly = css({ srOnly: true });

const ERRORS: Record<Exclude<CustomPuzzleErrorKind, 'subscription-required'>, MessageKey> = {
  'signed-out': 'v2.custom.error.signedOut',
  'already-generating': 'v2.custom.error.alreadyGenerating',
  busy: 'v2.custom.error.busy',
  failed: 'v2.custom.error.failed',
};

const DEFAULTS: CustomPuzzleSettings = { width: 11, height: 11, confirmWords: true };
const LAST_CHOICE_MS = 1_000;

function Word({ green = false }: { readonly green?: boolean }) {
  return <span className={letters}>{['N', 'I', 'D'].map((l) => <span key={l} className={cx(letter, cellEdge, onCellFace, green ? right : plain)}>{l}</span>)}</span>;
}

export interface CustomGridScreenProps {
  readonly customPuzzles?: CustomPuzzles;
  readonly authClient?: AuthClient;
}

/** Where a subscriber chooses the size and the rules of a solo grid, then starts it (ADR-0128). */
export function CustomGridScreen({ customPuzzles, authClient }: CustomGridScreenProps) {
  const gate = useCapabilityGate('grilles:generate');
  // A session that ends while someone chooses must not take the page away: the server says so when they start.
  const [entered, setEntered] = useState(false);
  if (gate === 'allowed' && !entered) setEntered(true);
  if (entered || gate === 'allowed') return <Options customPuzzles={customPuzzles} />;
  if (gate === 'loading') return <GateLoadingScreen backTo="/" />;
  const words = { title: t('v2.custom.title'), text: t('v2.custom.offer.text') };
  return <OfferPage {...words} picture={<OptionsPicture />} signIn={{ title: words.title, description: words.text }} authClient={authClient} />;
}

function Options({ customPuzzles }: Pick<CustomGridScreenProps, 'customPuzzles'>) {
  const navigate = useNavigate();
  const { grids, loading, lastMade, made } = useCustomGrids(customPuzzles);
  const late = useLate(loading, LAST_CHOICE_MS);
  // What the player chose last time, on any device: taken once, so that no later answer moves the selection.
  const [first, setFirst] = useState<CustomPuzzleSettings | null>(null);
  if (!first && (!loading || lastMade || late)) setFirst(grids[0] ?? lastMade ?? DEFAULTS);
  const [chosenSize, setChosenSize] = useState<GridSize | null>(null);
  const [chosenConfirm, setChosenConfirm] = useState<boolean | null>(null);
  const size = chosenSize ?? first ?? undefined;
  const confirmWords = chosenConfirm ?? first?.confirmWords;
  const ready = size !== undefined && confirmWords !== undefined;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const waitingId = useId();

  const leftRef = useRef(false);
  useEffect(() => {
    leftRef.current = false;
    return () => {
      leftRef.current = true;
    };
  }, []);

  const create = useEffectEvent(async () => {
    if (!customPuzzles || !ready) return;
    const settings = { width: size.width, height: size.height, confirmWords };
    try {
      const { id } = await customPuzzles.create(settings);
      made(settings);
      // Replaces the choices that made it, so Back skips them; « Reprends » still finds it if the player left.
      if (!leftRef.current) await navigate({ to: '/play', search: { grille: id }, replace: true, state: { goesOn: true } });
    } catch (e) {
      const kind = e instanceof CustomPuzzleError ? e.kind : 'failed';
      if (kind === 'subscription-required') setSheetOpen(true);
      else setError(ERRORS[kind]);
    } finally {
      setPending(false);
    }
  });
  // A press before the last choice is known counts: the grid starts with it.
  useEffect(() => {
    if (pending && ready) void create();
  }, [pending, ready]);
  const start = () => {
    if (!customPuzzles) return;
    setError(null);
    setPending(true);
  };

  return (
    <SkyPage title={t('v2.custom.title')} ends="groundThenGarden" backTo="/">
      <section className={section}>
        <h2 className={cardTitle}>{t('v2.custom.size')}</h2>
        <div className={card}>
          <GridSizePicker value={size} onChange={setChosenSize} />
        </div>
      </section>
      <section className={section}>
        <h2 className={cardTitle} id="right-words">{t('v2.custom.confirm.title')}</h2>
        <div className={card}>
          <div className={cx(tiles, pair)} role="group" aria-labelledby="right-words">
            <ChoiceTile on={confirmWords === true} onChoose={() => setChosenConfirm(true)} label={t('v2.custom.confirm.live')}><Word green /></ChoiceTile>
            <ChoiceTile on={confirmWords === false} onChoose={() => setChosenConfirm(false)} label={t('v2.custom.confirm.end')}><Word /></ChoiceTile>
          </div>
        </div>
      </section>
      <button type="button" className={cx(button, primary)} onClick={start} disabled={pending} aria-busy={pending || undefined} aria-describedby={ready ? undefined : waitingId}>
        {t(pending ? 'v2.custom.starting' : error === ERRORS.busy ? 'common.retry' : 'v2.custom.start')}
      </button>
      {ready ? null : <p id={waitingId} className={srOnly}>{t('v2.custom.waiting')}</p>}
      {error ? <p className={cx(errorOnSky, alert)} role="alert">{t(error)}</p> : null}
      <AbonnementSheet open={sheetOpen} context="generate" onClose={() => setSheetOpen(false)} />
    </SkyPage>
  );
}

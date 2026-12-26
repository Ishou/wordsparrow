import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SurveyItem } from '@/application/survey';
import { RatingCard } from '@/ui/components/sondage';

const item: SurveyItem = {
  itemId: '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b',
  mot: 'CHAT',
  definition: 'Animal domestique à moustaches',
  pos: 'nom_commun',
  categorie: 'faune_flore',
  style: 'definition_directe',
  forceClaimed: 2,
  longueur: 4,
  tier: 'mid',
  isCalibration: false,
};

// Outside act, as in a browser: the click can land between the first paint and the mount effects.
beforeEach(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false));
afterEach(() => vi.unstubAllGlobals());

it('keeps the correction editor open when it is clicked as soon as the card appears', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const clicked = new Promise<void>((resolve) => {
    new MutationObserver((_, observer) => {
      const trigger = host.querySelector<HTMLButtonElement>('[data-testid="corriger-trigger"]');
      if (!trigger) return;
      observer.disconnect();
      trigger.click();
      resolve();
    }).observe(host, { childList: true, subtree: true });
  });
  const root = createRoot(host);
  root.render(<RatingCard item={item} onVerdict={vi.fn()} onCorriger={vi.fn()} />);
  await clicked;
  await new Promise((done) => setTimeout(done, 50));
  const editor = host.querySelector('#correctif-text');
  root.unmount();
  host.remove();
  expect(editor).not.toBeNull();
});

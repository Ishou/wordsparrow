import { useEffect } from 'react';
import { cx } from 'styled-system/css';
import { isRaceOver, type Lobby, type PlayerId, type Race } from '@/domain/game';
import { t } from '@/ui/i18n';
import { button, danger, quiet } from '@/ui/page/pageStyles';
import { Sheet, type SheetProps } from '@/ui/page/Sheet';

interface QuestionProps extends Pick<SheetProps, 'onClose' | 'finalFocusEl'> {
  readonly state: Lobby['state'];
  readonly race: Race;
  readonly currentPlayerId: PlayerId;
  readonly onConfirm: () => void;
}

/** Asks a player before their own race stops for good; the others go on (ADR-0133). */
export function GiveUpSheet({ open, state, race: { standings }, currentPlayerId, onClose, onConfirm, finalFocusEl }: QuestionProps & { readonly open: boolean }) {
  const percent = standings.find((s) => s.playerId === currentPlayerId)?.percent ?? 0;
  const last = state === 'IN_PROGRESS' && !standings.some((s) => s.playing && s.playerId !== currentPlayerId);
  return (
    <Sheet open={open} onClose={onClose} finalFocusEl={finalFocusEl} role="alertdialog" title={t('v2.multiplayer.race.giveUp.title')}
      description={[t('v2.multiplayer.race.giveUp.text', { percent }), last ? t('v2.multiplayer.race.giveUp.alone') : null].filter(Boolean).join(' ')}>
      <button type="button" className={cx(button, danger)} onClick={onConfirm}>{t('v2.multiplayer.race.giveUp.confirm')}</button>
      <button type="button" className={cx(button, quiet)} onClick={onClose}>{t('v2.multiplayer.race.giveUp.keep')}</button>
    </Sheet>
  );
}

export type RaceEnding = 'skip' | 'salon';

// From here on, the host is told who is about to win.
const AHEAD_PERCENT = 50;

/** Asks the host before a race nobody has won ends for everybody. */
export function EndRaceSheet({ ending, state, race, currentPlayerId, onClose, onConfirm, finalFocusEl }: QuestionProps & {
  /** What comes next; closed without one. */
  readonly ending: RaceEnding | null;
}) {
  // Once the race is over, the question no longer tells the truth, nor needs an answer.
  const outdated = ending !== null && isRaceOver(state, race);
  useEffect(() => { if (outdated) onClose(); }, [outdated, onClose]);

  const what = ending ?? 'skip';
  const first = race.standings.filter((s) => s.playing && s.playerId !== currentPlayerId).sort((a, b) => b.percent - a.percent)[0];
  const ahead = first && first.percent >= AHEAD_PERCENT ? t('v2.multiplayer.race.end.ahead', { name: first.pseudonym, percent: first.percent }) : null;
  return (
    <Sheet open={ending !== null} onClose={onClose} finalFocusEl={finalFocusEl} role="alertdialog" title={t(`v2.multiplayer.race.${what}.title`)}
      description={[t(`v2.multiplayer.race.${what}.text`), ahead].filter(Boolean).join(' ')}>
      <button type="button" className={cx(button, danger)} onClick={onConfirm}>{t(`v2.multiplayer.race.${what}.confirm`)}</button>
      <button type="button" className={cx(button, quiet)} onClick={onClose}>{t('v2.multiplayer.race.end.keep')}</button>
    </Sheet>
  );
}

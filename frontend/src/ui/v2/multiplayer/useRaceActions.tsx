import { useCallback, useState, type ReactNode } from 'react';
import { ArrowUUpLeft, HandPalm, SkipForward } from '@phosphor-icons/react';
import { isRaceOver, type Lobby, type PlayerId, type Race } from '@/domain/game';
import { useLastCell } from '@/ui/components/grid/useLastCell';
import { t } from '@/ui/i18n';
import type { GameAction } from '@/ui/play/GameMenu';
import { EndRaceSheet, GiveUpSheet, type RaceEnding } from './RaceQuestions';

export interface RaceActions {
  readonly state: Lobby['state'];
  readonly race: Race;
  readonly currentPlayerId: PlayerId;
  readonly isHost: boolean;
  /** Two players there, without whom no race starts. */
  readonly canStart: boolean;
  readonly offline: boolean;
  readonly onSkip: () => void;
  readonly onReturnToSalon: () => void;
  readonly onGiveUp: () => void;
}

/** The ways out of a race for a player still in it, each asking first (ADR-0133). */
export function useRaceActions(given: RaceActions | undefined): { readonly actions?: readonly GameAction[]; readonly questions: ReactNode } {
  const [asking, setAsking] = useState<RaceEnding | 'giveUp' | null>(null);
  const close = useCallback(() => setAsking(null), []);
  const lastCell = useLastCell();
  if (!given) return { questions: null };
  const { state, race, currentPlayerId, isHost, canStart, offline, onSkip, onReturnToSalon, onGiveUp } = given;
  const ends = isHost && !isRaceOver(state, race);
  const othersPlay = race.standings.some((s) => s.playing && s.playerId !== currentPlayerId);
  const action = (what: RaceEnding | 'giveUp', icon: GameAction['icon'], label: string, sub?: string): GameAction =>
    ({ icon, label, sub: offline ? t('lobby.playerList.aria.disconnected') : sub, disabled: offline, onClick: () => setAsking(what) });
  const confirm = (then: () => void) => () => {
    close();
    then();
  };
  const question = { state, race, currentPlayerId, onClose: close, finalFocusEl: lastCell };
  return {
    actions: [
      ...(ends && canStart ? [action('skip', SkipForward, t('v2.multiplayer.race.skip'), t('v2.multiplayer.race.menu.everyone'))] : []),
      ...(ends ? [action('salon', ArrowUUpLeft, t('v2.multiplayer.resultats.cancelRematch'), t('v2.multiplayer.race.menu.everyone'))] : []),
      action('giveUp', HandPalm, t('v2.multiplayer.race.giveUp'), othersPlay ? t('v2.multiplayer.race.menu.othersGoOn') : undefined),
    ],
    questions: (
      <>
        <GiveUpSheet {...question} open={asking === 'giveUp'} onConfirm={confirm(onGiveUp)} />
        <EndRaceSheet {...question} ending={asking === 'giveUp' ? null : asking} onConfirm={confirm(asking === 'salon' ? onReturnToSalon : onSkip)} />
      </>
    ),
  };
}

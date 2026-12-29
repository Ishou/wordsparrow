import { useSyncExternalStore } from 'react';
import type { AuthoredMaking, AuthoredMakings, MakingState } from '@/application';
import { usePlayerId } from './usePlayerId';

const NOTHING: MakingState = { words: null, failure: null, unplaced: [] };
const NOBODY: AuthoredMaking = { state: () => NOTHING, watch: () => () => {}, isAmong: () => false, start: () => {}, dismiss: () => {}, rest: () => {} };

/** The grid being made for the signed-in player, if there is one. */
export function useMaking(makings: AuthoredMakings | undefined) {
  const player = usePlayerId();
  const making = player === undefined ? NOBODY : makings?.(player) ?? NOBODY;
  return { ...useSyncExternalStore(making.watch, making.state), rest: making.rest, isAmong: making.isAmong };
}

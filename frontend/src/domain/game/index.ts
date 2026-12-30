// Public surface of the game/ frontend domain. Pure types only —
// no runtime, no framework imports — per ADR-0002 §7. `MAX_PSEUDONYM_LENGTH`
// mirrors the Kotlin `Pseudonym.MAX_LENGTH`.
export type {
  CellEntry,
  GameArrowDirection,
  GameBlockCell,
  GameCell,
  GameClueDirection,
  GameDefinitionCell,
  GameDefinitionClue,
  GameLetterCell,
  GamePuzzle,
  GameSession,
  GridConfig,
  Instant,
  Letter,
  LockedCell,
  Lobby,
  LobbyId,
  LobbyLifecycleState,
  LobbyMode,
  Player,
  PlayerId,
  Position,
  PresenceEntry,
  Pseudonym,
  Race,
  RaceStanding,
  SessionId,
} from './types';
export { isAway, isRaceOver, MAX_PLAYERS, MAX_PSEUDONYM_LENGTH, seatOf } from './types';

import type {
  ActionResult,
  GameModeId,
  RoomPlayerStatus,
} from '@local-games/shared';

export type TimerHandle = ReturnType<typeof setTimeout>;

export interface ModeRuntimeDeps {
  random: () => number;
  now: () => number;
  setTimer: (fn: () => void, ms: number) => TimerHandle;
  clearTimer: (handle: TimerHandle) => void;
}

export interface ModePlayerInfo {
  id: string;
  name: string;
  score: number;
  orderIndex: number;
}

export interface ModeCallbacks {
  emitState: () => void;
  awardPoints: (pointsByPlayer: Record<string, number>) => void;
  getPlayers: () => ModePlayerInfo[];
  finishGame: (winnerIds?: string[]) => void;
  returnToLobby: () => void;
}

export interface ModeAction {
  type: string;
  payload?: unknown;
}

export interface GameModeEngine<TConfig = unknown, TState = unknown> {
  readonly id: GameModeId;
  readonly minPlayers: number;
  getDefaultConfig(): TConfig;
  getConfig(): TConfig;
  updateConfig(partial: Record<string, unknown>): ActionResult;
  start(players: ModePlayerInfo[], callbacks: ModeCallbacks): ActionResult;
  handleAction(playerId: string, action: ModeAction): ActionResult;
  handleHostAction?(action: ModeAction): ActionResult;
  onPlayerAdded?(player: ModePlayerInfo, allPlayers: ModePlayerInfo[]): void;
  onPlayerRemoved(playerId: string, remainingPlayers: ModePlayerInfo[]): void;
  getPlayerStatuses?(): Record<string, RoomPlayerStatus>;
  getPlayerLastAnswers?(): Record<string, string | null>;
  getStateForHost(): TState | null;
  getStateForPlayer(playerId: string): TState | null;
  cleanup(): void;
}

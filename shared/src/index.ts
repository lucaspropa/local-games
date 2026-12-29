export const GamePhase = {
  LOBBY: 'LOBBY',
  MASTER_CHOOSING: 'MASTER_CHOOSING',
  PLAYERS_ANSWERING: 'PLAYERS_ANSWERING',
  REVEAL_ANSWER: 'REVEAL_ANSWER',
  SCORE_DISTRIBUTION: 'SCORE_DISTRIBUTION',
  GAME_OVER: 'GAME_OVER',
} as const;

export type GamePhase = (typeof GamePhase)[keyof typeof GamePhase];

export const AnswerMode = {
  MULTIPLE_CHOICE: 'MULTIPLE_CHOICE',
  FREE_TEXT: 'FREE_TEXT',
} as const;

export type AnswerMode = (typeof AnswerMode)[keyof typeof AnswerMode];

export const MULTIPLE_CHOICE_OPTIONS = ['A', 'B', 'C', 'D'] as const;
export type MultipleChoiceOption = (typeof MULTIPLE_CHOICE_OPTIONS)[number];

export interface MasterConfig {
  targetScore: number;
  revealDurationSec: number;
  scoreDurationSec: number;
  earlyEndDelaySec: number;
}

export const DEFAULT_MASTER_CONFIG: MasterConfig = {
  targetScore: 10,
  revealDurationSec: 5,
  scoreDurationSec: 5,
  earlyEndDelaySec: 5,
};

export interface PlayerPublicState {
  id: string;
  name: string;
  score: number;
  connected: boolean;
  orderIndex: number;
  hasSubmitted: boolean;
  lastRoundPoints: number;
  lastAnswer: string | null;
}

export interface RoundPublicState {
  roundNumber: number;
  masterId: string | null;
  answerMode: AnswerMode | null;
  earlyEndAvailable: boolean;
  revealedAnswer: string | null;
  winnersOfRound: string[];
  phaseEndsAt: number | null;
}

export interface GameState {
  phase: GamePhase;
  config: MasterConfig;
  players: PlayerPublicState[];
  round: RoundPublicState;
  winnerIds: string[];
}

export interface NetworkInfo {
  ip: string;
  port: number;
  url: string;
  interfaceName: string | null;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
}

export interface PlayerJoinResult extends ActionResult {
  playerId?: string;
  name?: string;
}

export interface ClientToServerEvents {
  'host:join': (
    payload: { pin: string },
    ack?: (res: ActionResult) => void,
  ) => void;
  'host:update_config': (
    config: Partial<MasterConfig>,
    ack?: (res: ActionResult) => void,
  ) => void;
  'host:start_game': (ack?: (res: ActionResult) => void) => void;
  'host:kick_player': (
    payload: { playerId: string },
    ack?: (res: ActionResult) => void,
  ) => void;
  'host:restart_game': (ack?: (res: ActionResult) => void) => void;
  'host:return_to_lobby': (ack?: (res: ActionResult) => void) => void;
  'player:join': (
    payload: { playerId: string; name: string },
    ack?: (res: PlayerJoinResult) => void,
  ) => void;
  'player:reconnect': (
    payload: { playerId: string },
    ack?: (res: PlayerJoinResult) => void,
  ) => void;
  'master:submit_answer': (
    payload: { playerId: string; mode: AnswerMode; answer: string },
    ack?: (res: ActionResult) => void,
  ) => void;
  'master:end_round_early': (
    payload: { playerId: string },
    ack?: (res: ActionResult) => void,
  ) => void;
  'player:submit_answer': (
    payload: { playerId: string; answer: string },
    ack?: (res: ActionResult) => void,
  ) => void;
}

export interface ServerToClientEvents {
  'game:state': (state: GameState) => void;
  'player:kicked': (payload: { playerId: string; reason: string }) => void;
  'player:session': (payload: { playerId: string; name: string }) => void;
  'game:error': (payload: { message: string }) => void;
}

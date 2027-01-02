import type { RogueliteConfig, RogueliteModeState } from './roguelite.js';
import type { TetrizConfig, TetrizModeState } from './tetriz.js';

export const GameModeId = {
  MASTER: 'MASTER',
  STOP: 'STOP',
  WHO_AM_I: 'WHO_AM_I',
  MOST_LIKELY: 'MOST_LIKELY',
  NEVER_HAVE_I_EVER: 'NEVER_HAVE_I_EVER',
  IMPOSTOR: 'IMPOSTOR',
  WAVELENGTH: 'WAVELENGTH',
  TETRIZ: 'TETRIZ',
  ROGUELITE: 'ROGUELITE',
} as const;

export type GameModeId = (typeof GameModeId)[keyof typeof GameModeId];

export interface GameModeInfo {
  id: GameModeId;
  name: string;
  shortDescription: string;
  minPlayers: number;
}

export const GAME_MODES: readonly GameModeInfo[] = [
  {
    id: GameModeId.MASTER,
    name: 'Master',
    shortDescription: 'Perguntas e Respostas (Modo recomendado para cartas Master)',
    minPlayers: 2,
  },
  {
    id: GameModeId.STOP,
    name: 'STOP',
    shortDescription: 'Stop normal com auditoria nas respostas',
    minPlayers: 2,
  },
  {
    id: GameModeId.WHO_AM_I,
    name: 'Quem Sou Eu?',
    shortDescription: 'identidades secretas',
    minPlayers: 2,
  },
  {
    id: GameModeId.MOST_LIKELY,
    name: 'Mais Provável',
    shortDescription: 'Vote em quem combinaria mais com cada situação.',
    minPlayers: 2,
  },
  {
    id: GameModeId.NEVER_HAVE_I_EVER,
    name: 'Eu Nunca',
    shortDescription: 'Frases anônimas com votação Eu já / Eu nunca.',
    minPlayers: 2,
  },
  {
    id: GameModeId.IMPOSTOR,
    name: 'Impostor',
    shortDescription: 'Dicas em voz alta, votação e chance final do Impostor.',
    minPlayers: 3,
  },
  {
    id: GameModeId.WAVELENGTH,
    name: 'Sintonia',
    shortDescription: 'Escala de 0 a 100 com dicas e palpites por slider.',
    minPlayers: 2,
  },
  {
    id: GameModeId.TETRIZ,
    name: 'Tetriz Arena',
    shortDescription: 'Solo ou duelo com linhas de lixo, combos e contra-ataques.',
    minPlayers: 1,
  },
  {
    id: GameModeId.ROGUELITE,
    name: 'Legião Infinita',
    shortDescription: 'Roguelite + Autochess solo, co-op ou versus com código de save.',
    minPlayers: 1,
  },
] as const;

export type RoomPlayerStatus = 'idle' | 'master_choosing' | 'confirmed' | 'waiting';

export interface RoomPlayer {
  id: string;
  name: string;
  score: number;
  connected: boolean;
  orderIndex: number;
  status: RoomPlayerStatus;
  lastRoundPoints: number;
  lastAnswer: string | null;
}

// ---------- MASTER ----------

export const MasterPhase = {
  MASTER_CHOOSING: 'MASTER_CHOOSING',
  PLAYERS_ANSWERING: 'PLAYERS_ANSWERING',
  REVEAL_ANSWER: 'REVEAL_ANSWER',
  SCORE_DISTRIBUTION: 'SCORE_DISTRIBUTION',
} as const;

export type MasterPhase = (typeof MasterPhase)[keyof typeof MasterPhase];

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

export interface MasterModeState {
  mode: typeof GameModeId.MASTER;
  phase: MasterPhase;
  roundNumber: number;
  masterId: string | null;
  answerMode: AnswerMode | null;
  earlyEndAvailable: boolean;
  revealedAnswer: string | null;
  winnersOfRound: string[];
  phaseEndsAt: number | null;
  answersByPlayer: Record<string, string | null>;
}

// ---------- STOP ----------

export interface StopPreset {
  id: 'CLASSIC' | 'POP_GEEK' | 'CHAOS';
  name: string;
  categories: string[];
}

export const STOP_PRESETS: readonly StopPreset[] = [
  {
    id: 'CLASSIC',
    name: 'Clássico',
    categories: ['Nome', 'Animal', 'Objeto', 'Cor', 'CEP (Cidade/Estado/País)', 'Fruta'],
  },
  {
    id: 'POP_GEEK',
    name: 'Pop/Geek',
    categories: ['Filme/Série', 'Jogo', 'Personagem', 'Banda/Artista', 'Superpoder', 'App/Site'],
  },
  {
    id: 'CHAOS',
    name: 'Caos',
    categories: [
      'Desculpa esfarrapada',
      'Coisa que dá vergonha',
      'Nome de pet bizarro',
      'Sabor de pizza proibido',
      'Presente ruim',
      'Gíria ou bordão',
    ],
  },
] as const;

export const StopPhase = {
  WRITING: 'WRITING',
  COLLECTING: 'COLLECTING',
  AUDITING: 'AUDITING',
  ROUND_SUMMARY: 'ROUND_SUMMARY',
} as const;

export type StopPhase = (typeof StopPhase)[keyof typeof StopPhase];

export interface StopConfig {
  categories: string[];
  roundDurationSec: number;
  auditCategoryDurationSec: number;
  totalRounds: number;
  excludeRareLetters: boolean;
  minStopDelaySec: number;
}

export const DEFAULT_STOP_CONFIG: StopConfig = {
  categories: [...(STOP_PRESETS[0]?.categories ?? ['Nome', 'Animal', 'Objeto', 'Cor'])],
  roundDurationSec: 90,
  auditCategoryDurationSec: 30,
  totalRounds: 5,
  excludeRareLetters: true,
  minStopDelaySec: 10,
};

export interface StopAuditEntry {
  answerKey: string;
  answer: string;
  count: number;
  contestedByMe: boolean;
  contestCount: number;
  contestThreshold: number;
  invalidated: boolean;
}

export interface StopRoundSummaryItem {
  category: string;
  answer: string;
  points: number;
  status: 'unique' | 'duplicate' | 'contested' | 'empty';
}

export interface StopRoundSummaryEntry {
  playerId: string;
  playerName: string;
  totalPoints: number;
  items: StopRoundSummaryItem[];
}

export interface StopModeState {
  mode: typeof GameModeId.STOP;
  phase: StopPhase;
  roundNumber: number;
  totalRounds: number;
  letter: string;
  usedLetters: string[];
  categories: string[];
  phaseEndsAt: number | null;
  stopAvailableAt: number | null;
  stoppedByPlayerId: string | null;
  myDraft: Record<string, string>;
  auditCategoryIndex: number;
  auditEntries: StopAuditEntry[];
  roundSummary: StopRoundSummaryEntry[];
}

// ---------- WHO_AM_I ----------

export const WhoAmIPhase = {
  ASSIGNING: 'ASSIGNING',
  APPROVING: 'APPROVING',
  PLAYING: 'PLAYING',
} as const;

export type WhoAmIPhase = (typeof WhoAmIPhase)[keyof typeof WhoAmIPhase];

export interface WhoAmIConfig {
  allowSelfDiscoveryPoints: boolean;
}

export const DEFAULT_WHO_AM_I_CONFIG: WhoAmIConfig = {
  allowSelfDiscoveryPoints: true,
};

export type WhoAmIProposalStatus = 'PENDING' | 'APPROVED' | 'NEEDS_REVISION';

export interface WhoAmIProposalView {
  targetId: string;
  targetName: string;
  identity: string;
  status: WhoAmIProposalStatus;
  approveCount: number;
  rejectCount: number;
  validatorCount: number;
  myVote: 'approve' | 'reject' | null;
}

export interface WhoAmIIdentityCard {
  playerId: string;
  playerName: string;
  identity: string | null;
  discoveredOrder: number | null;
  isSelf: boolean;
}

export interface WhoAmIModeState {
  mode: typeof GameModeId.WHO_AM_I;
  phase: WhoAmIPhase;
  myTargetId: string | null;
  myTargetName: string | null;
  mySubmittedIdentity: boolean;
  needsMyRevision: boolean;
  proposalsToVote: WhoAmIProposalView[];
  cards: WhoAmIIdentityCard[];
  assignedCount: number;
  approvedCount: number;
  revisionCount: number;
  discoveredCount: number;
  totalCount: number;
}

// ---------- MOST_LIKELY ----------

export const MostLikelyPhase = {
  WRITING_PROMPT: 'WRITING_PROMPT',
  VOTING: 'VOTING',
  REVEAL: 'REVEAL',
} as const;

export type MostLikelyPhase = (typeof MostLikelyPhase)[keyof typeof MostLikelyPhase];

export interface MostLikelyConfig {
  promptSource: 'BANK' | 'PLAYERS';
  totalRounds: number;
  revealDurationSec: number;
}

export const DEFAULT_MOST_LIKELY_CONFIG: MostLikelyConfig = {
  promptSource: 'BANK',
  totalRounds: 10,
  revealDurationSec: 6,
};

export interface MostLikelyVoteTally {
  playerId: string;
  playerName: string;
  votes: number;
  isTop: boolean;
}

export interface MostLikelyModeState {
  mode: typeof GameModeId.MOST_LIKELY;
  phase: MostLikelyPhase;
  roundNumber: number;
  totalRounds: number;
  authorId: string | null;
  promptText: string;
  promptCategory: string | null;
  suggestion: string | null;
  myVote: string | null;
  voteTally: MostLikelyVoteTally[];
  mostVotedIds: string[];
  winnersOfRound: string[];
  phaseEndsAt: number | null;
}

// ---------- NEVER_HAVE_I_EVER ----------

export const NeverHaveIEverPhase = {
  WRITING: 'WRITING',
  ANSWERING: 'ANSWERING',
  REVEAL: 'REVEAL',
} as const;

export type NeverHaveIEverPhase =
  (typeof NeverHaveIEverPhase)[keyof typeof NeverHaveIEverPhase];

export interface NeverHaveIEverConfig {
  totalCycles: number;
  revealDurationSec: number;
  showResponders: boolean;
}

export const DEFAULT_NEVER_HAVE_I_EVER_CONFIG: NeverHaveIEverConfig = {
  totalCycles: 2,
  revealDurationSec: 5,
  showResponders: true,
};

export interface NeverHaveIEverModeState {
  mode: typeof GameModeId.NEVER_HAVE_I_EVER;
  phase: NeverHaveIEverPhase;
  cycleNumber: number;
  totalCycles: number;
  statementIndex: number;
  totalStatementsInCycle: number;
  currentStatement: string;
  suggestion: string | null;
  mySubmittedStatement: boolean;
  myAnswer: boolean | null;
  haveDoneCount: number;
  haveDonePlayerNames: string[];
  haveDonePlayerIds: string[];
  showResponders: boolean;
  phaseEndsAt: number | null;
}

// ---------- IMPOSTOR ----------

export const ImpostorPhase = {
  REVEAL_ROLE: 'REVEAL_ROLE',
  CLUES_AND_DISCUSSION: 'CLUES_AND_DISCUSSION',
  VOTING: 'VOTING',
  IMPOSTOR_GUESS: 'IMPOSTOR_GUESS',
  ROUND_RESULT: 'ROUND_RESULT',
} as const;

export type ImpostorPhase = (typeof ImpostorPhase)[keyof typeof ImpostorPhase];

export interface ImpostorConfig {
  impostorCount: 1 | 2;
  showCategoryToImpostor: boolean;
  totalRounds: number;
}

export const DEFAULT_IMPOSTOR_CONFIG: ImpostorConfig = {
  impostorCount: 1,
  showCategoryToImpostor: true,
  totalRounds: 5,
};

export interface ImpostorVoteTally {
  targetId: string | null;
  targetName: string;
  votes: number;
}

export type ImpostorOutcome =
  | 'INNOCENTS_WIN'
  | 'IMPOSTOR_ESCAPED'
  | 'IMPOSTOR_GUESSED'
  | null;

export interface ImpostorModeState {
  mode: typeof GameModeId.IMPOSTOR;
  phase: ImpostorPhase;
  roundNumber: number;
  totalRounds: number;
  myRole: 'IMPOSTOR' | 'INNOCENT' | null;
  myConfirmedRole: boolean;
  secretWord: string | null;
  categoryHint: string | null;
  votingRequestsCount: number;
  votingRequestsNeeded: number;
  myRequestedVoting: boolean;
  myVote: string | null | undefined;
  caughtImpostorId: string | null;
  impostorIds: string[];
  voteTally: ImpostorVoteTally[];
  impostorGuess: string | null;
  outcome: ImpostorOutcome;
  phaseEndsAt: number | null;
}

// ---------- WAVELENGTH ----------

export const WavelengthPhase = {
  MASTER_CLUE: 'MASTER_CLUE',
  PLAYERS_GUESSING: 'PLAYERS_GUESSING',
  REVEAL: 'REVEAL',
} as const;

export type WavelengthPhase = (typeof WavelengthPhase)[keyof typeof WavelengthPhase];

export interface WavelengthConfig {
  targetScore: number;
  revealDurationSec: number;
}

export const DEFAULT_WAVELENGTH_CONFIG: WavelengthConfig = {
  targetScore: 15,
  revealDurationSec: 6,
};

export interface WavelengthGuessResult {
  playerId: string;
  playerName: string;
  guess: number;
  diff: number;
  points: number;
}

export interface WavelengthModeState {
  mode: typeof GameModeId.WAVELENGTH;
  phase: WavelengthPhase;
  roundNumber: number;
  masterId: string | null;
  leftLabel: string;
  rightLabel: string;
  clue: string;
  target: number | null;
  myGuess: number | null;
  results: WavelengthGuessResult[];
  masterBonusAwarded: boolean;
  phaseEndsAt: number | null;
}

// ---------- UNIONS ----------

export type AnyModeConfig =
  | MasterConfig
  | StopConfig
  | WhoAmIConfig
  | MostLikelyConfig
  | NeverHaveIEverConfig
  | ImpostorConfig
  | WavelengthConfig
  | TetrizConfig
  | RogueliteConfig;

export type AnyModeState =
  | MasterModeState
  | StopModeState
  | WhoAmIModeState
  | MostLikelyModeState
  | NeverHaveIEverModeState
  | ImpostorModeState
  | WavelengthModeState
  | TetrizModeState
  | RogueliteModeState;

export * from './tetriz.js';
export * from './roguelite.js';
export * from './rogueliteSaveCode.js';

export interface RoomState {
  selectedMode: GameModeId;
  availableModes: GameModeId[];
  isPlaying: boolean;
  isGameOver: boolean;
  players: RoomPlayer[];
  winnerIds: string[];
  modeConfig: AnyModeConfig;
  modeState: AnyModeState | null;
}

// ---------- INFRA / CONTRACTS ----------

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

export interface ModeActionPayload {
  playerId: string;
  type: string;
  payload?: unknown;
}

export interface HostModeActionPayload {
  type: string;
  payload?: unknown;
}

export interface ClientToServerEvents {
  'host:join': (
    payload: { pin: string },
    ack?: (res: ActionResult) => void,
  ) => void;
  'host:select_mode': (
    payload: { mode: GameModeId },
    ack?: (res: ActionResult) => void,
  ) => void;
  'host:update_config': (
    config: Record<string, unknown>,
    ack?: (res: ActionResult) => void,
  ) => void;
  'host:start_game': (ack?: (res: ActionResult) => void) => void;
  'host:kick_player': (
    payload: { playerId: string },
    ack?: (res: ActionResult) => void,
  ) => void;
  'host:restart_game': (ack?: (res: ActionResult) => void) => void;
  'host:return_to_lobby': (ack?: (res: ActionResult) => void) => void;
  'host:mode_action': (
    payload: HostModeActionPayload,
    ack?: (res: ActionResult) => void,
  ) => void;
  'player:join': (
    payload: { playerId: string; name: string },
    ack?: (res: PlayerJoinResult) => void,
  ) => void;
  'player:reconnect': (
    payload: { playerId: string },
    ack?: (res: PlayerJoinResult) => void,
  ) => void;
  'mode:action': (
    payload: ModeActionPayload,
    ack?: (res: ActionResult) => void,
  ) => void;
}

export interface ServerToClientEvents {
  'room:state': (state: RoomState) => void;
  'player:kicked': (payload: { playerId: string; reason: string }) => void;
  'player:session': (payload: { playerId: string; name: string }) => void;
  'game:error': (payload: { message: string }) => void;
}

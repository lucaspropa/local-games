import {
  AnswerMode,
  DEFAULT_MASTER_CONFIG,
  GamePhase,
  MULTIPLE_CHOICE_OPTIONS,
  type ActionResult,
  type GameState,
  type MasterConfig,
  type PlayerJoinResult,
  type PlayerPublicState,
} from '@local-games/shared';

const MAX_NAME_LENGTH = 24;
const MAX_FREE_TEXT_LENGTH = 120;

export function normalizeFreeText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

interface InternalPlayer {
  id: string;
  name: string;
  score: number;
  connected: boolean;
  socketId: string | null;
  submittedAnswer: string | null;
  lastRoundPoints: number;
}

export type TimerHandle = ReturnType<typeof setTimeout>;

export interface EngineDependencies {
  random?: () => number;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => TimerHandle;
  clearTimer?: (handle: TimerHandle) => void;
  onStateChange?: (state: GameState) => void;
  onPlayerKicked?: (playerId: string, reason: string) => void;
}

function isMultipleChoiceOption(value: string): boolean {
  return (MULTIPLE_CHOICE_OPTIONS as readonly string[]).includes(value);
}

function isValidIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

export class GameEngine {
  private readonly random: () => number;
  private readonly now: () => number;
  private readonly setTimer: (fn: () => void, ms: number) => TimerHandle;
  private readonly clearTimer: (handle: TimerHandle) => void;
  private readonly onStateChange: ((state: GameState) => void) | undefined;
  private readonly onPlayerKicked: ((playerId: string, reason: string) => void) | undefined;

  private phase: GamePhase = GamePhase.LOBBY;
  private config: MasterConfig = { ...DEFAULT_MASTER_CONFIG };
  private players: InternalPlayer[] = [];
  private masterIndex = 0;
  private roundNumber = 0;
  private answerMode: AnswerMode | null = null;
  private masterAnswer: string | null = null;
  private earlyEndAvailable = false;
  private winnersOfRound: string[] = [];
  private winnerIds: string[] = [];
  private phaseEndsAt: number | null = null;

  private phaseTimer: TimerHandle | null = null;
  private earlyEndTimer: TimerHandle | null = null;

  constructor(deps: EngineDependencies = {}) {
    this.random = deps.random ?? Math.random;
    this.now = deps.now ?? Date.now;
    this.setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = deps.clearTimer ?? ((handle) => clearTimeout(handle));
    this.onStateChange = deps.onStateChange;
    this.onPlayerKicked = deps.onPlayerKicked;
  }

  public getPublicState(): GameState {
    const canReveal =
      this.phase === GamePhase.REVEAL_ANSWER ||
      this.phase === GamePhase.SCORE_DISTRIBUTION ||
      this.phase === GamePhase.GAME_OVER;

    const currentMasterId = this.getCurrentMasterId();

    const players: PlayerPublicState[] = this.players.map((player, index) => {
      const isMaster = player.id === currentMasterId;
      let hasSubmitted = false;

      if (this.phase === GamePhase.PLAYERS_ANSWERING) {
        hasSubmitted = isMaster || player.submittedAnswer !== null;
      } else if (canReveal) {
        hasSubmitted = isMaster || player.submittedAnswer !== null;
      }

      return {
        id: player.id,
        name: player.name,
        score: player.score,
        connected: player.connected,
        orderIndex: index,
        hasSubmitted,
        lastRoundPoints: player.lastRoundPoints,
        lastAnswer: canReveal ? (isMaster ? null : player.submittedAnswer) : null,
      };
    });

    return {
      phase: this.phase,
      config: { ...this.config },
      players,
      round: {
        roundNumber: this.roundNumber,
        masterId: this.phase === GamePhase.LOBBY ? null : currentMasterId,
        answerMode: this.phase === GamePhase.LOBBY ? null : this.answerMode,
        earlyEndAvailable:
          this.phase === GamePhase.PLAYERS_ANSWERING ? this.earlyEndAvailable : false,
        revealedAnswer: canReveal ? this.masterAnswer : null,
        winnersOfRound: canReveal ? [...this.winnersOfRound] : [],
        phaseEndsAt: this.phaseEndsAt,
      },
      winnerIds: this.phase === GamePhase.GAME_OVER ? [...this.winnerIds] : [],
    };
  }

  public getSocketIdForPlayer(playerId: string): string | null {
    return this.players.find((p) => p.id === playerId)?.socketId ?? null;
  }

  public updateConfig(partial: Partial<MasterConfig>): ActionResult {
    if (this.phase !== GamePhase.LOBBY) {
      return { ok: false, error: 'As configurações só podem ser alteradas no lobby.' };
    }

    const nextConfig: MasterConfig = { ...this.config };

    if (partial.targetScore !== undefined) {
      if (!isValidIntInRange(partial.targetScore, 1, 100)) {
        return { ok: false, error: 'Pontuação alvo deve ser um inteiro entre 1 e 100.' };
      }
      nextConfig.targetScore = partial.targetScore;
    }

    if (partial.revealDurationSec !== undefined) {
      if (!isValidIntInRange(partial.revealDurationSec, 1, 60)) {
        return { ok: false, error: 'Tempo de revelação deve ser um inteiro entre 1 e 60s.' };
      }
      nextConfig.revealDurationSec = partial.revealDurationSec;
    }

    if (partial.scoreDurationSec !== undefined) {
      if (!isValidIntInRange(partial.scoreDurationSec, 1, 60)) {
        return { ok: false, error: 'Tempo de pontuação deve ser um inteiro entre 1 e 60s.' };
      }
      nextConfig.scoreDurationSec = partial.scoreDurationSec;
    }

    if (partial.earlyEndDelaySec !== undefined) {
      if (!isValidIntInRange(partial.earlyEndDelaySec, 0, 60)) {
        return { ok: false, error: 'Tempo para encerramento antecipado deve estar entre 0 e 60s.' };
      }
      nextConfig.earlyEndDelaySec = partial.earlyEndDelaySec;
    }

    this.config = nextConfig;
    this.emitState();
    return { ok: true };
  }

  public joinPlayer(
    playerId: string,
    rawName: string,
    socketId: string | null,
  ): PlayerJoinResult {
    const cleanId = playerId.trim();
    if (!cleanId) {
      return { ok: false, error: 'Identificador de jogador inválido.' };
    }

    const existing = this.players.find((p) => p.id === cleanId);
    if (existing) {
      existing.connected = true;
      existing.socketId = socketId;
      this.emitState();
      return { ok: true, playerId: existing.id, name: existing.name };
    }

    const cleanName = rawName.trim();
    if (!cleanName) {
      return { ok: false, error: 'Informe um apelido.' };
    }
    if (cleanName.length > MAX_NAME_LENGTH) {
      return {
        ok: false,
        error: `O apelido deve ter no máximo ${MAX_NAME_LENGTH} caracteres.`,
      };
    }

    const normalizedName = normalizeFreeText(cleanName);
    const duplicate = this.players.some((p) => normalizeFreeText(p.name) === normalizedName);
    if (duplicate) {
      return { ok: false, error: 'Já existe um jogador com esse apelido na sala.' };
    }

    const newPlayer: InternalPlayer = {
      id: cleanId,
      name: cleanName,
      score: 0,
      connected: true,
      socketId,
      submittedAnswer: null,
      lastRoundPoints: 0,
    };
    this.players.push(newPlayer);
    this.emitState();
    return { ok: true, playerId: newPlayer.id, name: newPlayer.name };
  }

  public reconnectPlayer(playerId: string, socketId: string | null): PlayerJoinResult {
    const cleanId = playerId.trim();
    const existing = this.players.find((p) => p.id === cleanId);
    if (!existing) {
      return { ok: false, error: 'Sessão não encontrada.' };
    }

    existing.connected = true;
    existing.socketId = socketId;
    this.emitState();
    return { ok: true, playerId: existing.id, name: existing.name };
  }

  public disconnectSocket(socketId: string): void {
    const player = this.players.find((p) => p.socketId === socketId);
    if (!player) return;

    player.connected = false;
    player.socketId = null;
    this.emitState();
  }

  public startGame(): ActionResult {
    if (this.phase !== GamePhase.LOBBY) {
      return { ok: false, error: 'A partida já está em andamento.' };
    }
    if (this.players.length < 2) {
      return { ok: false, error: 'É necessário pelo menos 2 jogadores para iniciar.' };
    }

    this.beginNewMatch();
    return { ok: true };
  }

  public restartGame(): ActionResult {
    if (this.phase !== GamePhase.GAME_OVER) {
      return { ok: false, error: 'A partida atual ainda não terminou.' };
    }
    if (this.players.length < 2) {
      return { ok: false, error: 'É necessário pelo menos 2 jogadores para iniciar.' };
    }

    this.beginNewMatch();
    return { ok: true };
  }

  public returnToLobby(): ActionResult {
    this.clearAllTimers();
    this.phase = GamePhase.LOBBY;
    this.masterIndex = 0;
    this.roundNumber = 0;
    this.answerMode = null;
    this.masterAnswer = null;
    this.earlyEndAvailable = false;
    this.winnersOfRound = [];
    this.winnerIds = [];
    this.phaseEndsAt = null;
    for (const player of this.players) {
      player.score = 0;
      player.submittedAnswer = null;
      player.lastRoundPoints = 0;
    }
    this.emitState();
    return { ok: true };
  }

  public submitMasterAnswer(
    playerId: string,
    mode: AnswerMode,
    rawAnswer: string,
  ): ActionResult {
    if (this.phase !== GamePhase.MASTER_CHOOSING) {
      return { ok: false, error: 'Não é o momento de o Mestre definir a resposta.' };
    }
    if (playerId !== this.getCurrentMasterId()) {
      return { ok: false, error: 'Apenas o Mestre da rodada pode definir a resposta.' };
    }

    let validatedAnswer: string;
    if (mode === AnswerMode.MULTIPLE_CHOICE) {
      const candidate = rawAnswer.trim().toUpperCase();
      if (!isMultipleChoiceOption(candidate)) {
        return { ok: false, error: 'Escolha uma opção válida: A, B, C ou D.' };
      }
      validatedAnswer = candidate;
    } else if (mode === AnswerMode.FREE_TEXT) {
      const candidate = rawAnswer.trim();
      if (!candidate) {
        return { ok: false, error: 'Digite a resposta em texto livre.' };
      }
      if (candidate.length > MAX_FREE_TEXT_LENGTH) {
        return {
          ok: false,
          error: `A resposta deve ter no máximo ${MAX_FREE_TEXT_LENGTH} caracteres.`,
        };
      }
      validatedAnswer = candidate;
    } else {
      return { ok: false, error: 'Modo de resposta inválido.' };
    }

    this.answerMode = mode;
    this.masterAnswer = validatedAnswer;
    this.phase = GamePhase.PLAYERS_ANSWERING;
    this.phaseEndsAt = null;
    this.winnersOfRound = [];
    for (const player of this.players) {
      player.submittedAnswer = null;
      player.lastRoundPoints = 0;
    }

    this.clearEarlyEndTimer();
    if (this.config.earlyEndDelaySec <= 0) {
      this.earlyEndAvailable = true;
    } else {
      this.earlyEndAvailable = false;
      this.earlyEndTimer = this.setTimer(() => {
        this.earlyEndTimer = null;
        if (this.phase === GamePhase.PLAYERS_ANSWERING) {
          this.earlyEndAvailable = true;
          this.emitState();
        }
      }, this.config.earlyEndDelaySec * 1000);
    }

    this.emitState();
    return { ok: true };
  }

  public submitPlayerAnswer(playerId: string, rawAnswer: string): ActionResult {
    if (this.phase !== GamePhase.PLAYERS_ANSWERING) {
      return { ok: false, error: 'A rodada não está aceitando respostas no momento.' };
    }
    if (playerId === this.getCurrentMasterId()) {
      return { ok: false, error: 'O Mestre não responde à própria pergunta.' };
    }

    const player = this.players.find((p) => p.id === playerId);
    if (!player) {
      return { ok: false, error: 'Jogador não encontrado na sala.' };
    }
    if (player.submittedAnswer !== null) {
      return { ok: false, error: 'Você já enviou sua resposta nesta rodada.' };
    }

    let validatedAnswer: string;
    if (this.answerMode === AnswerMode.MULTIPLE_CHOICE) {
      const candidate = rawAnswer.trim().toUpperCase();
      if (!isMultipleChoiceOption(candidate)) {
        return { ok: false, error: 'Escolha uma opção válida: A, B, C ou D.' };
      }
      validatedAnswer = candidate;
    } else if (this.answerMode === AnswerMode.FREE_TEXT) {
      const candidate = rawAnswer.trim();
      if (!candidate) {
        return { ok: false, error: 'Digite sua resposta.' };
      }
      if (candidate.length > MAX_FREE_TEXT_LENGTH) {
        return {
          ok: false,
          error: `A resposta deve ter no máximo ${MAX_FREE_TEXT_LENGTH} caracteres.`,
        };
      }
      validatedAnswer = candidate;
    } else {
      return { ok: false, error: 'Modo de resposta não definido.' };
    }

    player.submittedAnswer = validatedAnswer;

    if (this.haveAllNonMastersSubmitted()) {
      this.enterRevealPhase();
    } else {
      this.emitState();
    }

    return { ok: true };
  }

  public endRoundEarly(playerId: string): ActionResult {
    if (this.phase !== GamePhase.PLAYERS_ANSWERING) {
      return { ok: false, error: 'Não há uma rodada em andamento para encerrar.' };
    }
    if (playerId !== this.getCurrentMasterId()) {
      return { ok: false, error: 'Apenas o Mestre pode encerrar a rodada antecipadamente.' };
    }
    if (!this.earlyEndAvailable) {
      return { ok: false, error: 'O encerramento antecipado ainda não está liberado.' };
    }

    this.enterRevealPhase();
    return { ok: true };
  }

  public kickPlayer(playerId: string): ActionResult {
    const kickedIdx = this.players.findIndex((p) => p.id === playerId);
    if (kickedIdx === -1) {
      return { ok: false, error: 'Jogador não encontrado.' };
    }

    const wasMaster = kickedIdx === this.masterIndex;
    this.players.splice(kickedIdx, 1);

    this.onPlayerKicked?.(playerId, 'Você foi expulso da sala pelo Host.');

    if (this.phase === GamePhase.LOBBY || this.phase === GamePhase.GAME_OVER) {
      if (this.players.length === 0) {
        this.masterIndex = 0;
      } else if (this.masterIndex >= this.players.length) {
        this.masterIndex = 0;
      }
      this.winnerIds = this.winnerIds.filter((id) => id !== playerId);
      this.emitState();
      return { ok: true };
    }

    if (this.players.length < 2) {
      this.returnToLobby();
      return { ok: true };
    }

    if (wasMaster) {
      this.masterIndex = kickedIdx % this.players.length;
      this.startFreshRound();
      return { ok: true };
    }

    if (kickedIdx < this.masterIndex) {
      this.masterIndex -= 1;
    }

    if (this.phase === GamePhase.PLAYERS_ANSWERING && this.haveAllNonMastersSubmitted()) {
      this.enterRevealPhase();
      return { ok: true };
    }

    this.emitState();
    return { ok: true };
  }

  public dispose(): void {
    this.clearAllTimers();
  }

  private getCurrentMasterId(): string | null {
    return this.players[this.masterIndex]?.id ?? null;
  }

  private beginNewMatch(): void {
    this.clearAllTimers();
    for (const player of this.players) {
      player.score = 0;
      player.submittedAnswer = null;
      player.lastRoundPoints = 0;
    }

    const rawRandom = this.random();
    const clampedRandom = Number.isFinite(rawRandom)
      ? Math.min(Math.max(rawRandom, 0), 0.999999999999)
      : 0;
    this.masterIndex = Math.floor(clampedRandom * this.players.length);
    this.roundNumber = 1;
    this.winnerIds = [];
    this.startFreshRoundState();
    this.emitState();
  }

  private startFreshRound(): void {
    this.clearAllTimers();
    this.startFreshRoundState();
    this.emitState();
  }

  private startFreshRoundState(): void {
    this.phase = GamePhase.MASTER_CHOOSING;
    this.answerMode = null;
    this.masterAnswer = null;
    this.earlyEndAvailable = false;
    this.winnersOfRound = [];
    this.phaseEndsAt = null;
    for (const player of this.players) {
      player.submittedAnswer = null;
      player.lastRoundPoints = 0;
    }
  }

  private haveAllNonMastersSubmitted(): boolean {
    const masterId = this.getCurrentMasterId();
    const nonMasters = this.players.filter((p) => p.id !== masterId);
    if (nonMasters.length === 0) return false;
    return nonMasters.every((p) => p.submittedAnswer !== null);
  }

  private enterRevealPhase(): void {
    this.clearAllTimers();
    this.phase = GamePhase.REVEAL_ANSWER;
    this.earlyEndAvailable = false;
    const durationMs = this.config.revealDurationSec * 1000;
    this.phaseEndsAt = this.now() + durationMs;
    this.emitState();

    this.phaseTimer = this.setTimer(() => {
      this.phaseTimer = null;
      this.enterScoreDistributionPhase();
    }, durationMs);
  }

  private enterScoreDistributionPhase(): void {
    this.clearAllTimers();
    this.phase = GamePhase.SCORE_DISTRIBUTION;
    const masterId = this.getCurrentMasterId();
    const winners: string[] = [];

    if (this.masterAnswer !== null) {
      const normalizedTarget =
        this.answerMode === AnswerMode.FREE_TEXT
          ? normalizeFreeText(this.masterAnswer)
          : this.masterAnswer.trim().toUpperCase();

      for (const player of this.players) {
        if (player.id === masterId) {
          player.lastRoundPoints = 0;
          continue;
        }
        if (player.submittedAnswer === null) {
          player.lastRoundPoints = 0;
          continue;
        }
        const normalizedAttempt =
          this.answerMode === AnswerMode.FREE_TEXT
            ? normalizeFreeText(player.submittedAnswer)
            : player.submittedAnswer.trim().toUpperCase();

        if (normalizedAttempt === normalizedTarget) {
          player.score += 1;
          player.lastRoundPoints = 1;
          winners.push(player.id);
        } else {
          player.lastRoundPoints = 0;
        }
      }
    }

    this.winnersOfRound = winners;
    const durationMs = this.config.scoreDurationSec * 1000;
    this.phaseEndsAt = this.now() + durationMs;
    this.emitState();

    this.phaseTimer = this.setTimer(() => {
      this.phaseTimer = null;
      this.advanceAfterScoreDistribution();
    }, durationMs);
  }

  private advanceAfterScoreDistribution(): void {
    const qualifyingWinners = this.players
      .filter((p) => p.score >= this.config.targetScore)
      .sort((a, b) => b.score - a.score);

    if (qualifyingWinners.length > 0) {
      const topScore = qualifyingWinners[0]?.score ?? this.config.targetScore;
      this.winnerIds = qualifyingWinners
        .filter((p) => p.score === topScore)
        .map((p) => p.id);
      this.phase = GamePhase.GAME_OVER;
      this.phaseEndsAt = null;
      this.emitState();
      return;
    }

    if (this.players.length < 2) {
      this.returnToLobby();
      return;
    }

    this.masterIndex = (this.masterIndex + 1) % this.players.length;
    this.roundNumber += 1;
    this.startFreshRound();
  }

  private clearEarlyEndTimer(): void {
    if (this.earlyEndTimer !== null) {
      this.clearTimer(this.earlyEndTimer);
      this.earlyEndTimer = null;
    }
  }

  private clearPhaseTimer(): void {
    if (this.phaseTimer !== null) {
      this.clearTimer(this.phaseTimer);
      this.phaseTimer = null;
    }
  }

  private clearAllTimers(): void {
    this.clearEarlyEndTimer();
    this.clearPhaseTimer();
  }

  private emitState(): void {
    this.onStateChange?.(this.getPublicState());
  }
}

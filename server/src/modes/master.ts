import {
  AnswerMode,
  DEFAULT_MASTER_CONFIG,
  GameModeId,
  MULTIPLE_CHOICE_OPTIONS,
  MasterPhase,
  type ActionResult,
  type MasterConfig,
  type MasterModeState,
  type RoomPlayerStatus,
} from '@local-games/shared';
import { normalizeText } from '../utils/text.js';
import type {
  GameModeEngine,
  ModeAction,
  ModeCallbacks,
  ModePlayerInfo,
  ModeRuntimeDeps,
  TimerHandle,
} from './types.js';

const MAX_FREE_TEXT_LENGTH = 120;

function isMultipleChoiceOption(value: string): boolean {
  return (MULTIPLE_CHOICE_OPTIONS as readonly string[]).includes(value);
}

function isValidIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

export class MasterModeEngine implements GameModeEngine<MasterConfig, MasterModeState> {
  public readonly id = GameModeId.MASTER;
  public readonly minPlayers = 2;

  private readonly deps: ModeRuntimeDeps;
  private config: MasterConfig = { ...DEFAULT_MASTER_CONFIG };
  private callbacks: ModeCallbacks | null = null;

  private active = false;
  private playerIds: string[] = [];
  private phase: MasterPhase = MasterPhase.MASTER_CHOOSING;
  private masterIndex = 0;
  private roundNumber = 0;
  private answerMode: AnswerMode | null = null;
  private masterAnswer: string | null = null;
  private earlyEndAvailable = false;
  private winnersOfRound: string[] = [];
  private phaseEndsAt: number | null = null;
  private submissions = new Map<string, string>();

  private phaseTimer: TimerHandle | null = null;
  private earlyEndTimer: TimerHandle | null = null;

  constructor(deps: ModeRuntimeDeps) {
    this.deps = deps;
  }

  public getDefaultConfig(): MasterConfig {
    return { ...DEFAULT_MASTER_CONFIG };
  }

  public getConfig(): MasterConfig {
    return { ...this.config };
  }

  public updateConfig(partial: Record<string, unknown>): ActionResult {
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
    return { ok: true };
  }

  public start(players: ModePlayerInfo[], callbacks: ModeCallbacks): ActionResult {
    if (players.length < this.minPlayers) {
      return { ok: false, error: 'É necessário pelo menos 2 jogadores para iniciar.' };
    }

    this.cleanup();
    this.callbacks = callbacks;
    this.active = true;
    this.playerIds = players.map((p) => p.id);

    const rawRandom = this.deps.random();
    const clampedRandom = Number.isFinite(rawRandom)
      ? Math.min(Math.max(rawRandom, 0), 0.999999999999)
      : 0;
    this.masterIndex = Math.floor(clampedRandom * this.playerIds.length);
    this.roundNumber = 1;
    this.resetRoundState();
    return { ok: true };
  }

  public handleAction(playerId: string, action: ModeAction): ActionResult {
    if (!this.active) {
      return { ok: false, error: 'A partida não está em andamento.' };
    }

    const payload = (action.payload ?? {}) as Record<string, unknown>;

    switch (action.type) {
      case 'MASTER_SUBMIT_ANSWER': {
        const mode = payload.mode;
        const answer = typeof payload.answer === 'string' ? payload.answer : '';
        if (mode !== AnswerMode.MULTIPLE_CHOICE && mode !== AnswerMode.FREE_TEXT) {
          return { ok: false, error: 'Modo de resposta inválido.' };
        }
        return this.submitMasterAnswer(playerId, mode, answer);
      }
      case 'PLAYER_SUBMIT_ANSWER': {
        const answer = typeof payload.answer === 'string' ? payload.answer : '';
        return this.submitPlayerAnswer(playerId, answer);
      }
      case 'MASTER_END_ROUND_EARLY':
        return this.endRoundEarly(playerId);
      default:
        return { ok: false, error: 'Ação inválida para o modo Mestre.' };
    }
  }

  public onPlayerAdded(player: ModePlayerInfo): void {
    if (!this.active) return;
    if (!this.playerIds.includes(player.id)) {
      this.playerIds.push(player.id);
    }
  }

  public onPlayerRemoved(playerId: string, remainingPlayers: ModePlayerInfo[]): void {
    if (!this.active) return;

    const kickedIdx = this.playerIds.indexOf(playerId);
    if (kickedIdx === -1) {
      this.playerIds = remainingPlayers.map((p) => p.id);
      return;
    }

    const wasMaster = kickedIdx === this.masterIndex;
    this.playerIds.splice(kickedIdx, 1);
    this.submissions.delete(playerId);
    this.winnersOfRound = this.winnersOfRound.filter((id) => id !== playerId);

    if (this.playerIds.length < this.minPlayers) {
      const cb = this.callbacks;
      this.cleanup();
      cb?.returnToLobby();
      return;
    }

    if (wasMaster) {
      this.masterIndex = kickedIdx % this.playerIds.length;
      this.clearAllTimers();
      this.resetRoundState();
      this.callbacks?.emitState();
      return;
    }

    if (kickedIdx < this.masterIndex) {
      this.masterIndex -= 1;
    }

    if (this.phase === MasterPhase.PLAYERS_ANSWERING && this.haveAllNonMastersSubmitted()) {
      this.enterRevealPhase();
      return;
    }

    this.callbacks?.emitState();
  }

  public getPlayerStatuses(): Record<string, RoomPlayerStatus> {
    const statuses: Record<string, RoomPlayerStatus> = {};
    const masterId = this.getCurrentMasterId();

    for (const id of this.playerIds) {
      if (this.phase === MasterPhase.MASTER_CHOOSING) {
        statuses[id] = id === masterId ? 'master_choosing' : 'waiting';
      } else if (this.phase === MasterPhase.PLAYERS_ANSWERING) {
        statuses[id] = id === masterId || this.submissions.has(id) ? 'confirmed' : 'waiting';
      } else if (this.phase === MasterPhase.REVEAL_ANSWER) {
        statuses[id] = id === masterId || this.submissions.has(id) ? 'confirmed' : 'idle';
      } else {
        statuses[id] = 'idle';
      }
    }

    return statuses;
  }

  public getPlayerLastAnswers(): Record<string, string | null> {
    const canReveal =
      this.phase === MasterPhase.REVEAL_ANSWER ||
      this.phase === MasterPhase.SCORE_DISTRIBUTION;
    const result: Record<string, string | null> = {};
    const masterId = this.getCurrentMasterId();

    for (const id of this.playerIds) {
      if (!canReveal || id === masterId) {
        result[id] = null;
      } else {
        result[id] = this.submissions.get(id) ?? null;
      }
    }

    return result;
  }

  public getStateForHost(): MasterModeState | null {
    return this.buildPublicState();
  }

  public getStateForPlayer(_playerId: string): MasterModeState | null {
    return this.buildPublicState();
  }

  public cleanup(): void {
    this.clearAllTimers();
    this.active = false;
    this.playerIds = [];
    this.phase = MasterPhase.MASTER_CHOOSING;
    this.masterIndex = 0;
    this.roundNumber = 0;
    this.answerMode = null;
    this.masterAnswer = null;
    this.earlyEndAvailable = false;
    this.winnersOfRound = [];
    this.phaseEndsAt = null;
    this.submissions.clear();
    this.callbacks = null;
  }

  private buildPublicState(): MasterModeState | null {
    if (!this.active && this.roundNumber === 0) {
      return null;
    }

    const canReveal =
      this.phase === MasterPhase.REVEAL_ANSWER ||
      this.phase === MasterPhase.SCORE_DISTRIBUTION;

    const masterId = this.getCurrentMasterId();
    const answersByPlayer: Record<string, string | null> = {};
    for (const id of this.playerIds) {
      answersByPlayer[id] =
        canReveal && id !== masterId ? (this.submissions.get(id) ?? null) : null;
    }

    return {
      mode: GameModeId.MASTER,
      phase: this.phase,
      roundNumber: this.roundNumber,
      masterId,
      answerMode: this.answerMode,
      earlyEndAvailable:
        this.phase === MasterPhase.PLAYERS_ANSWERING ? this.earlyEndAvailable : false,
      revealedAnswer: canReveal ? this.masterAnswer : null,
      winnersOfRound: canReveal ? [...this.winnersOfRound] : [],
      phaseEndsAt: this.phaseEndsAt,
      answersByPlayer,
    };
  }

  private submitMasterAnswer(
    playerId: string,
    mode: AnswerMode,
    rawAnswer: string,
  ): ActionResult {
    if (this.phase !== MasterPhase.MASTER_CHOOSING) {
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
    } else {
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
    }

    this.answerMode = mode;
    this.masterAnswer = validatedAnswer;
    this.phase = MasterPhase.PLAYERS_ANSWERING;
    this.phaseEndsAt = null;
    this.winnersOfRound = [];
    this.submissions.clear();

    this.clearEarlyEndTimer();
    if (this.config.earlyEndDelaySec <= 0) {
      this.earlyEndAvailable = true;
    } else {
      this.earlyEndAvailable = false;
      this.earlyEndTimer = this.deps.setTimer(() => {
        this.earlyEndTimer = null;
        if (this.phase === MasterPhase.PLAYERS_ANSWERING) {
          this.earlyEndAvailable = true;
          this.callbacks?.emitState();
        }
      }, this.config.earlyEndDelaySec * 1000);
    }

    this.callbacks?.emitState();
    return { ok: true };
  }

  private submitPlayerAnswer(playerId: string, rawAnswer: string): ActionResult {
    if (this.phase !== MasterPhase.PLAYERS_ANSWERING) {
      return { ok: false, error: 'A rodada não está aceitando respostas no momento.' };
    }
    if (playerId === this.getCurrentMasterId()) {
      return { ok: false, error: 'O Mestre não responde à própria pergunta.' };
    }
    if (!this.playerIds.includes(playerId)) {
      return { ok: false, error: 'Jogador não encontrado na sala.' };
    }
    if (this.submissions.has(playerId)) {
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

    this.submissions.set(playerId, validatedAnswer);

    if (this.haveAllNonMastersSubmitted()) {
      this.enterRevealPhase();
    } else {
      this.callbacks?.emitState();
    }

    return { ok: true };
  }

  private endRoundEarly(playerId: string): ActionResult {
    if (this.phase !== MasterPhase.PLAYERS_ANSWERING) {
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

  private getCurrentMasterId(): string | null {
    return this.playerIds[this.masterIndex] ?? null;
  }

  private resetRoundState(): void {
    this.phase = MasterPhase.MASTER_CHOOSING;
    this.answerMode = null;
    this.masterAnswer = null;
    this.earlyEndAvailable = false;
    this.winnersOfRound = [];
    this.phaseEndsAt = null;
    this.submissions.clear();
  }

  private haveAllNonMastersSubmitted(): boolean {
    const masterId = this.getCurrentMasterId();
    const nonMasters = this.playerIds.filter((id) => id !== masterId);
    if (nonMasters.length === 0) return false;
    return nonMasters.every((id) => this.submissions.has(id));
  }

  private enterRevealPhase(): void {
    this.clearAllTimers();
    this.phase = MasterPhase.REVEAL_ANSWER;
    this.earlyEndAvailable = false;
    const durationMs = this.config.revealDurationSec * 1000;
    this.phaseEndsAt = this.deps.now() + durationMs;
    this.callbacks?.emitState();

    this.phaseTimer = this.deps.setTimer(() => {
      this.phaseTimer = null;
      this.enterScoreDistributionPhase();
    }, durationMs);
  }

  private enterScoreDistributionPhase(): void {
    this.clearAllTimers();
    this.phase = MasterPhase.SCORE_DISTRIBUTION;
    const masterId = this.getCurrentMasterId();
    const winners: string[] = [];
    const pointsDelta: Record<string, number> = {};

    if (this.masterAnswer !== null) {
      const normalizedTarget =
        this.answerMode === AnswerMode.FREE_TEXT
          ? normalizeText(this.masterAnswer)
          : this.masterAnswer.trim().toUpperCase();

      for (const id of this.playerIds) {
        if (id === masterId) continue;
        const attempt = this.submissions.get(id);
        if (!attempt) continue;

        const normalizedAttempt =
          this.answerMode === AnswerMode.FREE_TEXT
            ? normalizeText(attempt)
            : attempt.trim().toUpperCase();

        if (normalizedAttempt === normalizedTarget) {
          winners.push(id);
          pointsDelta[id] = 1;
        }
      }
    }

    this.winnersOfRound = winners;
    this.callbacks?.awardPoints(pointsDelta);

    const durationMs = this.config.scoreDurationSec * 1000;
    this.phaseEndsAt = this.deps.now() + durationMs;
    this.callbacks?.emitState();

    this.phaseTimer = this.deps.setTimer(() => {
      this.phaseTimer = null;
      this.advanceAfterScoreDistribution();
    }, durationMs);
  }

  private advanceAfterScoreDistribution(): void {
    const players = this.callbacks?.getPlayers() ?? [];
    const qualifyingWinners = players
      .filter((p) => p.score >= this.config.targetScore)
      .sort((a, b) => b.score - a.score);

    if (qualifyingWinners.length > 0) {
      const topScore = qualifyingWinners[0]?.score ?? this.config.targetScore;
      const winnerIds = qualifyingWinners
        .filter((p) => p.score === topScore)
        .map((p) => p.id);
      this.clearAllTimers();
      this.phaseEndsAt = null;
      this.active = false;
      this.callbacks?.finishGame(winnerIds);
      return;
    }

    if (this.playerIds.length < this.minPlayers) {
      const cb = this.callbacks;
      this.cleanup();
      cb?.returnToLobby();
      return;
    }

    this.masterIndex = (this.masterIndex + 1) % this.playerIds.length;
    this.roundNumber += 1;
    this.clearAllTimers();
    this.resetRoundState();
    this.callbacks?.emitState();
  }

  private clearEarlyEndTimer(): void {
    if (this.earlyEndTimer !== null) {
      this.deps.clearTimer(this.earlyEndTimer);
      this.earlyEndTimer = null;
    }
  }

  private clearPhaseTimer(): void {
    if (this.phaseTimer !== null) {
      this.deps.clearTimer(this.phaseTimer);
      this.phaseTimer = null;
    }
  }

  private clearAllTimers(): void {
    this.clearEarlyEndTimer();
    this.clearPhaseTimer();
  }
}

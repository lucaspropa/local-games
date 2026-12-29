import {
  DEFAULT_IMPOSTOR_CONFIG,
  GameModeId,
  ImpostorPhase,
  type ActionResult,
  type ImpostorConfig,
  type ImpostorModeState,
  type ImpostorOutcome,
  type ImpostorVoteTally,
  type RoomPlayerStatus,
} from '@local-games/shared';
import { IMPOSTOR_WORDS } from '../data/impostorWords.js';
import { normalizeText } from '../utils/text.js';
import type {
  GameModeEngine,
  ModeAction,
  ModeCallbacks,
  ModePlayerInfo,
  ModeRuntimeDeps,
  TimerHandle,
} from './types.js';

const RESULT_DURATION_SEC = 7;

function isValidIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

export class ImpostorModeEngine
  implements GameModeEngine<ImpostorConfig, ImpostorModeState>
{
  public readonly id = GameModeId.IMPOSTOR;
  public readonly minPlayers = 3;

  private readonly deps: ModeRuntimeDeps;
  private config: ImpostorConfig = { ...DEFAULT_IMPOSTOR_CONFIG };
  private callbacks: ModeCallbacks | null = null;

  private active = false;
  private players: ModePlayerInfo[] = [];
  private phase: ImpostorPhase = ImpostorPhase.REVEAL_ROLE;
  private roundNumber = 0;
  private usedWordIndices = new Set<number>();
  private secretWord = '';
  private category = '';
  private impostorIds = new Set<string>();
  private roleConfirmed = new Set<string>();
  private votingRequests = new Set<string>();
  private votes = new Map<string, string | null>(); // voterId -> targetId | null (skip)
  private caughtImpostorId: string | null = null;
  private impostorGuess: string | null = null;
  private voteTally: ImpostorVoteTally[] = [];
  private outcome: ImpostorOutcome = null;
  private phaseEndsAt: number | null = null;
  private phaseTimer: TimerHandle | null = null;

  constructor(deps: ModeRuntimeDeps) {
    this.deps = deps;
  }

  public getDefaultConfig(): ImpostorConfig {
    return { ...DEFAULT_IMPOSTOR_CONFIG };
  }

  public getConfig(): ImpostorConfig {
    return { ...this.config };
  }

  public updateConfig(partial: Record<string, unknown>): ActionResult {
    const next = { ...this.config };

    if (partial.impostorCount !== undefined) {
      if (partial.impostorCount !== 1 && partial.impostorCount !== 2) {
        return { ok: false, error: 'Quantidade de impostores deve ser 1 ou 2.' };
      }
      next.impostorCount = partial.impostorCount;
    }
    if (partial.showCategoryToImpostor !== undefined) {
      if (typeof partial.showCategoryToImpostor !== 'boolean') {
        return { ok: false, error: 'Valor inválido.' };
      }
      next.showCategoryToImpostor = partial.showCategoryToImpostor;
    }
    if (partial.totalRounds !== undefined) {
      if (!isValidIntInRange(partial.totalRounds, 1, 20)) {
        return { ok: false, error: 'Número de rodadas deve estar entre 1 e 20.' };
      }
      next.totalRounds = partial.totalRounds;
    }

    this.config = next;
    return { ok: true };
  }

  public start(players: ModePlayerInfo[], callbacks: ModeCallbacks): ActionResult {
    if (players.length < this.minPlayers) {
      return { ok: false, error: 'É necessário pelo menos 3 jogadores para iniciar.' };
    }
    this.cleanup();
    this.callbacks = callbacks;
    this.active = true;
    this.players = players.map((p) => ({ ...p }));
    this.usedWordIndices.clear();
    this.roundNumber = 1;
    this.startRound();
    return { ok: true };
  }

  public handleAction(playerId: string, action: ModeAction): ActionResult {
    if (!this.active) return { ok: false, error: 'A partida não está em andamento.' };
    if (!this.players.some((p) => p.id === playerId)) {
      return { ok: false, error: 'Jogador não encontrado.' };
    }

    const payload = (action.payload ?? {}) as Record<string, unknown>;

    switch (action.type) {
      case 'CONFIRM_ROLE':
        return this.confirmRole(playerId);
      case 'REQUEST_VOTING':
        return this.requestVoting(playerId);
      case 'CAST_VOTE': {
        const target =
          payload.targetPlayerId === null
            ? null
            : typeof payload.targetPlayerId === 'string'
              ? payload.targetPlayerId
              : undefined;
        if (target === undefined) {
          return { ok: false, error: 'Voto inválido.' };
        }
        return this.castVote(playerId, target);
      }
      case 'SUBMIT_IMPOSTOR_GUESS': {
        const guess = typeof payload.guess === 'string' ? payload.guess : '';
        return this.submitImpostorGuess(playerId, guess);
      }
      default:
        return { ok: false, error: 'Ação inválida para o modo Impostor.' };
    }
  }

  public handleHostAction(action: ModeAction): ActionResult {
    if (!this.active) return { ok: false, error: 'A partida não está em andamento.' };

    switch (action.type) {
      case 'HOST_START_DISCUSSION':
        if (this.phase === ImpostorPhase.REVEAL_ROLE) {
          this.phase = ImpostorPhase.CLUES_AND_DISCUSSION;
          this.callbacks?.emitState();
          return { ok: true };
        }
        return { ok: false, error: 'Não está na revelação de papel.' };
      case 'HOST_OPEN_VOTING':
        if (
          this.phase === ImpostorPhase.CLUES_AND_DISCUSSION ||
          this.phase === ImpostorPhase.REVEAL_ROLE
        ) {
          this.enterVotingPhase();
          return { ok: true };
        }
        return { ok: false, error: 'Não é possível abrir a votação agora.' };
      case 'HOST_NEXT_ROUND':
        if (this.phase === ImpostorPhase.ROUND_RESULT) {
          this.advanceAfterResult();
          return { ok: true };
        }
        return { ok: false, error: 'Não está no resultado da rodada.' };
      default:
        return { ok: false, error: 'Ação de Host inválida.' };
    }
  }

  public onPlayerRemoved(playerId: string, remainingPlayers: ModePlayerInfo[]): void {
    if (!this.active) return;

    this.players = remainingPlayers.map((p) => ({ ...p }));
    this.roleConfirmed.delete(playerId);
    this.votingRequests.delete(playerId);
    this.votes.delete(playerId);
    const wasImpostor = this.impostorIds.delete(playerId);
    for (const [voter, target] of this.votes.entries()) {
      if (target === playerId) this.votes.delete(voter);
    }

    if (this.players.length < this.minPlayers) {
      const cb = this.callbacks;
      this.cleanup();
      cb?.returnToLobby();
      return;
    }

    if (
      this.phase !== ImpostorPhase.ROUND_RESULT &&
      (this.caughtImpostorId === playerId || (wasImpostor && this.impostorIds.size === 0))
    ) {
      this.finishRound('INNOCENTS_WIN');
      return;
    }

    if (
      this.phase === ImpostorPhase.REVEAL_ROLE &&
      this.players.every((p) => this.roleConfirmed.has(p.id))
    ) {
      this.phase = ImpostorPhase.CLUES_AND_DISCUSSION;
      this.callbacks?.emitState();
      return;
    }

    if (
      this.phase === ImpostorPhase.CLUES_AND_DISCUSSION &&
      this.votingRequests.size >= this.getVotingMajorityThreshold()
    ) {
      this.enterVotingPhase();
      return;
    }

    if (
      this.phase === ImpostorPhase.VOTING &&
      this.players.every((p) => this.votes.has(p.id))
    ) {
      this.resolveVotes();
      return;
    }

    this.callbacks?.emitState();
  }

  public getPlayerStatuses(): Record<string, RoomPlayerStatus> {
    const statuses: Record<string, RoomPlayerStatus> = {};
    for (const p of this.players) {
      if (this.phase === ImpostorPhase.REVEAL_ROLE) {
        statuses[p.id] = this.roleConfirmed.has(p.id) ? 'confirmed' : 'waiting';
      } else if (this.phase === ImpostorPhase.CLUES_AND_DISCUSSION) {
        statuses[p.id] = this.votingRequests.has(p.id) ? 'confirmed' : 'waiting';
      } else if (this.phase === ImpostorPhase.VOTING) {
        statuses[p.id] = this.votes.has(p.id) ? 'confirmed' : 'waiting';
      } else if (this.phase === ImpostorPhase.IMPOSTOR_GUESS) {
        statuses[p.id] = p.id === this.caughtImpostorId ? 'master_choosing' : 'waiting';
      } else {
        statuses[p.id] = 'idle';
      }
    }
    return statuses;
  }

  public getStateForHost(): ImpostorModeState | null {
    return this.buildState(null);
  }

  public getStateForPlayer(playerId: string): ImpostorModeState | null {
    return this.buildState(playerId);
  }

  public cleanup(): void {
    this.clearPhaseTimer();
    this.active = false;
    this.players = [];
    this.phase = ImpostorPhase.REVEAL_ROLE;
    this.roundNumber = 0;
    this.usedWordIndices.clear();
    this.secretWord = '';
    this.category = '';
    this.impostorIds.clear();
    this.roleConfirmed.clear();
    this.votingRequests.clear();
    this.votes.clear();
    this.caughtImpostorId = null;
    this.impostorGuess = null;
    this.voteTally = [];
    this.outcome = null;
    this.phaseEndsAt = null;
    this.callbacks = null;
  }

  private buildState(playerId: string | null): ImpostorModeState | null {
    if (!this.active && this.roundNumber === 0) return null;

    const isResult = this.phase === ImpostorPhase.ROUND_RESULT;
    const isImpostor = playerId !== null && this.impostorIds.has(playerId);
    const isInnocent = playerId !== null && !isImpostor;

    // STRICT SECURITY:
    // - Impostor NEVER sees secretWord until ROUND_RESULT
    // - Host NEVER sees secretWord or impostorIds until ROUND_RESULT
    const visibleWord = isResult || isInnocent ? this.secretWord : null;
    const visibleCategory =
      isResult ||
      isInnocent ||
      (isImpostor && this.config.showCategoryToImpostor)
        ? this.category
        : null;

    const myVote = playerId
      ? this.votes.has(playerId)
        ? (this.votes.get(playerId) ?? null)
        : undefined
      : undefined;

    return {
      mode: GameModeId.IMPOSTOR,
      phase: this.phase,
      roundNumber: this.roundNumber,
      totalRounds: this.config.totalRounds,
      myRole: playerId ? (isImpostor ? 'IMPOSTOR' : 'INNOCENT') : null,
      myConfirmedRole: playerId ? this.roleConfirmed.has(playerId) : false,
      secretWord: visibleWord,
      categoryHint: visibleCategory,
      votingRequestsCount: this.votingRequests.size,
      votingRequestsNeeded: this.getVotingMajorityThreshold(),
      myRequestedVoting: playerId ? this.votingRequests.has(playerId) : false,
      myVote,
      caughtImpostorId:
        this.phase === ImpostorPhase.IMPOSTOR_GUESS || isResult ? this.caughtImpostorId : null,
      impostorIds: isResult ? Array.from(this.impostorIds) : [],
      voteTally: isResult ? this.voteTally : [],
      impostorGuess: isResult ? this.impostorGuess : null,
      outcome: isResult ? this.outcome : null,
      phaseEndsAt: this.phaseEndsAt,
    };
  }

  private getVotingMajorityThreshold(): number {
    return Math.floor(this.players.length / 2) + 1;
  }

  private startRound(): void {
    this.clearPhaseTimer();
    this.phase = ImpostorPhase.REVEAL_ROLE;
    this.roleConfirmed.clear();
    this.votingRequests.clear();
    this.votes.clear();
    this.caughtImpostorId = null;
    this.impostorGuess = null;
    this.voteTally = [];
    this.outcome = null;
    this.phaseEndsAt = null;

    if (this.usedWordIndices.size >= IMPOSTOR_WORDS.length) {
      this.usedWordIndices.clear();
    }
    const available: number[] = [];
    for (let i = 0; i < IMPOSTOR_WORDS.length; i++) {
      if (!this.usedWordIndices.has(i)) available.push(i);
    }
    const r = Math.min(Math.max(this.deps.random(), 0), 0.999999999999);
    const chosenIdx = available[Math.floor(r * available.length)] ?? 0;
    this.usedWordIndices.add(chosenIdx);
    const entry = IMPOSTOR_WORDS[chosenIdx] ?? { category: 'Lugares', word: 'Praia' };
    this.secretWord = entry.word;
    this.category = entry.category;

    const effectiveCount =
      this.config.impostorCount === 2 && this.players.length >= 5 ? 2 : 1;
    const pool = [...this.players];
    this.impostorIds.clear();
    for (let i = 0; i < effectiveCount; i++) {
      const pickR = Math.min(Math.max(this.deps.random(), 0), 0.999999999999);
      const idx = Math.floor(pickR * pool.length);
      const chosen = pool.splice(idx, 1)[0];
      if (chosen) {
        this.impostorIds.add(chosen.id);
      }
    }
  }

  private confirmRole(playerId: string): ActionResult {
    if (this.phase !== ImpostorPhase.REVEAL_ROLE) {
      return { ok: false, error: 'Não está na revelação de papel.' };
    }
    this.roleConfirmed.add(playerId);
    if (this.players.every((p) => this.roleConfirmed.has(p.id))) {
      this.phase = ImpostorPhase.CLUES_AND_DISCUSSION;
    }
    this.callbacks?.emitState();
    return { ok: true };
  }

  private requestVoting(playerId: string): ActionResult {
    if (this.phase !== ImpostorPhase.CLUES_AND_DISCUSSION) {
      return { ok: false, error: 'A discussão não está aberta.' };
    }
    if (this.votingRequests.has(playerId)) {
      this.votingRequests.delete(playerId);
    } else {
      this.votingRequests.add(playerId);
    }

    if (this.votingRequests.size >= this.getVotingMajorityThreshold()) {
      this.enterVotingPhase();
    } else {
      this.callbacks?.emitState();
    }
    return { ok: true };
  }

  private enterVotingPhase(): void {
    this.phase = ImpostorPhase.VOTING;
    this.votes.clear();
    this.callbacks?.emitState();
  }

  private castVote(voterId: string, targetPlayerId: string | null): ActionResult {
    if (this.phase !== ImpostorPhase.VOTING) {
      return { ok: false, error: 'A votação não está aberta.' };
    }
    if (targetPlayerId !== null && !this.players.some((p) => p.id === targetPlayerId)) {
      return { ok: false, error: 'Jogador inválido.' };
    }
    if (this.votes.has(voterId)) {
      return { ok: false, error: 'Você já votou nesta rodada.' };
    }

    this.votes.set(voterId, targetPlayerId);
    if (this.players.every((p) => this.votes.has(p.id))) {
      this.resolveVotes();
    } else {
      this.callbacks?.emitState();
    }
    return { ok: true };
  }

  private resolveVotes(): void {
    const counts = new Map<string | null, number>();
    for (const target of this.votes.values()) {
      counts.set(target, (counts.get(target) ?? 0) + 1);
    }

    this.voteTally = Array.from(counts.entries())
      .map(([targetId, votes]) => ({
        targetId,
        targetName:
          targetId === null
            ? 'Pular / Abster'
            : (this.players.find((p) => p.id === targetId)?.name ?? 'Desconhecido'),
        votes,
      }))
      .sort((a, b) => b.votes - a.votes);

    const maxVotes = this.voteTally[0]?.votes ?? 0;
    const leaders = this.voteTally.filter((t) => t.votes === maxVotes);

    const singleLeader = leaders.length === 1 ? leaders[0]?.targetId : null;
    if (singleLeader && this.impostorIds.has(singleLeader)) {
      this.caughtImpostorId = singleLeader;
      this.phase = ImpostorPhase.IMPOSTOR_GUESS;
      this.callbacks?.emitState();
      return;
    }

    this.finishRound('IMPOSTOR_ESCAPED');
  }

  private submitImpostorGuess(playerId: string, rawGuess: string): ActionResult {
    if (this.phase !== ImpostorPhase.IMPOSTOR_GUESS) {
      return { ok: false, error: 'Não é o momento do palpite final.' };
    }
    if (playerId !== this.caughtImpostorId) {
      return { ok: false, error: 'Apenas o Impostor descoberto pode arriscar a palavra.' };
    }
    const clean = rawGuess.trim();
    if (!clean) {
      return { ok: false, error: 'Digite seu palpite para a palavra secreta.' };
    }

    this.impostorGuess = clean;
    if (normalizeText(clean) === normalizeText(this.secretWord)) {
      this.finishRound('IMPOSTOR_GUESSED');
    } else {
      this.finishRound('INNOCENTS_WIN');
    }
    return { ok: true };
  }

  private finishRound(outcome: Exclude<ImpostorOutcome, null>): void {
    this.clearPhaseTimer();
    this.outcome = outcome;
    this.phase = ImpostorPhase.ROUND_RESULT;

    const pointsDelta: Record<string, number> = {};
    if (outcome === 'IMPOSTOR_GUESSED' && this.caughtImpostorId) {
      pointsDelta[this.caughtImpostorId] = 3;
    } else if (outcome === 'IMPOSTOR_ESCAPED') {
      for (const impId of this.impostorIds) {
        pointsDelta[impId] = 2;
      }
    } else if (outcome === 'INNOCENTS_WIN') {
      for (const p of this.players) {
        if (!this.impostorIds.has(p.id)) {
          pointsDelta[p.id] = 2;
        }
      }
    }

    this.callbacks?.awardPoints(pointsDelta);
    const durationMs = RESULT_DURATION_SEC * 1000;
    this.phaseEndsAt = this.deps.now() + durationMs;
    this.callbacks?.emitState();

    this.phaseTimer = this.deps.setTimer(() => {
      this.phaseTimer = null;
      this.advanceAfterResult();
    }, durationMs);
  }

  private advanceAfterResult(): void {
    this.clearPhaseTimer();
    if (this.roundNumber >= this.config.totalRounds) {
      this.active = false;
      this.phaseEndsAt = null;
      this.callbacks?.finishGame();
      return;
    }

    this.roundNumber += 1;
    this.startRound();
    this.callbacks?.emitState();
  }

  private clearPhaseTimer(): void {
    if (this.phaseTimer !== null) {
      this.deps.clearTimer(this.phaseTimer);
      this.phaseTimer = null;
    }
  }
}

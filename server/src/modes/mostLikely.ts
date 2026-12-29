import {
  DEFAULT_MOST_LIKELY_CONFIG,
  GameModeId,
  MostLikelyPhase,
  type ActionResult,
  type MostLikelyConfig,
  type MostLikelyModeState,
  type MostLikelyVoteTally,
  type RoomPlayerStatus,
} from '@local-games/shared';
import { MOST_LIKELY_PROMPTS } from '../data/mostLikelyPrompts.js';
import type {
  GameModeEngine,
  ModeAction,
  ModeCallbacks,
  ModePlayerInfo,
  ModeRuntimeDeps,
  TimerHandle,
} from './types.js';

const MAX_PROMPT_LENGTH = 160;

function isValidIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

export class MostLikelyModeEngine
  implements GameModeEngine<MostLikelyConfig, MostLikelyModeState>
{
  public readonly id = GameModeId.MOST_LIKELY;
  public readonly minPlayers = 2;

  private readonly deps: ModeRuntimeDeps;
  private config: MostLikelyConfig = { ...DEFAULT_MOST_LIKELY_CONFIG };
  private callbacks: ModeCallbacks | null = null;

  private active = false;
  private players: ModePlayerInfo[] = [];
  private phase: MostLikelyPhase = MostLikelyPhase.VOTING;
  private roundNumber = 0;
  private authorIndex = 0;
  private usedPromptIndices = new Set<number>();
  private promptText = '';
  private promptCategory: string | null = null;
  private authorSuggestion: string | null = null;
  private votes = new Map<string, string>(); // voterId -> targetId
  private voteTally: MostLikelyVoteTally[] = [];
  private mostVotedIds: string[] = [];
  private winnersOfRound: string[] = [];
  private phaseEndsAt: number | null = null;
  private phaseTimer: TimerHandle | null = null;

  constructor(deps: ModeRuntimeDeps) {
    this.deps = deps;
  }

  public getDefaultConfig(): MostLikelyConfig {
    return { ...DEFAULT_MOST_LIKELY_CONFIG };
  }

  public getConfig(): MostLikelyConfig {
    return { ...this.config };
  }

  public updateConfig(partial: Record<string, unknown>): ActionResult {
    const next = { ...this.config };

    if (partial.promptSource !== undefined) {
      if (partial.promptSource !== 'BANK' && partial.promptSource !== 'PLAYERS') {
        return { ok: false, error: 'Origem das cartas inválida.' };
      }
      next.promptSource = partial.promptSource;
    }
    if (partial.totalRounds !== undefined) {
      if (!isValidIntInRange(partial.totalRounds, 1, 30)) {
        return { ok: false, error: 'Número de rodadas deve estar entre 1 e 30.' };
      }
      next.totalRounds = partial.totalRounds;
    }
    if (partial.revealDurationSec !== undefined) {
      if (!isValidIntInRange(partial.revealDurationSec, 2, 30)) {
        return { ok: false, error: 'Tempo de revelação deve estar entre 2 e 30s.' };
      }
      next.revealDurationSec = partial.revealDurationSec;
    }

    this.config = next;
    return { ok: true };
  }

  public start(players: ModePlayerInfo[], callbacks: ModeCallbacks): ActionResult {
    if (players.length < this.minPlayers) {
      return { ok: false, error: 'É necessário pelo menos 2 jogadores para iniciar.' };
    }

    this.cleanup();
    this.callbacks = callbacks;
    this.active = true;
    this.players = players.map((p) => ({ ...p }));
    this.usedPromptIndices.clear();
    this.roundNumber = 1;
    this.authorIndex = 0;
    this.startRound();
    return { ok: true };
  }

  public handleAction(playerId: string, action: ModeAction): ActionResult {
    if (!this.active) {
      return { ok: false, error: 'A partida não está em andamento.' };
    }
    if (!this.players.some((p) => p.id === playerId)) {
      return { ok: false, error: 'Jogador não encontrado.' };
    }

    const payload = (action.payload ?? {}) as Record<string, unknown>;

    switch (action.type) {
      case 'GET_SUGGESTION':
        return this.getSuggestion(playerId);
      case 'SUBMIT_PROMPT': {
        const text = typeof payload.text === 'string' ? payload.text : '';
        return this.submitPrompt(playerId, text);
      }
      case 'CAST_VOTE': {
        const targetPlayerId =
          typeof payload.targetPlayerId === 'string' ? payload.targetPlayerId : '';
        return this.castVote(playerId, targetPlayerId);
      }
      default:
        return { ok: false, error: 'Ação inválida para o modo Mais Provável.' };
    }
  }

  public handleHostAction(action: ModeAction): ActionResult {
    if (!this.active) return { ok: false, error: 'A partida não está em andamento.' };
    if (action.type === 'HOST_NEXT_ROUND' && this.phase === MostLikelyPhase.REVEAL) {
      this.advanceAfterReveal();
      return { ok: true };
    }
    return { ok: false, error: 'Ação de Host inválida.' };
  }

  public onPlayerAdded(player: ModePlayerInfo): void {
    if (!this.active) return;
    if (!this.players.some((p) => p.id === player.id)) {
      this.players.push({ ...player });
    }
  }

  public onPlayerRemoved(playerId: string, remainingPlayers: ModePlayerInfo[]): void {
    if (!this.active) return;

    const removedIdx = this.players.findIndex((p) => p.id === playerId);
    const wasAuthor = removedIdx === this.authorIndex;
    this.players = remainingPlayers.map((p) => ({ ...p }));
    this.votes.delete(playerId);
    for (const [voterId, targetId] of this.votes.entries()) {
      if (targetId === playerId) {
        this.votes.delete(voterId);
      }
    }

    if (this.players.length < this.minPlayers) {
      const cb = this.callbacks;
      this.cleanup();
      cb?.returnToLobby();
      return;
    }

    if (this.phase === MostLikelyPhase.WRITING_PROMPT && wasAuthor) {
      this.authorIndex = Math.max(0, removedIdx) % this.players.length;
      this.authorSuggestion = null;
      this.callbacks?.emitState();
      return;
    }

    if (removedIdx !== -1 && removedIdx < this.authorIndex) {
      this.authorIndex -= 1;
    }

    if (
      this.phase === MostLikelyPhase.VOTING &&
      this.players.every((p) => this.votes.has(p.id))
    ) {
      this.enterRevealPhase();
      return;
    }

    this.callbacks?.emitState();
  }

  public getPlayerStatuses(): Record<string, RoomPlayerStatus> {
    const statuses: Record<string, RoomPlayerStatus> = {};
    const authorId = this.players[this.authorIndex]?.id ?? null;

    for (const p of this.players) {
      if (this.phase === MostLikelyPhase.WRITING_PROMPT) {
        statuses[p.id] = p.id === authorId ? 'master_choosing' : 'waiting';
      } else if (this.phase === MostLikelyPhase.VOTING) {
        statuses[p.id] = this.votes.has(p.id) ? 'confirmed' : 'waiting';
      } else {
        statuses[p.id] = 'idle';
      }
    }
    return statuses;
  }

  public getStateForHost(): MostLikelyModeState | null {
    return this.buildState(null);
  }

  public getStateForPlayer(playerId: string): MostLikelyModeState | null {
    return this.buildState(playerId);
  }

  public cleanup(): void {
    this.clearPhaseTimer();
    this.active = false;
    this.players = [];
    this.phase = MostLikelyPhase.VOTING;
    this.roundNumber = 0;
    this.authorIndex = 0;
    this.usedPromptIndices.clear();
    this.promptText = '';
    this.promptCategory = null;
    this.authorSuggestion = null;
    this.votes.clear();
    this.voteTally = [];
    this.mostVotedIds = [];
    this.winnersOfRound = [];
    this.phaseEndsAt = null;
    this.callbacks = null;
  }

  private buildState(playerId: string | null): MostLikelyModeState | null {
    if (!this.active && this.roundNumber === 0) return null;
    const authorId =
      this.config.promptSource === 'PLAYERS'
        ? (this.players[this.authorIndex]?.id ?? null)
        : null;
    const isReveal = this.phase === MostLikelyPhase.REVEAL;

    return {
      mode: GameModeId.MOST_LIKELY,
      phase: this.phase,
      roundNumber: this.roundNumber,
      totalRounds: this.config.totalRounds,
      authorId,
      promptText: this.promptText,
      promptCategory: this.promptCategory,
      suggestion: playerId === authorId ? this.authorSuggestion : null,
      myVote: playerId ? (this.votes.get(playerId) ?? null) : null,
      voteTally: isReveal ? this.voteTally : [],
      mostVotedIds: isReveal ? this.mostVotedIds : [],
      winnersOfRound: isReveal ? this.winnersOfRound : [],
      phaseEndsAt: this.phaseEndsAt,
    };
  }

  private drawPrompt(): { category: string; text: string } {
    if (this.usedPromptIndices.size >= MOST_LIKELY_PROMPTS.length) {
      this.usedPromptIndices.clear();
    }
    const available: number[] = [];
    for (let i = 0; i < MOST_LIKELY_PROMPTS.length; i++) {
      if (!this.usedPromptIndices.has(i)) available.push(i);
    }
    const r = Math.min(Math.max(this.deps.random(), 0), 0.999999999999);
    const chosenIdx = available[Math.floor(r * available.length)] ?? 0;
    this.usedPromptIndices.add(chosenIdx);
    const prompt = MOST_LIKELY_PROMPTS[chosenIdx];
    return prompt ?? { category: 'Cotidiano', text: 'chegar atrasado ao rolê' };
  }

  private startRound(): void {
    this.clearPhaseTimer();
    this.votes.clear();
    this.voteTally = [];
    this.mostVotedIds = [];
    this.winnersOfRound = [];
    this.phaseEndsAt = null;
    this.authorSuggestion = null;

    if (this.config.promptSource === 'PLAYERS') {
      this.phase = MostLikelyPhase.WRITING_PROMPT;
      this.promptText = '';
      this.promptCategory = null;
    } else {
      const drawn = this.drawPrompt();
      this.promptText = drawn.text;
      this.promptCategory = drawn.category;
      this.phase = MostLikelyPhase.VOTING;
    }
  }

  private getSuggestion(playerId: string): ActionResult {
    const authorId = this.players[this.authorIndex]?.id;
    if (this.phase !== MostLikelyPhase.WRITING_PROMPT || playerId !== authorId) {
      return { ok: false, error: 'Apenas o autor da rodada pode pedir sugestão.' };
    }
    const drawn = this.drawPrompt();
    this.authorSuggestion = drawn.text;
    this.callbacks?.emitState();
    return { ok: true };
  }

  private submitPrompt(playerId: string, rawText: string): ActionResult {
    const authorId = this.players[this.authorIndex]?.id;
    if (this.phase !== MostLikelyPhase.WRITING_PROMPT || playerId !== authorId) {
      return { ok: false, error: 'Não é a sua vez de escrever a carta.' };
    }
    const clean = rawText.trim();
    if (!clean) {
      return { ok: false, error: 'Escreva uma situação.' };
    }
    if (clean.length > MAX_PROMPT_LENGTH) {
      return { ok: false, error: `Máximo de ${MAX_PROMPT_LENGTH} caracteres.` };
    }

    this.promptText = clean;
    this.promptCategory = 'Jogadores';
    this.authorSuggestion = null;
    this.phase = MostLikelyPhase.VOTING;
    this.callbacks?.emitState();
    return { ok: true };
  }

  private castVote(voterId: string, targetPlayerId: string): ActionResult {
    if (this.phase !== MostLikelyPhase.VOTING) {
      return { ok: false, error: 'A votação não está aberta.' };
    }
    if (!this.players.some((p) => p.id === targetPlayerId)) {
      return { ok: false, error: 'Jogador alvo inválido.' };
    }
    if (this.votes.has(voterId)) {
      return { ok: false, error: 'Você já votou nesta rodada.' };
    }

    this.votes.set(voterId, targetPlayerId);
    if (this.players.every((p) => this.votes.has(p.id))) {
      this.enterRevealPhase();
    } else {
      this.callbacks?.emitState();
    }
    return { ok: true };
  }

  private enterRevealPhase(): void {
    this.clearPhaseTimer();
    this.phase = MostLikelyPhase.REVEAL;

    const counts = new Map<string, number>();
    for (const targetId of this.votes.values()) {
      counts.set(targetId, (counts.get(targetId) ?? 0) + 1);
    }

    let maxVotes = 0;
    for (const c of counts.values()) {
      if (c > maxVotes) maxVotes = c;
    }

    const topIds = Array.from(counts.entries())
      .filter(([, c]) => c === maxVotes && maxVotes > 0)
      .map(([id]) => id);

    this.mostVotedIds = topIds;
    this.voteTally = this.players
      .map((p) => ({
        playerId: p.id,
        playerName: p.name,
        votes: counts.get(p.id) ?? 0,
        isTop: topIds.includes(p.id),
      }))
      .sort((a, b) => b.votes - a.votes || a.playerName.localeCompare(b.playerName));

    const pointsDelta: Record<string, number> = {};
    const winners: string[] = [];
    for (const [voterId, targetId] of this.votes.entries()) {
      if (topIds.includes(targetId)) {
        pointsDelta[voterId] = 1;
        winners.push(voterId);
      }
    }
    this.winnersOfRound = winners;
    this.callbacks?.awardPoints(pointsDelta);

    const durationMs = this.config.revealDurationSec * 1000;
    this.phaseEndsAt = this.deps.now() + durationMs;
    this.callbacks?.emitState();

    this.phaseTimer = this.deps.setTimer(() => {
      this.phaseTimer = null;
      this.advanceAfterReveal();
    }, durationMs);
  }

  private advanceAfterReveal(): void {
    this.clearPhaseTimer();
    if (this.roundNumber >= this.config.totalRounds) {
      this.active = false;
      this.phaseEndsAt = null;
      this.callbacks?.finishGame();
      return;
    }

    this.roundNumber += 1;
    this.authorIndex = (this.authorIndex + 1) % this.players.length;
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

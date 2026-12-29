import {
  DEFAULT_WAVELENGTH_CONFIG,
  GameModeId,
  WavelengthPhase,
  type ActionResult,
  type RoomPlayerStatus,
  type WavelengthConfig,
  type WavelengthGuessResult,
  type WavelengthModeState,
} from '@local-games/shared';
import { WAVELENGTH_PAIRS } from '../data/wavelengthPairs.js';
import type {
  GameModeEngine,
  ModeAction,
  ModeCallbacks,
  ModePlayerInfo,
  ModeRuntimeDeps,
  TimerHandle,
} from './types.js';

const MAX_CLUE_LENGTH = 80;

function isValidIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

export class WavelengthModeEngine
  implements GameModeEngine<WavelengthConfig, WavelengthModeState>
{
  public readonly id = GameModeId.WAVELENGTH;
  public readonly minPlayers = 2;

  private readonly deps: ModeRuntimeDeps;
  private config: WavelengthConfig = { ...DEFAULT_WAVELENGTH_CONFIG };
  private callbacks: ModeCallbacks | null = null;

  private active = false;
  private players: ModePlayerInfo[] = [];
  private phase: WavelengthPhase = WavelengthPhase.MASTER_CLUE;
  private masterIndex = 0;
  private roundNumber = 0;
  private usedPairIndices = new Set<number>();
  private leftLabel = '';
  private rightLabel = '';
  private target = 50;
  private clue = '';
  private guesses = new Map<string, number>();
  private results: WavelengthGuessResult[] = [];
  private masterBonusAwarded = false;
  private phaseEndsAt: number | null = null;
  private phaseTimer: TimerHandle | null = null;

  constructor(deps: ModeRuntimeDeps) {
    this.deps = deps;
  }

  public getDefaultConfig(): WavelengthConfig {
    return { ...DEFAULT_WAVELENGTH_CONFIG };
  }

  public getConfig(): WavelengthConfig {
    return { ...this.config };
  }

  public updateConfig(partial: Record<string, unknown>): ActionResult {
    const next = { ...this.config };
    if (partial.targetScore !== undefined) {
      if (!isValidIntInRange(partial.targetScore, 5, 100)) {
        return { ok: false, error: 'Limite de pontos deve estar entre 5 e 100.' };
      }
      next.targetScore = partial.targetScore;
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
    this.usedPairIndices.clear();

    const r = Math.min(Math.max(this.deps.random(), 0), 0.999999999999);
    this.masterIndex = Math.floor(r * this.players.length);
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
      case 'SUBMIT_CLUE': {
        const clue = typeof payload.clue === 'string' ? payload.clue : '';
        return this.submitClue(playerId, clue);
      }
      case 'SUBMIT_GUESS': {
        const value = payload.value;
        if (!isValidIntInRange(value, 0, 100)) {
          return { ok: false, error: 'Palpite deve ser um número entre 0 e 100.' };
        }
        return this.submitGuess(playerId, value);
      }
      default:
        return { ok: false, error: 'Ação inválida para o modo Sintonia.' };
    }
  }

  public handleHostAction(action: ModeAction): ActionResult {
    if (!this.active) return { ok: false, error: 'A partida não está em andamento.' };
    if (action.type === 'HOST_NEXT_ROUND' && this.phase === WavelengthPhase.REVEAL) {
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

    const kickedIdx = this.players.findIndex((p) => p.id === playerId);
    const wasMaster = kickedIdx === this.masterIndex;
    this.players = remainingPlayers.map((p) => ({ ...p }));
    this.guesses.delete(playerId);

    if (this.players.length < this.minPlayers) {
      const cb = this.callbacks;
      this.cleanup();
      cb?.returnToLobby();
      return;
    }

    if (wasMaster) {
      this.masterIndex = Math.max(0, kickedIdx) % this.players.length;
      this.startRound();
      this.callbacks?.emitState();
      return;
    }

    if (kickedIdx !== -1 && kickedIdx < this.masterIndex) {
      this.masterIndex -= 1;
    }

    const masterId = this.getCurrentMasterId();
    const nonMasters = this.players.filter((p) => p.id !== masterId);
    if (
      this.phase === WavelengthPhase.PLAYERS_GUESSING &&
      nonMasters.length > 0 &&
      nonMasters.every((p) => this.guesses.has(p.id))
    ) {
      this.enterRevealPhase();
      return;
    }

    this.callbacks?.emitState();
  }

  public getPlayerStatuses(): Record<string, RoomPlayerStatus> {
    const statuses: Record<string, RoomPlayerStatus> = {};
    const masterId = this.getCurrentMasterId();
    for (const p of this.players) {
      if (this.phase === WavelengthPhase.MASTER_CLUE) {
        statuses[p.id] = p.id === masterId ? 'master_choosing' : 'waiting';
      } else if (this.phase === WavelengthPhase.PLAYERS_GUESSING) {
        statuses[p.id] =
          p.id === masterId || this.guesses.has(p.id) ? 'confirmed' : 'waiting';
      } else {
        statuses[p.id] = 'idle';
      }
    }
    return statuses;
  }

  public getStateForHost(): WavelengthModeState | null {
    return this.buildState(null);
  }

  public getStateForPlayer(playerId: string): WavelengthModeState | null {
    return this.buildState(playerId);
  }

  public cleanup(): void {
    this.clearPhaseTimer();
    this.active = false;
    this.players = [];
    this.phase = WavelengthPhase.MASTER_CLUE;
    this.masterIndex = 0;
    this.roundNumber = 0;
    this.usedPairIndices.clear();
    this.leftLabel = '';
    this.rightLabel = '';
    this.target = 50;
    this.clue = '';
    this.guesses.clear();
    this.results = [];
    this.masterBonusAwarded = false;
    this.phaseEndsAt = null;
    this.callbacks = null;
  }

  private buildState(playerId: string | null): WavelengthModeState | null {
    if (!this.active && this.roundNumber === 0) return null;

    const masterId = this.getCurrentMasterId();
    const isReveal = this.phase === WavelengthPhase.REVEAL;
    const isMaster = playerId !== null && playerId === masterId;

    // STRICT SECURITY: target is ONLY sent to Master before REVEAL
    const visibleTarget = isReveal || isMaster ? this.target : null;

    return {
      mode: GameModeId.WAVELENGTH,
      phase: this.phase,
      roundNumber: this.roundNumber,
      masterId,
      leftLabel: this.leftLabel,
      rightLabel: this.rightLabel,
      clue: this.clue,
      target: visibleTarget,
      myGuess: playerId ? (this.guesses.get(playerId) ?? null) : null,
      results: isReveal ? this.results : [],
      masterBonusAwarded: isReveal ? this.masterBonusAwarded : false,
      phaseEndsAt: this.phaseEndsAt,
    };
  }

  private getCurrentMasterId(): string | null {
    return this.players[this.masterIndex]?.id ?? null;
  }

  private startRound(): void {
    this.clearPhaseTimer();
    this.phase = WavelengthPhase.MASTER_CLUE;
    this.clue = '';
    this.guesses.clear();
    this.results = [];
    this.masterBonusAwarded = false;
    this.phaseEndsAt = null;

    if (this.usedPairIndices.size >= WAVELENGTH_PAIRS.length) {
      this.usedPairIndices.clear();
    }
    const available: number[] = [];
    for (let i = 0; i < WAVELENGTH_PAIRS.length; i++) {
      if (!this.usedPairIndices.has(i)) available.push(i);
    }
    const rPair = Math.min(Math.max(this.deps.random(), 0), 0.999999999999);
    const pairIdx = available[Math.floor(rPair * available.length)] ?? 0;
    this.usedPairIndices.add(pairIdx);
    const pair = WAVELENGTH_PAIRS[pairIdx] ?? { left: 'Frio', right: 'Quente' };
    this.leftLabel = pair.left;
    this.rightLabel = pair.right;

    const rTarget = Math.min(Math.max(this.deps.random(), 0), 0.999999999999);
    this.target = Math.floor(rTarget * 101); // 0..100
  }

  private submitClue(playerId: string, rawClue: string): ActionResult {
    if (this.phase !== WavelengthPhase.MASTER_CLUE) {
      return { ok: false, error: 'Não é o momento de enviar a dica.' };
    }
    if (playerId !== this.getCurrentMasterId()) {
      return { ok: false, error: 'Apenas o Mestre da rodada pode confirmar a dica.' };
    }
    this.clue = rawClue.trim().slice(0, MAX_CLUE_LENGTH);
    this.phase = WavelengthPhase.PLAYERS_GUESSING;
    this.callbacks?.emitState();
    return { ok: true };
  }

  private submitGuess(playerId: string, value: number): ActionResult {
    if (this.phase !== WavelengthPhase.PLAYERS_GUESSING) {
      return { ok: false, error: 'Os palpites não estão abertos.' };
    }
    if (playerId === this.getCurrentMasterId()) {
      return { ok: false, error: 'O Mestre não envia palpite.' };
    }
    if (this.guesses.has(playerId)) {
      return { ok: false, error: 'Você já confirmou seu palpite.' };
    }

    this.guesses.set(playerId, value);
    const masterId = this.getCurrentMasterId();
    const nonMasters = this.players.filter((p) => p.id !== masterId);
    if (nonMasters.every((p) => this.guesses.has(p.id))) {
      this.enterRevealPhase();
    } else {
      this.callbacks?.emitState();
    }
    return { ok: true };
  }

  private enterRevealPhase(): void {
    this.clearPhaseTimer();
    this.phase = WavelengthPhase.REVEAL;

    const masterId = this.getCurrentMasterId();
    const nonMasters = this.players.filter((p) => p.id !== masterId);
    const pointsDelta: Record<string, number> = {};
    let closeCount = 0;

    this.results = nonMasters
      .map((p) => {
        const guess = this.guesses.get(p.id) ?? 50;
        const diff = Math.abs(guess - this.target);
        let points = 0;
        if (diff <= 4) points = 4;
        else if (diff <= 10) points = 3;
        else if (diff <= 18) points = 1;

        if (diff <= 12) closeCount += 1;
        pointsDelta[p.id] = points;

        return {
          playerId: p.id,
          playerName: p.name,
          guess,
          diff,
          points,
        };
      })
      .sort((a, b) => a.diff - b.diff);

    this.masterBonusAwarded =
      nonMasters.length > 0 && closeCount >= Math.ceil(nonMasters.length / 2);
    if (this.masterBonusAwarded && masterId) {
      pointsDelta[masterId] = 2;
    }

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
    const currentPlayers = this.callbacks?.getPlayers() ?? [];
    const winners = currentPlayers.filter((p) => p.score >= this.config.targetScore);
    if (winners.length > 0) {
      this.active = false;
      this.phaseEndsAt = null;
      this.callbacks?.finishGame();
      return;
    }

    this.masterIndex = (this.masterIndex + 1) % this.players.length;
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

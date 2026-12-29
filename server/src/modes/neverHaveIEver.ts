import {
  DEFAULT_NEVER_HAVE_I_EVER_CONFIG,
  GameModeId,
  NeverHaveIEverPhase,
  type ActionResult,
  type NeverHaveIEverConfig,
  type NeverHaveIEverModeState,
  type RoomPlayerStatus,
} from '@local-games/shared';
import { NEVER_HAVE_I_EVER_SUGGESTIONS } from '../data/neverHaveIEverSuggestions.js';
import type {
  GameModeEngine,
  ModeAction,
  ModeCallbacks,
  ModePlayerInfo,
  ModeRuntimeDeps,
  TimerHandle,
} from './types.js';

const MAX_STATEMENT_LENGTH = 160;

function isValidIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

export class NeverHaveIEverModeEngine
  implements GameModeEngine<NeverHaveIEverConfig, NeverHaveIEverModeState>
{
  public readonly id = GameModeId.NEVER_HAVE_I_EVER;
  public readonly minPlayers = 2;

  private readonly deps: ModeRuntimeDeps;
  private config: NeverHaveIEverConfig = { ...DEFAULT_NEVER_HAVE_I_EVER_CONFIG };
  private callbacks: ModeCallbacks | null = null;

  private active = false;
  private players: ModePlayerInfo[] = [];
  private phase: NeverHaveIEverPhase = NeverHaveIEverPhase.WRITING;
  private cycleNumber = 0;
  private statementsWritten = new Map<string, string>(); // private author -> text
  private shuffledStatements: string[] = []; // author stripped strictly!
  private statementIndex = 0;
  private suggestions = new Map<string, string>();
  private usedSuggestions = new Set<number>();
  private answers = new Map<string, boolean>(); // playerId -> true (Eu já) / false (Eu nunca)
  private haveDoneIds: string[] = [];
  private phaseEndsAt: number | null = null;
  private phaseTimer: TimerHandle | null = null;

  constructor(deps: ModeRuntimeDeps) {
    this.deps = deps;
  }

  public getDefaultConfig(): NeverHaveIEverConfig {
    return { ...DEFAULT_NEVER_HAVE_I_EVER_CONFIG };
  }

  public getConfig(): NeverHaveIEverConfig {
    return { ...this.config };
  }

  public updateConfig(partial: Record<string, unknown>): ActionResult {
    const next = { ...this.config };

    if (partial.totalCycles !== undefined) {
      if (!isValidIntInRange(partial.totalCycles, 1, 10)) {
        return { ok: false, error: 'Número de ciclos deve estar entre 1 e 10.' };
      }
      next.totalCycles = partial.totalCycles;
    }
    if (partial.revealDurationSec !== undefined) {
      if (!isValidIntInRange(partial.revealDurationSec, 2, 30)) {
        return { ok: false, error: 'Tempo de revelação deve estar entre 2 e 30s.' };
      }
      next.revealDurationSec = partial.revealDurationSec;
    }
    if (partial.showResponders !== undefined) {
      if (typeof partial.showResponders !== 'boolean') {
        return { ok: false, error: 'Valor inválido.' };
      }
      next.showResponders = partial.showResponders;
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
    this.cycleNumber = 1;
    this.usedSuggestions.clear();
    this.startWritingCycle();
    return { ok: true };
  }

  public handleAction(playerId: string, action: ModeAction): ActionResult {
    if (!this.active) return { ok: false, error: 'A partida não está em andamento.' };
    if (!this.players.some((p) => p.id === playerId)) {
      return { ok: false, error: 'Jogador não encontrado.' };
    }

    const payload = (action.payload ?? {}) as Record<string, unknown>;

    switch (action.type) {
      case 'REQUEST_SUGGESTION':
        return this.requestSuggestion(playerId);
      case 'SUBMIT_STATEMENT': {
        const text = typeof payload.text === 'string' ? payload.text : '';
        return this.submitStatement(playerId, text);
      }
      case 'SUBMIT_ANSWER': {
        const haveDone = payload.haveDone;
        if (typeof haveDone !== 'boolean') {
          return { ok: false, error: 'Resposta inválida.' };
        }
        return this.submitAnswer(playerId, haveDone);
      }
      default:
        return { ok: false, error: 'Ação inválida para o modo Eu Nunca.' };
    }
  }

  public handleHostAction(action: ModeAction): ActionResult {
    if (!this.active) return { ok: false, error: 'A partida não está em andamento.' };
    if (action.type === 'HOST_NEXT_STATEMENT' && this.phase === NeverHaveIEverPhase.REVEAL) {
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

    this.players = remainingPlayers.map((p) => ({ ...p }));
    this.statementsWritten.delete(playerId);
    this.suggestions.delete(playerId);
    this.answers.delete(playerId);
    this.haveDoneIds = this.haveDoneIds.filter((id) => id !== playerId);

    if (this.players.length < this.minPlayers) {
      const cb = this.callbacks;
      this.cleanup();
      cb?.returnToLobby();
      return;
    }

    if (
      this.phase === NeverHaveIEverPhase.WRITING &&
      this.players.every((p) => this.statementsWritten.has(p.id))
    ) {
      this.startAnsweringCycle();
      return;
    }

    if (
      this.phase === NeverHaveIEverPhase.ANSWERING &&
      this.players.every((p) => this.answers.has(p.id))
    ) {
      this.enterRevealPhase();
      return;
    }

    this.callbacks?.emitState();
  }

  public getPlayerStatuses(): Record<string, RoomPlayerStatus> {
    const statuses: Record<string, RoomPlayerStatus> = {};
    for (const p of this.players) {
      if (this.phase === NeverHaveIEverPhase.WRITING) {
        statuses[p.id] = this.statementsWritten.has(p.id) ? 'confirmed' : 'waiting';
      } else if (this.phase === NeverHaveIEverPhase.ANSWERING) {
        statuses[p.id] = this.answers.has(p.id) ? 'confirmed' : 'waiting';
      } else {
        statuses[p.id] = 'idle';
      }
    }
    return statuses;
  }

  public getStateForHost(): NeverHaveIEverModeState | null {
    return this.buildState(null);
  }

  public getStateForPlayer(playerId: string): NeverHaveIEverModeState | null {
    return this.buildState(playerId);
  }

  public cleanup(): void {
    this.clearPhaseTimer();
    this.active = false;
    this.players = [];
    this.phase = NeverHaveIEverPhase.WRITING;
    this.cycleNumber = 0;
    this.statementsWritten.clear();
    this.shuffledStatements = [];
    this.statementIndex = 0;
    this.suggestions.clear();
    this.usedSuggestions.clear();
    this.answers.clear();
    this.haveDoneIds = [];
    this.phaseEndsAt = null;
    this.callbacks = null;
  }

  private buildState(playerId: string | null): NeverHaveIEverModeState | null {
    if (!this.active && this.cycleNumber === 0) return null;

    const isReveal = this.phase === NeverHaveIEverPhase.REVEAL;
    const exposeNames = isReveal && this.config.showResponders;
    const currentStatement =
      this.phase === NeverHaveIEverPhase.WRITING
        ? ''
        : (this.shuffledStatements[this.statementIndex] ?? '');

    return {
      mode: GameModeId.NEVER_HAVE_I_EVER,
      phase: this.phase,
      cycleNumber: this.cycleNumber,
      totalCycles: this.config.totalCycles,
      statementIndex: this.statementIndex,
      totalStatementsInCycle: this.shuffledStatements.length,
      currentStatement,
      suggestion: playerId ? (this.suggestions.get(playerId) ?? null) : null,
      mySubmittedStatement: playerId ? this.statementsWritten.has(playerId) : false,
      myAnswer: playerId ? (this.answers.get(playerId) ?? null) : null,
      haveDoneCount: isReveal ? this.haveDoneIds.length : 0,
      haveDonePlayerIds: exposeNames ? [...this.haveDoneIds] : [],
      haveDonePlayerNames: exposeNames
        ? this.haveDoneIds
            .map((id) => this.players.find((p) => p.id === id)?.name)
            .filter((n): n is string => Boolean(n))
        : [],
      showResponders: this.config.showResponders,
      phaseEndsAt: this.phaseEndsAt,
    };
  }

  private startWritingCycle(): void {
    this.clearPhaseTimer();
    this.phase = NeverHaveIEverPhase.WRITING;
    this.statementsWritten.clear();
    this.shuffledStatements = [];
    this.statementIndex = 0;
    this.suggestions.clear();
    this.answers.clear();
    this.haveDoneIds = [];
    this.phaseEndsAt = null;
  }

  private requestSuggestion(playerId: string): ActionResult {
    if (this.phase !== NeverHaveIEverPhase.WRITING) {
      return { ok: false, error: 'Não está na fase de escrita.' };
    }
    if (this.usedSuggestions.size >= NEVER_HAVE_I_EVER_SUGGESTIONS.length) {
      this.usedSuggestions.clear();
    }
    const available: number[] = [];
    for (let i = 0; i < NEVER_HAVE_I_EVER_SUGGESTIONS.length; i++) {
      if (!this.usedSuggestions.has(i)) available.push(i);
    }
    const r = Math.min(Math.max(this.deps.random(), 0), 0.999999999999);
    const chosenIdx = available[Math.floor(r * available.length)] ?? 0;
    this.usedSuggestions.add(chosenIdx);
    const text = NEVER_HAVE_I_EVER_SUGGESTIONS[chosenIdx] ?? 'falado sozinho em voz alta';
    this.suggestions.set(playerId, text);
    this.callbacks?.emitState();
    return { ok: true };
  }

  private submitStatement(playerId: string, rawText: string): ActionResult {
    if (this.phase !== NeverHaveIEverPhase.WRITING) {
      return { ok: false, error: 'Não está na fase de escrita.' };
    }
    const clean = rawText
      .trim()
      .replace(/^eu nunca\s+/i, '')
      .trim();
    if (!clean) {
      return { ok: false, error: 'Escreva uma frase.' };
    }
    if (clean.length > MAX_STATEMENT_LENGTH) {
      return { ok: false, error: `Máximo de ${MAX_STATEMENT_LENGTH} caracteres.` };
    }

    this.statementsWritten.set(playerId, clean);
    if (this.players.every((p) => this.statementsWritten.has(p.id))) {
      this.startAnsweringCycle();
    } else {
      this.callbacks?.emitState();
    }
    return { ok: true };
  }

  private startAnsweringCycle(): void {
    // Strip authors completely and shuffle anonymously
    const list = Array.from(this.statementsWritten.values());
    this.statementsWritten.clear();
    for (let i = list.length - 1; i > 0; i--) {
      const r = Math.min(Math.max(this.deps.random(), 0), 0.999999999999);
      const j = Math.floor(r * (i + 1));
      const tmp = list[i];
      const swap = list[j];
      if (tmp !== undefined && swap !== undefined) {
        list[i] = swap;
        list[j] = tmp;
      }
    }

    this.shuffledStatements = list;
    this.statementIndex = 0;
    this.phase = NeverHaveIEverPhase.ANSWERING;
    this.answers.clear();
    this.haveDoneIds = [];
    this.phaseEndsAt = null;
    this.callbacks?.emitState();
  }

  private submitAnswer(playerId: string, haveDone: boolean): ActionResult {
    if (this.phase !== NeverHaveIEverPhase.ANSWERING) {
      return { ok: false, error: 'Não é o momento de responder.' };
    }
    if (this.answers.has(playerId)) {
      return { ok: false, error: 'Você já respondeu a esta frase.' };
    }

    this.answers.set(playerId, haveDone);
    if (this.players.every((p) => this.answers.has(p.id))) {
      this.enterRevealPhase();
    } else {
      this.callbacks?.emitState();
    }
    return { ok: true };
  }

  private enterRevealPhase(): void {
    this.clearPhaseTimer();
    this.phase = NeverHaveIEverPhase.REVEAL;

    const doneIds: string[] = [];
    const pointsDelta: Record<string, number> = {};
    for (const p of this.players) {
      if (this.answers.get(p.id) === true) {
        doneIds.push(p.id);
        pointsDelta[p.id] = 1;
      }
    }

    this.haveDoneIds = doneIds;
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
    if (this.statementIndex + 1 < this.shuffledStatements.length) {
      this.statementIndex += 1;
      this.phase = NeverHaveIEverPhase.ANSWERING;
      this.answers.clear();
      this.haveDoneIds = [];
      this.phaseEndsAt = null;
      this.callbacks?.emitState();
      return;
    }

    if (this.cycleNumber >= this.config.totalCycles) {
      this.active = false;
      this.phaseEndsAt = null;
      this.callbacks?.finishGame();
      return;
    }

    this.cycleNumber += 1;
    this.startWritingCycle();
    this.callbacks?.emitState();
  }

  private clearPhaseTimer(): void {
    if (this.phaseTimer !== null) {
      this.deps.clearTimer(this.phaseTimer);
      this.phaseTimer = null;
    }
  }
}

import {
  DEFAULT_STOP_CONFIG,
  GameModeId,
  StopPhase,
  type ActionResult,
  type RoomPlayerStatus,
  type StopAuditEntry,
  type StopConfig,
  type StopModeState,
  type StopRoundSummaryEntry,
  type StopRoundSummaryItem,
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

const ALL_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const RARE_LETTERS = new Set(['K', 'W', 'Y']);
const ROUND_SUMMARY_DURATION_SEC = 8;
const COLLECTING_DURATION_MS = 1500;

function isValidIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

export class StopModeEngine implements GameModeEngine<StopConfig, StopModeState> {
  public readonly id = GameModeId.STOP;
  public readonly minPlayers = 2;

  private readonly deps: ModeRuntimeDeps;
  private config: StopConfig = {
    ...DEFAULT_STOP_CONFIG,
    categories: [...DEFAULT_STOP_CONFIG.categories],
  };
  private callbacks: ModeCallbacks | null = null;

  private active = false;
  private players: ModePlayerInfo[] = [];
  private phase: StopPhase = StopPhase.WRITING;
  private roundNumber = 0;
  private letter = 'A';
  private usedLetters: string[] = [];
  private phaseEndsAt: number | null = null;
  private writingStartedAt = 0;
  private stopAvailableAt: number | null = null;
  private stoppedByPlayerId: string | null = null;

  private drafts = new Map<string, Record<string, string>>();
  private finalizedPlayers = new Set<string>();
  private auditCategoryIndex = 0;
  // category -> answerKey (trimmed exact string) -> set of contesting playerIds
  private contests = new Map<string, Map<string, Set<string>>>();
  private auditConfirmed = new Set<string>();
  private roundSummary: StopRoundSummaryEntry[] = [];

  private phaseTimer: TimerHandle | null = null;

  constructor(deps: ModeRuntimeDeps) {
    this.deps = deps;
  }

  public getDefaultConfig(): StopConfig {
    return {
      ...DEFAULT_STOP_CONFIG,
      categories: [...DEFAULT_STOP_CONFIG.categories],
    };
  }

  public getConfig(): StopConfig {
    return {
      ...this.config,
      categories: [...this.config.categories],
    };
  }

  public updateConfig(partial: Record<string, unknown>): ActionResult {
    const next: StopConfig = {
      ...this.config,
      categories: [...this.config.categories],
    };

    if (partial.categories !== undefined) {
      if (!Array.isArray(partial.categories)) {
        return { ok: false, error: 'Categorias inválidas.' };
      }
      const cleaned = partial.categories
        .filter((c): c is string => typeof c === 'string')
        .map((c) => c.trim())
        .filter((c) => c.length > 0 && c.length <= 40);
      const unique = Array.from(new Set(cleaned));
      if (unique.length < 2 || unique.length > 12) {
        return { ok: false, error: 'Defina entre 2 e 12 categorias.' };
      }
      next.categories = unique;
    }

    if (partial.roundDurationSec !== undefined) {
      if (!isValidIntInRange(partial.roundDurationSec, 20, 300)) {
        return { ok: false, error: 'Tempo por rodada deve estar entre 20 e 300s.' };
      }
      next.roundDurationSec = partial.roundDurationSec;
    }

    if (partial.auditCategoryDurationSec !== undefined) {
      if (!isValidIntInRange(partial.auditCategoryDurationSec, 5, 120)) {
        return { ok: false, error: 'Tempo de auditoria deve estar entre 5 e 120s.' };
      }
      next.auditCategoryDurationSec = partial.auditCategoryDurationSec;
    }

    if (partial.totalRounds !== undefined) {
      if (!isValidIntInRange(partial.totalRounds, 1, 20)) {
        return { ok: false, error: 'Número de rodadas deve estar entre 1 e 20.' };
      }
      next.totalRounds = partial.totalRounds;
    }

    if (partial.excludeRareLetters !== undefined) {
      if (typeof partial.excludeRareLetters !== 'boolean') {
        return { ok: false, error: 'Valor inválido para exclusão de letras.' };
      }
      next.excludeRareLetters = partial.excludeRareLetters;
    }

    if (partial.minStopDelaySec !== undefined) {
      if (!isValidIntInRange(partial.minStopDelaySec, 0, 60)) {
        return { ok: false, error: 'Tempo mínimo para STOP deve estar entre 0 e 60s.' };
      }
      next.minStopDelaySec = partial.minStopDelaySec;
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
    this.usedLetters = [];
    this.roundNumber = 1;
    this.startWritingPhase();
    return { ok: true };
  }

  public handleAction(playerId: string, action: ModeAction): ActionResult {
    if (!this.active) {
      return { ok: false, error: 'A partida não está em andamento.' };
    }
    if (!this.players.some((p) => p.id === playerId)) {
      return { ok: false, error: 'Jogador não encontrado na partida.' };
    }

    const payload = (action.payload ?? {}) as Record<string, unknown>;

    switch (action.type) {
      case 'SYNC_DRAFT':
        return this.syncDraft(playerId, payload.answers);
      case 'FINALIZE_DRAFT':
        return this.finalizeDraft(playerId, payload.answers);
      case 'CALL_STOP':
        return this.callStop(playerId, payload.answers);
      case 'TOGGLE_CONTEST': {
        const answerKey = typeof payload.answerKey === 'string' ? payload.answerKey : '';
        return this.toggleContest(playerId, answerKey);
      }
      case 'CONFIRM_AUDIT':
        return this.confirmAudit(playerId);
      default:
        return { ok: false, error: 'Ação inválida para o modo STOP.' };
    }
  }

  public handleHostAction(action: ModeAction): ActionResult {
    if (!this.active) {
      return { ok: false, error: 'A partida não está em andamento.' };
    }

    switch (action.type) {
      case 'HOST_END_WRITING':
        if (this.phase !== StopPhase.WRITING) {
          return { ok: false, error: 'A escrita já foi encerrada.' };
        }
        this.stoppedByPlayerId = null;
        this.enterCollectingPhase(null);
        return { ok: true };
      case 'HOST_ADVANCE_AUDIT':
        if (this.phase !== StopPhase.AUDITING) {
          return { ok: false, error: 'Não está em fase de auditoria.' };
        }
        this.advanceAuditCategory();
        return { ok: true };
      case 'HOST_NEXT_ROUND':
        if (this.phase !== StopPhase.ROUND_SUMMARY) {
          return { ok: false, error: 'Não está no resumo da rodada.' };
        }
        this.advanceAfterSummary();
        return { ok: true };
      default:
        return { ok: false, error: 'Ação de Host inválida para o modo STOP.' };
    }
  }

  public onPlayerAdded(player: ModePlayerInfo): void {
    if (!this.active) return;
    if (!this.players.some((p) => p.id === player.id)) {
      this.players.push({ ...player });
      if (this.phase === StopPhase.COLLECTING) {
        this.finalizedPlayers.add(player.id);
      }
    }
  }

  public onPlayerRemoved(playerId: string, remainingPlayers: ModePlayerInfo[]): void {
    if (!this.active) return;

    this.players = remainingPlayers.map((p) => ({ ...p }));
    this.drafts.delete(playerId);
    this.finalizedPlayers.delete(playerId);
    this.auditConfirmed.delete(playerId);

    for (const categoryMap of this.contests.values()) {
      for (const contesters of categoryMap.values()) {
        contesters.delete(playerId);
      }
    }

    if (this.players.length < this.minPlayers) {
      const cb = this.callbacks;
      this.cleanup();
      cb?.returnToLobby();
      return;
    }

    if (
      this.phase === StopPhase.COLLECTING &&
      this.players.every((p) => this.finalizedPlayers.has(p.id))
    ) {
      this.enterAuditingPhase();
      return;
    }

    if (
      this.phase === StopPhase.AUDITING &&
      this.players.every((p) => this.auditConfirmed.has(p.id))
    ) {
      this.advanceAuditCategory();
      return;
    }

    this.callbacks?.emitState();
  }

  public getPlayerStatuses(): Record<string, RoomPlayerStatus> {
    const statuses: Record<string, RoomPlayerStatus> = {};
    for (const p of this.players) {
      if (this.phase === StopPhase.WRITING) {
        statuses[p.id] = 'waiting';
      } else if (this.phase === StopPhase.COLLECTING) {
        statuses[p.id] = this.finalizedPlayers.has(p.id) ? 'confirmed' : 'waiting';
      } else if (this.phase === StopPhase.AUDITING) {
        statuses[p.id] = this.auditConfirmed.has(p.id) ? 'confirmed' : 'waiting';
      } else {
        statuses[p.id] = 'idle';
      }
    }
    return statuses;
  }

  public getStateForHost(): StopModeState | null {
    return this.buildState(null);
  }

  public getStateForPlayer(playerId: string): StopModeState | null {
    return this.buildState(playerId);
  }

  public cleanup(): void {
    this.clearPhaseTimer();
    this.active = false;
    this.players = [];
    this.phase = StopPhase.WRITING;
    this.roundNumber = 0;
    this.letter = 'A';
    this.usedLetters = [];
    this.phaseEndsAt = null;
    this.stopAvailableAt = null;
    this.stoppedByPlayerId = null;
    this.drafts.clear();
    this.finalizedPlayers.clear();
    this.auditCategoryIndex = 0;
    this.contests.clear();
    this.auditConfirmed.clear();
    this.roundSummary = [];
    this.callbacks = null;
  }

  private buildState(playerId: string | null): StopModeState | null {
    if (!this.active && this.roundNumber === 0) return null;

    const myDraft =
      playerId &&
      (this.phase === StopPhase.WRITING || this.phase === StopPhase.COLLECTING)
        ? { ...(this.drafts.get(playerId) ?? {}) }
        : {};

    return {
      mode: GameModeId.STOP,
      phase: this.phase,
      roundNumber: this.roundNumber,
      totalRounds: this.config.totalRounds,
      letter: this.letter,
      usedLetters: [...this.usedLetters],
      categories: [...this.config.categories],
      phaseEndsAt: this.phaseEndsAt,
      stopAvailableAt: this.phase === StopPhase.WRITING ? this.stopAvailableAt : null,
      stoppedByPlayerId: this.stoppedByPlayerId,
      myDraft,
      auditCategoryIndex: this.auditCategoryIndex,
      auditEntries:
        this.phase === StopPhase.AUDITING ? this.buildCurrentAuditEntries(playerId) : [],
      roundSummary: this.phase === StopPhase.ROUND_SUMMARY ? this.roundSummary : [],
    };
  }

  private sanitizeAnswers(raw: unknown): Record<string, string> | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const record = raw as Record<string, unknown>;
    const cleaned: Record<string, string> = {};
    for (const category of this.config.categories) {
      const value = record[category];
      // Preserve exact casing and accents; only apply trim()
      cleaned[category] = typeof value === 'string' ? value.trim().slice(0, 60) : '';
    }
    return cleaned;
  }

  private syncDraft(playerId: string, rawAnswers: unknown): ActionResult {
    const canSync =
      this.phase === StopPhase.WRITING ||
      (this.phase === StopPhase.COLLECTING && !this.finalizedPlayers.has(playerId));
    if (!canSync) {
      return { ok: false, error: 'O tempo de escrita já encerrou.' };
    }
    const cleaned = this.sanitizeAnswers(rawAnswers);
    if (!cleaned) {
      return { ok: false, error: 'Respostas inválidas.' };
    }
    this.drafts.set(playerId, cleaned);
    return { ok: true };
  }

  private finalizeDraft(playerId: string, rawAnswers: unknown): ActionResult {
    if (this.phase !== StopPhase.COLLECTING) {
      return { ok: false, error: 'A coleta de respostas já foi encerrada.' };
    }
    if (this.finalizedPlayers.has(playerId)) {
      return { ok: true };
    }

    if (rawAnswers !== undefined) {
      const cleaned = this.sanitizeAnswers(rawAnswers);
      if (!cleaned) {
        return { ok: false, error: 'Respostas inválidas.' };
      }
      this.drafts.set(playerId, cleaned);
    }

    this.finalizedPlayers.add(playerId);
    if (this.players.every((p) => this.finalizedPlayers.has(p.id))) {
      this.enterAuditingPhase();
    } else {
      this.callbacks?.emitState();
    }
    return { ok: true };
  }

  private callStop(playerId: string, rawAnswers: unknown): ActionResult {
    if (this.phase === StopPhase.COLLECTING) {
      return this.finalizeDraft(playerId, rawAnswers);
    }
    if (this.phase !== StopPhase.WRITING) {
      return { ok: false, error: 'A escrita já foi encerrada.' };
    }

    if (rawAnswers !== undefined) {
      const cleaned = this.sanitizeAnswers(rawAnswers);
      if (cleaned) {
        this.drafts.set(playerId, cleaned);
      }
    }

    const callerAnswers = this.drafts.get(playerId) ?? {};
    const allFilled = this.config.categories.every(
      (cat) => (callerAnswers[cat] ?? '').trim().length > 0,
    );
    const delayPassed =
      this.deps.now() >= this.writingStartedAt + this.config.minStopDelaySec * 1000;

    if (!allFilled && !delayPassed) {
      return {
        ok: false,
        error: `Preencha todas as categorias ou aguarde ${this.config.minStopDelaySec}s para pedir STOP.`,
      };
    }

    this.stoppedByPlayerId = playerId;
    this.enterCollectingPhase(playerId);
    return { ok: true };
  }

  private toggleContest(playerId: string, rawAnswerKey: string): ActionResult {
    if (this.phase !== StopPhase.AUDITING) {
      return { ok: false, error: 'Não está em fase de auditoria.' };
    }
    const answerKey = rawAnswerKey.trim();
    if (!answerKey) {
      return { ok: false, error: 'Resposta inválida para contestação.' };
    }
    const category = this.config.categories[this.auditCategoryIndex];
    if (!category) {
      return { ok: false, error: 'Categoria inválida.' };
    }

    const exists = this.players.some(
      (p) => (this.drafts.get(p.id)?.[category] ?? '').trim() === answerKey,
    );
    if (!exists) {
      return { ok: false, error: 'Resposta não encontrada nesta categoria.' };
    }

    let categoryMap = this.contests.get(category);
    if (!categoryMap) {
      categoryMap = new Map<string, Set<string>>();
      this.contests.set(category, categoryMap);
    }
    let contesters = categoryMap.get(answerKey);
    if (!contesters) {
      contesters = new Set<string>();
      categoryMap.set(answerKey, contesters);
    }

    if (contesters.has(playerId)) {
      contesters.delete(playerId);
    } else {
      contesters.add(playerId);
    }

    this.callbacks?.emitState();
    return { ok: true };
  }

  private confirmAudit(playerId: string): ActionResult {
    if (this.phase !== StopPhase.AUDITING) {
      return { ok: false, error: 'Não está em fase de auditoria.' };
    }

    this.auditConfirmed.add(playerId);

    if (this.players.every((p) => this.auditConfirmed.has(p.id))) {
      this.advanceAuditCategory();
    } else {
      this.callbacks?.emitState();
    }

    return { ok: true };
  }

  private pickNextLetter(): string {
    const pool = ALL_LETTERS.filter((l) => {
      if (this.config.excludeRareLetters && RARE_LETTERS.has(l)) return false;
      return !this.usedLetters.includes(l);
    });
    const fallbackPool =
      pool.length > 0
        ? pool
        : ALL_LETTERS.filter((l) => !this.config.excludeRareLetters || !RARE_LETTERS.has(l));
    const finalPool = fallbackPool.length > 0 ? fallbackPool : ALL_LETTERS;
    const rawRandom = this.deps.random();
    const clamped = Number.isFinite(rawRandom)
      ? Math.min(Math.max(rawRandom, 0), 0.999999999999)
      : 0;
    const chosen = finalPool[Math.floor(clamped * finalPool.length)] ?? 'A';
    this.usedLetters.push(chosen);
    return chosen;
  }

  private startWritingPhase(): void {
    this.clearPhaseTimer();
    this.phase = StopPhase.WRITING;
    this.letter = this.pickNextLetter();
    this.stoppedByPlayerId = null;
    this.drafts.clear();
    this.finalizedPlayers.clear();
    this.contests.clear();
    this.auditConfirmed.clear();
    this.auditCategoryIndex = 0;
    this.roundSummary = [];

    const now = this.deps.now();
    this.writingStartedAt = now;
    this.stopAvailableAt = now + this.config.minStopDelaySec * 1000;
    const durationMs = this.config.roundDurationSec * 1000;
    this.phaseEndsAt = now + durationMs;

    this.phaseTimer = this.deps.setTimer(() => {
      this.phaseTimer = null;
      if (this.phase === StopPhase.WRITING) {
        this.stoppedByPlayerId = null;
        this.enterCollectingPhase(null);
      }
    }, durationMs);
  }

  private enterCollectingPhase(callerId: string | null): void {
    this.clearPhaseTimer();
    this.phase = StopPhase.COLLECTING;
    this.stopAvailableAt = null;
    this.finalizedPlayers.clear();
    if (callerId) {
      this.finalizedPlayers.add(callerId);
    }

    if (this.players.every((p) => this.finalizedPlayers.has(p.id))) {
      this.enterAuditingPhase();
      return;
    }

    this.phaseEndsAt = this.deps.now() + COLLECTING_DURATION_MS;
    this.phaseTimer = this.deps.setTimer(() => {
      this.phaseTimer = null;
      if (this.phase === StopPhase.COLLECTING) {
        this.enterAuditingPhase();
      }
    }, COLLECTING_DURATION_MS);
    this.callbacks?.emitState();
  }

  private enterAuditingPhase(): void {
    this.phase = StopPhase.AUDITING;
    this.stopAvailableAt = null;
    this.finalizedPlayers.clear();
    this.auditCategoryIndex = 0;
    this.auditConfirmed.clear();
    this.startAuditCategoryTimer();
    this.callbacks?.emitState();
  }

  private startAuditCategoryTimer(): void {
    this.clearPhaseTimer();
    const durationMs = this.config.auditCategoryDurationSec * 1000;
    this.phaseEndsAt = this.deps.now() + durationMs;
    this.phaseTimer = this.deps.setTimer(() => {
      this.phaseTimer = null;
      if (this.phase === StopPhase.AUDITING) {
        this.advanceAuditCategory();
      }
    }, durationMs);
  }

  private getContestThreshold(): number {
    return Math.floor(this.players.length / 2) + 1;
  }

  private isGroupInvalidated(contestCount: number): boolean {
    return contestCount * 2 > this.players.length;
  }

  private buildCurrentAuditEntries(viewerPlayerId: string | null): StopAuditEntry[] {
    const category = this.config.categories[this.auditCategoryIndex];
    if (!category) return [];
    const categoryMap = this.contests.get(category);
    const threshold = this.getContestThreshold();

    // Group non-empty answers strictly by exact .trim() string (no case/accent folding)
    const grouped = new Map<string, number>();
    for (const p of this.players) {
      const trimmed = (this.drafts.get(p.id)?.[category] ?? '').trim();
      if (!trimmed) continue;
      grouped.set(trimmed, (grouped.get(trimmed) ?? 0) + 1);
    }

    return Array.from(grouped.entries())
      .map(([answerKey, count]) => {
        const contesters = categoryMap?.get(answerKey);
        const contestCount = contesters?.size ?? 0;
        const invalidated = this.isGroupInvalidated(contestCount);
        return {
          answerKey,
          answer: answerKey,
          count,
          contestedByMe:
            viewerPlayerId !== null ? (contesters?.has(viewerPlayerId) ?? false) : false,
          contestCount,
          contestThreshold: threshold,
          invalidated,
        };
      })
      // Alphabetical sort avoids leaking player queue order
      .sort((a, b) => a.answer.localeCompare(b.answer, 'pt-BR'));
  }

  private advanceAuditCategory(): void {
    this.auditConfirmed.clear();
    if (this.auditCategoryIndex + 1 < this.config.categories.length) {
      this.auditCategoryIndex += 1;
      this.startAuditCategoryTimer();
      this.callbacks?.emitState();
      return;
    }
    this.enterRoundSummaryPhase();
  }

  private enterRoundSummaryPhase(): void {
    this.clearPhaseTimer();
    this.phase = StopPhase.ROUND_SUMMARY;

    const pointsDelta: Record<string, number> = {};
    const summaryByPlayer = new Map<string, StopRoundSummaryEntry>();
    for (const p of this.players) {
      pointsDelta[p.id] = 0;
      summaryByPlayer.set(p.id, {
        playerId: p.id,
        playerName: p.name,
        totalPoints: 0,
        items: [],
      });
    }

    for (const category of this.config.categories) {
      const categoryMap = this.contests.get(category);
      const validNormCounts = new Map<string, number>();

      const playerMeta = this.players.map((p) => {
        const answer = (this.drafts.get(p.id)?.[category] ?? '').trim();
        const contestCount = categoryMap?.get(answer)?.size ?? 0;
        const invalidated = answer.length > 0 && this.isGroupInvalidated(contestCount);
        const normalized = normalizeText(answer);
        if (answer.length > 0 && !invalidated) {
          validNormCounts.set(normalized, (validNormCounts.get(normalized) ?? 0) + 1);
        }
        return { p, answer, invalidated, normalized };
      });

      for (const meta of playerMeta) {
        let item: StopRoundSummaryItem;
        if (!meta.answer) {
          item = { category, answer: '', points: 0, status: 'empty' };
        } else if (meta.invalidated) {
          item = { category, answer: meta.answer, points: 0, status: 'contested' };
        } else if ((validNormCounts.get(meta.normalized) ?? 0) > 1) {
          item = { category, answer: meta.answer, points: 5, status: 'duplicate' };
        } else {
          item = { category, answer: meta.answer, points: 10, status: 'unique' };
        }

        const entry = summaryByPlayer.get(meta.p.id);
        if (entry) {
          entry.items.push(item);
          entry.totalPoints += item.points;
        }
        pointsDelta[meta.p.id] = (pointsDelta[meta.p.id] ?? 0) + item.points;
      }
    }

    this.roundSummary = Array.from(summaryByPlayer.values());
    this.callbacks?.awardPoints(pointsDelta);

    const durationMs = ROUND_SUMMARY_DURATION_SEC * 1000;
    this.phaseEndsAt = this.deps.now() + durationMs;
    this.callbacks?.emitState();

    this.phaseTimer = this.deps.setTimer(() => {
      this.phaseTimer = null;
      this.advanceAfterSummary();
    }, durationMs);
  }

  private advanceAfterSummary(): void {
    this.clearPhaseTimer();
    if (this.roundNumber >= this.config.totalRounds) {
      this.active = false;
      this.phaseEndsAt = null;
      this.callbacks?.finishGame();
      return;
    }

    this.roundNumber += 1;
    this.startWritingPhase();
    this.callbacks?.emitState();
  }

  private clearPhaseTimer(): void {
    if (this.phaseTimer !== null) {
      this.deps.clearTimer(this.phaseTimer);
      this.phaseTimer = null;
    }
  }
}

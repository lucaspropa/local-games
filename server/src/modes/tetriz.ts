import {
  DEFAULT_TETRIZ_CONFIG,
  GameModeId,
  TETRIZ_COLS,
  TETRIZ_EMPTY_BOARD,
  TETRIZ_ROWS,
  TetrizPhase,
  TetrizTargetMode,
  calculateTetrizClearPoints,
  calculateTetrizGarbage,
  computeTetrizStackHeight,
  type ActionResult,
  type RoomPlayerStatus,
  type TetrizAttackEvent,
  type TetrizConfig,
  type TetrizGarbagePacket,
  type TetrizModeState,
  type TetrizPlayerBoard,
} from '@local-games/shared';
import type {
  GameModeEngine,
  ModeAction,
  ModeCallbacks,
  ModePlayerInfo,
  ModeRuntimeDeps,
  TimerHandle,
} from './types.js';

const COUNTDOWN_DURATION_MS = 3000;
const BOARD_SYNC_THROTTLE_MS = 200;
const GARBAGE_TRAVEL_MS = 1800;
const RECENT_ATTACK_LIMIT = 5;
const KO_WINDOW_MS = 10_000;
const KO_BONUS_POINTS = 1000;
const BOARD_LENGTH = TETRIZ_COLS * TETRIZ_ROWS;
const VALID_BOARD_REGEX = new RegExp(`^[.IOTSZJLG]{${BOARD_LENGTH}}$`);

const VALID_TARGET_MODES = new Set<TetrizTargetMode>([
  TetrizTargetMode.RANDOM,
  TetrizTargetMode.LEADER,
  TetrizTargetMode.DANGER,
  TetrizTargetMode.REVENGE,
]);

interface InternalTetrizPlayer {
  id: string;
  name: string;
  board: string;
  alive: boolean;
  eliminatedOrder: number | null;
  score: number;
  lines: number;
  level: number;
  combo: number;
  backToBack: boolean;
  pieceIndex: number;
  kos: number;
  targetMode: TetrizTargetMode;
  lastAttackerId: string | null;
  lastAttackerAt: number | null;
  pendingGarbage: TetrizGarbagePacket[];
}

function isValidIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function isValidBoard(value: unknown): value is string {
  return typeof value === 'string' && VALID_BOARD_REGEX.test(value);
}

function sumPendingGarbage(packets: TetrizGarbagePacket[]): number {
  let total = 0;
  for (const packet of packets) {
    total += packet.lines;
  }
  return total;
}

export class TetrizModeEngine implements GameModeEngine<TetrizConfig, TetrizModeState> {
  public readonly id = GameModeId.TETRIZ;
  public readonly minPlayers = 1;

  private readonly deps: ModeRuntimeDeps;
  private config: TetrizConfig = { ...DEFAULT_TETRIZ_CONFIG };
  private callbacks: ModeCallbacks | null = null;

  private active = false;
  private hasStarted = false;
  private isSolo = false;
  private phase: TetrizPhase = TetrizPhase.COUNTDOWN;
  private seed = 1;
  private phaseEndsAt: number | null = null;

  private playerOrder: string[] = [];
  private playersById = new Map<string, InternalTetrizPlayer>();
  private eliminatedCount = 0;
  private recentAttacks: TetrizAttackEvent[] = [];
  private nextPacketId = 1;
  private nextAttackId = 1;

  private countdownTimer: TimerHandle | null = null;
  private boardSyncTimer: TimerHandle | null = null;

  constructor(deps: ModeRuntimeDeps) {
    this.deps = deps;
  }

  public getDefaultConfig(): TetrizConfig {
    return { ...DEFAULT_TETRIZ_CONFIG };
  }

  public getConfig(): TetrizConfig {
    return { ...this.config };
  }

  public updateConfig(partial: Record<string, unknown>): ActionResult {
    const next: TetrizConfig = { ...this.config };

    if (partial.startLevel !== undefined) {
      if (!isValidIntInRange(partial.startLevel, 1, 10)) {
        return { ok: false, error: 'Nível inicial deve estar entre 1 e 10.' };
      }
      next.startLevel = partial.startLevel;
    }

    if (partial.garbageOnDouble !== undefined) {
      if (typeof partial.garbageOnDouble !== 'boolean') {
        return { ok: false, error: 'Valor inválido para lixo em dupla.' };
      }
      next.garbageOnDouble = partial.garbageOnDouble;
    }

    if (partial.comboBonus !== undefined) {
      if (typeof partial.comboBonus !== 'boolean') {
        return { ok: false, error: 'Valor inválido para bônus de combo.' };
      }
      next.comboBonus = partial.comboBonus;
    }

    if (partial.cancelGarbage !== undefined) {
      if (typeof partial.cancelGarbage !== 'boolean') {
        return { ok: false, error: 'Valor inválido para cancelamento de lixo.' };
      }
      next.cancelGarbage = partial.cancelGarbage;
    }

    if (partial.soloGoalLines !== undefined) {
      if (
        typeof partial.soloGoalLines !== 'number' ||
        !Number.isInteger(partial.soloGoalLines) ||
        (partial.soloGoalLines !== 0 &&
          (partial.soloGoalLines < 20 || partial.soloGoalLines > 200))
      ) {
        return {
          ok: false,
          error: 'Meta de linhas solo deve ser 0 (infinito) ou entre 20 e 200.',
        };
      }
      next.soloGoalLines = partial.soloGoalLines;
    }

    this.config = next;
    return { ok: true };
  }

  public start(players: ModePlayerInfo[], callbacks: ModeCallbacks): ActionResult {
    if (players.length < this.minPlayers) {
      return { ok: false, error: 'É necessário pelo menos 1 jogador para iniciar.' };
    }

    this.cleanup();
    this.callbacks = callbacks;
    this.active = true;
    this.hasStarted = true;
    this.isSolo = players.length === 1;
    this.phase = TetrizPhase.COUNTDOWN;

    const rawSeed = Math.floor(this.randomUnit() * 0x100000000) >>> 0;
    this.seed = rawSeed === 0 ? 1 : rawSeed;

    const now = this.deps.now();
    this.phaseEndsAt = now + COUNTDOWN_DURATION_MS;

    this.playerOrder = [];
    this.playersById.clear();
    for (const p of players) {
      this.playerOrder.push(p.id);
      this.playersById.set(p.id, this.createInternalPlayer(p, true));
    }

    this.countdownTimer = this.deps.setTimer(() => {
      this.countdownTimer = null;
      if (!this.active || this.phase !== TetrizPhase.COUNTDOWN) {
        return;
      }
      this.phase = TetrizPhase.PLAYING;
      this.phaseEndsAt = null;
      this.emitStateImmediate();
    }, COUNTDOWN_DURATION_MS);

    return { ok: true };
  }

  public handleAction(playerId: string, action: ModeAction): ActionResult {
    if (!this.active) {
      return { ok: false, error: 'A partida não está em andamento.' };
    }

    const player = this.playersById.get(playerId);
    if (!player) {
      return { ok: false, error: 'Jogador não encontrado na partida.' };
    }

    const payload =
      action.payload && typeof action.payload === 'object' && !Array.isArray(action.payload)
        ? (action.payload as Record<string, unknown>)
        : {};

    switch (action.type) {
      case 'BOARD_SYNC':
        return this.handleBoardSync(player, payload);
      case 'PIECE_LOCKED':
        return this.handlePieceLocked(player, payload);
      case 'SET_TARGET':
        return this.handleSetTarget(player, payload);
      case 'TOP_OUT':
        return this.handleTopOut(player);
      default:
        return { ok: false, error: 'Ação inválida para o modo Tetriz.' };
    }
  }

  public handleHostAction(action: ModeAction): ActionResult {
    if (!this.active) {
      return { ok: false, error: 'A partida não está em andamento.' };
    }

    switch (action.type) {
      case 'HOST_END_MATCH': {
        const rankedIds = this.rankWinnerIds();
        this.finishMatch(rankedIds);
        return { ok: true };
      }
      default:
        return { ok: false, error: 'Ação de Host inválida para o modo Tetriz.' };
    }
  }

  public onPlayerAdded(player: ModePlayerInfo): void {
    if (!this.active) return;
    if (this.playersById.has(player.id)) return;

    this.playerOrder.push(player.id);
    // Late joiners enter as spectators so active duels stay fair
    this.playersById.set(player.id, this.createInternalPlayer(player, false));
  }

  public onPlayerRemoved(playerId: string, remainingPlayers: ModePlayerInfo[]): void {
    if (!this.active) return;

    const removed = this.playersById.get(playerId);
    this.playersById.delete(playerId);
    const remainingIds = new Set(remainingPlayers.map((p) => p.id));
    this.playerOrder = this.playerOrder.filter((id) => id !== playerId && remainingIds.has(id));

    for (const remaining of remainingPlayers) {
      const existing = this.playersById.get(remaining.id);
      if (existing) {
        existing.name = remaining.name;
      }
    }

    if (this.playerOrder.length === 0) {
      const cb = this.callbacks;
      this.cleanup();
      cb?.returnToLobby();
      return;
    }

    const alivePlayers = this.getAlivePlayers();

    if (this.isSolo) {
      if (removed?.alive || alivePlayers.length === 0) {
        const cb = this.callbacks;
        this.cleanup();
        cb?.returnToLobby();
        return;
      }
      this.emitStateImmediate();
      return;
    }

    if (alivePlayers.length === 1) {
      const survivor = alivePlayers[0];
      this.finishMatch(survivor ? [survivor.id] : []);
      return;
    }

    if (alivePlayers.length === 0) {
      this.finishMatch(this.rankWinnerIds());
      return;
    }

    this.emitStateImmediate();
  }

  public getPlayerStatuses(): Record<string, RoomPlayerStatus> {
    const statuses: Record<string, RoomPlayerStatus> = {};
    for (const id of this.playerOrder) {
      const player = this.playersById.get(id);
      if (player) {
        statuses[id] = player.alive ? 'waiting' : 'idle';
      }
    }
    return statuses;
  }

  public getStateForHost(): TetrizModeState | null {
    return this.buildState(null);
  }

  public getStateForPlayer(playerId: string): TetrizModeState | null {
    return this.buildState(playerId);
  }

  public cleanup(): void {
    this.clearCountdownTimer();
    this.clearBoardSyncTimer();
    this.active = false;
    this.hasStarted = false;
    this.isSolo = false;
    this.phase = TetrizPhase.COUNTDOWN;
    this.seed = 1;
    this.phaseEndsAt = null;
    this.playerOrder = [];
    this.playersById.clear();
    this.eliminatedCount = 0;
    this.recentAttacks = [];
    this.nextPacketId = 1;
    this.nextAttackId = 1;
    this.callbacks = null;
  }

  private createInternalPlayer(player: ModePlayerInfo, alive: boolean): InternalTetrizPlayer {
    return {
      id: player.id,
      name: player.name,
      board: TETRIZ_EMPTY_BOARD,
      alive,
      eliminatedOrder: null,
      score: 0,
      lines: 0,
      level: this.config.startLevel,
      combo: -1,
      backToBack: false,
      pieceIndex: 0,
      kos: 0,
      targetMode: TetrizTargetMode.RANDOM,
      lastAttackerId: null,
      lastAttackerAt: null,
      pendingGarbage: [],
    };
  }

  private handleBoardSync(
    player: InternalTetrizPlayer,
    payload: Record<string, unknown>,
  ): ActionResult {
    if (this.phase !== TetrizPhase.PLAYING) {
      return { ok: false, error: 'A partida ainda não começou.' };
    }
    if (!player.alive) {
      return { ok: false, error: 'Você já foi eliminado.' };
    }
    if (!isValidBoard(payload.board)) {
      return { ok: false, error: 'Tabuleiro inválido.' };
    }

    player.board = payload.board;
    this.scheduleBoardSyncEmit();
    return { ok: true };
  }

  private handlePieceLocked(
    player: InternalTetrizPlayer,
    payload: Record<string, unknown>,
  ): ActionResult {
    if (this.phase !== TetrizPhase.PLAYING) {
      return { ok: false, error: 'A partida ainda não começou.' };
    }
    if (!player.alive) {
      return { ok: false, error: 'Você já foi eliminado.' };
    }
    if (!isValidBoard(payload.board)) {
      return { ok: false, error: 'Tabuleiro inválido.' };
    }
    if (!isValidIntInRange(payload.linesCleared, 0, 4)) {
      return { ok: false, error: 'Quantidade de linhas inválida.' };
    }

    const linesCleared = payload.linesCleared;
    const now = this.deps.now();

    player.board = payload.board;
    player.pieceIndex += 1;

    let consumedAny = false;
    if (payload.consumedGarbageIds !== undefined) {
      if (!Array.isArray(payload.consumedGarbageIds)) {
        return { ok: false, error: 'Lista de lixo consumido inválida.' };
      }
      const consumedSet = new Set<number>();
      for (const rawId of payload.consumedGarbageIds) {
        if (typeof rawId === 'number' && Number.isInteger(rawId)) {
          consumedSet.add(rawId);
        }
      }
      if (consumedSet.size > 0) {
        const beforeLen = player.pendingGarbage.length;
        player.pendingGarbage = player.pendingGarbage.filter((pkt) => !consumedSet.has(pkt.id));
        consumedAny = player.pendingGarbage.length !== beforeLen;
      }
    }

    const hadCombo = player.combo >= 0;
    let sentAttack = false;

    if (linesCleared > 0) {
      player.lines += linesCleared;
      player.level = Math.min(20, this.config.startLevel + Math.floor(player.lines / 10));
      player.combo = player.combo < 0 ? 0 : player.combo + 1;

      const comboCount = Math.max(0, player.combo);
      const prevBackToBack = player.backToBack;

      const points = calculateTetrizClearPoints(linesCleared, player.level, comboCount);
      if (points > 0) {
        player.score += points;
        this.callbacks?.awardPoints({ [player.id]: points });
      }

      const outgoingGarbage = calculateTetrizGarbage({
        linesCleared,
        comboCount,
        backToBack: prevBackToBack,
        config: this.config,
      });

      player.backToBack = linesCleared >= 3;

      let remainingGarbage = outgoingGarbage;
      if (remainingGarbage > 0 && this.config.cancelGarbage && player.pendingGarbage.length > 0) {
        remainingGarbage = this.cancelPendingGarbage(player, remainingGarbage);
      }

      if (!this.isSolo && remainingGarbage > 0) {
        const target = this.selectTarget(player);
        if (target) {
          const packet: TetrizGarbagePacket = {
            id: this.nextPacketId++,
            lines: remainingGarbage,
            holeCol: Math.floor(this.randomUnit() * TETRIZ_COLS),
            fromPlayerId: player.id,
            fromPlayerName: player.name,
            readyAt: now + GARBAGE_TRAVEL_MS,
          };
          target.pendingGarbage.push(packet);
          target.lastAttackerId = player.id;
          target.lastAttackerAt = now;

          this.recentAttacks.push({
            id: this.nextAttackId++,
            fromPlayerId: player.id,
            fromPlayerName: player.name,
            toPlayerId: target.id,
            toPlayerName: target.name,
            lines: remainingGarbage,
            combo: comboCount,
            createdAt: now,
          });
          if (this.recentAttacks.length > RECENT_ATTACK_LIMIT) {
            this.recentAttacks.splice(0, this.recentAttacks.length - RECENT_ATTACK_LIMIT);
          }
          sentAttack = true;
        }
      }

      if (this.isSolo && this.config.soloGoalLines > 0 && player.lines >= this.config.soloGoalLines) {
        this.finishMatch([player.id]);
        return { ok: true };
      }
    } else {
      player.combo = -1;
    }

    if (linesCleared > 0 || sentAttack || consumedAny || hadCombo) {
      this.emitStateImmediate();
    } else {
      this.scheduleBoardSyncEmit();
    }

    return { ok: true };
  }

  private handleSetTarget(
    player: InternalTetrizPlayer,
    payload: Record<string, unknown>,
  ): ActionResult {
    const rawTarget = payload.targetMode;
    if (
      typeof rawTarget !== 'string' ||
      !VALID_TARGET_MODES.has(rawTarget as TetrizTargetMode)
    ) {
      return { ok: false, error: 'Modo de alvo inválido.' };
    }

    player.targetMode = rawTarget as TetrizTargetMode;
    this.emitStateImmediate();
    return { ok: true };
  }

  private handleTopOut(player: InternalTetrizPlayer): ActionResult {
    if (this.phase !== TetrizPhase.PLAYING) {
      return { ok: false, error: 'A partida ainda não começou.' };
    }
    if (!player.alive) {
      return { ok: true };
    }

    const now = this.deps.now();
    player.alive = false;
    this.eliminatedCount += 1;
    player.eliminatedOrder = this.eliminatedCount;
    player.pendingGarbage = [];

    if (
      !this.isSolo &&
      player.lastAttackerId !== null &&
      player.lastAttackerAt !== null &&
      now - player.lastAttackerAt <= KO_WINDOW_MS
    ) {
      const attacker = this.playersById.get(player.lastAttackerId);
      if (attacker && attacker.alive && attacker.id !== player.id) {
        attacker.kos += 1;
        attacker.score += KO_BONUS_POINTS;
        this.callbacks?.awardPoints({ [attacker.id]: KO_BONUS_POINTS });
      }
    }

    if (this.isSolo) {
      this.finishMatch([player.id]);
      return { ok: true };
    }

    const alivePlayers = this.getAlivePlayers();
    if (alivePlayers.length <= 1) {
      const winner = alivePlayers[0];
      this.finishMatch(winner ? [winner.id] : this.rankWinnerIds());
      return { ok: true };
    }

    this.emitStateImmediate();
    return { ok: true };
  }

  private cancelPendingGarbage(player: InternalTetrizPlayer, outgoing: number): number {
    let remaining = outgoing;
    while (remaining > 0 && player.pendingGarbage.length > 0) {
      const oldest = player.pendingGarbage[0];
      if (!oldest) break;
      if (oldest.lines <= remaining) {
        remaining -= oldest.lines;
        player.pendingGarbage.shift();
      } else {
        oldest.lines -= remaining;
        remaining = 0;
      }
    }
    return remaining;
  }

  private selectTarget(attacker: InternalTetrizPlayer): InternalTetrizPlayer | null {
    const candidates = this.getAlivePlayers().filter((p) => p.id !== attacker.id);
    if (candidates.length === 0) {
      return null;
    }

    switch (attacker.targetMode) {
      case TetrizTargetMode.LEADER: {
        const sorted = [...candidates].sort((a, b) => b.score - a.score || b.lines - a.lines);
        return sorted[0] ?? null;
      }
      case TetrizTargetMode.DANGER: {
        const sorted = [...candidates].sort((a, b) => {
          const heightDiff = computeTetrizStackHeight(b.board) - computeTetrizStackHeight(a.board);
          if (heightDiff !== 0) return heightDiff;
          return sumPendingGarbage(b.pendingGarbage) - sumPendingGarbage(a.pendingGarbage);
        });
        return sorted[0] ?? null;
      }
      case TetrizTargetMode.REVENGE: {
        if (attacker.lastAttackerId) {
          const lastAttacker = candidates.find((p) => p.id === attacker.lastAttackerId);
          if (lastAttacker) {
            return lastAttacker;
          }
        }
        return this.pickRandom(candidates);
      }
      case TetrizTargetMode.RANDOM:
      default:
        return this.pickRandom(candidates);
    }
  }

  private pickRandom(candidates: InternalTetrizPlayer[]): InternalTetrizPlayer | null {
    if (candidates.length === 0) return null;
    const idx = Math.floor(this.randomUnit() * candidates.length);
    return candidates[idx] ?? candidates[0] ?? null;
  }

  private getAlivePlayers(): InternalTetrizPlayer[] {
    const alive: InternalTetrizPlayer[] = [];
    for (const id of this.playerOrder) {
      const player = this.playersById.get(id);
      if (player?.alive) {
        alive.push(player);
      }
    }
    return alive;
  }

  private rankWinnerIds(): string[] {
    const all: InternalTetrizPlayer[] = [];
    for (const id of this.playerOrder) {
      const player = this.playersById.get(id);
      if (player) {
        all.push(player);
      }
    }
    if (all.length === 0) {
      return [];
    }

    all.sort((a, b) => {
      if (a.alive !== b.alive) {
        return a.alive ? -1 : 1;
      }
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      return (b.eliminatedOrder ?? 0) - (a.eliminatedOrder ?? 0);
    });

    const first = all[0];
    if (!first) return [];

    return all
      .filter((p) => p.alive === first.alive && p.score === first.score)
      .map((p) => p.id);
  }

  private finishMatch(winnerIds: string[]): void {
    this.clearCountdownTimer();
    this.clearBoardSyncTimer();
    this.active = false;
    this.phaseEndsAt = null;
    this.callbacks?.finishGame(winnerIds.length > 0 ? winnerIds : undefined);
  }

  private buildState(viewerPlayerId: string | null): TetrizModeState | null {
    if (!this.active && !this.hasStarted) {
      return null;
    }

    const boards: TetrizPlayerBoard[] = [];
    for (const id of this.playerOrder) {
      const player = this.playersById.get(id);
      if (!player) continue;
      boards.push({
        playerId: player.id,
        playerName: player.name,
        board: player.board,
        alive: player.alive,
        eliminatedOrder: player.eliminatedOrder,
        score: player.score,
        lines: player.lines,
        level: player.level,
        combo: player.combo,
        kos: player.kos,
        pendingGarbageCount: sumPendingGarbage(player.pendingGarbage),
        targetMode: player.targetMode,
        stackHeight: computeTetrizStackHeight(player.board),
      });
    }

    const viewer = viewerPlayerId !== null ? this.playersById.get(viewerPlayerId) : undefined;

    return {
      mode: GameModeId.TETRIZ,
      phase: this.phase,
      seed: this.seed,
      phaseEndsAt: this.phaseEndsAt,
      isSolo: this.isSolo,
      boards,
      myPendingGarbage: viewer ? viewer.pendingGarbage.map((pkt) => ({ ...pkt })) : [],
      recentAttacks: this.recentAttacks.map((evt) => ({ ...evt })),
      myPieceIndex: viewer ? viewer.pieceIndex : 0,
    };
  }

  private randomUnit(): number {
    const raw = this.deps.random();
    if (!Number.isFinite(raw)) return 0;
    return Math.min(Math.max(raw, 0), 0.999999999999);
  }

  private emitStateImmediate(): void {
    this.clearBoardSyncTimer();
    this.callbacks?.emitState();
  }

  private scheduleBoardSyncEmit(): void {
    if (this.boardSyncTimer !== null) return;
    this.boardSyncTimer = this.deps.setTimer(() => {
      this.boardSyncTimer = null;
      if (this.active) {
        this.callbacks?.emitState();
      }
    }, BOARD_SYNC_THROTTLE_MS);
  }

  private clearCountdownTimer(): void {
    if (this.countdownTimer !== null) {
      this.deps.clearTimer(this.countdownTimer);
      this.countdownTimer = null;
    }
  }

  private clearBoardSyncTimer(): void {
    if (this.boardSyncTimer !== null) {
      this.deps.clearTimer(this.boardSyncTimer);
      this.boardSyncTimer = null;
    }
  }
}

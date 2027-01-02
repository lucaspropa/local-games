import {
  GameModeId,
  type ActionResult,
  type AnyModeConfig,
  type AnyModeState,
  type PlayerJoinResult,
  type RoomPlayer,
  type RoomState,
} from '@local-games/shared';
import { normalizeText } from './utils/text.js';
import type { GameModeEngine, ModeAction, ModeCallbacks, ModePlayerInfo } from './modes/types.js';

const MAX_NAME_LENGTH = 24;

interface InternalPlayer {
  id: string;
  name: string;
  score: number;
  connected: boolean;
  socketId: string | null;
  lastRoundPoints: number;
}

export interface RoomManagerOptions {
  engines: Array<GameModeEngine<AnyModeConfig, AnyModeState>>;
  defaultMode?: GameModeId;
  onStateChange?: () => void;
  onPlayerKicked?: (playerId: string, reason: string) => void;
}

export class RoomManager {
  private readonly engines = new Map<GameModeId, GameModeEngine<AnyModeConfig, AnyModeState>>();
  private readonly onStateChange: (() => void) | undefined;
  private readonly onPlayerKicked: ((playerId: string, reason: string) => void) | undefined;

  private selectedMode: GameModeId;
  private isPlaying = false;
  private isGameOver = false;
  private players: InternalPlayer[] = [];
  private winnerIds: string[] = [];

  constructor(options: RoomManagerOptions) {
    for (const engine of options.engines) {
      this.engines.set(engine.id, engine);
    }

    const fallbackMode = options.engines[0]?.id ?? GameModeId.MASTER;
    this.selectedMode =
      options.defaultMode && this.engines.has(options.defaultMode)
        ? options.defaultMode
        : fallbackMode;

    this.onStateChange = options.onStateChange;
    this.onPlayerKicked = options.onPlayerKicked;
  }

  public getAvailableModes(): GameModeId[] {
    return Array.from(this.engines.keys());
  }

  public getRoomStateForHost(): RoomState {
    const engine = this.getActiveEngine();
    const modeState =
      this.isPlaying || this.isGameOver ? (engine?.getStateForHost() ?? null) : null;
    return this.buildRoomState(engine, modeState);
  }

  public getRoomStateForPlayer(playerId: string): RoomState {
    const engine = this.getActiveEngine();
    const modeState =
      this.isPlaying || this.isGameOver
        ? (engine?.getStateForPlayer(playerId) ?? null)
        : null;
    return this.buildRoomState(engine, modeState);
  }

  public selectMode(mode: GameModeId): ActionResult {
    if (this.isPlaying) {
      return { ok: false, error: 'Não é possível trocar de modo durante uma partida.' };
    }
    if (!this.engines.has(mode)) {
      return { ok: false, error: 'Modo de jogo ainda não disponível.' };
    }

    if (this.selectedMode !== mode) {
      this.getActiveEngine()?.cleanup();
      this.selectedMode = mode;
      this.isGameOver = false;
      this.winnerIds = [];
      for (const player of this.players) {
        player.score = 0;
        player.lastRoundPoints = 0;
      }
    }

    this.emitState();
    return { ok: true };
  }

  public updateConfig(partial: Record<string, unknown>): ActionResult {
    if (this.isPlaying) {
      return { ok: false, error: 'As configurações só podem ser alteradas no lobby.' };
    }
    const engine = this.getActiveEngine();
    if (!engine) {
      return { ok: false, error: 'Modo de jogo inválido.' };
    }

    const res = engine.updateConfig(partial);
    if (res.ok) {
      this.emitState();
    }
    return res;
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

    const normalizedName = normalizeText(cleanName);
    const duplicate = this.players.some((p) => normalizeText(p.name) === normalizedName);
    if (duplicate) {
      return { ok: false, error: 'Já existe um jogador com esse apelido na sala.' };
    }

    const newPlayer: InternalPlayer = {
      id: cleanId,
      name: cleanName,
      score: 0,
      connected: true,
      socketId,
      lastRoundPoints: 0,
    };
    this.players.push(newPlayer);

    if (this.isPlaying) {
      const infos = this.toModePlayers();
      const addedInfo = infos[infos.length - 1];
      if (addedInfo) {
        this.getActiveEngine()?.onPlayerAdded?.(addedInfo, infos);
      }
    }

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
    if (this.isPlaying) {
      return { ok: false, error: 'A partida já está em andamento.' };
    }
    return this.beginMatch();
  }

  public restartGame(): ActionResult {
    if (!this.isGameOver) {
      return { ok: false, error: 'A partida atual ainda não terminou.' };
    }
    return this.beginMatch();
  }

  public returnToLobby(): ActionResult {
    this.getActiveEngine()?.cleanup();
    this.isPlaying = false;
    this.isGameOver = false;
    this.winnerIds = [];
    for (const player of this.players) {
      player.score = 0;
      player.lastRoundPoints = 0;
    }
    this.emitState();
    return { ok: true };
  }

  public handleModeAction(playerId: string, action: ModeAction): ActionResult {
    if (!this.isPlaying) {
      return { ok: false, error: 'A partida não está em andamento.' };
    }
    const engine = this.getActiveEngine();
    if (!engine) {
      return { ok: false, error: 'Modo de jogo inválido.' };
    }
    return engine.handleAction(playerId, action);
  }

  public handleHostModeAction(action: ModeAction): ActionResult {
    if (!this.isPlaying) {
      return { ok: false, error: 'A partida não está em andamento.' };
    }
    const engine = this.getActiveEngine();
    if (!engine?.handleHostAction) {
      return { ok: false, error: 'Ação de Host não suportada neste modo.' };
    }
    return engine.handleHostAction(action);
  }

  public kickPlayer(playerId: string): ActionResult {
    const kickedIdx = this.players.findIndex((p) => p.id === playerId);
    if (kickedIdx === -1) {
      return { ok: false, error: 'Jogador não encontrado.' };
    }

    this.players.splice(kickedIdx, 1);
    this.onPlayerKicked?.(playerId, 'Você foi expulso da sala pelo Host.');

    if (this.isPlaying) {
      this.getActiveEngine()?.onPlayerRemoved(playerId, this.toModePlayers());
      return { ok: true };
    }

    this.winnerIds = this.winnerIds.filter((id) => id !== playerId);
    this.emitState();
    return { ok: true };
  }

  public dispose(): void {
    for (const engine of this.engines.values()) {
      engine.cleanup();
    }
  }

  private getActiveEngine(): GameModeEngine<AnyModeConfig, AnyModeState> | undefined {
    return this.engines.get(this.selectedMode);
  }

  private beginMatch(): ActionResult {
    const engine = this.getActiveEngine();
    if (!engine) {
      return { ok: false, error: 'Modo de jogo inválido.' };
    }

    if (this.players.length < engine.minPlayers) {
      return {
        ok: false,
        error: `É necessário pelo menos ${engine.minPlayers} ${engine.minPlayers === 1 ? 'jogador' : 'jogadores'} para iniciar.`,
      };
    }

    for (const player of this.players) {
      player.score = 0;
      player.lastRoundPoints = 0;
    }
    this.winnerIds = [];
    this.isGameOver = false;

    const callbacks: ModeCallbacks = {
      emitState: () => {
        this.emitState();
      },
      awardPoints: (pointsByPlayer) => {
        for (const player of this.players) {
          const delta = pointsByPlayer[player.id] ?? 0;
          player.lastRoundPoints = delta;
          if (delta !== 0) {
            player.score += delta;
          }
        }
      },
      getPlayers: () => this.toModePlayers(),
      finishGame: (explicitWinners) => {
        this.isPlaying = false;
        this.isGameOver = true;
        if (explicitWinners && explicitWinners.length > 0) {
          this.winnerIds = [...explicitWinners];
        } else {
          const sorted = [...this.players].sort((a, b) => b.score - a.score);
          const topScore = sorted[0]?.score ?? 0;
          this.winnerIds = sorted.filter((p) => p.score === topScore).map((p) => p.id);
        }
        this.emitState();
      },
      returnToLobby: () => {
        this.returnToLobby();
      },
    };

    const res = engine.start(this.toModePlayers(), callbacks);
    if (!res.ok) {
      return res;
    }

    this.isPlaying = true;
    this.emitState();
    return { ok: true };
  }

  private toModePlayers(): ModePlayerInfo[] {
    return this.players.map((player, index) => ({
      id: player.id,
      name: player.name,
      score: player.score,
      orderIndex: index,
    }));
  }

  private buildRoomState(
    engine: GameModeEngine<AnyModeConfig, AnyModeState> | undefined,
    modeState: AnyModeState | null,
  ): RoomState {
    const statuses =
      this.isPlaying ? (engine?.getPlayerStatuses?.() ?? {}) : {};
    const lastAnswers =
      this.isPlaying || this.isGameOver
        ? (engine?.getPlayerLastAnswers?.() ?? {})
        : {};

    const players: RoomPlayer[] = this.players.map((player, index) => ({
      id: player.id,
      name: player.name,
      score: player.score,
      connected: player.connected,
      orderIndex: index,
      status: statuses[player.id] ?? 'idle',
      lastRoundPoints: player.lastRoundPoints,
      lastAnswer: lastAnswers[player.id] ?? null,
    }));

    return {
      selectedMode: this.selectedMode,
      availableModes: this.getAvailableModes(),
      isPlaying: this.isPlaying,
      isGameOver: this.isGameOver,
      players,
      winnerIds: this.isGameOver ? [...this.winnerIds] : [],
      modeConfig: engine?.getConfig() ?? ({} as AnyModeConfig),
      modeState,
    };
  }

  private emitState(): void {
    this.onStateChange?.();
  }
}

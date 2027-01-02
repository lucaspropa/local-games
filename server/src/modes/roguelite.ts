import {
  DEFAULT_ROGUELITE_CONFIG,
  GameModeId,
  ROGUELITE_META_UPGRADES,
  RoguelitePhase,
  RogueliteVariant,
  createDefaultRogueliteMetaProfile,
  decodeRogueliteSaveCode,
  encodeRogueliteSaveCode,
  getMetaUpgradeCost,
  type ActionResult,
  type RogueliteBattleReplay,
  type RogueliteConfig,
  type RogueliteMetaProfile,
  type RogueliteMetaUpgradeId,
  type RogueliteModeState,
  type RogueliteOwnedUnit,
  type RoguelitePlayerSummary,
  type RogueliteRelicDef,
  type RogueliteShopOffer,
  type RogueliteSynergyInfo,
  type RoomPlayerStatus,
} from '@local-games/shared';
import {
  ROGUELITE_RELICS,
  ROGUELITE_RELIC_MAP,
  ROGUELITE_UNITS,
  ROGUELITE_UNIT_MAP,
  computeSynergies,
  generateEnemyWave,
} from '../data/rogueliteData.js';
import { simulateRogueliteBattle } from './rogueliteBattle.js';
import type {
  GameModeEngine,
  ModeAction,
  ModeCallbacks,
  ModePlayerInfo,
  ModeRuntimeDeps,
  TimerHandle,
} from './types.js';

const SHOP_OFFER_COUNT = 4;
const BENCH_SLOTS = 4;
const BOARD_ROWS = 2;
const BOARD_COLS = 4;
const RELIC_DRAFT_DURATION_MS = 20_000;
const BATTLE_END_BUFFER_MS = 1500;

interface RoguelitePlayerRunState {
  profile: RogueliteMetaProfile;
  hearts: number;
  maxHearts: number;
  gold: number;
  freeRerollsLeft: number;
  shopLocked: boolean;
  shopOffers: RogueliteShopOffer[];
  units: RogueliteOwnedUnit[];
  relicIds: string[];
  relicChoices: RogueliteRelicDef[];
  ready: boolean;
  essenceEarnedThisRun: number;
  lastBattleReplayId: string | null;
}

function isValidIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function cloneProfile(profile: RogueliteMetaProfile): RogueliteMetaProfile {
  return {
    upgrades: { ...profile.upgrades },
    essence: profile.essence,
    bestWave: profile.bestWave,
    runsCompleted: profile.runsCompleted,
    unlockedFlags: profile.unlockedFlags,
  };
}

function createEmptyPlayerRunState(startingHearts: number): RoguelitePlayerRunState {
  return {
    profile: createDefaultRogueliteMetaProfile(),
    hearts: startingHearts,
    maxHearts: startingHearts,
    gold: 0,
    freeRerollsLeft: 0,
    shopLocked: false,
    shopOffers: [],
    units: [],
    relicIds: [],
    relicChoices: [],
    ready: false,
    essenceEarnedThisRun: 0,
    lastBattleReplayId: null,
  };
}

function totalMetaLevels(profile: RogueliteMetaProfile): number {
  return Object.values(profile.upgrades).reduce((sum, lvl) => sum + lvl, 0);
}

function clampRand(random: () => number): number {
  const value = random();
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(0.999999999999, value));
}

export class RogueliteModeEngine
  implements GameModeEngine<RogueliteConfig, RogueliteModeState>
{
  public readonly id = GameModeId.ROGUELITE;
  public readonly minPlayers = 1;

  private readonly deps: ModeRuntimeDeps;
  private config: RogueliteConfig = { ...DEFAULT_ROGUELITE_CONFIG };
  private callbacks: ModeCallbacks | null = null;

  private active = false;
  private players: ModePlayerInfo[] = [];
  private playerStates = new Map<string, RoguelitePlayerRunState>();

  private phase: RoguelitePhase = RoguelitePhase.WORKSHOP;
  private waveNumber = 0;
  private phaseEndsAt: number | null = null;
  private teamHearts = 0;
  private teamMaxHearts = 0;
  private battleReplays: RogueliteBattleReplay[] = [];
  private lastWaveOutcome: string | null = null;
  private nextUnitSeq = 1;
  private phaseTimer: TimerHandle | null = null;

  constructor(deps: ModeRuntimeDeps) {
    this.deps = deps;
  }

  public getDefaultConfig(): RogueliteConfig {
    return { ...DEFAULT_ROGUELITE_CONFIG };
  }

  public getConfig(): RogueliteConfig {
    return { ...this.config };
  }

  public updateConfig(partial: Record<string, unknown>): ActionResult {
    const next: RogueliteConfig = { ...this.config };

    if (partial.variant !== undefined) {
      if (partial.variant !== RogueliteVariant.COOP && partial.variant !== RogueliteVariant.VERSUS) {
        return { ok: false, error: 'Variante inválida.' };
      }
      next.variant = partial.variant;
    }

    if (partial.totalWaves !== undefined) {
      if (!isValidIntInRange(partial.totalWaves, 5, 15)) {
        return { ok: false, error: 'Total de ondas deve estar entre 5 e 15.' };
      }
      next.totalWaves = partial.totalWaves;
    }

    if (partial.shopDurationSec !== undefined) {
      if (!isValidIntInRange(partial.shopDurationSec, 20, 90)) {
        return { ok: false, error: 'Tempo da loja deve estar entre 20 e 90s.' };
      }
      next.shopDurationSec = partial.shopDurationSec;
    }

    if (partial.startingHearts !== undefined) {
      if (!isValidIntInRange(partial.startingHearts, 1, 5)) {
        return { ok: false, error: 'Corações iniciais devem estar entre 1 e 5.' };
      }
      next.startingHearts = partial.startingHearts;
    }

    if (partial.allowMetaUpgradesInVersus !== undefined) {
      if (typeof partial.allowMetaUpgradesInVersus !== 'boolean') {
        return { ok: false, error: 'Valor inválido para meta-upgrades no Versus.' };
      }
      next.allowMetaUpgradesInVersus = partial.allowMetaUpgradesInVersus;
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
    this.players = players.map((p) => ({ ...p }));
    this.phase = RoguelitePhase.WORKSHOP;
    this.waveNumber = 0;
    this.phaseEndsAt = null;
    this.teamHearts = this.config.startingHearts;
    this.teamMaxHearts = this.config.startingHearts;
    this.battleReplays = [];
    this.lastWaveOutcome = null;
    this.nextUnitSeq = 1;

    for (const p of this.players) {
      this.playerStates.set(p.id, createEmptyPlayerRunState(this.config.startingHearts));
    }

    return { ok: true };
  }

  public handleAction(playerId: string, action: ModeAction): ActionResult {
    if (!this.active) {
      return { ok: false, error: 'A partida não está em andamento.' };
    }
    const ps = this.playerStates.get(playerId);
    if (!ps || !this.players.some((p) => p.id === playerId)) {
      return { ok: false, error: 'Jogador não encontrado na partida.' };
    }

    const payload = (action.payload ?? {}) as Record<string, unknown>;

    switch (action.type) {
      case 'IMPORT_SAVE_CODE': {
        const code = typeof payload.code === 'string' ? payload.code : '';
        return this.importSaveCode(ps, code);
      }
      case 'BUY_META_UPGRADE': {
        const upgradeId = typeof payload.upgradeId === 'string' ? payload.upgradeId : '';
        return this.buyMetaUpgrade(ps, upgradeId);
      }
      case 'READY_WORKSHOP':
        return this.readyWorkshop(ps);
      case 'BUY_UNIT': {
        const offerIndex = typeof payload.offerIndex === 'number' ? payload.offerIndex : -1;
        return this.buyUnit(ps, offerIndex);
      }
      case 'SELL_UNIT': {
        const uid = typeof payload.uid === 'string' ? payload.uid : '';
        return this.sellUnit(ps, uid);
      }
      case 'MOVE_UNIT':
        return this.moveUnit(ps, payload);
      case 'REROLL_SHOP':
        return this.rerollShop(ps);
      case 'TOGGLE_LOCK_SHOP':
        return this.toggleLockShop(ps);
      case 'READY_SHOP':
        return this.readyShop(ps);
      case 'SKIP_BATTLE':
        return this.skipBattle(ps);
      case 'PICK_RELIC': {
        const relicId = typeof payload.relicId === 'string' ? payload.relicId : '';
        return this.pickRelic(ps, relicId);
      }
      default:
        return { ok: false, error: 'Ação inválida para o modo Legião Infinita.' };
    }
  }

  public handleHostAction(action: ModeAction): ActionResult {
    if (!this.active) {
      return { ok: false, error: 'A partida não está em andamento.' };
    }

    switch (action.type) {
      case 'HOST_START_RUN':
        if (this.phase !== RoguelitePhase.WORKSHOP) {
          return { ok: false, error: 'A run já começou.' };
        }
        this.beginRunFromWorkshop();
        return { ok: true };
      case 'HOST_ADVANCE_PHASE':
        if (this.phase === RoguelitePhase.WORKSHOP) {
          this.beginRunFromWorkshop();
          return { ok: true };
        }
        if (this.phase === RoguelitePhase.SHOP) {
          this.enterBattlePhase();
          return { ok: true };
        }
        if (this.phase === RoguelitePhase.BATTLE) {
          this.advanceAfterBattle();
          return { ok: true };
        }
        if (this.phase === RoguelitePhase.RELIC_DRAFT) {
          this.autoPickMissingRelicsAndAdvance();
          return { ok: true };
        }
        return { ok: false, error: 'Fase inválida.' };
      default:
        return { ok: false, error: 'Ação de Host inválida.' };
    }
  }

  public onPlayerAdded(player: ModePlayerInfo, allPlayers: ModePlayerInfo[]): void {
    if (!this.active) return;
    this.players = allPlayers.map((p) => ({ ...p }));
    if (this.playerStates.has(player.id)) return;

    const ps = createEmptyPlayerRunState(this.config.startingHearts);
    if (this.phase !== RoguelitePhase.WORKSHOP) {
      if (this.getEffectiveVariant() === RogueliteVariant.COOP) {
        ps.hearts = this.teamHearts;
        ps.maxHearts = this.teamMaxHearts;
        ps.gold = 5 + this.waveNumber;
        ps.shopOffers = this.rollShopOffers(this.waveNumber, 0);
        ps.ready = this.phase === RoguelitePhase.BATTLE;
      } else {
        ps.hearts = this.config.startingHearts;
        ps.maxHearts = this.config.startingHearts;
        ps.gold = 5 + this.waveNumber;
        ps.shopOffers = this.rollShopOffers(this.waveNumber, 0);
        ps.ready = this.phase === RoguelitePhase.BATTLE;
      }
    }
    this.playerStates.set(player.id, ps);
    this.callbacks?.emitState();
  }

  public onPlayerRemoved(playerId: string, remainingPlayers: ModePlayerInfo[]): void {
    if (!this.active) return;

    this.players = remainingPlayers.map((p) => ({ ...p }));
    this.playerStates.delete(playerId);

    if (this.players.length < this.minPlayers) {
      const cb = this.callbacks;
      this.cleanup();
      cb?.returnToLobby();
      return;
    }

    if (this.phase === RoguelitePhase.WORKSHOP) {
      if (this.players.every((p) => this.playerStates.get(p.id)?.ready)) {
        this.beginRunFromWorkshop();
        return;
      }
    } else if (this.phase === RoguelitePhase.SHOP) {
      if (this.shouldEndVersusEarly()) {
        this.finishCurrentRun();
        return;
      }
      if (this.areAllAlivePlayersReady()) {
        this.enterBattlePhase();
        return;
      }
    } else if (this.phase === RoguelitePhase.BATTLE) {
      if (this.areAllAlivePlayersReady()) {
        this.advanceAfterBattle();
        return;
      }
    } else if (this.phase === RoguelitePhase.RELIC_DRAFT) {
      if (this.shouldEndVersusEarly()) {
        this.finishCurrentRun();
        return;
      }
      if (this.areAllAlivePlayersReady()) {
        this.enterShopPhase(this.waveNumber + 1);
        return;
      }
    }

    this.callbacks?.emitState();
  }

  public getPlayerStatuses(): Record<string, RoomPlayerStatus> {
    const statuses: Record<string, RoomPlayerStatus> = {};
    for (const p of this.players) {
      const ps = this.playerStates.get(p.id);
      if (!ps) {
        statuses[p.id] = 'idle';
        continue;
      }
      const alive = this.phase === RoguelitePhase.WORKSHOP || this.isPlayerAlive(ps);
      if (!alive) {
        statuses[p.id] = 'idle';
      } else {
        statuses[p.id] = ps.ready ? 'confirmed' : 'waiting';
      }
    }
    return statuses;
  }

  public getStateForHost(): RogueliteModeState | null {
    return this.buildState(null);
  }

  public getStateForPlayer(playerId: string): RogueliteModeState | null {
    return this.buildState(playerId);
  }

  public cleanup(): void {
    this.clearPhaseTimer();
    this.active = false;
    this.players = [];
    this.playerStates.clear();
    this.phase = RoguelitePhase.WORKSHOP;
    this.waveNumber = 0;
    this.phaseEndsAt = null;
    this.teamHearts = 0;
    this.teamMaxHearts = 0;
    this.battleReplays = [];
    this.lastWaveOutcome = null;
    this.nextUnitSeq = 1;
    this.callbacks = null;
  }

  private getEffectiveVariant(): RogueliteVariant {
    if (this.players.length <= 1) return RogueliteVariant.COOP;
    return this.config.variant;
  }

  private isMetaUpgradesActive(): boolean {
    if (this.getEffectiveVariant() === RogueliteVariant.COOP) return true;
    return this.config.allowMetaUpgradesInVersus;
  }

  private isPlayerAlive(ps: RoguelitePlayerRunState): boolean {
    if (this.getEffectiveVariant() === RogueliteVariant.COOP) {
      return this.teamHearts > 0;
    }
    return ps.hearts > 0;
  }

  private getMaxBoardSlots(ps: RoguelitePlayerRunState): number {
    const isCoopMulti =
      this.getEffectiveVariant() === RogueliteVariant.COOP && this.players.length > 1;
    const base = isCoopMulti ? 2 : 3;
    const bonus = this.isMetaUpgradesActive() ? ps.profile.upgrades.extraSlot : 0;
    return Math.min(BOARD_ROWS * BOARD_COLS, base + bonus);
  }

  private getAlivePlayers(): ModePlayerInfo[] {
    return this.players.filter((p) => {
      const ps = this.playerStates.get(p.id);
      return ps ? this.isPlayerAlive(ps) : false;
    });
  }

  private areAllAlivePlayersReady(): boolean {
    const alive = this.getAlivePlayers();
    if (alive.length === 0) return true;
    return alive.every((p) => this.playerStates.get(p.id)?.ready ?? false);
  }

  private shouldEndVersusEarly(): boolean {
    return (
      this.getEffectiveVariant() === RogueliteVariant.VERSUS &&
      this.players.length > 1 &&
      this.getAlivePlayers().length <= 1
    );
  }

  private syncScoresFromCallbacks(): void {
    const latest = this.callbacks?.getPlayers();
    if (!latest) return;
    const scoreById = new Map(latest.map((p) => [p.id, p.score]));
    this.players = this.players.map((p) => ({
      ...p,
      score: scoreById.get(p.id) ?? p.score,
    }));
  }

  private computeSquadSynergies(): RogueliteSynergyInfo[] {
    const boardDefIds: string[] = [];
    for (const p of this.getAlivePlayers()) {
      const ps = this.playerStates.get(p.id);
      if (!ps) continue;
      for (const u of ps.units) {
        if (u.location === 'BOARD') boardDefIds.push(u.defId);
      }
    }
    return computeSynergies(boardDefIds);
  }

  private buildState(playerId: string | null): RogueliteModeState | null {
    if (!this.active && this.waveNumber === 0 && this.players.length === 0) return null;

    this.syncScoresFromCallbacks();
    const effectiveVariant = this.getEffectiveVariant();
    const isSolo = this.players.length <= 1;
    const metaUpgradesActive = this.isMetaUpgradesActive();

    const playersSummary: RoguelitePlayerSummary[] = this.players.map((p) => {
      const ps = this.playerStates.get(p.id);
      const boardCount = ps ? ps.units.filter((u) => u.location === 'BOARD').length : 0;
      const hearts =
        effectiveVariant === RogueliteVariant.COOP ? this.teamHearts : (ps?.hearts ?? 0);
      const maxHearts =
        effectiveVariant === RogueliteVariant.COOP
          ? this.teamMaxHearts
          : (ps?.maxHearts ?? this.config.startingHearts);

      return {
        playerId: p.id,
        playerName: p.name,
        hearts,
        maxHearts,
        alive: ps ? this.isPlayerAlive(ps) : false,
        gold: ps?.gold ?? 0,
        ready: ps?.ready ?? false,
        boardCount,
        maxBoardSlots: ps ? this.getMaxBoardSlots(ps) : isSolo ? 3 : 2,
        relicIds: ps ? [...ps.relicIds] : [],
        essenceEarnedThisRun: ps?.essenceEarnedThisRun ?? 0,
        metaUpgradeCount: ps ? totalMetaLevels(ps.profile) : 0,
        score: p.score,
      };
    });

    const myState = playerId ? this.playerStates.get(playerId) : undefined;
    const myBoardDefIds = myState
      ? myState.units.filter((u) => u.location === 'BOARD').map((u) => u.defId)
      : [];

    const activeSynergies =
      effectiveVariant === RogueliteVariant.COOP
        ? this.computeSquadSynergies()
        : [];

    return {
      mode: GameModeId.ROGUELITE,
      phase: this.phase,
      variant: effectiveVariant,
      isSolo,
      waveNumber: this.waveNumber,
      totalWaves: this.config.totalWaves,
      phaseEndsAt: this.phaseEndsAt,
      teamHearts: this.teamHearts,
      teamMaxHearts: this.teamMaxHearts,
      metaUpgradesActive,
      playersSummary,
      unitCatalog: [...ROGUELITE_UNITS],
      relicCatalog: [...ROGUELITE_RELICS],
      myProfile: myState ? cloneProfile(myState.profile) : null,
      myExportCode: myState ? encodeRogueliteSaveCode(myState.profile) : null,
      myGold: myState?.gold ?? 0,
      myFreeRerollsLeft: myState?.freeRerollsLeft ?? 0,
      myShopLocked: myState?.shopLocked ?? false,
      myShopOffers: myState ? myState.shopOffers.map((o) => ({ ...o })) : [],
      myUnits: myState ? myState.units.map((u) => ({ ...u })) : [],
      myMaxBoardSlots: myState ? this.getMaxBoardSlots(myState) : isSolo ? 3 : 2,
      mySynergies: myState ? computeSynergies(myBoardDefIds) : [],
      myRelicIds: myState ? [...myState.relicIds] : [],
      myRelicChoices: myState ? myState.relicChoices.map((r) => ({ ...r })) : [],
      myReady: myState?.ready ?? false,
      activeSynergies,
      battleReplays:
        this.phase === RoguelitePhase.BATTLE ? this.battleReplays : [],
      myBattleReplayId:
        this.phase === RoguelitePhase.BATTLE ? (myState?.lastBattleReplayId ?? null) : null,
      lastWaveOutcome: this.lastWaveOutcome,
    };
  }

  private importSaveCode(ps: RoguelitePlayerRunState, code: string): ActionResult {
    if (this.phase !== RoguelitePhase.WORKSHOP) {
      return { ok: false, error: 'Códigos só podem ser importados na Oficina.' };
    }
    const decoded = decodeRogueliteSaveCode(code);
    if (!decoded.ok) {
      return { ok: false, error: decoded.error };
    }
    ps.profile = decoded.profile;
    this.callbacks?.emitState();
    return { ok: true };
  }

  private buyMetaUpgrade(ps: RoguelitePlayerRunState, upgradeId: string): ActionResult {
    if (this.phase !== RoguelitePhase.WORKSHOP) {
      return { ok: false, error: 'Upgrades permanentes só podem ser comprados na Oficina.' };
    }
    const def = ROGUELITE_META_UPGRADES.find((u) => u.id === upgradeId);
    if (!def) {
      return { ok: false, error: 'Upgrade não encontrado.' };
    }
    const currentLevel = ps.profile.upgrades[def.id as RogueliteMetaUpgradeId] ?? 0;
    if (currentLevel >= def.maxLevel) {
      return { ok: false, error: 'Este upgrade já está no nível máximo.' };
    }
    const cost = getMetaUpgradeCost(def, currentLevel);
    if (ps.profile.essence < cost) {
      return { ok: false, error: `Essência insuficiente (${ps.profile.essence}/${cost}).` };
    }
    ps.profile.essence -= cost;
    ps.profile.upgrades[def.id] = currentLevel + 1;
    this.callbacks?.emitState();
    return { ok: true };
  }

  private readyWorkshop(ps: RoguelitePlayerRunState): ActionResult {
    if (this.phase !== RoguelitePhase.WORKSHOP) {
      return { ok: false, error: 'Não está na fase da Oficina.' };
    }
    ps.ready = true;
    if (this.players.every((p) => this.playerStates.get(p.id)?.ready)) {
      this.beginRunFromWorkshop();
    } else {
      this.callbacks?.emitState();
    }
    return { ok: true };
  }

  private beginRunFromWorkshop(): void {
    const metaActive = this.isMetaUpgradesActive();
    let maxTeamExtraHeart = 0;

    for (const p of this.players) {
      const ps = this.playerStates.get(p.id);
      if (!ps) continue;
      const extra = metaActive ? ps.profile.upgrades.extraHeart : 0;
      if (extra > maxTeamExtraHeart) maxTeamExtraHeart = extra;
      ps.maxHearts = this.config.startingHearts + extra;
      ps.hearts = ps.maxHearts;
      ps.gold = 0;
      ps.units = [];
      ps.relicIds = [];
      ps.relicChoices = [];
      ps.shopOffers = [];
      ps.shopLocked = false;
      ps.essenceEarnedThisRun = 0;
      ps.lastBattleReplayId = null;
      ps.ready = false;
    }

    this.teamMaxHearts = this.config.startingHearts + maxTeamExtraHeart;
    this.teamHearts = this.teamMaxHearts;
    this.lastWaveOutcome = null;
    this.battleReplays = [];
    this.enterShopPhase(1);
  }

  private rollShopOffers(wave: number, luckLevel: number): RogueliteShopOffer[] {
    let w2: number;
    let w3: number;

    if (wave <= 2) {
      w2 = 0.72;
      w3 = 0.24;
    } else if (wave <= 4) {
      w2 = 0.48;
      w3 = 0.38;
    } else if (wave <= 6) {
      w2 = 0.3;
      w3 = 0.42;
    } else {
      w2 = 0.18;
      w3 = 0.38;
    }

    const luckBonus = Math.min(w2, Math.max(0, luckLevel) * 0.06);
    w2 -= luckBonus;
    w3 += luckBonus * 0.4;

    const cost2 = ROGUELITE_UNITS.filter((u) => u.cost === 2);
    const cost3 = ROGUELITE_UNITS.filter((u) => u.cost === 3);
    const cost4 = ROGUELITE_UNITS.filter((u) => u.cost === 4);

    const offers: RogueliteShopOffer[] = [];
    for (let i = 0; i < SHOP_OFFER_COUNT; i++) {
      const r = clampRand(this.deps.random);
      const pool = r < w2 ? cost2 : r < w2 + w3 ? cost3 : cost4;
      const chosen =
        pool[Math.floor(clampRand(this.deps.random) * pool.length)] ?? ROGUELITE_UNITS[0];
      if (!chosen) continue;
      offers.push({
        offerIndex: i,
        defId: chosen.id,
        cost: chosen.cost,
        bought: false,
      });
    }
    return offers;
  }

  private enterShopPhase(wave: number): void {
    this.clearPhaseTimer();
    this.phase = RoguelitePhase.SHOP;
    this.waveNumber = wave;
    this.battleReplays = [];

    const metaActive = this.isMetaUpgradesActive();

    for (const p of this.players) {
      const ps = this.playerStates.get(p.id);
      if (!ps) continue;
      ps.ready = false;
      ps.relicChoices = [];
      if (!this.isPlayerAlive(ps)) continue;

      const startGoldBonus = metaActive ? ps.profile.upgrades.startGold : 0;
      const relicGoldBonus = ps.relicIds.includes('bolsa_ouro') ? 2 : 0;
      ps.gold += 5 + wave + startGoldBonus + relicGoldBonus;
      ps.freeRerollsLeft = metaActive ? ps.profile.upgrades.freeReroll : 0;

      const luck = metaActive ? ps.profile.upgrades.shopLuck : 0;
      if (ps.shopLocked && ps.shopOffers.length === SHOP_OFFER_COUNT) {
        const fresh = this.rollShopOffers(wave, luck);
        ps.shopOffers = ps.shopOffers.map((offer, idx) =>
          offer.bought ? (fresh[idx] ?? offer) : { ...offer },
        );
        ps.shopLocked = false;
      } else {
        ps.shopOffers = this.rollShopOffers(wave, luck);
        ps.shopLocked = false;
      }
    }

    const durationMs = this.config.shopDurationSec * 1000;
    this.phaseEndsAt = this.deps.now() + durationMs;
    this.callbacks?.emitState();

    this.phaseTimer = this.deps.setTimer(() => {
      this.phaseTimer = null;
      if (this.phase === RoguelitePhase.SHOP) {
        this.enterBattlePhase();
      }
    }, durationMs);
  }

  private findFreeBoardCell(
    ps: RoguelitePlayerRunState,
    range: 'MELEE' | 'RANGED',
  ): { row: 0 | 1; col: number } | null {
    const occupied = new Set(
      ps.units.filter((u) => u.location === 'BOARD').map((u) => `${u.row}:${u.col}`),
    );
    const rows: readonly (0 | 1)[] = range === 'MELEE' ? [0, 1] : [1, 0];
    const cols = [1, 2, 0, 3];
    for (const row of rows) {
      for (const col of cols) {
        if (!occupied.has(`${row}:${col}`)) {
          return { row, col };
        }
      }
    }
    return null;
  }

  private findFreeBenchIndex(ps: RoguelitePlayerRunState): number | null {
    const occupied = new Set(
      ps.units.filter((u) => u.location === 'BENCH').map((u) => u.benchIndex),
    );
    for (let i = 0; i < BENCH_SLOTS; i++) {
      if (!occupied.has(i)) return i;
    }
    return null;
  }

  private buyUnit(ps: RoguelitePlayerRunState, offerIndex: number): ActionResult {
    if (this.phase !== RoguelitePhase.SHOP) {
      return { ok: false, error: 'A loja não está aberta.' };
    }
    if (!this.isPlayerAlive(ps)) {
      return { ok: false, error: 'Você foi eliminado desta run.' };
    }
    if (!Number.isInteger(offerIndex) || offerIndex < 0 || offerIndex >= ps.shopOffers.length) {
      return { ok: false, error: 'Oferta inválida.' };
    }
    const offer = ps.shopOffers[offerIndex];
    if (!offer || offer.bought) {
      return { ok: false, error: 'Esta unidade já foi comprada.' };
    }
    if (ps.gold < offer.cost) {
      return { ok: false, error: 'Ouro insuficiente.' };
    }

    const def = ROGUELITE_UNIT_MAP.get(offer.defId);
    if (!def) {
      return { ok: false, error: 'Unidade inválida.' };
    }

    const boardCount = ps.units.filter((u) => u.location === 'BOARD').length;
    const maxSlots = this.getMaxBoardSlots(ps);
    const sameStar1Count = ps.units.filter(
      (u) => u.defId === offer.defId && u.stars === 1,
    ).length;

    let location: 'BOARD' | 'BENCH' = 'BENCH';
    let row: 0 | 1 = def.range === 'MELEE' ? 0 : 1;
    let col = 0;
    let benchIndex = 0;

    if (boardCount < maxSlots) {
      const cell = this.findFreeBoardCell(ps, def.range);
      if (cell) {
        location = 'BOARD';
        row = cell.row;
        col = cell.col;
      }
    }

    if (location === 'BENCH') {
      const freeBench = this.findFreeBenchIndex(ps);
      if (freeBench !== null) {
        benchIndex = freeBench;
      } else if (sameStar1Count >= 2) {
        // Allow buying straight into a 3-of-a-kind fusion even when full
        benchIndex = 0;
      } else {
        return { ok: false, error: 'Campo e banco estão cheios.' };
      }
    }

    ps.gold -= offer.cost;
    offer.bought = true;
    ps.units.push({
      uid: `u-${this.nextUnitSeq++}`,
      defId: offer.defId,
      stars: 1,
      location,
      row,
      col,
      benchIndex,
    });

    this.resolveFusions(ps);
    this.callbacks?.emitState();
    return { ok: true };
  }

  private resolveFusions(ps: RoguelitePlayerRunState): void {
    let fused = true;
    while (fused) {
      fused = false;
      for (const stars of [1, 2] as const) {
        const groups = new Map<string, RogueliteOwnedUnit[]>();
        for (const u of ps.units) {
          if (u.stars !== stars) continue;
          const list = groups.get(u.defId) ?? [];
          list.push(u);
          groups.set(u.defId, list);
        }

        for (const group of groups.values()) {
          if (group.length < 3) continue;
          // Prefer keeping a unit already on the board
          const sorted = [...group].sort((a, b) => {
            if (a.location !== b.location) return a.location === 'BOARD' ? -1 : 1;
            return a.uid.localeCompare(b.uid);
          });
          const keeper = sorted[0];
          const sac1 = sorted[1];
          const sac2 = sorted[2];
          if (!keeper || !sac1 || !sac2) continue;

          keeper.stars = (stars + 1) as 2 | 3;
          const removeIds = new Set([sac1.uid, sac2.uid]);
          ps.units = ps.units.filter((u) => !removeIds.has(u.uid));
          fused = true;
          break;
        }

        if (fused) break;
      }
    }
  }

  private sellUnit(ps: RoguelitePlayerRunState, uid: string): ActionResult {
    if (this.phase !== RoguelitePhase.SHOP) {
      return { ok: false, error: 'Só é possível vender durante a loja.' };
    }
    if (!this.isPlayerAlive(ps)) {
      return { ok: false, error: 'Você foi eliminado desta run.' };
    }
    const idx = ps.units.findIndex((u) => u.uid === uid);
    if (idx === -1) {
      return { ok: false, error: 'Unidade não encontrada.' };
    }
    const unit = ps.units[idx];
    if (!unit) return { ok: false, error: 'Unidade não encontrada.' };
    const def = ROGUELITE_UNIT_MAP.get(unit.defId);
    const refund = Math.max(1, (def?.cost ?? 2) * unit.stars);
    ps.units.splice(idx, 1);
    ps.gold += refund;
    this.callbacks?.emitState();
    return { ok: true };
  }

  private moveUnit(
    ps: RoguelitePlayerRunState,
    payload: Record<string, unknown>,
  ): ActionResult {
    if (this.phase !== RoguelitePhase.SHOP) {
      return { ok: false, error: 'Só é possível mover unidades durante a loja.' };
    }
    if (!this.isPlayerAlive(ps)) {
      return { ok: false, error: 'Você foi eliminado desta run.' };
    }

    const uid = typeof payload.uid === 'string' ? payload.uid : '';
    const unit = ps.units.find((u) => u.uid === uid);
    if (!unit) {
      return { ok: false, error: 'Unidade não encontrada.' };
    }

    const location = payload.location;
    if (location !== 'BOARD' && location !== 'BENCH') {
      return { ok: false, error: 'Destino inválido.' };
    }

    if (location === 'BOARD') {
      const row = payload.row;
      const col = payload.col;
      if ((row !== 0 && row !== 1) || !isValidIntInRange(col, 0, BOARD_COLS - 1)) {
        return { ok: false, error: 'Posição no campo inválida.' };
      }

      const occupant = ps.units.find(
        (u) => u.uid !== unit.uid && u.location === 'BOARD' && u.row === row && u.col === col,
      );

      if (occupant) {
        const prevLoc = unit.location;
        const prevRow = unit.row;
        const prevCol = unit.col;
        const prevBench = unit.benchIndex;

        unit.location = 'BOARD';
        unit.row = row;
        unit.col = col;

        occupant.location = prevLoc;
        occupant.row = prevRow;
        occupant.col = prevCol;
        occupant.benchIndex = prevBench;
      } else {
        const boardCount = ps.units.filter((u) => u.location === 'BOARD').length;
        if (unit.location !== 'BOARD' && boardCount >= this.getMaxBoardSlots(ps)) {
          return { ok: false, error: 'Limite de unidades no campo atingido.' };
        }
        unit.location = 'BOARD';
        unit.row = row;
        unit.col = col;
      }
    } else {
      const benchIndex = payload.benchIndex;
      if (!isValidIntInRange(benchIndex, 0, BENCH_SLOTS - 1)) {
        return { ok: false, error: 'Posição no banco inválida.' };
      }

      const occupant = ps.units.find(
        (u) => u.uid !== unit.uid && u.location === 'BENCH' && u.benchIndex === benchIndex,
      );

      if (occupant) {
        const prevLoc = unit.location;
        const prevRow = unit.row;
        const prevCol = unit.col;
        const prevBench = unit.benchIndex;

        unit.location = 'BENCH';
        unit.benchIndex = benchIndex;

        occupant.location = prevLoc;
        occupant.row = prevRow;
        occupant.col = prevCol;
        occupant.benchIndex = prevBench;
      } else {
        unit.location = 'BENCH';
        unit.benchIndex = benchIndex;
      }
    }

    this.callbacks?.emitState();
    return { ok: true };
  }

  private rerollShop(ps: RoguelitePlayerRunState): ActionResult {
    if (this.phase !== RoguelitePhase.SHOP) {
      return { ok: false, error: 'A loja não está aberta.' };
    }
    if (!this.isPlayerAlive(ps)) {
      return { ok: false, error: 'Você foi eliminado desta run.' };
    }

    if (ps.freeRerollsLeft > 0) {
      ps.freeRerollsLeft -= 1;
    } else {
      const cost = Math.max(0, 2 - (ps.relicIds.includes('reroll_barato') ? 1 : 0));
      if (ps.gold < cost) {
        return { ok: false, error: `Ouro insuficiente (${cost} ouro).` };
      }
      ps.gold -= cost;
    }

    const luck = this.isMetaUpgradesActive() ? ps.profile.upgrades.shopLuck : 0;
    ps.shopOffers = this.rollShopOffers(this.waveNumber, luck);
    ps.shopLocked = false;
    this.callbacks?.emitState();
    return { ok: true };
  }

  private toggleLockShop(ps: RoguelitePlayerRunState): ActionResult {
    if (this.phase !== RoguelitePhase.SHOP) {
      return { ok: false, error: 'A loja não está aberta.' };
    }
    ps.shopLocked = !ps.shopLocked;
    this.callbacks?.emitState();
    return { ok: true };
  }

  private readyShop(ps: RoguelitePlayerRunState): ActionResult {
    if (this.phase !== RoguelitePhase.SHOP) {
      return { ok: false, error: 'Não está na fase da loja.' };
    }
    if (!this.isPlayerAlive(ps)) {
      return { ok: false, error: 'Você foi eliminado desta run.' };
    }
    ps.ready = true;
    if (this.areAllAlivePlayersReady()) {
      this.enterBattlePhase();
    } else {
      this.callbacks?.emitState();
    }
    return { ok: true };
  }

  private autoFillEmptyBoardSlots(ps: RoguelitePlayerRunState): void {
    const maxSlots = this.getMaxBoardSlots(ps);
    let boardCount = ps.units.filter((u) => u.location === 'BOARD').length;

    while (boardCount < maxSlots) {
      const benchUnits = ps.units
        .filter((u) => u.location === 'BENCH')
        .sort((a, b) => {
          if (b.stars !== a.stars) return b.stars - a.stars;
          const costA = ROGUELITE_UNIT_MAP.get(a.defId)?.cost ?? 0;
          const costB = ROGUELITE_UNIT_MAP.get(b.defId)?.cost ?? 0;
          return costB - costA;
        });

      const candidate = benchUnits[0];
      if (!candidate) break;
      const def = ROGUELITE_UNIT_MAP.get(candidate.defId);
      const cell = this.findFreeBoardCell(ps, def?.range ?? 'MELEE');
      if (!cell) break;

      candidate.location = 'BOARD';
      candidate.row = cell.row;
      candidate.col = cell.col;
      boardCount += 1;
    }
  }

  private awardEssence(ps: RoguelitePlayerRunState, baseAmount: number): void {
    const mult = this.isMetaUpgradesActive()
      ? 1 + ps.profile.upgrades.essenceGain * 0.15
      : 1;
    const total = Math.max(1, Math.round(baseAmount * mult));
    ps.profile.essence = Math.min(65535, ps.profile.essence + total);
    ps.essenceEarnedThisRun += total;
  }

  private enterBattlePhase(): void {
    this.clearPhaseTimer();
    this.phase = RoguelitePhase.BATTLE;
    this.battleReplays = [];

    const alivePlayers = this.getAlivePlayers();
    const metaActive = this.isMetaUpgradesActive();
    const pointsDelta: Record<string, number> = {};

    for (const p of alivePlayers) {
      const ps = this.playerStates.get(p.id);
      if (!ps) continue;
      ps.ready = false;
      ps.lastBattleReplayId = null;
      this.autoFillEmptyBoardSlots(ps);
      ps.profile.bestWave = Math.max(ps.profile.bestWave, this.waveNumber);
    }

    if (this.getEffectiveVariant() === RogueliteVariant.COOP) {
      const wave = generateEnemyWave(
        this.waveNumber,
        this.config.totalWaves,
        alivePlayers.length,
        this.deps.random,
      );

      const allyLabel =
        alivePlayers.length === 1
          ? (alivePlayers[0]?.name ?? 'Legião')
          : 'Legião Aliada';

      const replay = simulateRogueliteBattle({
        id: `battle-w${this.waveNumber}-coop`,
        title: wave.label,
        allyLabel,
        enemyLabel: wave.isBossWave ? (wave.units.find((u) => u.isBoss)?.name ?? 'Horda Chefe') : `Horda Onda ${this.waveNumber}`,
        allyParticipants: alivePlayers.map((p) => {
          const ps = this.playerStates.get(p.id);
          return {
            playerId: p.id,
            playerName: p.name,
            side: 'ALLY' as const,
            units: ps?.units ?? [],
            relicIds: ps?.relicIds ?? [],
            metaProfile: ps?.profile ?? null,
            metaUpgradesActive: metaActive,
          };
        }),
        enemyWaveUnits: wave.units,
        random: this.deps.random,
      });

      this.battleReplays = [replay];

      for (const p of alivePlayers) {
        const ps = this.playerStates.get(p.id);
        if (!ps) continue;
        ps.lastBattleReplayId = replay.id;

        if (replay.winnerSide === 'ALLY') {
          const pts = 100 + this.waveNumber * 25 + (wave.isBossWave ? 100 : 0);
          pointsDelta[p.id] = (pointsDelta[p.id] ?? 0) + pts;
          this.awardEssence(ps, 12 + this.waveNumber * 4 + (wave.isBossWave ? 25 : 0));
        } else {
          this.awardEssence(ps, 6 + this.waveNumber * 2);
        }
      }

      if (replay.winnerSide === 'ALLY') {
        this.lastWaveOutcome = wave.isBossWave
          ? `${wave.label} derrotado!`
          : `Onda ${this.waveNumber} superada!`;
      } else {
        this.teamHearts = Math.max(0, this.teamHearts - 1);
        for (const p of this.players) {
          const ps = this.playerStates.get(p.id);
          if (ps) ps.hearts = this.teamHearts;
        }
        this.lastWaveOutcome = `Derrota na onda ${this.waveNumber} (-1 ❤️).`;
      }
    } else {
      // Versus 1v1 pairings
      const shuffled = [...alivePlayers].sort(
        () => clampRand(this.deps.random) - 0.5,
      );
      const replays: RogueliteBattleReplay[] = [];

      for (let i = 0; i < shuffled.length; i += 2) {
        const p1 = shuffled[i];
        if (!p1) continue;
        const p1State = this.playerStates.get(p1.id);
        if (!p1State) continue;

        let p2 = shuffled[i + 1];
        let isGhost = false;
        if (!p2) {
          const pool = shuffled.filter((candidate) => candidate.id !== p1.id);
          p2 = pool[Math.floor(clampRand(this.deps.random) * pool.length)] ?? p1;
          isGhost = true;
        }
        const p2State = this.playerStates.get(p2.id);
        if (!p2State) continue;

        const replay = simulateRogueliteBattle({
          id: `battle-w${this.waveNumber}-m${i / 2 + 1}`,
          title: isGhost ? `${p1.name} vs Fantasma de ${p2.name}` : `${p1.name} vs ${p2.name}`,
          allyLabel: p1.name,
          enemyLabel: isGhost ? `${p2.name} (Fantasma)` : p2.name,
          allyParticipants: [
            {
              playerId: p1.id,
              playerName: p1.name,
              side: 'ALLY',
              units: p1State.units,
              relicIds: p1State.relicIds,
              metaProfile: p1State.profile,
              metaUpgradesActive: metaActive,
            },
          ],
          enemyParticipants: [
            {
              playerId: isGhost ? null : p2.id,
              playerName: isGhost ? `${p2.name} (Fantasma)` : p2.name,
              side: 'ENEMY',
              units: p2State.units,
              relicIds: p2State.relicIds,
              metaProfile: p2State.profile,
              metaUpgradesActive: metaActive,
            },
          ],
          random: this.deps.random,
        });

        replays.push(replay);
        p1State.lastBattleReplayId = replay.id;
        if (!isGhost) p2State.lastBattleReplayId = replay.id;

        if (replay.winnerSide === 'ALLY') {
          pointsDelta[p1.id] = (pointsDelta[p1.id] ?? 0) + 150;
          this.awardEssence(p1State, 14 + this.waveNumber * 3);
          if (!isGhost) {
            p2State.hearts = Math.max(0, p2State.hearts - 1);
            this.awardEssence(p2State, 6 + this.waveNumber * 2);
          }
        } else {
          p1State.hearts = Math.max(0, p1State.hearts - 1);
          this.awardEssence(p1State, 6 + this.waveNumber * 2);
          if (!isGhost) {
            pointsDelta[p2.id] = (pointsDelta[p2.id] ?? 0) + 150;
            this.awardEssence(p2State, 14 + this.waveNumber * 3);
          }
        }
      }

      this.battleReplays = replays;
      this.lastWaveOutcome = `Duelos da onda ${this.waveNumber} encerrados.`;
    }

    if (Object.keys(pointsDelta).length > 0) {
      this.callbacks?.awardPoints(pointsDelta);
    }

    const maxDuration = this.battleReplays.reduce(
      (max, replay) => Math.max(max, replay.durationMs),
      4000,
    );
    const phaseMs = maxDuration + BATTLE_END_BUFFER_MS;
    this.phaseEndsAt = this.deps.now() + phaseMs;
    this.callbacks?.emitState();

    this.phaseTimer = this.deps.setTimer(() => {
      this.phaseTimer = null;
      if (this.phase === RoguelitePhase.BATTLE) {
        this.advanceAfterBattle();
      }
    }, phaseMs);
  }

  private skipBattle(ps: RoguelitePlayerRunState): ActionResult {
    if (this.phase !== RoguelitePhase.BATTLE) {
      return { ok: false, error: 'Não está em fase de batalha.' };
    }
    if (!this.isPlayerAlive(ps)) {
      return { ok: false, error: 'Você foi eliminado desta run.' };
    }
    ps.ready = true;
    if (this.areAllAlivePlayersReady()) {
      this.advanceAfterBattle();
    } else {
      this.callbacks?.emitState();
    }
    return { ok: true };
  }

  private advanceAfterBattle(): void {
    this.clearPhaseTimer();
    const effectiveVariant = this.getEffectiveVariant();

    if (effectiveVariant === RogueliteVariant.COOP) {
      if (this.teamHearts <= 0 || this.waveNumber >= this.config.totalWaves) {
        this.finishCurrentRun();
        return;
      }
    } else if (
      this.getAlivePlayers().length <= 1 ||
      this.waveNumber >= this.config.totalWaves
    ) {
      this.finishCurrentRun();
      return;
    }

    if (this.waveNumber % 2 === 1 && this.waveNumber < this.config.totalWaves) {
      this.enterRelicDraftPhase();
      return;
    }

    this.enterShopPhase(this.waveNumber + 1);
  }

  private finishCurrentRun(): void {
    this.clearPhaseTimer();
    this.syncScoresFromCallbacks();
    const effectiveVariant = this.getEffectiveVariant();
    let winnerIds: string[] = [];

    if (effectiveVariant === RogueliteVariant.COOP) {
      if (this.teamHearts > 0) {
        winnerIds = this.players.map((p) => p.id);
        for (const p of this.players) {
          const ps = this.playerStates.get(p.id);
          if (!ps) continue;
          ps.profile.runsCompleted = Math.min(255, ps.profile.runsCompleted + 1);
          this.awardEssence(ps, 35 + this.config.totalWaves * 5);
        }
        this.lastWaveOutcome = 'Vitória! A legião conquistou todas as ondas!';
      } else {
        winnerIds = [];
        this.lastWaveOutcome = `Derrota na onda ${this.waveNumber}. Use sua Essência na próxima run!`;
      }
    } else {
      const sorted = [...this.players].sort((a, b) => {
        const heartsA = this.playerStates.get(a.id)?.hearts ?? 0;
        const heartsB = this.playerStates.get(b.id)?.hearts ?? 0;
        if (heartsB !== heartsA) return heartsB - heartsA;
        return b.score - a.score;
      });
      const top = sorted[0];
      if (top) {
        const topHearts = this.playerStates.get(top.id)?.hearts ?? 0;
        winnerIds = sorted
          .filter(
            (p) =>
              (this.playerStates.get(p.id)?.hearts ?? 0) === topHearts &&
              p.score === top.score,
          )
          .map((p) => p.id);
        for (const id of winnerIds) {
          const ps = this.playerStates.get(id);
          if (!ps) continue;
          ps.profile.runsCompleted = Math.min(255, ps.profile.runsCompleted + 1);
          this.awardEssence(ps, 30 + this.waveNumber * 4);
        }
      }
      this.lastWaveOutcome = 'Arena Versus encerrada!';
    }

    this.active = false;
    this.phaseEndsAt = null;
    this.battleReplays = [];
    this.callbacks?.finishGame(winnerIds);
  }

  private drawRelicChoices(ownedIds: readonly string[]): RogueliteRelicDef[] {
    const ownedSet = new Set(ownedIds);
    const available = ROGUELITE_RELICS.filter((r) => !ownedSet.has(r.id));
    const pool = [...available];
    const picked: RogueliteRelicDef[] = [];

    while (picked.length < 3 && pool.length > 0) {
      const idx = Math.floor(clampRand(this.deps.random) * pool.length);
      const relic = pool.splice(idx, 1)[0];
      if (relic) picked.push(relic);
    }

    return picked;
  }

  private enterRelicDraftPhase(): void {
    this.clearPhaseTimer();
    this.phase = RoguelitePhase.RELIC_DRAFT;
    this.battleReplays = [];

    let anyoneHasChoice = false;
    for (const p of this.getAlivePlayers()) {
      const ps = this.playerStates.get(p.id);
      if (!ps) continue;
      ps.relicChoices = this.drawRelicChoices(ps.relicIds);
      ps.ready = ps.relicChoices.length === 0;
      if (ps.relicChoices.length > 0) anyoneHasChoice = true;
    }

    if (!anyoneHasChoice) {
      this.enterShopPhase(this.waveNumber + 1);
      return;
    }

    this.phaseEndsAt = this.deps.now() + RELIC_DRAFT_DURATION_MS;
    this.callbacks?.emitState();

    this.phaseTimer = this.deps.setTimer(() => {
      this.phaseTimer = null;
      if (this.phase === RoguelitePhase.RELIC_DRAFT) {
        this.autoPickMissingRelicsAndAdvance();
      }
    }, RELIC_DRAFT_DURATION_MS);
  }

  private pickRelic(ps: RoguelitePlayerRunState, relicId: string): ActionResult {
    if (this.phase !== RoguelitePhase.RELIC_DRAFT) {
      return { ok: false, error: 'Não está na fase de escolha de relíquia.' };
    }
    if (!this.isPlayerAlive(ps)) {
      return { ok: false, error: 'Você foi eliminado desta run.' };
    }
    if (ps.ready) {
      return { ok: true };
    }
    const choice = ps.relicChoices.find((r) => r.id === relicId);
    if (!choice || !ROGUELITE_RELIC_MAP.has(choice.id)) {
      return { ok: false, error: 'Relíquia inválida.' };
    }

    if (!ps.relicIds.includes(choice.id)) {
      ps.relicIds.push(choice.id);
    }
    ps.relicChoices = [];
    ps.ready = true;

    if (this.areAllAlivePlayersReady()) {
      this.enterShopPhase(this.waveNumber + 1);
    } else {
      this.callbacks?.emitState();
    }
    return { ok: true };
  }

  private autoPickMissingRelicsAndAdvance(): void {
    for (const p of this.getAlivePlayers()) {
      const ps = this.playerStates.get(p.id);
      if (!ps || ps.ready) continue;
      const fallback = ps.relicChoices[0];
      if (fallback && !ps.relicIds.includes(fallback.id)) {
        ps.relicIds.push(fallback.id);
      }
      ps.relicChoices = [];
      ps.ready = true;
    }
    this.enterShopPhase(this.waveNumber + 1);
  }

  private clearPhaseTimer(): void {
    if (this.phaseTimer !== null) {
      this.deps.clearTimer(this.phaseTimer);
      this.phaseTimer = null;
    }
  }
}

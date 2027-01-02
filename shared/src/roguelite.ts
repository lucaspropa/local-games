import type { GameModeId } from './index.js';

export const RogueliteVariant = {
  COOP: 'COOP',
  VERSUS: 'VERSUS',
} as const;

export type RogueliteVariant = (typeof RogueliteVariant)[keyof typeof RogueliteVariant];

export const RoguelitePhase = {
  WORKSHOP: 'WORKSHOP',
  SHOP: 'SHOP',
  BATTLE: 'BATTLE',
  RELIC_DRAFT: 'RELIC_DRAFT',
} as const;

export type RoguelitePhase = (typeof RoguelitePhase)[keyof typeof RoguelitePhase];

export type RogueliteTrait =
  | 'GUARDIAO'
  | 'ARCANO'
  | 'CACADOR'
  | 'VITAL'
  | 'SOMBRA'
  | 'CHAMA';

export type RogueliteMetaUpgradeId =
  | 'startGold'
  | 'baseHp'
  | 'baseAtk'
  | 'extraSlot'
  | 'extraHeart'
  | 'freeReroll'
  | 'shopLuck'
  | 'essenceGain';

export interface RogueliteMetaUpgradeDef {
  id: RogueliteMetaUpgradeId;
  name: string;
  description: string;
  maxLevel: number;
  baseCost: number;
  costStep: number;
}

export const ROGUELITE_META_UPGRADES: readonly RogueliteMetaUpgradeDef[] = [
  {
    id: 'startGold',
    name: 'Cofre Real',
    description: '+1 ouro inicial por nível',
    maxLevel: 5,
    baseCost: 20,
    costStep: 15,
  },
  {
    id: 'baseHp',
    name: 'Armadura Viva',
    description: '+10% HP para suas unidades',
    maxLevel: 5,
    baseCost: 25,
    costStep: 20,
  },
  {
    id: 'baseAtk',
    name: 'Lâmina Afiada',
    description: '+10% ATK para suas unidades',
    maxLevel: 5,
    baseCost: 25,
    costStep: 20,
  },
  {
    id: 'extraSlot',
    name: 'Estandarte Bélico',
    description: '+1 slot de unidade no campo',
    maxLevel: 2,
    baseCost: 60,
    costStep: 60,
  },
  {
    id: 'extraHeart',
    name: 'Coração Ancestral',
    description: '+1 coração extra na run',
    maxLevel: 2,
    baseCost: 50,
    costStep: 50,
  },
  {
    id: 'freeReroll',
    name: 'Dados da Fortuna',
    description: '+1 reroll grátis por rodada',
    maxLevel: 3,
    baseCost: 30,
    costStep: 25,
  },
  {
    id: 'shopLuck',
    name: 'Olhar de Mercador',
    description: '+6% chance de unidades raras/épicas',
    maxLevel: 5,
    baseCost: 25,
    costStep: 20,
  },
  {
    id: 'essenceGain',
    name: 'Coletor Etéreo',
    description: '+15% Essência ganha por run',
    maxLevel: 5,
    baseCost: 30,
    costStep: 25,
  },
] as const;

export interface RogueliteMetaProfile {
  upgrades: Record<RogueliteMetaUpgradeId, number>;
  essence: number;
  bestWave: number;
  runsCompleted: number;
  unlockedFlags: number;
}

export function createDefaultRogueliteMetaProfile(): RogueliteMetaProfile {
  return {
    upgrades: {
      startGold: 0,
      baseHp: 0,
      baseAtk: 0,
      extraSlot: 0,
      extraHeart: 0,
      freeReroll: 0,
      shopLuck: 0,
      essenceGain: 0,
    },
    essence: 0,
    bestWave: 0,
    runsCompleted: 0,
    unlockedFlags: 0,
  };
}

export function getMetaUpgradeCost(
  def: RogueliteMetaUpgradeDef,
  currentLevel: number,
): number {
  const safeLevel = Math.max(0, currentLevel);
  return def.baseCost + safeLevel * def.costStep;
}

export interface RogueliteConfig {
  variant: RogueliteVariant;
  totalWaves: number;
  shopDurationSec: number;
  startingHearts: number;
  allowMetaUpgradesInVersus: boolean;
}

export const DEFAULT_ROGUELITE_CONFIG: RogueliteConfig = {
  variant: RogueliteVariant.COOP,
  totalWaves: 8,
  shopDurationSec: 40,
  startingHearts: 3,
  allowMetaUpgradesInVersus: false,
};

export interface RogueliteUnitDef {
  id: string;
  name: string;
  cost: 2 | 3 | 4;
  traits: [RogueliteTrait, RogueliteTrait];
  maxHp: number;
  atk: number;
  range: 'MELEE' | 'RANGED';
  maxMana: number;
  abilityName: string;
  abilityDesc: string;
  icon: string;
}

export interface RogueliteSynergyInfo {
  trait: RogueliteTrait;
  name: string;
  count: number;
  tier: 0 | 1 | 2;
  bonusText: string;
}

export interface RogueliteRelicDef {
  id: string;
  name: string;
  description: string;
  icon: string;
}

export interface RogueliteOwnedUnit {
  uid: string;
  defId: string;
  stars: 1 | 2 | 3;
  location: 'BOARD' | 'BENCH';
  row: 0 | 1;
  col: number;
  benchIndex: number;
}

export interface RogueliteShopOffer {
  offerIndex: number;
  defId: string;
  cost: number;
  bought: boolean;
}

export interface RogueliteBattleUnitSnapshot {
  uid: string;
  defId: string;
  name: string;
  icon: string;
  ownerId: string | null;
  ownerName: string | null;
  side: 'ALLY' | 'ENEMY';
  row: 0 | 1;
  col: number;
  stars: 1 | 2 | 3;
  maxHp: number;
  hp: number;
  shield: number;
  atk: number;
  maxMana: number;
  isBoss: boolean;
}

export interface RogueliteBattleEvent {
  tick: number;
  type: 'ATTACK' | 'ABILITY' | 'HEAL' | 'SHIELD' | 'BURN' | 'STUN' | 'DEATH';
  sourceUid: string;
  targetUid: string;
  amount: number;
  crit?: boolean;
  label?: string;
}

export interface RogueliteBattleReplay {
  id: string;
  title: string;
  allyLabel: string;
  enemyLabel: string;
  allyPlayerIds: string[];
  enemyPlayerIds: string[];
  initialUnits: RogueliteBattleUnitSnapshot[];
  events: RogueliteBattleEvent[];
  winnerSide: 'ALLY' | 'ENEMY';
  durationMs: number;
}

export interface RoguelitePlayerSummary {
  playerId: string;
  playerName: string;
  hearts: number;
  maxHearts: number;
  alive: boolean;
  gold: number;
  ready: boolean;
  boardCount: number;
  maxBoardSlots: number;
  relicIds: string[];
  essenceEarnedThisRun: number;
  metaUpgradeCount: number;
  score: number;
}

export interface RogueliteModeState {
  mode: typeof GameModeId.ROGUELITE;
  phase: RoguelitePhase;
  variant: RogueliteVariant;
  isSolo: boolean;
  waveNumber: number;
  totalWaves: number;
  phaseEndsAt: number | null;
  teamHearts: number;
  teamMaxHearts: number;
  metaUpgradesActive: boolean;
  playersSummary: RoguelitePlayerSummary[];
  unitCatalog: RogueliteUnitDef[];
  relicCatalog: RogueliteRelicDef[];
  myProfile: RogueliteMetaProfile | null;
  myExportCode: string | null;
  myGold: number;
  myFreeRerollsLeft: number;
  myShopLocked: boolean;
  myShopOffers: RogueliteShopOffer[];
  myUnits: RogueliteOwnedUnit[];
  myMaxBoardSlots: number;
  mySynergies: RogueliteSynergyInfo[];
  myRelicIds: string[];
  myRelicChoices: RogueliteRelicDef[];
  myReady: boolean;
  activeSynergies: RogueliteSynergyInfo[];
  battleReplays: RogueliteBattleReplay[];
  myBattleReplayId: string | null;
  lastWaveOutcome: string | null;
}

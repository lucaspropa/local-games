import type {
  RogueliteBattleUnitSnapshot,
  RogueliteRelicDef,
  RogueliteSynergyInfo,
  RogueliteTrait,
  RogueliteUnitDef,
} from '@local-games/shared';

export const ROGUELITE_UNITS: readonly RogueliteUnitDef[] = [
  // Custo 2 (4 unidades)
  {
    id: 'escudeiro',
    name: 'Escudeiro de Ferro',
    cost: 2,
    traits: ['GUARDIAO', 'VITAL'],
    maxHp: 235,
    atk: 24,
    range: 'MELEE',
    maxMana: 50,
    abilityName: 'Muralha Viva',
    abilityDesc: 'Ganha escudo de 35% do HP máx.',
    icon: 'shield',
  },
  {
    id: 'arqueiro',
    name: 'Arqueiro Élfico',
    cost: 2,
    traits: ['CACADOR', 'VITAL'],
    maxHp: 155,
    atk: 32,
    range: 'RANGED',
    maxMana: 45,
    abilityName: 'Flecha Dupla',
    abilityDesc: 'Dispara causando 175% ATK no alvo.',
    icon: 'crosshair',
  },
  {
    id: 'piromante',
    name: 'Acólito da Chama',
    cost: 2,
    traits: ['CHAMA', 'ARCANO'],
    maxHp: 150,
    atk: 30,
    range: 'RANGED',
    maxMana: 45,
    abilityName: 'Brasa Ardente',
    abilityDesc: 'Causa 145% ATK e queima o alvo.',
    icon: 'flame',
  },
  {
    id: 'ladino',
    name: 'Lâmina Oculta',
    cost: 2,
    traits: ['SOMBRA', 'CACADOR'],
    maxHp: 165,
    atk: 34,
    range: 'MELEE',
    maxMana: 40,
    abilityName: 'Golpe Traiçoeiro',
    abilityDesc: 'Causa 185% ATK no inimigo mais frágil.',
    icon: 'moon',
  },

  // Custo 3 (4 unidades)
  {
    id: 'paladino',
    name: 'Paladino Solar',
    cost: 3,
    traits: ['GUARDIAO', 'CHAMA'],
    maxHp: 305,
    atk: 32,
    range: 'MELEE',
    maxMana: 55,
    abilityName: 'Veredito Solar',
    abilityDesc: 'Atinge 2 inimigos (135% ATK) e queima.',
    icon: 'sword',
  },
  {
    id: 'druida',
    name: 'Druida do Bosque',
    cost: 3,
    traits: ['VITAL', 'ARCANO'],
    maxHp: 210,
    atk: 30,
    range: 'RANGED',
    maxMana: 50,
    abilityName: 'Broto Ancestral',
    abilityDesc: 'Cura 2 aliados feridos em 30% HP máx.',
    icon: 'leaf',
  },
  {
    id: 'ceifador',
    name: 'Ceifador Sombrio',
    cost: 3,
    traits: ['SOMBRA', 'CHAMA'],
    maxHp: 230,
    atk: 42,
    range: 'MELEE',
    maxMana: 50,
    abilityName: 'Foice Abissal',
    abilityDesc: 'Causa 175% ATK e incendeia o alvo.',
    icon: 'skull',
  },
  {
    id: 'atirador',
    name: 'Caçador de Fendas',
    cost: 3,
    traits: ['CACADOR', 'ARCANO'],
    maxHp: 200,
    atk: 40,
    range: 'RANGED',
    maxMana: 50,
    abilityName: 'Salva Astral',
    abilityDesc: 'Atinge até 2 inimigos com 135% ATK.',
    icon: 'target',
  },

  // Custo 4 (4 unidades)
  {
    id: 'bastiao',
    name: 'Colosso Rúnico',
    cost: 4,
    traits: ['GUARDIAO', 'ARCANO'],
    maxHp: 410,
    atk: 38,
    range: 'MELEE',
    maxMana: 60,
    abilityName: 'Égide Rúnica',
    abilityDesc: 'Escudo de 35% HP em 2 aliados e atordoa.',
    icon: 'crown',
  },
  {
    id: 'espectro',
    name: 'Espectro de Ébano',
    cost: 4,
    traits: ['SOMBRA', 'GUARDIAO'],
    maxHp: 325,
    atk: 48,
    range: 'MELEE',
    maxMana: 50,
    abilityName: 'Corte Fantasma',
    abilityDesc: 'Causa 165% ATK e atordoa o alvo.',
    icon: 'zap',
  },
  {
    id: 'sacerdotisa',
    name: 'Santa do Crepúsculo',
    cost: 4,
    traits: ['VITAL', 'SOMBRA'],
    maxHp: 275,
    atk: 40,
    range: 'RANGED',
    maxMana: 55,
    abilityName: 'Graça Sombria',
    abilityDesc: 'Cura o aliado mais ferido (40% HP) e fere o alvo.',
    icon: 'heart',
  },
  {
    id: 'arquimaga',
    name: 'Arquimaga Estelar',
    cost: 4,
    traits: ['CHAMA', 'CACADOR'],
    maxHp: 250,
    atk: 54,
    range: 'RANGED',
    maxMana: 55,
    abilityName: 'Chuva de Meteoros',
    abilityDesc: 'Causa 130% ATK em até 3 alvos e queima.',
    icon: 'sparkles',
  },
] as const;

export const ROGUELITE_UNIT_MAP: ReadonlyMap<string, RogueliteUnitDef> = new Map(
  ROGUELITE_UNITS.map((unit) => [unit.id, unit]),
);

export interface SynergyDefinition {
  trait: RogueliteTrait;
  name: string;
  tier1Text: string;
  tier2Text: string;
}

export const ROGUELITE_SYNERGIES: readonly SynergyDefinition[] = [
  {
    trait: 'GUARDIAO',
    name: 'Guardião',
    tier1Text: '2: +25% escudo inicial',
    tier2Text: '4: +55% escudo e -18% dano recebido',
  },
  {
    trait: 'ARCANO',
    name: 'Arcano',
    tier1Text: '2: +25% mana gerada',
    tier2Text: '4: +55% mana e +25% poder de habilidade',
  },
  {
    trait: 'CACADOR',
    name: 'Caçador',
    tier1Text: '2: +20% ATK',
    tier2Text: '4: +42% ATK e +20% crítico',
  },
  {
    trait: 'VITAL',
    name: 'Vital',
    tier1Text: '2: +20% HP e regen leve',
    tier2Text: '4: +42% HP e regen forte',
  },
  {
    trait: 'SOMBRA',
    name: 'Sombra',
    tier1Text: '2: Foca retaguarda e +20% crítico',
    tier2Text: '4: Retaguarda, +40% crítico e 15% esquiva',
  },
  {
    trait: 'CHAMA',
    name: 'Chama',
    tier1Text: '2: Queima inimigos (8 dano/turno)',
    tier2Text: '4: Queima (16 dano/turno) e +15% ATK',
  },
] as const;

export const ROGUELITE_RELICS: readonly RogueliteRelicDef[] = [
  {
    id: 'vampirismo',
    name: 'Presas Rubras',
    description: 'Unidades curam 20% do dano causado.',
    icon: 'heart',
  },
  {
    id: 'espinhos',
    name: 'Couraça de Espinhos',
    description: 'Reflete 22% do dano recebido ao atacante.',
    icon: 'shield',
  },
  {
    id: 'bolsa_ouro',
    name: 'Bolsa de Ouro',
    description: '+2 ouro extra no início de cada rodada.',
    icon: 'crown',
  },
  {
    id: 'furia_inicial',
    name: 'Fúria Inicial',
    description: '+35% ATK nos primeiros 4 turnos de combate.',
    icon: 'flame',
  },
  {
    id: 'explosao_final',
    name: 'Explosão Final',
    description: 'Ao cair, causa dano em área aos inimigos.',
    icon: 'zap',
  },
  {
    id: 'escudo_tatico',
    name: 'Escudo Tático',
    description: 'Inicia combates com escudo de 25% do HP máx.',
    icon: 'shield',
  },
  {
    id: 'golpe_critico',
    name: 'Golpe Crítico',
    description: '+25% de chance de acerto crítico (1.6x).',
    icon: 'crosshair',
  },
  {
    id: 'mana_rapida',
    name: 'Mana Rápida',
    description: '+35% geração de mana por turno.',
    icon: 'sparkles',
  },
  {
    id: 'reroll_barato',
    name: 'Reroll Barato',
    description: 'Reroll da loja custa 1 ouro a menos.',
    icon: 'target',
  },
  {
    id: 'forca_uniao',
    name: 'Força da União',
    description: '+8% HP e ATK por sinergia ativa.',
    icon: 'sword',
  },
  {
    id: 'bencao_cura',
    name: 'Bênção da Cura',
    description: 'Cura 12% do HP máx. a cada 3 turnos.',
    icon: 'leaf',
  },
  {
    id: 'cacador_chefes',
    name: 'Caçador de Chefes',
    description: '+40% de dano contra Chefes.',
    icon: 'skull',
  },
] as const;

export const ROGUELITE_RELIC_MAP: ReadonlyMap<string, RogueliteRelicDef> = new Map(
  ROGUELITE_RELICS.map((relic) => [relic.id, relic]),
);

export function computeSynergies(defIds: readonly string[]): RogueliteSynergyInfo[] {
  const uniqueIds = new Set(defIds);
  const counts = new Map<RogueliteTrait, number>();

  for (const id of uniqueIds) {
    const unit = ROGUELITE_UNIT_MAP.get(id);
    if (!unit) continue;
    for (const trait of unit.traits) {
      counts.set(trait, (counts.get(trait) ?? 0) + 1);
    }
  }

  return ROGUELITE_SYNERGIES.map((def): RogueliteSynergyInfo => {
    const count = counts.get(def.trait) ?? 0;
    const tier: 0 | 1 | 2 = count >= 4 ? 2 : count >= 2 ? 1 : 0;
    const bonusText = tier === 2 ? def.tier2Text : def.tier1Text;
    return {
      trait: def.trait,
      name: def.name,
      count,
      tier,
      bonusText,
    };
  })
    .filter((entry) => entry.count > 0)
    .sort((a, b) => {
      if (b.tier !== a.tier) return b.tier - a.tier;
      if (b.count !== a.count) return b.count - a.count;
      return a.name.localeCompare(b.name, 'pt-BR');
    });
}

export interface GeneratedEnemyWave {
  label: string;
  isBossWave: boolean;
  units: RogueliteBattleUnitSnapshot[];
}

function clampRand(random: () => number): number {
  const value = random();
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(0.999999999999, value));
}

function pickRandom<T>(items: readonly T[], random: () => number): T | undefined {
  if (items.length === 0) return undefined;
  return items[Math.floor(clampRand(random) * items.length)];
}

export function generateEnemyWave(
  waveNumber: number,
  totalWaves: number,
  playerCount: number,
  random: () => number,
): GeneratedEnemyWave {
  const safeWave = Math.max(1, waveNumber);
  const safeTotal = Math.max(safeWave, totalWaves);
  const safePlayers = Math.max(1, playerCount);

  const midBossWave = Math.ceil(safeTotal / 2);
  const isFinalBoss = safeWave === safeTotal;
  const isMidBoss = !isFinalBoss && safeTotal >= 4 && safeWave === midBossWave;
  const isBossWave = isFinalBoss || isMidBoss;

  const partyScale = 1 + (safePlayers - 1) * 0.42;
  const waveScale = 1 + (safeWave - 1) * 0.22;

  const units: RogueliteBattleUnitSnapshot[] = [];
  const usedCells = new Set<string>();

  const claimCell = (preferredRow: 0 | 1, preferredCols: readonly number[]): { row: 0 | 1; col: number } => {
    for (const col of preferredCols) {
      const key = `${preferredRow}:${col}`;
      if (!usedCells.has(key)) {
        usedCells.add(key);
        return { row: preferredRow, col };
      }
    }
    const fallbackRow: 0 | 1 = preferredRow === 0 ? 1 : 0;
    for (let col = 0; col <= 3; col++) {
      const key = `${fallbackRow}:${col}`;
      if (!usedCells.has(key)) {
        usedCells.add(key);
        return { row: fallbackRow, col };
      }
    }
    return { row: preferredRow, col: 0 };
  };

  if (isFinalBoss) {
    const bossCell = claimCell(0, [1, 2, 0, 3]);
    const bossHp = Math.round(520 * waveScale * partyScale);
    const bossAtk = Math.round(36 * waveScale * (1 + (safePlayers - 1) * 0.22));
    units.push({
      uid: `enemy-w${safeWave}-boss`,
      defId: 'bastiao',
      name: 'Colosso do Vazio',
      icon: 'skull',
      ownerId: null,
      ownerName: null,
      side: 'ENEMY',
      row: bossCell.row,
      col: bossCell.col,
      stars: 3,
      maxHp: bossHp,
      hp: bossHp,
      shield: 0,
      atk: bossAtk,
      maxMana: 60,
      isBoss: true,
    });
  } else if (isMidBoss) {
    const isGoblin = clampRand(random) < 0.5;
    const bossCell = claimCell(0, [1, 2, 0, 3]);
    const bossHp = Math.round(340 * waveScale * partyScale);
    const bossAtk = Math.round(28 * waveScale * (1 + (safePlayers - 1) * 0.2));
    units.push({
      uid: `enemy-w${safeWave}-boss`,
      defId: isGoblin ? 'ceifador' : 'paladino',
      name: isGoblin ? 'Rei Goblin' : 'Senhor das Cinzas',
      icon: isGoblin ? 'crown' : 'flame',
      ownerId: null,
      ownerName: null,
      side: 'ENEMY',
      row: bossCell.row,
      col: bossCell.col,
      stars: 2,
      maxHp: bossHp,
      hp: bossHp,
      shield: 0,
      atk: bossAtk,
      maxMana: 55,
      isBoss: true,
    });
  }

  const baseCount = isBossWave
    ? Math.min(5, Math.max(1, Math.floor((safeWave + safePlayers) / 3) + 1))
    : Math.min(6, 2 + Math.floor((safeWave - 1) / 2) + (safePlayers >= 2 ? 1 : 0));

  const pool = ROGUELITE_UNITS.filter((unit) => {
    if (safeWave <= 2) return unit.cost === 2;
    if (safeWave <= 4) return unit.cost <= 3;
    return true;
  });

  const meleeCols = [1, 2, 0, 3];
  const rangedCols = [0, 3, 1, 2];

  for (let i = 0; i < baseCount; i++) {
    const def = pickRandom(pool, random) ?? ROGUELITE_UNITS[0];
    if (!def) continue;
    const preferredRow: 0 | 1 = def.range === 'MELEE' ? 0 : 1;
    const cell = claimCell(preferredRow, preferredRow === 0 ? meleeCols : rangedCols);
    const stars: 1 | 2 | 3 =
      safeWave >= 9 ? (clampRand(random) < 0.35 ? 3 : 2) : safeWave >= 5 && clampRand(random) < 0.45 ? 2 : 1;
    const starHpMult = stars === 3 ? 1.85 : stars === 2 ? 1.35 : 1;
    const starAtkMult = stars === 3 ? 1.65 : stars === 2 ? 1.28 : 1;

    const hp = Math.round(def.maxHp * 0.62 * waveScale * partyScale * starHpMult * 0.85);
    const atk = Math.round(def.atk * 0.56 * waveScale * (1 + (safePlayers - 1) * 0.16) * starAtkMult);

    units.push({
      uid: `enemy-w${safeWave}-${i + 1}`,
      defId: def.id,
      name: def.name,
      icon: def.icon,
      ownerId: null,
      ownerName: null,
      side: 'ENEMY',
      row: cell.row,
      col: cell.col,
      stars,
      maxHp: Math.max(40, hp),
      hp: Math.max(40, hp),
      shield: 0,
      atk: Math.max(6, atk),
      maxMana: def.maxMana,
      isBoss: false,
    });
  }

  const bossName = units.find((u) => u.isBoss)?.name;
  const label = bossName ? `Onda ${safeWave} — ${bossName}` : `Onda ${safeWave}`;

  return {
    label,
    isBossWave,
    units,
  };
}

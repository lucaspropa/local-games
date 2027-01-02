import type {
  RogueliteBattleEvent,
  RogueliteBattleReplay,
  RogueliteBattleUnitSnapshot,
  RogueliteMetaProfile,
  RogueliteOwnedUnit,
  RogueliteTrait,
} from '@local-games/shared';
import {
  ROGUELITE_UNIT_MAP,
  computeSynergies,
} from '../data/rogueliteData.js';

export interface BattleParticipant {
  playerId: string | null;
  playerName: string | null;
  side: 'ALLY' | 'ENEMY';
  units: RogueliteOwnedUnit[];
  relicIds: string[];
  metaProfile: RogueliteMetaProfile | null;
  metaUpgradesActive: boolean;
}

export interface SimulateRogueliteBattleParams {
  id: string;
  title: string;
  allyLabel: string;
  enemyLabel: string;
  allyParticipants: BattleParticipant[];
  enemyParticipants?: BattleParticipant[];
  enemyWaveUnits?: RogueliteBattleUnitSnapshot[];
  random: () => number;
}

interface SideModifiers {
  shieldPct: number;
  damageTakenMult: number;
  manaGainMult: number;
  abilityPowerMult: number;
  critChance: number;
  dodgeChance: number;
  vitalRegenPct: number;
  burnDamage: number;
  shadowJump: boolean;
  hasVampirism: boolean;
  hasThorns: boolean;
  hasEarlyFury: boolean;
  hasDeathExplosion: boolean;
  hasBossHunter: boolean;
  hasBlessingHeal: boolean;
}

interface CombatUnit {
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
  range: 'MELEE' | 'RANGED';
  maxHp: number;
  hp: number;
  shield: number;
  atk: number;
  mana: number;
  maxMana: number;
  isBoss: boolean;
  alive: boolean;
  stunTicks: number;
  burnTicks: number;
  burnDamage: number;
}

const MAX_TICKS = 40;

function getStarMultipliers(stars: 1 | 2 | 3): { hpMult: number; atkMult: number } {
  if (stars === 3) return { hpMult: 2.8, atkMult: 2.5 };
  if (stars === 2) return { hpMult: 1.75, atkMult: 1.65 };
  return { hpMult: 1, atkMult: 1 };
}

function clampRand(random: () => number): number {
  const val = random();
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(0.999999999999, val));
}

function buildSideModifiers(
  boardDefIds: readonly string[],
  relicIds: ReadonlySet<string>,
): { modifiers: SideModifiers; hpMult: number; atkMult: number } {
  const synergies = computeSynergies(boardDefIds);
  const tierByTrait = new Map<RogueliteTrait, 0 | 1 | 2>();
  let activeSynergyCount = 0;

  for (const syn of synergies) {
    tierByTrait.set(syn.trait, syn.tier);
    if (syn.tier >= 1) activeSynergyCount += 1;
  }

  let hpMult = 1;
  let atkMult = 1;

  const mods: SideModifiers = {
    shieldPct: 0,
    damageTakenMult: 1,
    manaGainMult: 1,
    abilityPowerMult: 1,
    critChance: 0.05,
    dodgeChance: 0,
    vitalRegenPct: 0,
    burnDamage: 0,
    shadowJump: false,
    hasVampirism: relicIds.has('vampirismo'),
    hasThorns: relicIds.has('espinhos'),
    hasEarlyFury: relicIds.has('furia_inicial'),
    hasDeathExplosion: relicIds.has('explosao_final'),
    hasBossHunter: relicIds.has('cacador_chefes'),
    hasBlessingHeal: relicIds.has('bencao_cura'),
  };

  const guardiao = tierByTrait.get('GUARDIAO') ?? 0;
  if (guardiao >= 1) mods.shieldPct += 0.25;
  if (guardiao >= 2) {
    mods.shieldPct += 0.3;
    mods.damageTakenMult *= 0.82;
  }

  const arcano = tierByTrait.get('ARCANO') ?? 0;
  if (arcano >= 1) mods.manaGainMult *= 1.25;
  if (arcano >= 2) {
    mods.manaGainMult *= 1.24; // ~1.55x total
    mods.abilityPowerMult *= 1.25;
  }

  const cacador = tierByTrait.get('CACADOR') ?? 0;
  if (cacador >= 1) atkMult *= 1.2;
  if (cacador >= 2) {
    atkMult *= 1.1833; // ~1.42x total
    mods.critChance += 0.2;
  }

  const vital = tierByTrait.get('VITAL') ?? 0;
  if (vital >= 1) {
    hpMult *= 1.2;
    mods.vitalRegenPct = 0.05;
  }
  if (vital >= 2) {
    hpMult *= 1.1833; // ~1.42x total
    mods.vitalRegenPct = 0.1;
  }

  const sombra = tierByTrait.get('SOMBRA') ?? 0;
  if (sombra >= 1) {
    mods.shadowJump = true;
    mods.critChance += 0.2;
  }
  if (sombra >= 2) {
    mods.critChance += 0.2;
    mods.dodgeChance = 0.15;
  }

  const chama = tierByTrait.get('CHAMA') ?? 0;
  if (chama >= 1) mods.burnDamage = 8;
  if (chama >= 2) {
    mods.burnDamage = 16;
    atkMult *= 1.15;
  }

  if (relicIds.has('escudo_tatico')) mods.shieldPct += 0.25;
  if (relicIds.has('golpe_critico')) mods.critChance += 0.25;
  if (relicIds.has('mana_rapida')) mods.manaGainMult *= 1.35;
  if (relicIds.has('forca_uniao') && activeSynergyCount > 0) {
    hpMult *= 1 + activeSynergyCount * 0.08;
    atkMult *= 1 + activeSynergyCount * 0.08;
  }

  return { modifiers: mods, hpMult, atkMult };
}

function assignGridCell(
  preferredRow: 0 | 1,
  preferredCol: number,
  usedCells: Set<string>,
): { row: 0 | 1; col: number } {
  const safeCol = Math.max(0, Math.min(3, preferredCol));
  const firstKey = `${preferredRow}:${safeCol}`;
  if (!usedCells.has(firstKey)) {
    usedCells.add(firstKey);
    return { row: preferredRow, col: safeCol };
  }

  for (const row of [preferredRow, preferredRow === 0 ? 1 : 0] as const) {
    for (let col = 0; col <= 3; col++) {
      const key = `${row}:${col}`;
      if (!usedCells.has(key)) {
        usedCells.add(key);
        return { row, col };
      }
    }
  }

  // Overflow beyond 8 units (e.g. large co-op lobbies)
  let col = 4;
  while (col < 12) {
    for (const row of [preferredRow, preferredRow === 0 ? 1 : 0] as const) {
      const key = `${row}:${col}`;
      if (!usedCells.has(key)) {
        usedCells.add(key);
        return { row, col };
      }
    }
    col += 1;
  }
  return { row: preferredRow, col: safeCol };
}

function buildParticipantUnits(
  participants: readonly BattleParticipant[],
  side: 'ALLY' | 'ENEMY',
): { units: CombatUnit[]; mods: SideModifiers } {
  const boardDefIds: string[] = [];
  const relicSet = new Set<string>();

  for (const p of participants) {
    for (const relicId of p.relicIds) relicSet.add(relicId);
    for (const u of p.units) {
      if (u.location === 'BOARD') boardDefIds.push(u.defId);
    }
  }

  const { modifiers, hpMult: sideHpMult, atkMult: sideAtkMult } = buildSideModifiers(
    boardDefIds,
    relicSet,
  );

  const usedCells = new Set<string>();
  const units: CombatUnit[] = [];

  for (const p of participants) {
    const metaHpMult =
      p.metaUpgradesActive && p.metaProfile
        ? 1 + p.metaProfile.upgrades.baseHp * 0.1
        : 1;
    const metaAtkMult =
      p.metaUpgradesActive && p.metaProfile
        ? 1 + p.metaProfile.upgrades.baseAtk * 0.1
        : 1;

    const boardUnits = p.units
      .filter((u) => u.location === 'BOARD')
      .sort((a, b) => a.row - b.row || a.col - b.col || a.uid.localeCompare(b.uid));

    for (const owned of boardUnits) {
      const def = ROGUELITE_UNIT_MAP.get(owned.defId);
      if (!def) continue;
      const star = getStarMultipliers(owned.stars);
      const cell = assignGridCell(owned.row, owned.col, usedCells);

      const maxHp = Math.max(1, Math.round(def.maxHp * star.hpMult * sideHpMult * metaHpMult));
      const atk = Math.max(1, Math.round(def.atk * star.atkMult * sideAtkMult * metaAtkMult));
      const shield = Math.round(maxHp * modifiers.shieldPct);

      units.push({
        uid: `${side === 'ALLY' ? 'a' : 'e'}-${owned.uid}`,
        defId: def.id,
        name: def.name,
        icon: def.icon,
        ownerId: p.playerId,
        ownerName: p.playerName,
        side,
        row: cell.row,
        col: cell.col,
        stars: owned.stars,
        range: def.range,
        maxHp,
        hp: maxHp,
        shield,
        atk,
        mana: 0,
        maxMana: def.maxMana,
        isBoss: false,
        alive: true,
        stunTicks: 0,
        burnTicks: 0,
        burnDamage: 0,
      });
    }
  }

  return { units, mods: modifiers };
}

function toSnapshot(unit: CombatUnit): RogueliteBattleUnitSnapshot {
  return {
    uid: unit.uid,
    defId: unit.defId,
    name: unit.name,
    icon: unit.icon,
    ownerId: unit.ownerId,
    ownerName: unit.ownerName,
    side: unit.side,
    row: unit.row,
    col: unit.col,
    stars: unit.stars,
    maxHp: unit.maxHp,
    hp: unit.hp,
    shield: unit.shield,
    atk: unit.atk,
    maxMana: unit.maxMana,
    isBoss: unit.isBoss,
  };
}

function pushEvent(
  events: RogueliteBattleEvent[],
  tick: number,
  type: RogueliteBattleEvent['type'],
  sourceUid: string,
  targetUid: string,
  amount: number,
  options?: { crit?: boolean; label?: string },
): void {
  const evt: RogueliteBattleEvent = {
    tick,
    type,
    sourceUid,
    targetUid,
    amount: Math.max(0, Math.round(amount)),
  };
  if (options?.crit) evt.crit = true;
  if (options?.label) evt.label = options.label;
  events.push(evt);
}

export function simulateRogueliteBattle(
  params: SimulateRogueliteBattleParams,
): RogueliteBattleReplay {
  const allyBuilt = buildParticipantUnits(params.allyParticipants, 'ALLY');
  const enemyBuilt = params.enemyParticipants
    ? buildParticipantUnits(params.enemyParticipants, 'ENEMY')
    : {
        units: (params.enemyWaveUnits ?? []).map((snap): CombatUnit => {
          const def = ROGUELITE_UNIT_MAP.get(snap.defId);
          return {
            uid: snap.uid,
            defId: snap.defId,
            name: snap.name,
            icon: snap.icon,
            ownerId: snap.ownerId,
            ownerName: snap.ownerName,
            side: 'ENEMY',
            row: snap.row,
            col: snap.col,
            stars: snap.stars,
            range: def?.range ?? 'MELEE',
            maxHp: snap.maxHp,
            hp: snap.maxHp,
            shield: snap.shield,
            atk: snap.atk,
            mana: 0,
            maxMana: snap.maxMana,
            isBoss: snap.isBoss,
            alive: true,
            stunTicks: 0,
            burnTicks: 0,
            burnDamage: 0,
          };
        }),
        mods: buildSideModifiers([], new Set()).modifiers,
      };

  const allUnits: CombatUnit[] = [...allyBuilt.units, ...enemyBuilt.units];
  const initialUnits = allUnits.map(toSnapshot);
  const events: RogueliteBattleEvent[] = [];

  const getMods = (side: 'ALLY' | 'ENEMY'): SideModifiers =>
    side === 'ALLY' ? allyBuilt.mods : enemyBuilt.mods;

  const getLivingBySide = (side: 'ALLY' | 'ENEMY'): CombatUnit[] =>
    allUnits.filter((u) => u.side === side && u.alive);

  const pickTargets = (
    attacker: CombatUnit,
    enemies: CombatUnit[],
    count: number,
    preferLowestHp: boolean,
  ): CombatUnit[] => {
    if (enemies.length === 0) return [];
    const mods = getMods(attacker.side);
    const useBackline =
      mods.shadowJump || attacker.defId === 'ladino' || attacker.defId === 'espectro';

    const ranked = [...enemies].sort((a, b) => {
      if (useBackline && a.row !== b.row) return b.row - a.row;
      if (attacker.range === 'MELEE' && !useBackline && a.row !== b.row) {
        return a.row - b.row;
      }
      if (preferLowestHp) return a.hp - b.hp;
      return a.hp / a.maxHp - b.hp / b.maxHp || a.col - b.col;
    });

    return ranked.slice(0, Math.max(1, count));
  };

  const applyDamage = (
    tick: number,
    attacker: CombatUnit,
    target: CombatUnit,
    rawDamage: number,
    eventType: 'ATTACK' | 'ABILITY' | 'BURN',
    options?: { crit?: boolean; label?: string; allowThorns?: boolean; allowVampirism?: boolean },
  ): number => {
    if (!target.alive) return 0;
    const attackerMods = getMods(attacker.side);
    const targetMods = getMods(target.side);

    let dmg = rawDamage * targetMods.damageTakenMult;
    if (attackerMods.hasBossHunter && target.isBoss) {
      dmg *= 1.4;
    }
    const finalDmg = Math.max(1, Math.round(dmg));

    let remaining = finalDmg;
    if (target.shield > 0) {
      const absorbed = Math.min(target.shield, remaining);
      target.shield -= absorbed;
      remaining -= absorbed;
    }
    target.hp = Math.max(0, target.hp - remaining);

    pushEvent(events, tick, eventType, attacker.uid, target.uid, finalDmg, {
      ...(options?.crit ? { crit: true } : {}),
      ...(options?.label ? { label: options.label } : {}),
    });

    if (options?.allowVampirism !== false && attacker.alive && attackerMods.hasVampirism) {
      const healAmt = Math.max(1, Math.round(finalDmg * 0.2));
      if (attacker.hp < attacker.maxHp) {
        attacker.hp = Math.min(attacker.maxHp, attacker.hp + healAmt);
        pushEvent(events, tick, 'HEAL', attacker.uid, attacker.uid, healAmt, {
          label: 'Vampirismo',
        });
      }
    }

    if (
      options?.allowThorns !== false &&
      targetMods.hasThorns &&
      attacker.alive &&
      eventType !== 'BURN'
    ) {
      const reflect = Math.max(1, Math.round(finalDmg * 0.22));
      attacker.hp = Math.max(0, attacker.hp - reflect);
      pushEvent(events, tick, 'ATTACK', target.uid, attacker.uid, reflect, {
        label: 'Espinhos',
      });
      if (attacker.hp <= 0) {
        handleDeath(tick, attacker);
      }
    }

    if (target.hp <= 0) {
      handleDeath(tick, target);
    }

    return finalDmg;
  };

  const handleDeath = (tick: number, dead: CombatUnit): void => {
    if (!dead.alive) return;
    dead.alive = false;
    dead.hp = 0;
    pushEvent(events, tick, 'DEATH', dead.uid, dead.uid, 0, { label: dead.name });

    const deadMods = getMods(dead.side);
    if (deadMods.hasDeathExplosion) {
      const foes = getLivingBySide(dead.side === 'ALLY' ? 'ENEMY' : 'ALLY');
      const blastDmg = Math.max(12, Math.round(dead.maxHp * 0.22));
      for (const foe of foes) {
        if (!foe.alive) continue;
        const absorbed = Math.min(foe.shield, blastDmg);
        foe.shield -= absorbed;
        foe.hp = Math.max(0, foe.hp - (blastDmg - absorbed));
        pushEvent(events, tick, 'ABILITY', dead.uid, foe.uid, blastDmg, {
          label: 'Explosão Final',
        });
        if (foe.hp <= 0) {
          handleDeath(tick, foe);
        }
      }
    }
  };

  const applyHeal = (
    tick: number,
    source: CombatUnit,
    target: CombatUnit,
    amount: number,
    label?: string,
  ): void => {
    if (!target.alive) return;
    const heal = Math.max(1, Math.round(amount));
    const applied = Math.min(target.maxHp - target.hp, heal);
    if (applied <= 0) return;
    target.hp += applied;
    pushEvent(events, tick, 'HEAL', source.uid, target.uid, applied, label ? { label } : undefined);
  };

  const applyShield = (
    tick: number,
    source: CombatUnit,
    target: CombatUnit,
    amount: number,
    label?: string,
  ): void => {
    if (!target.alive) return;
    const shieldAmt = Math.max(1, Math.round(amount));
    target.shield += shieldAmt;
    pushEvent(events, tick, 'SHIELD', source.uid, target.uid, shieldAmt, label ? { label } : undefined);
  };

  const castAbility = (tick: number, unit: CombatUnit, allies: CombatUnit[], enemies: CombatUnit[]): void => {
    const def = ROGUELITE_UNIT_MAP.get(unit.defId);
    const power = getMods(unit.side).abilityPowerMult;
    const earlyBonus = getMods(unit.side).hasEarlyFury && tick <= 4 ? 1.35 : 1;
    const scaledAtk = unit.atk * power * earlyBonus;
    const abilityName = unit.isBoss ? 'Golpe do Chefe' : (def?.abilityName ?? 'Habilidade');

    unit.mana = 0;

    if (unit.isBoss) {
      const targets = pickTargets(unit, enemies, 2, false);
      for (const target of targets) {
        applyDamage(tick, unit, target, scaledAtk * 1.25, 'ABILITY', { label: abilityName });
      }
      return;
    }

    switch (unit.defId) {
      case 'escudeiro':
        applyShield(tick, unit, unit, unit.maxHp * 0.35 * power, abilityName);
        break;
      case 'arqueiro': {
        const target = pickTargets(unit, enemies, 1, false)[0];
        if (target) applyDamage(tick, unit, target, scaledAtk * 1.75, 'ABILITY', { label: abilityName });
        break;
      }
      case 'piromante': {
        const target = pickTargets(unit, enemies, 1, false)[0];
        if (target) {
          applyDamage(tick, unit, target, scaledAtk * 1.45, 'ABILITY', { label: abilityName });
          if (target.alive) {
            target.burnTicks = Math.max(target.burnTicks, 3);
            target.burnDamage = Math.max(target.burnDamage, Math.round(10 * power));
          }
        }
        break;
      }
      case 'ladino': {
        const target = pickTargets(unit, enemies, 1, true)[0];
        if (target) applyDamage(tick, unit, target, scaledAtk * 1.85, 'ABILITY', { label: abilityName });
        break;
      }
      case 'paladino': {
        const targets = pickTargets(unit, enemies, 2, false);
        for (const target of targets) {
          applyDamage(tick, unit, target, scaledAtk * 1.35, 'ABILITY', { label: abilityName });
          if (target.alive) {
            target.burnTicks = Math.max(target.burnTicks, 2);
            target.burnDamage = Math.max(target.burnDamage, Math.round(10 * power));
          }
        }
        break;
      }
      case 'druida': {
        const wounded = [...allies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp).slice(0, 2);
        for (const ally of wounded) {
          applyHeal(tick, unit, ally, ally.maxHp * 0.3 * power, abilityName);
        }
        break;
      }
      case 'ceifador': {
        const target = pickTargets(unit, enemies, 1, true)[0];
        if (target) {
          applyDamage(tick, unit, target, scaledAtk * 1.75, 'ABILITY', { label: abilityName });
          if (target.alive) {
            target.burnTicks = Math.max(target.burnTicks, 3);
            target.burnDamage = Math.max(target.burnDamage, Math.round(12 * power));
          }
        }
        break;
      }
      case 'atirador': {
        const targets = pickTargets(unit, enemies, 2, true);
        for (const target of targets) {
          applyDamage(tick, unit, target, scaledAtk * 1.35, 'ABILITY', { label: abilityName });
        }
        break;
      }
      case 'bastiao': {
        const targets = [...allies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp).slice(0, 2);
        for (const ally of targets) {
          applyShield(tick, unit, ally, unit.maxHp * 0.35 * power, abilityName);
        }
        const foe = pickTargets(unit, enemies, 1, false)[0];
        if (foe && foe.alive) {
          foe.stunTicks = Math.max(foe.stunTicks, 1);
          pushEvent(events, tick, 'STUN', unit.uid, foe.uid, 1, { label: 'Atordoado' });
        }
        break;
      }
      case 'espectro': {
        const foe = pickTargets(unit, enemies, 1, true)[0];
        if (foe) {
          applyDamage(tick, unit, foe, scaledAtk * 1.65, 'ABILITY', { label: abilityName });
          if (foe.alive) {
            foe.stunTicks = Math.max(foe.stunTicks, 1);
            pushEvent(events, tick, 'STUN', unit.uid, foe.uid, 1, { label: 'Atordoado' });
          }
        }
        break;
      }
      case 'sacerdotisa': {
        const ally = [...allies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (ally) {
          applyHeal(tick, unit, ally, ally.maxHp * 0.4 * power, abilityName);
        }
        const foe = pickTargets(unit, enemies, 1, false)[0];
        if (foe) applyDamage(tick, unit, foe, scaledAtk * 1.15, 'ABILITY', { label: abilityName });
        break;
      }
      case 'arquimaga': {
        const targets = pickTargets(unit, enemies, 3, false);
        for (const target of targets) {
          applyDamage(tick, unit, target, scaledAtk * 1.3, 'ABILITY', { label: abilityName });
          if (target.alive) {
            target.burnTicks = Math.max(target.burnTicks, 3);
            target.burnDamage = Math.max(target.burnDamage, Math.round(14 * power));
          }
        }
        break;
      }
      default: {
        const target = pickTargets(unit, enemies, 1, false)[0];
        if (target) applyDamage(tick, unit, target, scaledAtk * 1.5, 'ABILITY', { label: abilityName });
      }
    }
  };

  for (let tick = 1; tick <= MAX_TICKS; tick++) {
    if (getLivingBySide('ALLY').length === 0 || getLivingBySide('ENEMY').length === 0) {
      break;
    }

    // 1. Burn DOT ticks
    for (const unit of allUnits) {
      if (!unit.alive || unit.burnTicks <= 0) continue;
      const dotDmg = Math.max(1, unit.burnDamage);
      unit.burnTicks -= 1;
      const absorbed = Math.min(unit.shield, dotDmg);
      unit.shield -= absorbed;
      unit.hp = Math.max(0, unit.hp - (dotDmg - absorbed));
      pushEvent(events, tick, 'BURN', unit.uid, unit.uid, dotDmg, { label: 'Queimadura' });
      if (unit.hp <= 0) handleDeath(tick, unit);
    }

    if (getLivingBySide('ALLY').length === 0 || getLivingBySide('ENEMY').length === 0) {
      break;
    }

    // 2. Periodic Vital / Blessing heals
    if (tick % 3 === 0) {
      for (const side of ['ALLY', 'ENEMY'] as const) {
        const sideMods = getMods(side);
        const pct = sideMods.vitalRegenPct + (sideMods.hasBlessingHeal ? 0.12 : 0);
        if (pct <= 0) continue;
        for (const unit of getLivingBySide(side)) {
          applyHeal(tick, unit, unit, unit.maxHp * pct, 'Regeneração');
        }
      }
    }

    // 3. Turn order (alternating sides deterministically)
    const turnOrder = allUnits
      .filter((u) => u.alive)
      .sort((a, b) => {
        if (a.row !== b.row) return a.row - b.row;
        if (a.side !== b.side) return tick % 2 === 1 ? (a.side === 'ALLY' ? -1 : 1) : (a.side === 'ENEMY' ? -1 : 1);
        return a.col - b.col || a.uid.localeCompare(b.uid);
      });

    for (const actor of turnOrder) {
      if (!actor.alive) continue;
      const enemies = getLivingBySide(actor.side === 'ALLY' ? 'ENEMY' : 'ALLY');
      const allies = getLivingBySide(actor.side);
      if (enemies.length === 0) break;

      if (actor.stunTicks > 0) {
        actor.stunTicks -= 1;
        continue;
      }

      const actorMods = getMods(actor.side);
      actor.mana = Math.min(actor.maxMana, actor.mana + Math.round(18 * actorMods.manaGainMult));

      if (actor.mana >= actor.maxMana) {
        castAbility(tick, actor, allies, enemies);
        continue;
      }

      const target = pickTargets(actor, enemies, 1, actorMods.shadowJump)[0];
      if (!target) continue;

      const targetMods = getMods(target.side);
      if (targetMods.dodgeChance > 0 && clampRand(params.random) < targetMods.dodgeChance) {
        pushEvent(events, tick, 'ATTACK', actor.uid, target.uid, 0, { label: 'Esquiva' });
        continue;
      }

      const earlyBonus = actorMods.hasEarlyFury && tick <= 4 ? 1.35 : 1;
      const isCrit = clampRand(params.random) < actorMods.critChance;
      const dmg = actor.atk * earlyBonus * (isCrit ? 1.6 : 1);

      applyDamage(tick, actor, target, dmg, 'ATTACK', isCrit ? { crit: true } : undefined);

      if (target.alive && actorMods.burnDamage > 0) {
        target.burnTicks = Math.max(target.burnTicks, 3);
        target.burnDamage = Math.max(target.burnDamage, actorMods.burnDamage);
      }
    }
  }

  const alliesAlive = getLivingBySide('ALLY');
  const enemiesAlive = getLivingBySide('ENEMY');

  let winnerSide: 'ALLY' | 'ENEMY';
  if (alliesAlive.length > 0 && enemiesAlive.length === 0) {
    winnerSide = 'ALLY';
  } else if (enemiesAlive.length > 0 && alliesAlive.length === 0) {
    winnerSide = 'ENEMY';
  } else {
    const allyMax = Math.max(1, allyBuilt.units.reduce((sum, u) => sum + u.maxHp, 0));
    const enemyMax = Math.max(1, enemyBuilt.units.reduce((sum, u) => sum + u.maxHp, 0));
    const allyHpPct = alliesAlive.reduce((sum, u) => sum + u.hp, 0) / allyMax;
    const enemyHpPct = enemiesAlive.reduce((sum, u) => sum + u.hp, 0) / enemyMax;
    winnerSide = allyHpPct >= enemyHpPct ? 'ALLY' : 'ENEMY';
  }

  const durationMs = Math.max(4000, Math.min(12000, 3200 + events.length * 140));

  return {
    id: params.id,
    title: params.title,
    allyLabel: params.allyLabel,
    enemyLabel: params.enemyLabel,
    allyPlayerIds: params.allyParticipants
      .map((p) => p.playerId)
      .filter((id): id is string => id !== null),
    enemyPlayerIds: (params.enemyParticipants ?? [])
      .map((p) => p.playerId)
      .filter((id): id is string => id !== null),
    initialUnits,
    events,
    winnerSide,
    durationMs,
  };
}

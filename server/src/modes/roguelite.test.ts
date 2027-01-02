import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ROGUELITE_META_UPGRADES,
  RoguelitePhase,
  RogueliteVariant,
  createDefaultRogueliteMetaProfile,
  decodeRogueliteSaveCode,
  encodeRogueliteSaveCode,
  getMetaUpgradeCost,
  type RogueliteMetaProfile,
  type RogueliteModeState,
} from '@local-games/shared';
import { RogueliteModeEngine } from './roguelite.js';
import type { ModeCallbacks, ModePlayerInfo, ModeRuntimeDeps, TimerHandle } from './types.js';

interface Harness {
  engine: RogueliteModeEngine;
  players: ModePlayerInfo[];
  winners: string[] | null;
  finished: boolean;
  returnedToLobby: boolean;
  emitCount: number;
  advanceTime: (ms: number) => void;
  getState: (playerId: string) => RogueliteModeState;
  getHostState: () => RogueliteModeState;
}

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function createHarness(
  names: string[],
  configOverride?: Record<string, unknown>,
  seed = 42,
): Harness {
  let nowMs = 1_000_000;
  let nextTimerId = 1;
  const timers = new Map<number, { fireAt: number; fn: () => void }>();

  const deps: ModeRuntimeDeps = {
    random: createSeededRandom(seed),
    now: () => nowMs,
    setTimer: (fn, ms) => {
      const id = nextTimerId++;
      timers.set(id, { fireAt: nowMs + ms, fn });
      return id as unknown as TimerHandle;
    },
    clearTimer: (handle) => {
      timers.delete(handle as unknown as number);
    },
  };

  const engine = new RogueliteModeEngine(deps);
  if (configOverride) {
    const res = engine.updateConfig(configOverride);
    assert.equal(res.ok, true, res.error);
  }

  const players: ModePlayerInfo[] = names.map((name, idx) => ({
    id: `p${idx + 1}`,
    name,
    score: 0,
    orderIndex: idx,
  }));

  const harness: Harness = {
    engine,
    players,
    winners: null,
    finished: false,
    returnedToLobby: false,
    emitCount: 0,
    advanceTime: (ms: number) => {
      const target = nowMs + ms;
      while (true) {
        let earliestId: number | null = null;
        let earliestAt = Infinity;
        for (const [id, entry] of timers.entries()) {
          if (entry.fireAt <= target && entry.fireAt < earliestAt) {
            earliestAt = entry.fireAt;
            earliestId = id;
          }
        }
        if (earliestId === null) break;
        const entry = timers.get(earliestId);
        timers.delete(earliestId);
        nowMs = earliestAt;
        entry?.fn();
      }
      nowMs = target;
    },
    getState: (playerId: string) => {
      const state = engine.getStateForPlayer(playerId);
      assert.ok(state, `Expected state for ${playerId}`);
      return state;
    },
    getHostState: () => {
      const state = engine.getStateForHost();
      assert.ok(state, 'Expected host state');
      return state;
    },
  };

  const callbacks: ModeCallbacks = {
    emitState: () => {
      harness.emitCount += 1;
    },
    awardPoints: (pointsByPlayer) => {
      for (const p of players) {
        p.score += pointsByPlayer[p.id] ?? 0;
      }
    },
    getPlayers: () => players.map((p) => ({ ...p })),
    finishGame: (winnerIds) => {
      harness.finished = true;
      harness.winners = winnerIds ?? [];
    },
    returnToLobby: () => {
      harness.returnedToLobby = true;
    },
  };

  const startRes = engine.start(players, callbacks);
  assert.equal(startRes.ok, true, startRes.error);
  return harness;
}

describe('Roguelite save code (Base32 Crockford + CRC16)', () => {
  it('round-trips a populated profile cleanly', () => {
    const profile: RogueliteMetaProfile = {
      upgrades: {
        startGold: 3,
        baseHp: 4,
        baseAtk: 5,
        extraSlot: 1,
        extraHeart: 2,
        freeReroll: 2,
        shopLuck: 4,
        essenceGain: 3,
      },
      essence: 420,
      bestWave: 12,
      runsCompleted: 5,
      unlockedFlags: 0x12ab,
    };

    const code = encodeRogueliteSaveCode(profile);
    assert.match(code, /^LG1-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{5}$/);

    const decoded = decodeRogueliteSaveCode(code);
    assert.equal(decoded.ok, true);
    if (!decoded.ok) return;
    assert.deepEqual(decoded.profile, profile);
  });

  it('tolerates Crockford aliases (O->0, I/L->1), lowercase, and extra spaces', () => {
    const profile = createDefaultRogueliteMetaProfile();
    profile.essence = 100;
    profile.upgrades.baseHp = 1;
    profile.bestWave = 1;
    const rawCode = encodeRogueliteSaveCode(profile);
    const body = rawCode.slice(4); // preserve "LG1-"
    const mangledBody = body
      .toLowerCase()
      .replace(/0/g, 'o')
      .replace(/1/g, (_, idx: number) => (idx % 2 === 0 ? 'l' : 'i'))
      .replace(/-/g, ' ');
    const mangled = `  lg1 ${mangledBody}  `;

    const decoded = decodeRogueliteSaveCode(mangled);
    assert.equal(decoded.ok, true);
    if (!decoded.ok) return;
    assert.deepEqual(decoded.profile, profile);
  });

  it('rejects single-character corruption and invalid prefixes', () => {
    const profile = createDefaultRogueliteMetaProfile();
    profile.essence = 250;
    const code = encodeRogueliteSaveCode(profile);

    const badPrefix = code.replace(/^LG1/, 'XX9');
    assert.equal(decodeRogueliteSaveCode(badPrefix).ok, false);

    // Flip last character (CRC portion)
    const lastChar = code.at(-1) === 'A' ? 'B' : 'A';
    const corrupted = `${code.slice(0, -1)}${lastChar}`;
    assert.equal(decodeRogueliteSaveCode(corrupted).ok, false);
  });

  it('rejects out-of-range upgrade levels even with valid CRC', () => {
    // Re-encode manually by tweaking Crockford alphabet until invalid? Easier:
    // encode extraSlot max (2) is fine; craft payload with extraSlot=3 directly with CRC.
    const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
    const bytes = new Uint8Array(13);
    bytes[0] = 1; // version
    // extraSlot is index 3 (byte 2 low nibble), maxLevel = 2 -> set 3
    bytes[2] = 0x03;
    let crc = 0x4c47;
    for (let i = 0; i < 11; i++) {
      crc ^= (bytes[i] ?? 0) << 8;
      for (let bit = 0; bit < 8; bit++) {
        crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
      }
    }
    bytes[11] = (crc >>> 8) & 0xff;
    bytes[12] = crc & 0xff;
    let buffer = 0;
    let bits = 0;
    let body = '';
    for (const b of bytes) {
      buffer = (buffer << 8) | b;
      bits += 8;
      while (bits >= 5) {
        bits -= 5;
        body += CROCKFORD[(buffer >>> bits) & 0x1f] ?? '0';
      }
    }
    if (bits > 0) body += CROCKFORD[(buffer << (5 - bits)) & 0x1f] ?? '0';
    const crafted = `LG1-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}-${body.slice(12, 16)}-${body.slice(16, 21)}`;
    const decoded = decodeRogueliteSaveCode(crafted);
    assert.equal(decoded.ok, false);
  });
});

describe('RogueliteModeEngine', () => {
  it('imports a save code in Workshop, buys meta-upgrade, and updates myExportCode', () => {
    const h = createHarness(['Alice']);
    const initialProfile = createDefaultRogueliteMetaProfile();
    initialProfile.essence = 150;
    initialProfile.upgrades.startGold = 1;
    const code = encodeRogueliteSaveCode(initialProfile);

    const impRes = h.engine.handleAction('p1', {
      type: 'IMPORT_SAVE_CODE',
      payload: { code },
    });
    assert.equal(impRes.ok, true, impRes.error);

    const goldDef = ROGUELITE_META_UPGRADES.find((u) => u.id === 'startGold');
    assert.ok(goldDef);
    const upgradeCost = getMetaUpgradeCost(goldDef, 1);

    const buyRes = h.engine.handleAction('p1', {
      type: 'BUY_META_UPGRADE',
      payload: { upgradeId: 'startGold' },
    });
    assert.equal(buyRes.ok, true, buyRes.error);

    const state = h.getState('p1');
    assert.ok(state.myExportCode);
    const decoded = decodeRogueliteSaveCode(state.myExportCode);
    assert.equal(decoded.ok, true);
    if (!decoded.ok) return;
    assert.equal(decoded.profile.upgrades.startGold, 2);
    assert.equal(decoded.profile.essence, 150 - upgradeCost);
  });

  it('supports shop buy, move, sell, reroll, and cascading 3-of-a-kind fusion', () => {
    const h = createHarness(['Alice']);
    const rich = createDefaultRogueliteMetaProfile();
    rich.upgrades.startGold = 5;
    rich.upgrades.freeReroll = 3;
    rich.essence = 500;
    h.engine.handleAction('p1', {
      type: 'IMPORT_SAVE_CODE',
      payload: { code: encodeRogueliteSaveCode(rich) },
    });
    h.engine.handleAction('p1', { type: 'READY_WORKSHOP' });

    let state = h.getState('p1');
    assert.equal(state.phase, RoguelitePhase.SHOP);
    const startGold = state.myGold;
    const firstOffer = state.myShopOffers[0];
    assert.ok(firstOffer);

    // Buy unit
    assert.equal(
      h.engine.handleAction('p1', { type: 'BUY_UNIT', payload: { offerIndex: 0 } }).ok,
      true,
    );
    state = h.getState('p1');
    assert.equal(state.myUnits.length, 1);
    assert.equal(state.myGold, startGold - firstOffer.cost);
    const unit = state.myUnits[0];
    assert.ok(unit);

    // Move unit to bench slot 2
    assert.equal(
      h.engine.handleAction('p1', {
        type: 'MOVE_UNIT',
        payload: { uid: unit.uid, location: 'BENCH', benchIndex: 2 },
      }).ok,
      true,
    );
    assert.equal(h.getState('p1').myUnits[0]?.location, 'BENCH');
    assert.equal(h.getState('p1').myUnits[0]?.benchIndex, 2);

    // Reroll using free reroll
    const goldBeforeReroll = h.getState('p1').myGold;
    assert.equal(h.engine.handleAction('p1', { type: 'REROLL_SHOP' }).ok, true);
    assert.equal(h.getState('p1').myGold, goldBeforeReroll);
    assert.equal(h.getState('p1').myFreeRerollsLeft, 2);

    // Sell unit
    assert.equal(
      h.engine.handleAction('p1', { type: 'SELL_UNIT', payload: { uid: unit.uid } }).ok,
      true,
    );
    assert.equal(h.getState('p1').myUnits.length, 0);
    assert.ok(h.getState('p1').myGold > goldBeforeReroll);

    // Test 3-of-a-kind fusion -> ★2 and ★3 by directly buying matching offers over waves/rerolls
    const fuseHarness = createHarness(['Bob'], { totalWaves: 5 }, 7);
    const superRich = createDefaultRogueliteMetaProfile();
    superRich.upgrades.startGold = 5;
    superRich.upgrades.freeReroll = 3;
    fuseHarness.engine.handleAction('p1', {
      type: 'IMPORT_SAVE_CODE',
      payload: { code: encodeRogueliteSaveCode(superRich) },
    });
    fuseHarness.engine.handleAction('p1', { type: 'READY_WORKSHOP' });

    const counts = new Map<string, number>();
    let sawStar2 = false;
    for (let attempt = 0; attempt < 15 && !sawStar2; attempt++) {
      const s = fuseHarness.getState('p1');
      // Try buying any unit we already saw or cheapest unit
      for (const offer of s.myShopOffers) {
        if (offer.bought) continue;
        if (s.myGold < offer.cost) continue;
        const alreadyHave = s.myUnits.some((u) => u.defId === offer.defId);
        if (alreadyHave || counts.size < 2) {
          const buy = fuseHarness.engine.handleAction('p1', {
            type: 'BUY_UNIT',
            payload: { offerIndex: offer.offerIndex },
          });
          if (buy.ok) {
            counts.set(offer.defId, (counts.get(offer.defId) ?? 0) + 1);
            if (fuseHarness.getState('p1').myUnits.some((u) => u.stars >= 2)) {
              sawStar2 = true;
              break;
            }
          }
        }
      }
      if (!sawStar2) {
        if (fuseHarness.getState('p1').myFreeRerollsLeft > 0) {
          fuseHarness.engine.handleAction('p1', { type: 'REROLL_SHOP' });
        } else {
          // Advance wave to get more gold
          fuseHarness.engine.handleAction('p1', { type: 'READY_SHOP' });
          if (fuseHarness.getState('p1').phase === RoguelitePhase.BATTLE) {
            fuseHarness.engine.handleAction('p1', { type: 'SKIP_BATTLE' });
          }
          if (fuseHarness.getState('p1').phase === RoguelitePhase.RELIC_DRAFT) {
            const relic = fuseHarness.getState('p1').myRelicChoices[0];
            if (relic) {
              fuseHarness.engine.handleAction('p1', {
                type: 'PICK_RELIC',
                payload: { relicId: relic.id },
              });
            }
          }
          if (fuseHarness.finished) break;
        }
      }
    }
    // Verify at minimum the fusion unit state invariant holds (never >2 identical star-1 copies)
    const afterUnits = fuseHarness.getState('p1').myUnits;
    const star1ByDef = new Map<string, number>();
    for (const u of afterUnits) {
      if (u.stars === 1) {
        star1ByDef.set(u.defId, (star1ByDef.get(u.defId) ?? 0) + 1);
      }
    }
    for (const c of star1ByDef.values()) {
      assert.ok(c < 3, 'Should never keep 3 unfused star-1 copies');
    }
    // Also test deterministic fusion directly via seeded fixed random (always picks first unit)
    const fixedEngine = new RogueliteModeEngine({
      random: () => 0,
      now: () => 0,
      setTimer: () => 1 as unknown as TimerHandle,
      clearTimer: () => {},
    });
    fixedEngine.updateConfig({ totalWaves: 5 });
    fixedEngine.start([{ id: 'p1', name: 'Fuser', score: 0, orderIndex: 0 }], {
      emitState: () => {},
      awardPoints: () => {},
      getPlayers: () => [{ id: 'p1', name: 'Fuser', score: 0, orderIndex: 0 }],
      finishGame: () => {},
      returnToLobby: () => {},
    });
    const prof = createDefaultRogueliteMetaProfile();
    prof.upgrades.startGold = 5;
    fixedEngine.handleAction('p1', {
      type: 'IMPORT_SAVE_CODE',
      payload: { code: encodeRogueliteSaveCode(prof) },
    });
    fixedEngine.handleAction('p1', { type: 'READY_WORKSHOP' });
    // Buy 3 identical units -> ★2
    fixedEngine.handleAction('p1', { type: 'BUY_UNIT', payload: { offerIndex: 0 } });
    fixedEngine.handleAction('p1', { type: 'BUY_UNIT', payload: { offerIndex: 1 } });
    fixedEngine.handleAction('p1', { type: 'BUY_UNIT', payload: { offerIndex: 2 } });
    let fState = fixedEngine.getStateForPlayer('p1');
    assert.ok(fState);
    assert.equal(fState.myUnits.length, 1);
    assert.equal(fState.myUnits[0]?.stars, 2);

    // Reroll and advance to reach 3x ★2 -> ★3
    let guard = 0;
    while (guard++ < 10 && !fState.myUnits.some((u) => u.stars === 3)) {
      if (fState.phase === RoguelitePhase.SHOP) {
        for (const o of fState.myShopOffers) {
          if (!o.bought && fixedEngine.getStateForPlayer('p1')!.myGold >= o.cost) {
            fixedEngine.handleAction('p1', { type: 'BUY_UNIT', payload: { offerIndex: o.offerIndex } });
          }
        }
        if (fixedEngine.getStateForPlayer('p1')!.myUnits.some((u) => u.stars === 3)) break;
        fixedEngine.handleAction('p1', { type: 'READY_SHOP' });
      } else if (fState.phase === RoguelitePhase.BATTLE) {
        fixedEngine.handleAction('p1', { type: 'SKIP_BATTLE' });
      } else if (fState.phase === RoguelitePhase.RELIC_DRAFT) {
        const rc = fState.myRelicChoices[0];
        if (rc) {
          fixedEngine.handleAction('p1', { type: 'PICK_RELIC', payload: { relicId: rc.id } });
        }
      }
      const next = fixedEngine.getStateForPlayer('p1');
      if (!next) break;
      fState = next;
    }
    assert.equal(fixedEngine.getStateForPlayer('p1')?.myUnits.some((u) => u.stars === 3), true);
  });

  it('completes a Solo run through WORKSHOP -> SHOP -> BATTLE -> RELIC_DRAFT -> GAME_OVER with updated export code', () => {
    const h = createHarness(['SoloHero'], { totalWaves: 5, startingHearts: 5 }, 11);
    const strong = createDefaultRogueliteMetaProfile();
    strong.upgrades.baseHp = 5;
    strong.upgrades.baseAtk = 5;
    strong.upgrades.startGold = 5;
    strong.upgrades.extraSlot = 2;
    strong.upgrades.extraHeart = 2;
    h.engine.handleAction('p1', {
      type: 'IMPORT_SAVE_CODE',
      payload: { code: encodeRogueliteSaveCode(strong) },
    });

    assert.equal(h.getState('p1').phase, RoguelitePhase.WORKSHOP);
    assert.equal(h.getState('p1').isSolo, true);
    assert.equal(h.getState('p1').variant, RogueliteVariant.COOP);

    h.engine.handleAction('p1', { type: 'READY_WORKSHOP' });
    let sawRelicDraft = false;

    for (let step = 0; step < 30 && !h.finished; step++) {
      const s = h.getState('p1');
      if (s.phase === RoguelitePhase.SHOP) {
        for (const offer of s.myShopOffers) {
          if (!offer.bought && h.getState('p1').myGold >= offer.cost) {
            h.engine.handleAction('p1', {
              type: 'BUY_UNIT',
              payload: { offerIndex: offer.offerIndex },
            });
          }
        }
        h.engine.handleAction('p1', { type: 'READY_SHOP' });
      } else if (s.phase === RoguelitePhase.BATTLE) {
        assert.equal(s.battleReplays.length, 1);
        assert.ok(s.myBattleReplayId);
        h.engine.handleAction('p1', { type: 'SKIP_BATTLE' });
      } else if (s.phase === RoguelitePhase.RELIC_DRAFT) {
        sawRelicDraft = true;
        assert.equal(s.myRelicChoices.length, 3);
        const choice = s.myRelicChoices[0];
        assert.ok(choice);
        h.engine.handleAction('p1', {
          type: 'PICK_RELIC',
          payload: { relicId: choice.id },
        });
      }
    }

    assert.equal(h.finished, true);
    assert.equal(sawRelicDraft, true);
    const finalState = h.getState('p1');
    assert.ok(finalState.myExportCode);
    const decoded = decodeRogueliteSaveCode(finalState.myExportCode);
    assert.equal(decoded.ok, true);
    if (!decoded.ok) return;
    assert.ok(decoded.profile.essence > 0);
    assert.ok(decoded.profile.bestWave >= 1);
    assert.deepEqual(h.winners, ['p1']);
    assert.ok((h.players[0]?.score ?? 0) > 0);
  });

  it('runs a Co-op 2-player squad battle with combined synergies and boss wave', () => {
    const h = createHarness(['Ana', 'Bruno'], { variant: RogueliteVariant.COOP, totalWaves: 5 }, 99);
    h.engine.handleAction('p1', { type: 'READY_WORKSHOP' });
    h.engine.handleAction('p2', { type: 'READY_WORKSHOP' });

    let sawBoss = false;
    for (let step = 0; step < 30 && !h.finished; step++) {
      const host = h.getHostState();
      if (host.phase === RoguelitePhase.SHOP) {
        for (const id of ['p1', 'p2']) {
          const ps = h.getState(id);
          for (const offer of ps.myShopOffers) {
            if (!offer.bought && h.getState(id).myGold >= offer.cost) {
              h.engine.handleAction(id, {
                type: 'BUY_UNIT',
                payload: { offerIndex: offer.offerIndex },
              });
            }
          }
          h.engine.handleAction(id, { type: 'READY_SHOP' });
        }
      } else if (host.phase === RoguelitePhase.BATTLE) {
        assert.equal(host.battleReplays.length, 1);
        const replay = host.battleReplays[0];
        assert.ok(replay);
        if (replay.initialUnits.some((u) => u.isBoss)) {
          sawBoss = true;
        }
        assert.ok(replay.allyPlayerIds.includes('p1'));
        assert.ok(replay.allyPlayerIds.includes('p2'));
        h.engine.handleAction('p1', { type: 'SKIP_BATTLE' });
        h.engine.handleAction('p2', { type: 'SKIP_BATTLE' });
      } else if (host.phase === RoguelitePhase.RELIC_DRAFT) {
        for (const id of ['p1', 'p2']) {
          const choice = h.getState(id).myRelicChoices[0];
          if (choice) {
            h.engine.handleAction(id, {
              type: 'PICK_RELIC',
              payload: { relicId: choice.id },
            });
          }
        }
      }
    }

    assert.equal(h.finished, true);
    assert.equal(sawBoss, true);
  });

  it('runs Versus 1v1 respecting allowMetaUpgradesInVersus flag and heart elimination', () => {
    // Disabled meta upgrades
    const hOff = createHarness(
      ['P1', 'P2'],
      { variant: RogueliteVariant.VERSUS, totalWaves: 5, startingHearts: 2, allowMetaUpgradesInVersus: false },
      5,
    );
    const boosted = createDefaultRogueliteMetaProfile();
    boosted.upgrades.extraHeart = 2;
    boosted.upgrades.startGold = 5;
    hOff.engine.handleAction('p1', {
      type: 'IMPORT_SAVE_CODE',
      payload: { code: encodeRogueliteSaveCode(boosted) },
    });
    hOff.engine.handleAction('p1', { type: 'READY_WORKSHOP' });
    hOff.engine.handleAction('p2', { type: 'READY_WORKSHOP' });

    const sOff = hOff.getState('p1');
    assert.equal(sOff.metaUpgradesActive, false);
    assert.equal(sOff.playersSummary.find((p) => p.playerId === 'p1')?.maxHearts, 2);
    assert.equal(sOff.myGold, 6); // base 5 + wave 1 (no +5 meta)

    // Enabled meta upgrades + elimination
    const hOn = createHarness(
      ['Strong', 'Empty'],
      { variant: RogueliteVariant.VERSUS, totalWaves: 5, startingHearts: 1, allowMetaUpgradesInVersus: true },
      13,
    );
    hOn.engine.handleAction('p1', {
      type: 'IMPORT_SAVE_CODE',
      payload: { code: encodeRogueliteSaveCode(boosted) },
    });
    hOn.engine.handleAction('p1', { type: 'READY_WORKSHOP' });
    hOn.engine.handleAction('p2', { type: 'READY_WORKSHOP' });

    const sOn = hOn.getState('p1');
    assert.equal(sOn.metaUpgradesActive, true);
    assert.equal(sOn.playersSummary.find((p) => p.playerId === 'p1')?.maxHearts, 3);
    assert.equal(sOn.myGold, 11); // base 5 + wave 1 + 5 meta

    // Strong buys a unit, Empty buys nothing -> Strong wins duel and eliminates Empty
    hOn.engine.handleAction('p1', { type: 'BUY_UNIT', payload: { offerIndex: 0 } });
    hOn.engine.handleAction('p1', { type: 'READY_SHOP' });
    hOn.engine.handleAction('p2', { type: 'READY_SHOP' });

    const battleHost = hOn.getHostState();
    assert.equal(battleHost.phase, RoguelitePhase.BATTLE);
    assert.equal(battleHost.battleReplays.length, 1);

    hOn.engine.handleAction('p1', { type: 'SKIP_BATTLE' });
    hOn.engine.handleAction('p2', { type: 'SKIP_BATTLE' });
    assert.equal(hOn.finished, true);
    assert.deepEqual(hOn.winners, ['p1']);
  });
});

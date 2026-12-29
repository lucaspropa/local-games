import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GameModeId, StopPhase, type StopModeState } from '@local-games/shared';
import { RoomManager } from '../roomManager.js';
import { FakeClock } from '../testUtils/fakeClock.js';
import { StopModeEngine } from './stop.js';

function createStopHarness(randomValue = 0) {
  const clock = new FakeClock();
  const engine = new StopModeEngine(clock.runtimeDeps(randomValue));
  const room = new RoomManager({
    engines: [engine],
    defaultMode: GameModeId.STOP,
  });

  room.joinPlayer('p1', 'Alice', 's1');
  room.joinPlayer('p2', 'Bruno', 's2');
  room.joinPlayer('p3', 'Carla', 's3');

  const getHostState = (): StopModeState => {
    const ms = room.getRoomStateForHost().modeState;
    assert.equal(ms?.mode, GameModeId.STOP);
    return ms as StopModeState;
  };

  const getPlayerState = (playerId: string): StopModeState => {
    const ms = room.getRoomStateForPlayer(playerId).modeState;
    assert.equal(ms?.mode, GameModeId.STOP);
    return ms as StopModeState;
  };

  return { room, engine, clock, getHostState, getPlayerState };
}

describe('StopModeEngine', () => {
  it('excludes K, W, Y by default and never repeats letters within a match', () => {
    const h = createStopHarness(0);
    h.room.updateConfig({
      categories: ['Nome', 'Animal'],
      totalRounds: 5,
      excludeRareLetters: true,
      minStopDelaySec: 0,
    });
    assert.equal(h.room.startGame().ok, true);

    const seen = new Set<string>();
    for (let round = 1; round <= 5; round++) {
      const letter = h.getHostState().letter;
      assert.equal(['K', 'W', 'Y'].includes(letter), false);
      assert.equal(seen.has(letter), false);
      seen.add(letter);

      h.room.handleModeAction('p1', { type: 'CALL_STOP' });
      h.room.handleHostModeAction({ type: 'HOST_ADVANCE_AUDIT' });
      h.room.handleHostModeAction({ type: 'HOST_ADVANCE_AUDIT' });
      if (round < 5) {
        h.room.handleHostModeAction({ type: 'HOST_NEXT_ROUND' });
      }
    }
  });

  it('keeps drafts private during WRITING and enforces early STOP rules', () => {
    const h = createStopHarness(0);
    h.room.updateConfig({
      categories: ['Nome', 'Animal'],
      minStopDelaySec: 10,
    });
    h.room.startGame();

    h.room.handleModeAction('p1', {
      type: 'SYNC_DRAFT',
      payload: { answers: { Nome: 'Ana', Animal: '' } },
    });

    // Other player and host cannot see p1's draft
    assert.deepEqual(h.getPlayerState('p2').myDraft, {});
    assert.deepEqual(h.getHostState().myDraft, {});
    assert.equal(h.getPlayerState('p1').myDraft.Nome, 'Ana');

    // Cannot call STOP early with incomplete answers before minStopDelaySec
    assert.equal(h.room.handleModeAction('p1', { type: 'CALL_STOP' }).ok, false);

    // Can call STOP immediately when all categories are filled
    assert.equal(
      h.room.handleModeAction('p1', {
        type: 'CALL_STOP',
        payload: { answers: { Nome: 'Ana', Animal: 'Arara' } },
      }).ok,
      true,
    );
    assert.equal(h.getHostState().phase, StopPhase.AUDITING);
  });

  it('applies >50% peer contestation and scores 10 unique / 5 duplicate / 0 invalid', () => {
    const h = createStopHarness(0);
    h.room.updateConfig({
      categories: ['Nome', 'Animal'],
      totalRounds: 1,
      minStopDelaySec: 0,
    });
    h.room.startGame();

    h.room.handleModeAction('p1', {
      type: 'SYNC_DRAFT',
      payload: { answers: { Nome: 'Álvaro', Animal: 'Anta' } },
    });
    h.room.handleModeAction('p2', {
      type: 'SYNC_DRAFT',
      payload: { answers: { Nome: ' alvaro ', Animal: 'Abelha' } },
    });
    h.room.handleModeAction('p3', {
      type: 'SYNC_DRAFT',
      payload: { answers: { Nome: 'Alice', Animal: '' } },
    });
    h.room.handleModeAction('p1', { type: 'CALL_STOP' });

    // Category 0: Nome — contest p3 by only 1/2 others (50%, NOT >50%) -> stays valid
    h.room.handleModeAction('p1', {
      type: 'TOGGLE_CONTEST',
      payload: { targetPlayerId: 'p3' },
    });
    assert.equal(
      h.getHostState().auditEntries.find((e) => e.playerId === 'p3')?.invalidated,
      false,
    );
    // All confirm category 0
    h.room.handleModeAction('p1', { type: 'CONFIRM_AUDIT' });
    h.room.handleModeAction('p2', { type: 'CONFIRM_AUDIT' });
    h.room.handleModeAction('p3', { type: 'CONFIRM_AUDIT' });

    // Category 1: Animal — contest p2 by 2/2 others (>50%) -> invalidated!
    assert.equal(h.getHostState().auditCategoryIndex, 1);
    h.room.handleModeAction('p1', {
      type: 'TOGGLE_CONTEST',
      payload: { targetPlayerId: 'p2' },
    });
    h.room.handleModeAction('p3', {
      type: 'TOGGLE_CONTEST',
      payload: { targetPlayerId: 'p2' },
    });
    assert.equal(
      h.getHostState().auditEntries.find((e) => e.playerId === 'p2')?.invalidated,
      true,
    );

    h.room.handleHostModeAction({ type: 'HOST_ADVANCE_AUDIT' });
    assert.equal(h.getHostState().phase, StopPhase.ROUND_SUMMARY);

    // p1: duplicate Nome (5) + unique Animal (10) = 15
    // p2: duplicate Nome (5) + contested Animal (0) = 5
    // p3: unique Nome (10) + empty Animal (0) = 10
    const players = h.room.getRoomStateForHost().players;
    assert.equal(players.find((p) => p.id === 'p1')?.score, 15);
    assert.equal(players.find((p) => p.id === 'p2')?.score, 5);
    assert.equal(players.find((p) => p.id === 'p3')?.score, 10);

    h.room.handleHostModeAction({ type: 'HOST_NEXT_ROUND' });
    assert.equal(h.room.getRoomStateForHost().isGameOver, true);
    assert.deepEqual(h.room.getRoomStateForHost().winnerIds, ['p1']);
  });

  it('advances auditing cleanly if the last unconfirmed player is kicked', () => {
    const h = createStopHarness(0);
    h.room.updateConfig({ categories: ['Nome', 'Animal'], minStopDelaySec: 0 });
    h.room.startGame();
    h.room.handleModeAction('p1', { type: 'CALL_STOP' });

    h.room.handleModeAction('p1', { type: 'CONFIRM_AUDIT' });
    h.room.handleModeAction('p2', { type: 'CONFIRM_AUDIT' });
    h.room.kickPlayer('p3');

    assert.equal(h.getHostState().auditCategoryIndex, 1);
  });
});

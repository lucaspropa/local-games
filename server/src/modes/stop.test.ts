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

  it('preserves all synced drafts on both manual STOP and automatic round timer end', () => {
    const h1 = createStopHarness(0);
    h1.room.updateConfig({
      categories: ['Nome', 'Animal'],
      minStopDelaySec: 10,
      roundDurationSec: 30,
    });
    h1.room.startGame();

    h1.room.handleModeAction('p1', {
      type: 'SYNC_DRAFT',
      payload: { answers: { Nome: 'Ana', Animal: '' } },
    });
    h1.room.handleModeAction('p2', {
      type: 'SYNC_DRAFT',
      payload: { answers: { Nome: 'André', Animal: 'Anta' } },
    });

    // Drafts remain private during WRITING
    assert.deepEqual(h1.getPlayerState('p3').myDraft, {});
    assert.deepEqual(h1.getHostState().myDraft, {});
    assert.equal(h1.getPlayerState('p1').myDraft.Nome, 'Ana');

    // Manual STOP blocked before minStopDelaySec if incomplete
    assert.equal(h1.room.handleModeAction('p1', { type: 'CALL_STOP' }).ok, false);

    // p2 fills everything -> calls STOP -> p1's synced draft is preserved!
    assert.equal(
      h1.room.handleModeAction('p2', {
        type: 'CALL_STOP',
        payload: { answers: { Nome: 'André', Animal: 'Anta' } },
      }).ok,
      true,
    );
    assert.equal(h1.getHostState().phase, StopPhase.AUDITING);
    assert.deepEqual(
      h1.getHostState().auditEntries.map((e) => e.answer),
      ['Ana', 'André'],
    );

    // Automatic timer expiry preserves drafts of all players
    const h2 = createStopHarness(0);
    h2.room.updateConfig({ categories: ['Nome', 'Animal'], roundDurationSec: 20 });
    h2.room.startGame();
    h2.room.handleModeAction('p1', {
      type: 'SYNC_DRAFT',
      payload: { answers: { Nome: 'Alice', Animal: 'Arara' } },
    });
    h2.room.handleModeAction('p3', {
      type: 'SYNC_DRAFT',
      payload: { answers: { Nome: 'Arthur', Animal: 'Abelha' } },
    });
    h2.clock.advance(20_000);
    assert.equal(h2.getHostState().phase, StopPhase.AUDITING);
    assert.deepEqual(
      h2.getHostState().auditEntries.map((e) => e.answer),
      ['Alice', 'Arthur'],
    );
  });

  it('audits anonymously, groups strictly by trim(), invalidates whole group at >50%, and scores normalized 10/5/0', () => {
    const h = createStopHarness(0);
    h.room.updateConfig({
      categories: ['Nome', 'Animal'],
      totalRounds: 1,
      minStopDelaySec: 0,
      auditCategoryDurationSec: 30,
    });
    h.room.startGame();

    h.room.handleModeAction('p1', {
      type: 'SYNC_DRAFT',
      payload: { answers: { Nome: '  Alvaro  ', Animal: 'Anta' } },
    });
    h.room.handleModeAction('p2', {
      type: 'SYNC_DRAFT',
      payload: { answers: { Nome: 'Alvaro', Animal: 'Abelha' } },
    });
    h.room.handleModeAction('p3', {
      type: 'SYNC_DRAFT',
      payload: { answers: { Nome: 'álvaro', Animal: '' } },
    });
    h.room.handleModeAction('p1', { type: 'CALL_STOP' });

    const nomeEntries = h.getHostState().auditEntries;
    // Strictly anonymous: no playerId or playerName leaked
    for (const entry of nomeEntries) {
      assert.equal('playerId' in entry, false);
      assert.equal('playerName' in entry, false);
    }

    // Grouped ONLY by .trim(): 'Alvaro' (count 2) separate from 'álvaro' (count 1)
    assert.equal(nomeEntries.length, 2);
    const alvaroGroup = nomeEntries.find((e) => e.answerKey === 'Alvaro');
    const accentedGroup = nomeEntries.find((e) => e.answerKey === 'álvaro');
    assert.equal(alvaroGroup?.count, 2);
    assert.equal(accentedGroup?.count, 1);

    // Contest 'Alvaro' by 1/3 (<=50%) -> still valid
    h.room.handleModeAction('p3', {
      type: 'TOGGLE_CONTEST',
      payload: { answerKey: 'Alvaro' },
    });
    assert.equal(
      h.getHostState().auditEntries.find((e) => e.answerKey === 'Alvaro')?.invalidated,
      false,
    );
    assert.equal(
      h.getPlayerState('p3').auditEntries.find((e) => e.answerKey === 'Alvaro')?.contestedByMe,
      true,
    );

    // All confirm category 0
    h.room.handleModeAction('p1', { type: 'CONFIRM_AUDIT' });
    h.room.handleModeAction('p2', { type: 'CONFIRM_AUDIT' });
    h.room.handleModeAction('p3', { type: 'CONFIRM_AUDIT' });

    // Category 1: Animal — contest 'Abelha' by 2/3 (>50%) -> invalidated!
    assert.equal(h.getHostState().auditCategoryIndex, 1);
    h.room.handleModeAction('p1', {
      type: 'TOGGLE_CONTEST',
      payload: { answerKey: 'Abelha' },
    });
    h.room.handleModeAction('p3', {
      type: 'TOGGLE_CONTEST',
      payload: { answerKey: 'Abelha' },
    });
    assert.equal(
      h.getHostState().auditEntries.find((e) => e.answerKey === 'Abelha')?.invalidated,
      true,
    );

    h.room.handleHostModeAction({ type: 'HOST_ADVANCE_AUDIT' });
    assert.equal(h.getHostState().phase, StopPhase.ROUND_SUMMARY);

    // Scoring still normalizes valid answers: Alvaro/Alvaro/álvaro all match => 5 pts each
    // p1: Nome (5) + Animal Anta unique (10) = 15
    // p2: Nome (5) + Animal Abelha invalidated (0) = 5
    // p3: Nome (5) + Animal empty (0) = 5
    const players = h.room.getRoomStateForHost().players;
    assert.equal(players.find((p) => p.id === 'p1')?.score, 15);
    assert.equal(players.find((p) => p.id === 'p2')?.score, 5);
    assert.equal(players.find((p) => p.id === 'p3')?.score, 5);

    h.room.handleHostModeAction({ type: 'HOST_NEXT_ROUND' });
    assert.equal(h.room.getRoomStateForHost().isGameOver, true);
    assert.deepEqual(h.room.getRoomStateForHost().winnerIds, ['p1']);
  });

  it('auto-advances audit categories when auditCategoryDurationSec expires and handles kick', () => {
    const h = createStopHarness(0);
    h.room.updateConfig({
      categories: ['Nome', 'Animal'],
      minStopDelaySec: 0,
      auditCategoryDurationSec: 15,
    });
    h.room.startGame();
    h.room.handleModeAction('p1', { type: 'CALL_STOP' });

    assert.equal(h.getHostState().phase, StopPhase.AUDITING);
    assert.equal(h.getHostState().auditCategoryIndex, 0);

    // Timer expires on category 0 -> auto advances to category 1
    h.clock.advance(15_000);
    assert.equal(h.getHostState().phase, StopPhase.AUDITING);
    assert.equal(h.getHostState().auditCategoryIndex, 1);

    // Kick last unconfirmed player after others confirm -> advances to ROUND_SUMMARY
    h.room.handleModeAction('p1', { type: 'CONFIRM_AUDIT' });
    h.room.handleModeAction('p2', { type: 'CONFIRM_AUDIT' });
    h.room.kickPlayer('p3');
    assert.equal(h.getHostState().phase, StopPhase.ROUND_SUMMARY);
  });
});

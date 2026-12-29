import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  GameModeId,
  NeverHaveIEverPhase,
  type NeverHaveIEverModeState,
} from '@local-games/shared';
import { NEVER_HAVE_I_EVER_SUGGESTIONS } from '../data/neverHaveIEverSuggestions.js';
import { RoomManager } from '../roomManager.js';
import { FakeClock } from '../testUtils/fakeClock.js';
import { NeverHaveIEverModeEngine } from './neverHaveIEver.js';

function createHarness() {
  const clock = new FakeClock();
  const room = new RoomManager({
    engines: [new NeverHaveIEverModeEngine(clock.runtimeDeps(0.25))],
    defaultMode: GameModeId.NEVER_HAVE_I_EVER,
  });
  room.joinPlayer('p1', 'Alice', 's1');
  room.joinPlayer('p2', 'Bruno', 's2');
  room.joinPlayer('p3', 'Carla', 's3');

  const getHost = (): NeverHaveIEverModeState => {
    const ms = room.getRoomStateForHost().modeState;
    assert.equal(ms?.mode, GameModeId.NEVER_HAVE_I_EVER);
    return ms as NeverHaveIEverModeState;
  };
  const getPlayer = (id: string): NeverHaveIEverModeState => {
    const ms = room.getRoomStateForPlayer(id).modeState;
    assert.equal(ms?.mode, GameModeId.NEVER_HAVE_I_EVER);
    return ms as NeverHaveIEverModeState;
  };

  return { room, clock, getHost, getPlayer };
}

describe('NeverHaveIEverModeEngine', () => {
  it('has at least 40 offline Portuguese suggestions', () => {
    assert.ok(NEVER_HAVE_I_EVER_SUGGESTIONS.length >= 40);
  });

  it('keeps statements strictly anonymous, supports showResponders toggle and scores +1', () => {
    const h = createHarness();
    h.room.updateConfig({ totalCycles: 1, revealDurationSec: 2, showResponders: false });
    h.room.startGame();

    assert.equal(h.room.handleModeAction('p1', { type: 'REQUEST_SUGGESTION' }).ok, true);
    assert.ok(h.getPlayer('p1').suggestion);
    assert.equal(h.getPlayer('p2').suggestion, null);

    h.room.handleModeAction('p1', {
      type: 'SUBMIT_STATEMENT',
      payload: { text: 'Eu nunca dormi no cinema' },
    });
    h.room.handleModeAction('p2', {
      type: 'SUBMIT_STATEMENT',
      payload: { text: 'perdi as chaves' },
    });
    h.room.handleModeAction('p3', {
      type: 'SUBMIT_STATEMENT',
      payload: { text: 'comi pizza fria no café' },
    });

    const ansState = h.getHost();
    assert.equal(ansState.phase, NeverHaveIEverPhase.ANSWERING);
    assert.equal(ansState.totalStatementsInCycle, 3);
    assert.equal('authorId' in ansState, false);

    // Answer statement 1 (2 players say "Eu já")
    h.room.handleModeAction('p1', { type: 'SUBMIT_ANSWER', payload: { haveDone: true } });
    h.room.handleModeAction('p2', { type: 'SUBMIT_ANSWER', payload: { haveDone: false } });
    assert.equal(h.getHost().haveDoneCount, 0); // Hidden before REVEAL
    h.room.handleModeAction('p3', { type: 'SUBMIT_ANSWER', payload: { haveDone: true } });

    const reveal = h.getHost();
    assert.equal(reveal.phase, NeverHaveIEverPhase.REVEAL);
    assert.equal(reveal.haveDoneCount, 2);
    // showResponders is false -> names and IDs strictly hidden
    assert.deepEqual(reveal.haveDonePlayerIds, []);
    assert.deepEqual(reveal.haveDonePlayerNames, []);
    assert.equal(h.room.getRoomStateForHost().players.find((p) => p.id === 'p1')?.score, 1);
    assert.equal(h.room.getRoomStateForHost().players.find((p) => p.id === 'p2')?.score, 0);
    assert.equal(h.room.getRoomStateForHost().players.find((p) => p.id === 'p3')?.score, 1);

    // Kick p3 during next statement -> completes with remaining 2
    h.clock.advance(2000);
    h.room.handleModeAction('p1', { type: 'SUBMIT_ANSWER', payload: { haveDone: false } });
    h.room.handleModeAction('p2', { type: 'SUBMIT_ANSWER', payload: { haveDone: true } });
    h.room.kickPlayer('p3');
    assert.equal(h.getHost().phase, NeverHaveIEverPhase.REVEAL);
  });
});

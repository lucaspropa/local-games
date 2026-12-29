import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  GameModeId,
  WavelengthPhase,
  type WavelengthModeState,
} from '@local-games/shared';
import { WAVELENGTH_PAIRS } from '../data/wavelengthPairs.js';
import { RoomManager } from '../roomManager.js';
import { FakeClock } from '../testUtils/fakeClock.js';
import { WavelengthModeEngine } from './wavelength.js';

function createHarness(randomValue = 0) {
  const clock = new FakeClock();
  const room = new RoomManager({
    engines: [new WavelengthModeEngine(clock.runtimeDeps(randomValue))],
    defaultMode: GameModeId.WAVELENGTH,
  });
  room.joinPlayer('p1', 'Alice', 's1');
  room.joinPlayer('p2', 'Bruno', 's2');
  room.joinPlayer('p3', 'Carla', 's3');

  const getHost = (): WavelengthModeState => {
    const ms = room.getRoomStateForHost().modeState;
    assert.equal(ms?.mode, GameModeId.WAVELENGTH);
    return ms as WavelengthModeState;
  };
  const getPlayer = (id: string): WavelengthModeState => {
    const ms = room.getRoomStateForPlayer(id).modeState;
    assert.equal(ms?.mode, GameModeId.WAVELENGTH);
    return ms as WavelengthModeState;
  };

  return { room, clock, getHost, getPlayer };
}

describe('WavelengthModeEngine', () => {
  it('has at least 50 offline Portuguese spectrum pairs', () => {
    assert.ok(WAVELENGTH_PAIRS.length >= 50);
  });

  it('hides target from non-masters and Host, and scores +4/+3/+1 and Master +2 accurately', () => {
    // random=0.5 -> masterIndex=1 (p2), target=floor(0.5*101)=50
    const h = createHarness(0.5);
    h.room.updateConfig({ targetScore: 5, revealDurationSec: 3 });
    assert.equal(h.room.startGame().ok, true);

    assert.equal(h.getHost().masterId, 'p2');
    assert.equal(h.getHost().target, null);
    assert.equal(h.getPlayer('p1').target, null);
    assert.equal(h.getPlayer('p2').target, 50);

    h.room.handleModeAction('p2', { type: 'SUBMIT_CLUE', payload: { clue: 'Morno' } });
    assert.equal(h.getHost().phase, WavelengthPhase.PLAYERS_GUESSING);
    assert.equal(h.getHost().target, null);

    // p1 guesses 53 (diff 3 -> +4, close <=12), p3 guesses 60 (diff 10 -> +3, close <=12)
    h.room.handleModeAction('p1', { type: 'SUBMIT_GUESS', payload: { value: 53 } });
    h.room.handleModeAction('p3', { type: 'SUBMIT_GUESS', payload: { value: 60 } });

    assert.equal(h.getHost().phase, WavelengthPhase.REVEAL);
    assert.equal(h.getHost().target, 50);
    assert.equal(h.getHost().masterBonusAwarded, true);

    const players = h.room.getRoomStateForHost().players;
    assert.equal(players.find((p) => p.id === 'p1')?.score, 4);
    assert.equal(players.find((p) => p.id === 'p3')?.score, 3);
    assert.equal(players.find((p) => p.id === 'p2')?.score, 2);

    // Next round (Master advances circularly p2 -> p3)
    h.clock.advance(3000);
    assert.equal(h.getHost().phase, WavelengthPhase.MASTER_CLUE);
    assert.equal(h.getHost().masterId, 'p3');

    // p1 guesses 68 (diff 18 -> +1), p2 guesses 90 (diff 40 -> 0) -> p1 reaches 5 => GAME_OVER
    h.room.handleModeAction('p3', { type: 'SUBMIT_CLUE', payload: { clue: '' } });
    h.room.handleModeAction('p1', { type: 'SUBMIT_GUESS', payload: { value: 68 } });
    h.room.handleModeAction('p2', { type: 'SUBMIT_GUESS', payload: { value: 90 } });
    h.clock.advance(3000);

    assert.equal(h.room.getRoomStateForHost().isGameOver, true);
    assert.deepEqual(h.room.getRoomStateForHost().winnerIds, ['p1']);
  });

  it('advances circular Master cleanly when current Master is kicked', () => {
    const h = createHarness(0.4); // p2
    h.room.startGame();
    assert.equal(h.getHost().masterId, 'p2');
    h.room.kickPlayer('p2');
    assert.equal(h.getHost().masterId, 'p3');
    assert.equal(h.getHost().phase, WavelengthPhase.MASTER_CLUE);
  });
});

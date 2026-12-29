import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  GameModeId,
  MostLikelyPhase,
  type MostLikelyModeState,
} from '@local-games/shared';
import { MOST_LIKELY_PROMPTS } from '../data/mostLikelyPrompts.js';
import { RoomManager } from '../roomManager.js';
import { FakeClock } from '../testUtils/fakeClock.js';
import { MostLikelyModeEngine } from './mostLikely.js';

function createHarness(randomValue = 0) {
  const clock = new FakeClock();
  const room = new RoomManager({
    engines: [new MostLikelyModeEngine(clock.runtimeDeps(randomValue))],
    defaultMode: GameModeId.MOST_LIKELY,
  });
  room.joinPlayer('p1', 'Alice', 's1');
  room.joinPlayer('p2', 'Bruno', 's2');
  room.joinPlayer('p3', 'Carla', 's3');

  const getHost = (): MostLikelyModeState => {
    const ms = room.getRoomStateForHost().modeState;
    assert.equal(ms?.mode, GameModeId.MOST_LIKELY);
    return ms as MostLikelyModeState;
  };
  const getPlayer = (id: string): MostLikelyModeState => {
    const ms = room.getRoomStateForPlayer(id).modeState;
    assert.equal(ms?.mode, GameModeId.MOST_LIKELY);
    return ms as MostLikelyModeState;
  };

  return { room, clock, getHost, getPlayer };
}

describe('MostLikelyModeEngine', () => {
  it('has at least 60 offline Portuguese prompts', () => {
    assert.ok(MOST_LIKELY_PROMPTS.length >= 60);
  });

  it('keeps votes secret during VOTING and awards +1 to consensus voters including ties', () => {
    const h = createHarness(0);
    h.room.updateConfig({ promptSource: 'BANK', totalRounds: 2, revealDurationSec: 3 });
    assert.equal(h.room.startGame().ok, true);
    assert.equal(h.getHost().phase, MostLikelyPhase.VOTING);
    assert.ok(h.getHost().promptText.length > 0);

    h.room.handleModeAction('p1', { type: 'CAST_VOTE', payload: { targetPlayerId: 'p2' } });
    h.room.handleModeAction('p2', { type: 'CAST_VOTE', payload: { targetPlayerId: 'p2' } });
    assert.deepEqual(h.getHost().voteTally, []);
    assert.equal(h.getPlayer('p3').myVote, null);

    h.room.handleModeAction('p3', { type: 'CAST_VOTE', payload: { targetPlayerId: 'p1' } });
    assert.equal(h.getHost().phase, MostLikelyPhase.REVEAL);
    assert.deepEqual(h.getHost().mostVotedIds, ['p2']);
    assert.deepEqual(h.getHost().winnersOfRound.sort(), ['p1', 'p2']);

    // Advance to round 2 -> 3-way tie (p1->p1, p2->p2, p3->p3), everyone scores +1
    h.clock.advance(3000);
    h.room.handleModeAction('p1', { type: 'CAST_VOTE', payload: { targetPlayerId: 'p1' } });
    h.room.handleModeAction('p2', { type: 'CAST_VOTE', payload: { targetPlayerId: 'p2' } });
    h.room.handleModeAction('p3', { type: 'CAST_VOTE', payload: { targetPlayerId: 'p3' } });
    assert.equal(h.getHost().mostVotedIds.length, 3);
    assert.equal(h.room.getRoomStateForHost().players.find((p) => p.id === 'p1')?.score, 2);
    assert.equal(h.room.getRoomStateForHost().players.find((p) => p.id === 'p3')?.score, 1);

    h.clock.advance(3000);
    assert.equal(h.room.getRoomStateForHost().isGameOver, true);
  });

  it('supports player-written prompts with suggestion and handles kick during voting', () => {
    const h = createHarness(0);
    h.room.updateConfig({ promptSource: 'PLAYERS', totalRounds: 2 });
    h.room.startGame();
    assert.equal(h.getHost().phase, MostLikelyPhase.WRITING_PROMPT);
    assert.equal(h.getHost().authorId, 'p1');

    assert.equal(h.room.handleModeAction('p1', { type: 'GET_SUGGESTION' }).ok, true);
    assert.ok(h.getPlayer('p1').suggestion);
    assert.equal(h.getPlayer('p2').suggestion, null);

    h.room.handleModeAction('p1', {
      type: 'SUBMIT_PROMPT',
      payload: { text: 'esquecer a senha do Wi-Fi' },
    });
    assert.equal(h.getHost().phase, MostLikelyPhase.VOTING);

    h.room.handleModeAction('p1', { type: 'CAST_VOTE', payload: { targetPlayerId: 'p2' } });
    h.room.handleModeAction('p2', { type: 'CAST_VOTE', payload: { targetPlayerId: 'p2' } });
    h.room.kickPlayer('p3');
    assert.equal(h.getHost().phase, MostLikelyPhase.REVEAL);
  });
});

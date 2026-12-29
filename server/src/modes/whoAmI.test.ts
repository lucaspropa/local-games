import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GameModeId, WhoAmIPhase, type WhoAmIModeState } from '@local-games/shared';
import { RoomManager } from '../roomManager.js';
import { FakeClock } from '../testUtils/fakeClock.js';
import { WhoAmIModeEngine } from './whoAmI.js';

function createHarness() {
  const clock = new FakeClock();
  const engine = new WhoAmIModeEngine(clock.runtimeDeps(0));
  const room = new RoomManager({
    engines: [engine],
    defaultMode: GameModeId.WHO_AM_I,
  });

  room.joinPlayer('p1', 'Alice', 's1');
  room.joinPlayer('p2', 'Bruno', 's2');
  room.joinPlayer('p3', 'Carla', 's3');
  room.joinPlayer('p4', 'Diego', 's4');

  const getHost = (): WhoAmIModeState => {
    const ms = room.getRoomStateForHost().modeState;
    assert.equal(ms?.mode, GameModeId.WHO_AM_I);
    return ms as WhoAmIModeState;
  };

  const getPlayer = (id: string): WhoAmIModeState => {
    const ms = room.getRoomStateForPlayer(id).modeState;
    assert.equal(ms?.mode, GameModeId.WHO_AM_I);
    return ms as WhoAmIModeState;
  };

  return { room, clock, getHost, getPlayer };
}

describe('WhoAmIModeEngine', () => {
  it('requires at least 2 players and skips APPROVING straight to PLAYING with 2 players', () => {
    const clock = new FakeClock();
    const room = new RoomManager({
      engines: [new WhoAmIModeEngine(clock.runtimeDeps(0))],
      defaultMode: GameModeId.WHO_AM_I,
    });
    room.joinPlayer('p1', 'Alice', 's1');
    assert.equal(room.startGame().ok, false);

    room.joinPlayer('p2', 'Bruno', 's2');
    assert.equal(room.startGame().ok, true);

    const getHost = () => room.getRoomStateForHost().modeState as WhoAmIModeState;
    const getPlayer = (id: string) => room.getRoomStateForPlayer(id).modeState as WhoAmIModeState;

    assert.equal(getHost().phase, WhoAmIPhase.ASSIGNING);
    assert.equal(getPlayer('p1').myTargetId, 'p2');
    assert.equal(getPlayer('p2').myTargetId, 'p1');

    assert.equal(
      room.handleModeAction('p1', {
        type: 'SUBMIT_IDENTITY',
        payload: { identity: 'Homem-Aranha' },
      }).ok,
      true,
    );
    assert.equal(getHost().phase, WhoAmIPhase.ASSIGNING);

    assert.equal(
      room.handleModeAction('p2', {
        type: 'SUBMIT_IDENTITY',
        payload: { identity: 'Astronauta' },
      }).ok,
      true,
    );
    // Skipped APPROVING straight to PLAYING!
    assert.equal(getHost().phase, WhoAmIPhase.PLAYING);

    // Strict secrecy preserved in 2-player mode
    assert.equal(getPlayer('p1').cards.find((c) => c.playerId === 'p1')?.identity, null);
    assert.equal(getPlayer('p1').cards.find((c) => c.playerId === 'p2')?.identity, 'Homem-Aranha');
    assert.equal(getPlayer('p2').cards.find((c) => c.playerId === 'p2')?.identity, null);
    assert.equal(getPlayer('p2').cards.find((c) => c.playerId === 'p1')?.identity, 'Astronauta');
    assert.equal(getHost().cards.every((c) => c.identity === null), true);
  });

  it('keeps APPROVING with 3+ players, handles rejection/revision and strict secrecy', () => {
    const h = createHarness();
    assert.equal(h.room.startGame().ok, true);
    assert.equal(h.getHost().phase, WhoAmIPhase.ASSIGNING);

    const targets: Record<string, string> = {};
    for (const id of ['p1', 'p2', 'p3', 'p4']) {
      const targetId = h.getPlayer(id).myTargetId;
      assert.ok(targetId);
      assert.notEqual(targetId, id);
      targets[id] = targetId;
      assert.equal(
        h.room.handleModeAction(id, {
          type: 'SUBMIT_IDENTITY',
          payload: { identity: `Personagem-${targetId}` },
        }).ok,
        true,
      );
    }

    assert.equal(h.getHost().phase, WhoAmIPhase.APPROVING);

    for (const id of ['p1', 'p2', 'p3', 'p4']) {
      const proposals = h.getPlayer(id).proposalsToVote;
      assert.equal(proposals.length, 2);
      assert.equal(proposals.some((p) => p.targetId === id), false);
      assert.equal(proposals.some((p) => p.targetId === targets[id]), false);
    }

    const authorOfP1 = Object.entries(targets).find(([, t]) => t === 'p1')?.[0] as string;
    const validatorsOfP1 = ['p1', 'p2', 'p3', 'p4'].filter(
      (id) => id !== 'p1' && id !== authorOfP1,
    );
    assert.equal(
      h.room.handleModeAction(validatorsOfP1[0] as string, {
        type: 'VOTE_PROPOSAL',
        payload: { targetId: 'p1', approve: false },
      }).ok,
      true,
    );
    assert.equal(h.getPlayer(authorOfP1).needsMyRevision, true);

    assert.equal(
      h.room.handleModeAction(authorOfP1, {
        type: 'SUBMIT_IDENTITY',
        payload: { identity: 'Batman' },
      }).ok,
      true,
    );

    for (const id of ['p1', 'p2', 'p3', 'p4']) {
      for (const prop of h.getPlayer(id).proposalsToVote) {
        if (prop.status === 'PENDING' && prop.myVote === null) {
          h.room.handleModeAction(id, {
            type: 'VOTE_PROPOSAL',
            payload: { targetId: prop.targetId, approve: true },
          });
        }
      }
    }

    assert.equal(h.getHost().phase, WhoAmIPhase.PLAYING);
    assert.equal(h.getPlayer('p1').cards.find((c) => c.playerId === 'p1')?.identity, null);
    assert.equal(h.getPlayer('p2').cards.find((c) => c.playerId === 'p1')?.identity, 'Batman');
    assert.equal(h.getHost().cards.every((c) => c.identity === null), true);

    h.room.handleModeAction('p1', { type: 'MARK_DISCOVERED' });
    assert.equal(h.room.getRoomStateForHost().players.find((p) => p.id === 'p1')?.score, 4);
    assert.equal(h.getPlayer('p1').cards.find((c) => c.playerId === 'p1')?.identity, 'Batman');

    h.room.handleHostModeAction({ type: 'HOST_END_GAME' });
    assert.equal(h.room.getRoomStateForHost().isGameOver, true);
    assert.equal(h.getHost().cards.find((c) => c.playerId === 'p1')?.identity, 'Batman');
  });

  it('returns to lobby if kicked below 2 players during ASSIGNING', () => {
    const clock = new FakeClock();
    const room = new RoomManager({
      engines: [new WhoAmIModeEngine(clock.runtimeDeps(0))],
      defaultMode: GameModeId.WHO_AM_I,
    });
    room.joinPlayer('p1', 'Alice', 's1');
    room.joinPlayer('p2', 'Bruno', 's2');
    room.startGame();
    room.kickPlayer('p2');
    assert.equal(room.getRoomStateForHost().isPlaying, false);
  });
});

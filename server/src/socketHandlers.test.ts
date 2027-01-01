import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  GameModeId,
  StopPhase,
  type RoomState,
  type ServerToClientEvents,
  type StopModeState,
} from '@local-games/shared';
import type { Server } from 'socket.io';
import { StopModeEngine } from './modes/stop.js';
import { RoomManager } from './roomManager.js';
import { createSocketBridge } from './socketHandlers.js';
import { FakeClock } from './testUtils/fakeClock.js';

type EventHandler = (...args: unknown[]) => void;

interface MockSocket {
  id: string;
  handlers: Map<string, EventHandler>;
  emitted: Array<{ event: string; payload: unknown }>;
  disconnected: boolean;
  on: (event: string, handler: EventHandler) => void;
  emit: (event: string, payload: unknown) => void;
  join: (room: string) => void;
  disconnect: (close?: boolean) => void;
  trigger: (event: string, ...args: unknown[]) => void;
  latestRoomState: () => RoomState | undefined;
}

function createMockSocket(id: string): MockSocket {
  const handlers = new Map<string, EventHandler>();
  const emitted: Array<{ event: string; payload: unknown }> = [];

  return {
    id,
    handlers,
    emitted,
    disconnected: false,
    on(event: string, handler: EventHandler) {
      handlers.set(event, handler);
    },
    emit(event: string, payload: unknown) {
      emitted.push({ event, payload });
    },
    join(_room: string) {
      // no-op for unit tests
    },
    disconnect(_close?: boolean) {
      this.disconnected = true;
    },
    trigger(event: string, ...args: unknown[]) {
      const handler = handlers.get(event);
      assert.ok(handler, `Expected handler for event "${event}"`);
      handler(...args);
    },
    latestRoomState(): RoomState | undefined {
      for (let i = emitted.length - 1; i >= 0; i--) {
        const entry = emitted[i];
        if (entry?.event === 'room:state') {
          return entry.payload as RoomState;
        }
      }
      return undefined;
    },
  };
}

function createSocketHarness(hostPin = '1701') {
  const sockets = new Map<string, MockSocket>();
  let connectionHandler: ((socket: MockSocket) => void) | null = null;

  const mockIo = {
    sockets: { sockets },
    on(event: string, handler: (socket: MockSocket) => void) {
      if (event === 'connection') {
        connectionHandler = handler;
      }
    },
  };

  const clock = new FakeClock();
  const stopEngine = new StopModeEngine(clock.runtimeDeps(0));
  const bridge = createSocketBridge(
    mockIo as unknown as Server<Record<string, never>, ServerToClientEvents>,
    hostPin,
  );
  const room = new RoomManager({
    engines: [stopEngine],
    defaultMode: GameModeId.STOP,
    onStateChange: () => bridge.broadcastState(),
    onPlayerKicked: (playerId, reason) => bridge.notifyPlayerKicked(playerId, reason),
  });
  bridge.attachRoomManager(room);

  function connect(socketId: string): MockSocket {
    const socket = createMockSocket(socketId);
    sockets.set(socketId, socket);
    assert.ok(connectionHandler);
    connectionHandler(socket);
    return socket;
  }

  return { clock, room, bridge, sockets, connect };
}

describe('socketHandlers', () => {
  it('executes mode:action even when ack is undefined or null', () => {
    const h = createSocketHarness();
    const host = h.connect('host-s');
    const p1 = h.connect('p1-s');
    const p2 = h.connect('p2-s');

    host.trigger('host:join', { pin: '1701' });
    p1.trigger('player:join', { playerId: 'p1', name: 'Alice' });
    p2.trigger('player:join', { playerId: 'p2', name: 'Bruno' });

    // Host actions without ack callbacks must still execute
    host.trigger('host:select_mode', { mode: GameModeId.STOP });
    host.trigger('host:update_config', {
      categories: ['Nome', 'Animal'],
      roundDurationSec: 30,
      minStopDelaySec: 0,
      totalRounds: 1,
    });
    host.trigger('host:start_game');

    assert.equal(host.latestRoomState()?.isPlaying, true);
    assert.equal(
      (host.latestRoomState()?.modeState as StopModeState | null)?.phase,
      StopPhase.WRITING,
    );

    // mode:action with undefined ack (no callback passed)
    p1.trigger('mode:action', {
      playerId: 'p1',
      type: 'SYNC_DRAFT',
      payload: { answers: { Nome: 'Ana', Animal: '' } },
    });

    // mode:action with null ack (simulates Socket.IO serialization of trailing undefined)
    p2.trigger(
      'mode:action',
      {
        playerId: 'p2',
        type: 'SYNC_DRAFT',
        payload: { answers: { Nome: 'Arthur', Animal: 'Anta' } },
      },
      null,
    );

    // Verify drafts were actually persisted on the server
    const p1Draft = (h.room.getRoomStateForPlayer('p1').modeState as StopModeState).myDraft;
    const p2Draft = (h.room.getRoomStateForPlayer('p2').modeState as StopModeState).myDraft;
    assert.deepEqual(p1Draft, { Nome: 'Ana', Animal: '' });
    assert.deepEqual(p2Draft, { Nome: 'Arthur', Animal: 'Anta' });

    // mode:action with function ack still executes and invokes ack
    let ackResult: unknown = null;
    p1.trigger(
      'mode:action',
      {
        playerId: 'p1',
        type: 'SYNC_DRAFT',
        payload: { answers: { Nome: 'Ana', Animal: 'Arara' } },
      },
      (res: unknown) => {
        ackResult = res;
      },
    );
    assert.deepEqual(ackResult, { ok: true });
    assert.deepEqual(
      (h.room.getRoomStateForPlayer('p1').modeState as StopModeState).myDraft,
      { Nome: 'Ana', Animal: 'Arara' },
    );
  });

  it('registers and scores both caller and non-caller answers end-to-end through sockets', () => {
    const h = createSocketHarness();
    const host = h.connect('host-s');
    const p1 = h.connect('p1-s');
    const p2 = h.connect('p2-s');

    host.trigger('host:join', { pin: '1701' });
    p1.trigger('player:join', { playerId: 'p1', name: 'Alice' });
    p2.trigger('player:join', { playerId: 'p2', name: 'Bruno' });

    host.trigger('host:update_config', {
      categories: ['Nome', 'Animal'],
      roundDurationSec: 30,
      minStopDelaySec: 0,
      totalRounds: 1,
    });
    host.trigger('host:start_game');

    // p2 sends partial draft without ack
    p2.trigger('mode:action', {
      playerId: 'p2',
      type: 'SYNC_DRAFT',
      payload: { answers: { Nome: 'Arthur', Animal: '' } },
    });

    // p1 calls STOP with full answers
    let stopAck: unknown = null;
    p1.trigger(
      'mode:action',
      {
        playerId: 'p1',
        type: 'CALL_STOP',
        payload: { answers: { Nome: 'Ana', Animal: 'Anta' } },
      },
      (res: unknown) => {
        stopAck = res;
      },
    );
    assert.deepEqual(stopAck, { ok: true });

    // Both enter COLLECTING
    const hostCollecting = host.latestRoomState()?.modeState as StopModeState;
    assert.equal(hostCollecting.phase, StopPhase.COLLECTING);
    assert.equal(hostCollecting.stoppedByPlayerId, 'p1');

    // p2 finalizes partial answers (updated Nome, still empty Animal)
    p2.trigger('mode:action', {
      playerId: 'p2',
      type: 'FINALIZE_DRAFT',
      payload: { answers: { Nome: 'André', Animal: '' } },
    });

    // Immediately transitions to AUDITING with both players' answers
    const hostAuditing = host.latestRoomState()?.modeState as StopModeState;
    assert.equal(hostAuditing.phase, StopPhase.AUDITING);
    assert.deepEqual(
      hostAuditing.auditEntries.map((e) => e.answer),
      ['Ana', 'André'],
    );

    // Advance through both categories without ack callback
    host.trigger('host:mode_action', { type: 'HOST_ADVANCE_AUDIT' });
    const animalAudit = host.latestRoomState()?.modeState as StopModeState;
    assert.deepEqual(
      animalAudit.auditEntries.map((e) => e.answer),
      ['Anta'],
    );
    host.trigger('host:mode_action', { type: 'HOST_ADVANCE_AUDIT' });

    // ROUND_SUMMARY scores partial answers for p2 (10 pts) and full answers for p1 (20 pts)
    const summaryState = host.latestRoomState();
    assert.ok(summaryState);
    assert.equal((summaryState.modeState as StopModeState).phase, StopPhase.ROUND_SUMMARY);
    assert.equal(summaryState.players.find((p) => p.id === 'p1')?.score, 20);
    assert.equal(summaryState.players.find((p) => p.id === 'p2')?.score, 10);
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  GameModeId,
  TETRIZ_COLS,
  TETRIZ_EMPTY_BOARD,
  TETRIZ_ROWS,
  TetrizPhase,
  TetrizTargetMode,
  calculateTetrizClearPoints,
  type TetrizModeState,
} from '@local-games/shared';
import { RoomManager } from '../roomManager.js';
import { FakeClock } from '../testUtils/fakeClock.js';
import { TetrizModeEngine } from './tetriz.js';

function makeBoardWithHeight(heightRows: number, fillChar = 'I'): string {
  const safeHeight = Math.max(0, Math.min(TETRIZ_ROWS, heightRows));
  const emptyRows = TETRIZ_ROWS - safeHeight;
  return (
    '.'.repeat(emptyRows * TETRIZ_COLS) +
    fillChar.repeat(safeHeight * TETRIZ_COLS)
  );
}

function createTetrizHarness(options?: {
  playerNames?: string[];
  randomValue?: number;
  onStateChange?: () => void;
}) {
  const clock = new FakeClock();
  let stateEmitCount = 0;
  const engine = new TetrizModeEngine(clock.runtimeDeps(options?.randomValue ?? 0));
  const room = new RoomManager({
    engines: [engine],
    defaultMode: GameModeId.TETRIZ,
    onStateChange: () => {
      stateEmitCount += 1;
      options?.onStateChange?.();
    },
  });

  const names = options?.playerNames ?? ['Alice', 'Bruno', 'Carla'];
  names.forEach((name, idx) => {
    room.joinPlayer(`p${idx + 1}`, name, `s${idx + 1}`);
  });

  const getHostState = (): TetrizModeState => {
    const ms = room.getRoomStateForHost().modeState;
    assert.equal(ms?.mode, GameModeId.TETRIZ);
    return ms as TetrizModeState;
  };

  const getPlayerState = (playerId: string): TetrizModeState => {
    const ms = room.getRoomStateForPlayer(playerId).modeState;
    assert.equal(ms?.mode, GameModeId.TETRIZ);
    return ms as TetrizModeState;
  };

  const getStateEmitCount = () => stateEmitCount;
  const resetStateEmitCount = () => {
    stateEmitCount = 0;
  };

  return {
    room,
    engine,
    clock,
    getHostState,
    getPlayerState,
    getStateEmitCount,
    resetStateEmitCount,
  };
}

describe('TetrizModeEngine', () => {
  it('validates config options strictly without mutating on invalid input', () => {
    const h = createTetrizHarness({ playerNames: ['Alice'] });

    assert.equal(h.room.updateConfig({ startLevel: 0 }).ok, false);
    assert.equal(h.room.updateConfig({ startLevel: 11 }).ok, false);
    assert.equal(h.room.updateConfig({ startLevel: 2.5 }).ok, false);
    assert.equal(h.room.updateConfig({ garbageOnDouble: 'yes' }).ok, false);
    assert.equal(h.room.updateConfig({ comboBonus: 1 }).ok, false);
    assert.equal(h.room.updateConfig({ cancelGarbage: null }).ok, false);
    assert.equal(h.room.updateConfig({ soloGoalLines: 1 }).ok, false);
    assert.equal(h.room.updateConfig({ soloGoalLines: 19 }).ok, false);
    assert.equal(h.room.updateConfig({ soloGoalLines: 201 }).ok, false);

    assert.equal(
      h.room.updateConfig({
        startLevel: 5,
        garbageOnDouble: true,
        comboBonus: false,
        cancelGarbage: false,
        soloGoalLines: 40,
      }).ok,
      true,
    );

    const cfg = h.engine.getConfig();
    assert.equal(cfg.startLevel, 5);
    assert.equal(cfg.garbageOnDouble, true);
    assert.equal(cfg.comboBonus, false);
    assert.equal(cfg.cancelGarbage, false);
    assert.equal(cfg.soloGoalLines, 40);

    // 0 (infinite) is valid for soloGoalLines
    assert.equal(h.room.updateConfig({ soloGoalLines: 0 }).ok, true);
    assert.equal(h.engine.getConfig().soloGoalLines, 0);
  });

  it('supports solo countdown -> playing, line clear scoring, solo goal win, and top-out finish', () => {
    const h = createTetrizHarness({ playerNames: ['Solo'] });
    assert.equal(h.room.updateConfig({ startLevel: 2, soloGoalLines: 4 }).ok, false);
    assert.equal(h.room.updateConfig({ startLevel: 2, soloGoalLines: 20 }).ok, true);
    assert.equal(h.room.startGame().ok, true);

    const countdownState = h.getHostState();
    assert.equal(countdownState.isSolo, true);
    assert.equal(countdownState.phase, TetrizPhase.COUNTDOWN);
    assert.equal(countdownState.phaseEndsAt, h.clock.now() + 3000);
    assert.ok(countdownState.seed > 0);

    // Actions rejected cleanly during COUNTDOWN
    assert.equal(
      h.room.handleModeAction('p1', {
        type: 'PIECE_LOCKED',
        payload: { board: TETRIZ_EMPTY_BOARD, linesCleared: 1 },
      }).ok,
      false,
    );
    assert.equal(
      h.room.handleModeAction('p1', {
        type: 'BOARD_SYNC',
        payload: { board: TETRIZ_EMPTY_BOARD },
      }).ok,
      false,
    );
    assert.equal(h.room.handleModeAction('p1', { type: 'TOP_OUT' }).ok, false);

    // Advance past 3s countdown
    h.clock.advance(3000);
    assert.equal(h.getHostState().phase, TetrizPhase.PLAYING);
    assert.equal(h.getHostState().phaseEndsAt, null);

    // Clear 5 quads (20 lines) to reach soloGoalLines
    let expectedScore = 0;
    for (let i = 0; i < 5; i++) {
      const res = h.room.handleModeAction('p1', {
        type: 'PIECE_LOCKED',
        payload: { board: makeBoardWithHeight(1), linesCleared: 4 },
      });
      assert.equal(res.ok, true);
      const totalLines = (i + 1) * 4;
      const level = Math.min(20, 2 + Math.floor(totalLines / 10));
      expectedScore += calculateTetrizClearPoints(4, level, i);
    }

    const finishedRoom = h.room.getRoomStateForHost();
    assert.equal(finishedRoom.isPlaying, false);
    assert.equal(finishedRoom.isGameOver, true);
    assert.deepEqual(finishedRoom.winnerIds, ['p1']);
    assert.equal(finishedRoom.players[0]?.score, expectedScore);
    assert.equal(h.getHostState().boards[0]?.lines, 20);

    // Test solo top-out finish
    h.room.updateConfig({ soloGoalLines: 0 });
    assert.equal(h.room.restartGame().ok, true);
    h.clock.advance(3000);
    assert.equal(h.room.handleModeAction('p1', { type: 'TOP_OUT' }).ok, true);
    const afterTopOut = h.room.getRoomStateForHost();
    assert.equal(afterTopOut.isPlaying, false);
    assert.equal(afterTopOut.isGameOver, true);
    assert.deepEqual(afterTopOut.winnerIds, ['p1']);
    assert.equal(h.getHostState().boards[0]?.alive, false);
  });

  it('sends garbage accurately for 1-4 line clears and respects garbageOnDouble', () => {
    const h = createTetrizHarness({ playerNames: ['Alice', 'Bruno'] });
    h.room.updateConfig({
      garbageOnDouble: false,
      comboBonus: false,
      cancelGarbage: true,
    });
    h.room.startGame();
    h.clock.advance(3000);

    // 1-line clear -> 0 garbage
    assert.equal(
      h.room.handleModeAction('p1', {
        type: 'PIECE_LOCKED',
        payload: { board: TETRIZ_EMPTY_BOARD, linesCleared: 1 },
      }).ok,
      true,
    );
    assert.equal(h.getPlayerState('p2').myPendingGarbage.length, 0);

    // 2-line clear with garbageOnDouble: false -> 0 garbage
    h.room.handleModeAction('p1', {
      type: 'PIECE_LOCKED',
      payload: { board: TETRIZ_EMPTY_BOARD, linesCleared: 2 },
    });
    assert.equal(h.getPlayerState('p2').myPendingGarbage.length, 0);

    // 3-line clear -> 2 garbage
    h.room.handleModeAction('p1', {
      type: 'PIECE_LOCKED',
      payload: { board: TETRIZ_EMPTY_BOARD, linesCleared: 3 },
    });
    assert.equal(h.getPlayerState('p2').myPendingGarbage[0]?.lines, 2);
    assert.equal(h.getPlayerState('p2').boards[1]?.pendingGarbageCount, 2);

    // Break B2B with 1-line clear, then 4-line clear -> 4 garbage
    h.room.handleModeAction('p1', {
      type: 'PIECE_LOCKED',
      payload: { board: TETRIZ_EMPTY_BOARD, linesCleared: 1 },
    });
    h.room.handleModeAction('p1', {
      type: 'PIECE_LOCKED',
      payload: { board: TETRIZ_EMPTY_BOARD, linesCleared: 4 },
    });
    assert.equal(h.getPlayerState('p2').boards[1]?.pendingGarbageCount, 6);

    // Host never receives player-private pending garbage or piece index
    assert.deepEqual(h.getHostState().myPendingGarbage, []);
    assert.equal(h.getHostState().myPieceIndex, 0);
    assert.equal(h.getPlayerState('p1').myPieceIndex, 5);

    // Enable garbageOnDouble in a new match
    h.room.returnToLobby();
    h.room.updateConfig({ garbageOnDouble: true, comboBonus: false });
    h.room.startGame();
    h.clock.advance(3000);
    h.room.handleModeAction('p1', {
      type: 'PIECE_LOCKED',
      payload: { board: TETRIZ_EMPTY_BOARD, linesCleared: 2 },
    });
    assert.equal(h.getPlayerState('p2').myPendingGarbage[0]?.lines, 1);
  });

  it('accumulates combo garbage (+1, +1, +2, +3), resets on 0-line lock, and grants back-to-back bonus', () => {
    const h = createTetrizHarness({ playerNames: ['Alice', 'Bruno'] });
    h.room.updateConfig({
      garbageOnDouble: false,
      comboBonus: true,
      cancelGarbage: true,
    });
    h.room.startGame();
    h.clock.advance(3000);

    // 1st clear: combo -> 0 (0 garbage)
    // 2nd clear: combo -> 1 (+1 garbage)
    // 3rd clear: combo -> 2 (+1 garbage)
    // 4th clear: combo -> 3 (+2 garbage)
    // 5th clear: combo -> 4 (+3 garbage)
    const expectedAdded = [0, 1, 1, 2, 3];
    let totalSent = 0;

    for (let i = 0; i < expectedAdded.length; i++) {
      h.room.handleModeAction('p1', {
        type: 'PIECE_LOCKED',
        payload: { board: TETRIZ_EMPTY_BOARD, linesCleared: 1 },
      });
      totalSent += expectedAdded[i] ?? 0;
      assert.equal(h.getPlayerState('p2').boards[1]?.pendingGarbageCount, totalSent);
      assert.equal(h.getPlayerState('p1').boards[0]?.combo, i);
    }

    // 0-line lock resets combo to -1
    h.room.handleModeAction('p1', {
      type: 'PIECE_LOCKED',
      payload: { board: TETRIZ_EMPTY_BOARD, linesCleared: 0 },
    });
    assert.equal(h.getPlayerState('p1').boards[0]?.combo, -1);

    // Back-to-back: 3-line (2 garbage), 0-line (keeps B2B!), 4-line (4 + 1 = 5 garbage)
    h.room.handleModeAction('p1', {
      type: 'PIECE_LOCKED',
      payload: { board: TETRIZ_EMPTY_BOARD, linesCleared: 3 },
    });
    totalSent += 2;
    assert.equal(h.getPlayerState('p2').boards[1]?.pendingGarbageCount, totalSent);

    h.room.handleModeAction('p1', {
      type: 'PIECE_LOCKED',
      payload: { board: TETRIZ_EMPTY_BOARD, linesCleared: 0 },
    });

    h.room.handleModeAction('p1', {
      type: 'PIECE_LOCKED',
      payload: { board: TETRIZ_EMPTY_BOARD, linesCleared: 4 },
    });
    totalSent += 5; // 4 base + 1 B2B
    assert.equal(h.getPlayerState('p2').boards[1]?.pendingGarbageCount, totalSent);
  });

  it('cancels oldest pending garbage packets before routing excess, and handles consumedGarbageIds', () => {
    const h = createTetrizHarness({ playerNames: ['Alice', 'Bruno'] });
    h.room.updateConfig({
      garbageOnDouble: false,
      comboBonus: false,
      cancelGarbage: true,
    });
    h.room.startGame();
    h.clock.advance(3000);

    // p1 sends two packets to p2: 2 lines then 4 lines (total 6)
    h.room.handleModeAction('p1', {
      type: 'PIECE_LOCKED',
      payload: { board: TETRIZ_EMPTY_BOARD, linesCleared: 3 },
    });
    h.room.handleModeAction('p1', {
      type: 'PIECE_LOCKED',
      payload: { board: TETRIZ_EMPTY_BOARD, linesCleared: 1 },
    });
    h.room.handleModeAction('p1', {
      type: 'PIECE_LOCKED',
      payload: { board: TETRIZ_EMPTY_BOARD, linesCleared: 4 },
    });

    const p2GarbageBefore = h.getPlayerState('p2').myPendingGarbage;
    assert.equal(p2GarbageBefore.length, 2);
    assert.equal(p2GarbageBefore[0]?.lines, 2);
    assert.equal(p2GarbageBefore[1]?.lines, 4);

    // p2 clears 4 lines (outgoing 4): cancels packet[0] (2) + half of packet[1] (2), leaving 2 on p2 and sending 0
    h.room.handleModeAction('p2', {
      type: 'PIECE_LOCKED',
      payload: { board: TETRIZ_EMPTY_BOARD, linesCleared: 4 },
    });
    assert.equal(h.getPlayerState('p2').myPendingGarbage.length, 1);
    assert.equal(h.getPlayerState('p2').myPendingGarbage[0]?.lines, 2);
    assert.equal(h.getPlayerState('p1').myPendingGarbage.length, 0);

    // p2 clears another 4 lines (B2B => outgoing 5): cancels remaining 2 and routes 3 to p1
    h.room.handleModeAction('p2', {
      type: 'PIECE_LOCKED',
      payload: { board: TETRIZ_EMPTY_BOARD, linesCleared: 4 },
    });
    assert.equal(h.getPlayerState('p2').myPendingGarbage.length, 0);
    assert.equal(h.getPlayerState('p1').myPendingGarbage.length, 1);
    assert.equal(h.getPlayerState('p1').myPendingGarbage[0]?.lines, 3);

    // p1 consumes that packet via consumedGarbageIds
    const pktId = h.getPlayerState('p1').myPendingGarbage[0]?.id;
    assert.ok(typeof pktId === 'number');
    h.room.handleModeAction('p1', {
      type: 'PIECE_LOCKED',
      payload: {
        board: makeBoardWithHeight(3, 'G'),
        linesCleared: 0,
        consumedGarbageIds: [pktId],
      },
    });
    assert.equal(h.getPlayerState('p1').myPendingGarbage.length, 0);
  });

  it('routes attacks via LEADER, DANGER, and REVENGE targeting modes and awards KO + last-survivor victory', () => {
    const h = createTetrizHarness({ playerNames: ['Alice', 'Bruno', 'Carla'] });
    h.room.updateConfig({ comboBonus: false, cancelGarbage: false });
    h.room.startGame();
    h.clock.advance(3000);

    // Give Bruno highest score (LEADER) and Carla highest stackHeight (DANGER)
    h.room.handleModeAction('p2', {
      type: 'PIECE_LOCKED',
      payload: { board: makeBoardWithHeight(2), linesCleared: 4 },
    });
    h.room.handleModeAction('p3', {
      type: 'BOARD_SYNC',
      payload: { board: makeBoardWithHeight(12) },
    });

    // Clear p1's pending garbage reference if Bruno's random hit p1, then test Alice targeting LEADER -> Bruno
    assert.equal(
      h.room.handleModeAction('p1', {
        type: 'SET_TARGET',
        payload: { targetMode: TetrizTargetMode.LEADER },
      }).ok,
      true,
    );
    h.room.handleModeAction('p1', {
      type: 'PIECE_LOCKED',
      payload: { board: TETRIZ_EMPTY_BOARD, linesCleared: 3 },
    });
    const lastAttackLeader = h.getHostState().recentAttacks.at(-1);
    assert.equal(lastAttackLeader?.fromPlayerId, 'p1');
    assert.equal(lastAttackLeader?.toPlayerId, 'p2');

    // Switch Alice to DANGER -> Carla (stackHeight 12)
    h.room.handleModeAction('p1', {
      type: 'SET_TARGET',
      payload: { targetMode: TetrizTargetMode.DANGER },
    });
    h.room.handleModeAction('p1', {
      type: 'PIECE_LOCKED',
      payload: { board: TETRIZ_EMPTY_BOARD, linesCleared: 3 },
    });
    const lastAttackDanger = h.getHostState().recentAttacks.at(-1);
    assert.equal(lastAttackDanger?.toPlayerId, 'p3');

    // Switch Carla to REVENGE -> Alice (last attacker)
    h.room.handleModeAction('p3', {
      type: 'SET_TARGET',
      payload: { targetMode: TetrizTargetMode.REVENGE },
    });
    h.room.handleModeAction('p3', {
      type: 'PIECE_LOCKED',
      payload: { board: makeBoardWithHeight(12), linesCleared: 3 },
    });
    const lastAttackRevenge = h.getHostState().recentAttacks.at(-1);
    assert.equal(lastAttackRevenge?.fromPlayerId, 'p3');
    assert.equal(lastAttackRevenge?.toPlayerId, 'p1');

    // Carla tops out within 10s of Alice's attack -> Alice gets +1 KO & +1000 pts
    const aliceScoreBefore = h.getHostState().boards[0]?.score ?? 0;
    h.clock.advance(5000);
    h.room.handleModeAction('p3', { type: 'TOP_OUT' });
    assert.equal(h.getHostState().boards[0]?.kos, 1);
    assert.equal(h.getHostState().boards[0]?.score, aliceScoreBefore + 1000);
    assert.equal(h.getHostState().boards[2]?.alive, false);
    assert.equal(h.getHostState().boards[2]?.eliminatedOrder, 1);
    assert.equal(h.room.getRoomStateForHost().isPlaying, true);

    // Bruno tops out >10s after last attack -> NO KO credited to Alice, Alice still wins as last survivor
    h.clock.advance(11_000);
    h.room.handleModeAction('p2', { type: 'TOP_OUT' });
    assert.equal(h.getHostState().boards[0]?.kos, 1);
    assert.equal(h.room.getRoomStateForHost().isPlaying, false);
    assert.equal(h.room.getRoomStateForHost().isGameOver, true);
    assert.deepEqual(h.room.getRoomStateForHost().winnerIds, ['p1']);
  });

  it('throttles BOARD_SYNC emits, keeps spectators on late join, and handles kicks cleanly', () => {
    const h = createTetrizHarness({ playerNames: ['Alice', 'Bruno'] });
    h.room.startGame();
    h.clock.advance(3000);
    h.resetStateEmitCount();

    // Multiple rapid BOARD_SYNC messages only trigger 1 throttled emit after 200ms
    h.room.handleModeAction('p1', {
      type: 'BOARD_SYNC',
      payload: { board: makeBoardWithHeight(1) },
    });
    h.room.handleModeAction('p1', {
      type: 'BOARD_SYNC',
      payload: { board: makeBoardWithHeight(2) },
    });
    assert.equal(h.getStateEmitCount(), 0);
    h.clock.advance(200);
    assert.equal(h.getStateEmitCount(), 1);
    assert.equal(h.getHostState().boards[0]?.stackHeight, 2);

    // Invalid board rejected
    assert.equal(
      h.room.handleModeAction('p1', {
        type: 'BOARD_SYNC',
        payload: { board: 'INVALID' },
      }).ok,
      false,
    );

    // Late joiner enters as spectator (alive = false)
    h.room.joinPlayer('p3', 'Late', 's3');
    assert.equal(h.getHostState().boards[2]?.alive, false);
    assert.equal(h.engine.getPlayerStatuses().p3, 'idle');
    assert.equal(h.engine.getPlayerStatuses().p1, 'waiting');

    // Kick Bruno -> drops to 1 alive player (Alice) -> Alice wins
    h.room.kickPlayer('p2');
    const afterKick = h.room.getRoomStateForHost();
    assert.equal(afterKick.isPlaying, false);
    assert.equal(afterKick.isGameOver, true);
    assert.deepEqual(afterKick.winnerIds, ['p1']);

    // Solo player kicked -> returns to lobby
    const solo = createTetrizHarness({ playerNames: ['OnlyOne'] });
    solo.room.startGame();
    solo.clock.advance(3000);
    solo.room.kickPlayer('p1');
    assert.equal(solo.room.getRoomStateForHost().isPlaying, false);
    assert.equal(solo.room.getRoomStateForHost().isGameOver, false);
    assert.equal(solo.room.getRoomStateForHost().players.length, 0);
  });

  it('caps recentAttacks at 5 and ranks alive players ahead of eliminated on HOST_END_MATCH', () => {
    const h = createTetrizHarness({ playerNames: ['Alice', 'Bruno', 'Carla'] });
    h.room.updateConfig({ comboBonus: false });
    h.room.startGame();
    h.clock.advance(3000);

    // 7 attacks -> only last 5 kept
    for (let i = 0; i < 7; i++) {
      h.room.handleModeAction('p1', {
        type: 'PIECE_LOCKED',
        payload: { board: TETRIZ_EMPTY_BOARD, linesCleared: 3 },
      });
    }
    assert.equal(h.getHostState().recentAttacks.length, 5);

    // p1 tops out with higher score than p2 and p3; HOST_END_MATCH should pick alive leader (p2)
    h.room.handleModeAction('p1', { type: 'TOP_OUT' });
    h.room.handleModeAction('p2', {
      type: 'PIECE_LOCKED',
      payload: { board: TETRIZ_EMPTY_BOARD, linesCleared: 1 },
    });

    assert.equal(h.room.handleHostModeAction({ type: 'HOST_END_MATCH' }).ok, true);
    const ended = h.room.getRoomStateForHost();
    assert.equal(ended.isPlaying, false);
    assert.equal(ended.isGameOver, true);
    assert.deepEqual(ended.winnerIds, ['p2']);
  });
});

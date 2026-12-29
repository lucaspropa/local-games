import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  AnswerMode,
  GameModeId,
  MasterPhase,
  type MasterModeState,
} from '@local-games/shared';
import { RoomManager } from '../roomManager.js';
import { FakeClock } from '../testUtils/fakeClock.js';
import { normalizeText } from '../utils/text.js';
import { MasterModeEngine } from './master.js';

function createHarness(randomValue = 0) {
  const clock = new FakeClock();
  const kickedEvents: Array<{ playerId: string; reason: string }> = [];
  const engine = new MasterModeEngine(clock.runtimeDeps(randomValue));
  const room = new RoomManager({
    engines: [engine],
    onPlayerKicked: (playerId, reason) => kickedEvents.push({ playerId, reason }),
  });

  const getMasterState = (): MasterModeState => {
    const state = room.getRoomStateForHost().modeState;
    assert.equal(state?.mode, GameModeId.MASTER);
    return state as MasterModeState;
  };

  const submitMaster = (playerId: string, mode: AnswerMode, answer: string) =>
    room.handleModeAction(playerId, {
      type: 'MASTER_SUBMIT_ANSWER',
      payload: { mode, answer },
    });

  const submitPlayer = (playerId: string, answer: string) =>
    room.handleModeAction(playerId, {
      type: 'PLAYER_SUBMIT_ANSWER',
      payload: { answer },
    });

  const endEarly = (playerId: string) =>
    room.handleModeAction(playerId, {
      type: 'MASTER_END_ROUND_EARLY',
    });

  return { room, engine, clock, kickedEvents, getMasterState, submitMaster, submitPlayer, endEarly };
}

function joinDefaultPlayers(room: RoomManager) {
  room.joinPlayer('p1', 'Alice', 's1');
  room.joinPlayer('p2', 'Bruno', 's2');
  room.joinPlayer('p3', 'Carla', 's3');
}

describe('normalizeText', () => {
  it('trims whitespace, lowercases and strips Portuguese accents', () => {
    assert.equal(normalizeText('  São Paulo  '), 'sao paulo');
    assert.equal(normalizeText('ÁGUA'), 'agua');
    assert.equal(normalizeText('Coração'), 'coracao');
  });
});

describe('MasterModeEngine + RoomManager', () => {
  it('selects initial Master randomly and advances in fixed circular order', () => {
    const seed0 = createHarness(0.0);
    joinDefaultPlayers(seed0.room);
    assert.equal(seed0.room.startGame().ok, true);
    assert.equal(seed0.getMasterState().masterId, 'p1');

    const seedMiddle = createHarness(0.5);
    joinDefaultPlayers(seedMiddle.room);
    seedMiddle.room.updateConfig({ revealDurationSec: 2, scoreDurationSec: 2, targetScore: 10 });
    assert.equal(seedMiddle.room.startGame().ok, true);
    assert.equal(seedMiddle.getMasterState().masterId, 'p2');

    seedMiddle.submitMaster('p2', AnswerMode.MULTIPLE_CHOICE, 'A');
    seedMiddle.submitPlayer('p1', 'A');
    seedMiddle.submitPlayer('p3', 'B');
    seedMiddle.clock.advance(4000);
    assert.equal(seedMiddle.getMasterState().phase, MasterPhase.MASTER_CHOOSING);
    assert.equal(seedMiddle.getMasterState().masterId, 'p3');
    assert.equal(seedMiddle.getMasterState().roundNumber, 2);

    seedMiddle.submitMaster('p3', AnswerMode.MULTIPLE_CHOICE, 'C');
    seedMiddle.submitPlayer('p1', 'C');
    seedMiddle.submitPlayer('p2', 'D');
    seedMiddle.clock.advance(4000);
    assert.equal(seedMiddle.getMasterState().phase, MasterPhase.MASTER_CHOOSING);
    assert.equal(seedMiddle.getMasterState().masterId, 'p1');
    assert.equal(seedMiddle.getMasterState().roundNumber, 3);
  });

  it('enforces exclusive answer mode and hides secrets before REVEAL_ANSWER', () => {
    const h = createHarness(0);
    joinDefaultPlayers(h.room);
    h.room.startGame();

    assert.equal(h.submitMaster('p1', AnswerMode.FREE_TEXT, '   ').ok, false);
    assert.equal(h.submitMaster('p1', AnswerMode.FREE_TEXT, 'São Paulo').ok, true);

    const answering = h.getMasterState();
    assert.equal(answering.phase, MasterPhase.PLAYERS_ANSWERING);
    assert.equal(answering.answerMode, AnswerMode.FREE_TEXT);
    assert.equal(answering.revealedAnswer, null);

    h.submitPlayer('p2', 'sao paulo');
    const hostView = h.room.getRoomStateForHost();
    assert.equal(hostView.players.find((p) => p.id === 'p1')?.status, 'confirmed');
    assert.equal(hostView.players.find((p) => p.id === 'p2')?.status, 'confirmed');
    assert.equal(hostView.players.find((p) => p.id === 'p3')?.status, 'waiting');
    assert.equal(hostView.players.every((p) => p.lastAnswer === null), true);
  });

  it('scores free-text answers ignoring spaces, case and accents', () => {
    const h = createHarness(0);
    joinDefaultPlayers(h.room);
    h.room.updateConfig({ revealDurationSec: 3, scoreDurationSec: 3, targetScore: 5 });
    h.room.startGame();

    h.submitMaster('p1', AnswerMode.FREE_TEXT, '  São Paulo ');
    h.submitPlayer('p2', 'sao paulo');
    h.submitPlayer('p3', 'RIO DE JANEIRO');

    assert.equal(h.getMasterState().phase, MasterPhase.REVEAL_ANSWER);
    assert.equal(h.getMasterState().revealedAnswer, 'São Paulo');

    h.clock.advance(3000);
    assert.equal(h.getMasterState().phase, MasterPhase.SCORE_DISTRIBUTION);
    assert.deepEqual(h.getMasterState().winnersOfRound, ['p2']);
    assert.equal(h.room.getRoomStateForHost().players.find((p) => p.id === 'p2')?.score, 1);
  });

  it('unlocks early round end only after earlyEndDelaySec', () => {
    const h = createHarness(0);
    joinDefaultPlayers(h.room);
    h.room.updateConfig({ earlyEndDelaySec: 5 });
    h.room.startGame();

    h.submitMaster('p1', AnswerMode.MULTIPLE_CHOICE, 'A');
    assert.equal(h.endEarly('p1').ok, false);
    h.clock.advance(4999);
    assert.equal(h.endEarly('p1').ok, false);
    h.clock.advance(1);
    assert.equal(h.getMasterState().earlyEndAvailable, true);
    assert.equal(h.endEarly('p2').ok, false);
    assert.equal(h.endEarly('p1').ok, true);
    assert.equal(h.getMasterState().phase, MasterPhase.REVEAL_ANSWER);
  });

  it('handles kick of last pending player, current Master, and < 2 players', () => {
    const h1 = createHarness(0);
    joinDefaultPlayers(h1.room);
    h1.room.startGame();
    h1.submitMaster('p1', AnswerMode.MULTIPLE_CHOICE, 'A');
    h1.submitPlayer('p2', 'A');
    assert.equal(h1.room.kickPlayer('p3').ok, true);
    assert.equal(h1.kickedEvents[0]?.playerId, 'p3');
    assert.equal(h1.getMasterState().phase, MasterPhase.REVEAL_ANSWER);

    const h2 = createHarness(0.4); // p2
    joinDefaultPlayers(h2.room);
    h2.room.startGame();
    h2.submitMaster('p2', AnswerMode.MULTIPLE_CHOICE, 'A');
    assert.equal(h2.room.kickPlayer('p2').ok, true);
    assert.equal(h2.getMasterState().phase, MasterPhase.MASTER_CHOOSING);
    assert.equal(h2.getMasterState().masterId, 'p3');

    const h3 = createHarness(0);
    h3.room.joinPlayer('p1', 'Alice', 's1');
    h3.room.joinPlayer('p2', 'Bruno', 's2');
    h3.room.startGame();
    h3.room.kickPlayer('p2');
    assert.equal(h3.room.getRoomStateForHost().isPlaying, false);
  });

  it('preserves score and queue order on reconnect and transitions to GAME_OVER cleanly', () => {
    const h = createHarness(0);
    joinDefaultPlayers(h.room);
    h.room.updateConfig({ targetScore: 1, revealDurationSec: 1, scoreDurationSec: 1 });
    h.room.startGame();

    h.submitMaster('p1', AnswerMode.MULTIPLE_CHOICE, 'A');
    h.submitPlayer('p2', 'A');
    h.room.disconnectSocket('s2');
    assert.equal(h.room.reconnectPlayer('p2', 's2-new').ok, true);
    h.submitPlayer('p3', 'B');
    h.clock.advance(2000);

    const overState = h.room.getRoomStateForHost();
    assert.equal(overState.isGameOver, true);
    assert.deepEqual(overState.winnerIds, ['p2']);

    assert.equal(h.room.returnToLobby().ok, true);
    const lobby = h.room.getRoomStateForHost();
    assert.equal(lobby.isPlaying, false);
    assert.equal(lobby.isGameOver, false);
    assert.equal(lobby.modeState, null);
    assert.equal(lobby.players.every((p) => p.score === 0), true);
  });
});

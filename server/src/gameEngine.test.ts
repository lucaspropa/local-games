import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AnswerMode, GamePhase } from '@local-games/shared';
import { GameEngine, normalizeFreeText, type TimerHandle } from './gameEngine.js';

interface ScheduledTask {
  id: number;
  runAt: number;
  fn: () => void;
  cancelled: boolean;
}

class FakeClock {
  private currentMs = 1_000_000;
  private nextId = 1;
  private tasks: ScheduledTask[] = [];

  public now = (): number => this.currentMs;

  public setTimer = (fn: () => void, ms: number): TimerHandle => {
    const task: ScheduledTask = {
      id: this.nextId++,
      runAt: this.currentMs + ms,
      fn,
      cancelled: false,
    };
    this.tasks.push(task);
    return task.id as unknown as TimerHandle;
  };

  public clearTimer = (handle: TimerHandle): void => {
    const targetId = handle as unknown as number;
    const task = this.tasks.find((t) => t.id === targetId);
    if (task) {
      task.cancelled = true;
    }
  };

  public advance(ms: number): void {
    const targetMs = this.currentMs + ms;

    while (true) {
      const next = this.tasks
        .filter((t) => !t.cancelled && t.runAt <= targetMs)
        .sort((a, b) => a.runAt - b.runAt || a.id - b.id)[0];

      if (!next) break;
      next.cancelled = true;
      this.currentMs = next.runAt;
      next.fn();
    }

    this.currentMs = targetMs;
  }
}

function createHarness(randomValue = 0) {
  const clock = new FakeClock();
  const kickedEvents: Array<{ playerId: string; reason: string }> = [];
  const engine = new GameEngine({
    random: () => randomValue,
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    onPlayerKicked: (playerId, reason) => kickedEvents.push({ playerId, reason }),
  });

  return { engine, clock, kickedEvents };
}

function joinDefaultPlayers(engine: GameEngine) {
  engine.joinPlayer('p1', 'Alice', 's1');
  engine.joinPlayer('p2', 'Bruno', 's2');
  engine.joinPlayer('p3', 'Carla', 's3');
}

describe('normalizeFreeText', () => {
  it('trims whitespace, lowercases and strips Portuguese accents', () => {
    assert.equal(normalizeFreeText('  São Paulo  '), 'sao paulo');
    assert.equal(normalizeFreeText('ÁGUA'), 'agua');
    assert.equal(normalizeFreeText('Coração'), 'coracao');
    assert.equal(normalizeFreeText('  Café com Leite  '), 'cafe com leite');
  });
});

describe('GameEngine MASTER mode', () => {
  it('selects initial Master randomly and advances in fixed circular order', () => {
    const seed0 = createHarness(0.0);
    joinDefaultPlayers(seed0.engine);
    assert.equal(seed0.engine.startGame().ok, true);
    assert.equal(seed0.engine.getPublicState().round.masterId, 'p1');

    const seedMiddle = createHarness(0.5);
    joinDefaultPlayers(seedMiddle.engine);
    seedMiddle.engine.updateConfig({ revealDurationSec: 2, scoreDurationSec: 2, targetScore: 10 });
    assert.equal(seedMiddle.engine.startGame().ok, true);
    assert.equal(seedMiddle.engine.getPublicState().round.masterId, 'p2');

    // Round 1 (Master: p2) -> Round 2 (Master: p3)
    seedMiddle.engine.submitMasterAnswer('p2', AnswerMode.MULTIPLE_CHOICE, 'A');
    seedMiddle.engine.submitPlayerAnswer('p1', 'A');
    seedMiddle.engine.submitPlayerAnswer('p3', 'B');
    seedMiddle.clock.advance(4000);
    assert.equal(seedMiddle.engine.getPublicState().phase, GamePhase.MASTER_CHOOSING);
    assert.equal(seedMiddle.engine.getPublicState().round.masterId, 'p3');
    assert.equal(seedMiddle.engine.getPublicState().round.roundNumber, 2);

    // Round 2 (Master: p3) -> Round 3 (Master wraps around to p1)
    seedMiddle.engine.submitMasterAnswer('p3', AnswerMode.MULTIPLE_CHOICE, 'C');
    seedMiddle.engine.submitPlayerAnswer('p1', 'C');
    seedMiddle.engine.submitPlayerAnswer('p2', 'D');
    seedMiddle.clock.advance(4000);
    assert.equal(seedMiddle.engine.getPublicState().phase, GamePhase.MASTER_CHOOSING);
    assert.equal(seedMiddle.engine.getPublicState().round.masterId, 'p1');
    assert.equal(seedMiddle.engine.getPublicState().round.roundNumber, 3);
  });

  it('enforces exclusive answer mode and hides Master answer before REVEAL_ANSWER', () => {
    const { engine } = createHarness(0);
    joinDefaultPlayers(engine);
    engine.startGame();

    assert.equal(engine.submitMasterAnswer('p1', AnswerMode.FREE_TEXT, '   ').ok, false);
    assert.equal(engine.submitMasterAnswer('p1', AnswerMode.FREE_TEXT, 'São Paulo').ok, true);

    const answeringState = engine.getPublicState();
    assert.equal(answeringState.phase, GamePhase.PLAYERS_ANSWERING);
    assert.equal(answeringState.round.answerMode, AnswerMode.FREE_TEXT);
    assert.equal(answeringState.round.revealedAnswer, null);
    assert.equal(answeringState.players.find((p) => p.id === 'p1')?.hasSubmitted, true);
    assert.equal(answeringState.players.find((p) => p.id === 'p2')?.hasSubmitted, false);

    // Non-master cannot see other players' answers before REVEAL_ANSWER
    engine.submitPlayerAnswer('p2', 'sao paulo');
    assert.equal(engine.getPublicState().players.find((p) => p.id === 'p2')?.lastAnswer, null);

    // Multiple-choice mode rejects non-ABCD input
    const mc = createHarness(0);
    joinDefaultPlayers(mc.engine);
    mc.engine.startGame();
    assert.equal(mc.engine.submitMasterAnswer('p1', AnswerMode.MULTIPLE_CHOICE, 'E').ok, false);
    assert.equal(mc.engine.submitMasterAnswer('p1', AnswerMode.MULTIPLE_CHOICE, 'b').ok, true);
    assert.equal(mc.engine.submitPlayerAnswer('p2', 'texto livre').ok, false);
    assert.equal(mc.engine.submitPlayerAnswer('p2', 'B').ok, true);
    assert.equal(mc.engine.getPublicState().round.revealedAnswer, null);
  });

  it('scores free-text answers ignoring spaces, case and accents', () => {
    const { engine, clock } = createHarness(0);
    joinDefaultPlayers(engine);
    engine.updateConfig({ revealDurationSec: 3, scoreDurationSec: 3, targetScore: 5 });
    engine.startGame();

    engine.submitMasterAnswer('p1', AnswerMode.FREE_TEXT, '  São Paulo ');
    engine.submitPlayerAnswer('p2', 'sao paulo');
    engine.submitPlayerAnswer('p3', 'RIO DE JANEIRO');

    assert.equal(engine.getPublicState().phase, GamePhase.REVEAL_ANSWER);
    assert.equal(engine.getPublicState().round.revealedAnswer, 'São Paulo');

    clock.advance(3000);
    const scoreState = engine.getPublicState();
    assert.equal(scoreState.phase, GamePhase.SCORE_DISTRIBUTION);
    assert.deepEqual(scoreState.round.winnersOfRound, ['p2']);
    assert.equal(scoreState.players.find((p) => p.id === 'p2')?.score, 1);
    assert.equal(scoreState.players.find((p) => p.id === 'p2')?.lastRoundPoints, 1);
    assert.equal(scoreState.players.find((p) => p.id === 'p3')?.score, 0);
  });

  it('unlocks early round end only after earlyEndDelaySec', () => {
    const { engine, clock } = createHarness(0);
    joinDefaultPlayers(engine);
    engine.updateConfig({ earlyEndDelaySec: 5 });
    engine.startGame();

    engine.submitMasterAnswer('p1', AnswerMode.MULTIPLE_CHOICE, 'A');
    assert.equal(engine.getPublicState().round.earlyEndAvailable, false);
    assert.equal(engine.endRoundEarly('p1').ok, false);

    clock.advance(4999);
    assert.equal(engine.getPublicState().round.earlyEndAvailable, false);
    assert.equal(engine.endRoundEarly('p1').ok, false);

    clock.advance(1);
    assert.equal(engine.getPublicState().round.earlyEndAvailable, true);
    assert.equal(engine.endRoundEarly('p2').ok, false);
    assert.equal(engine.endRoundEarly('p1').ok, true);
    assert.equal(engine.getPublicState().phase, GamePhase.REVEAL_ANSWER);
  });

  it('automatically closes the round when all active non-master players answer', () => {
    const { engine, clock } = createHarness(0);
    joinDefaultPlayers(engine);
    engine.updateConfig({ revealDurationSec: 2, scoreDurationSec: 2 });
    engine.startGame();

    engine.submitMasterAnswer('p1', AnswerMode.MULTIPLE_CHOICE, 'D');
    engine.submitPlayerAnswer('p2', 'D');
    assert.equal(engine.getPublicState().phase, GamePhase.PLAYERS_ANSWERING);

    engine.submitPlayerAnswer('p3', 'A');
    assert.equal(engine.getPublicState().phase, GamePhase.REVEAL_ANSWER);

    clock.advance(2000);
    assert.equal(engine.getPublicState().phase, GamePhase.SCORE_DISTRIBUTION);

    clock.advance(2000);
    assert.equal(engine.getPublicState().phase, GamePhase.MASTER_CHOOSING);
    assert.equal(engine.getPublicState().round.masterId, 'p2');
  });

  it('closes round immediately when kicking the last pending player', () => {
    const { engine, kickedEvents } = createHarness(0);
    joinDefaultPlayers(engine);
    engine.startGame();

    engine.submitMasterAnswer('p1', AnswerMode.MULTIPLE_CHOICE, 'A');
    engine.submitPlayerAnswer('p2', 'A');
    assert.equal(engine.getPublicState().phase, GamePhase.PLAYERS_ANSWERING);

    assert.equal(engine.kickPlayer('p3').ok, true);
    assert.equal(kickedEvents.length, 1);
    assert.equal(kickedEvents[0]?.playerId, 'p3');
    assert.equal(engine.getPublicState().phase, GamePhase.REVEAL_ANSWER);
  });

  it('advances turn to the next Master when kicking the current Master', () => {
    const { engine } = createHarness(0.4); // Picks p2 (index 1)
    joinDefaultPlayers(engine);
    engine.startGame();
    assert.equal(engine.getPublicState().round.masterId, 'p2');

    engine.submitMasterAnswer('p2', AnswerMode.MULTIPLE_CHOICE, 'A');
    assert.equal(engine.kickPlayer('p2').ok, true);

    const state = engine.getPublicState();
    assert.equal(state.phase, GamePhase.MASTER_CHOOSING);
    assert.equal(state.round.masterId, 'p3');
    assert.deepEqual(
      state.players.map((p) => p.id),
      ['p1', 'p3'],
    );
  });

  it('preserves current Master when kicking a player before masterIndex', () => {
    const { engine } = createHarness(0.9); // Picks p3 (index 2)
    joinDefaultPlayers(engine);
    engine.startGame();
    assert.equal(engine.getPublicState().round.masterId, 'p3');

    assert.equal(engine.kickPlayer('p1').ok, true);
    const state = engine.getPublicState();
    assert.equal(state.round.masterId, 'p3');
    assert.deepEqual(
      state.players.map((p) => p.id),
      ['p2', 'p3'],
    );
  });

  it('returns to LOBBY cleanly if kicks leave fewer than 2 players', () => {
    const { engine } = createHarness(0);
    engine.joinPlayer('p1', 'Alice', 's1');
    engine.joinPlayer('p2', 'Bruno', 's2');
    engine.startGame();

    engine.kickPlayer('p2');
    assert.equal(engine.getPublicState().phase, GamePhase.LOBBY);
    assert.equal(engine.getPublicState().players.length, 1);
  });

  it('preserves score, orderIndex and submission status on reconnect', () => {
    const { engine, clock } = createHarness(0);
    joinDefaultPlayers(engine);
    engine.updateConfig({ revealDurationSec: 1, scoreDurationSec: 1, targetScore: 5 });
    engine.startGame();

    // p2 scores 1 point in round 1
    engine.submitMasterAnswer('p1', AnswerMode.MULTIPLE_CHOICE, 'A');
    engine.submitPlayerAnswer('p2', 'A');
    engine.submitPlayerAnswer('p3', 'B');
    clock.advance(2000);

    // Round 2 (Master: p2), p3 submits then disconnects and reconnects
    engine.submitMasterAnswer('p2', AnswerMode.MULTIPLE_CHOICE, 'C');
    engine.submitPlayerAnswer('p3', 'C');
    engine.disconnectSocket('s2');
    engine.disconnectSocket('s3');

    assert.equal(engine.getPublicState().players.find((p) => p.id === 'p2')?.connected, false);
    assert.equal(engine.reconnectPlayer('p2', 's2-new').ok, true);
    assert.equal(engine.reconnectPlayer('p3', 's3-new').ok, true);

    const state = engine.getPublicState();
    const p2 = state.players.find((p) => p.id === 'p2');
    const p3 = state.players.find((p) => p.id === 'p3');
    assert.equal(p2?.connected, true);
    assert.equal(p2?.score, 1);
    assert.equal(p2?.orderIndex, 1);
    assert.equal(p3?.hasSubmitted, true);
    assert.equal(p3?.orderIndex, 2);
  });

  it('exposes live scoreboard and submission status without leaking answers before REVEAL_ANSWER', () => {
    const { engine } = createHarness(0);
    joinDefaultPlayers(engine);
    engine.startGame();

    const choosingState = engine.getPublicState();
    assert.equal(choosingState.phase, GamePhase.MASTER_CHOOSING);
    assert.equal(choosingState.round.masterId, 'p1');
    assert.equal(choosingState.round.revealedAnswer, null);
    assert.deepEqual(
      choosingState.players.map((p) => ({
        id: p.id,
        orderIndex: p.orderIndex,
        score: p.score,
        hasSubmitted: p.hasSubmitted,
        lastAnswer: p.lastAnswer,
      })),
      [
        { id: 'p1', orderIndex: 0, score: 0, hasSubmitted: false, lastAnswer: null },
        { id: 'p2', orderIndex: 1, score: 0, hasSubmitted: false, lastAnswer: null },
        { id: 'p3', orderIndex: 2, score: 0, hasSubmitted: false, lastAnswer: null },
      ],
    );

    engine.submitMasterAnswer('p1', AnswerMode.FREE_TEXT, 'Segredo do Mestre');
    engine.submitPlayerAnswer('p2', 'Segredo do Mestre');

    const answeringState = engine.getPublicState();
    assert.equal(answeringState.phase, GamePhase.PLAYERS_ANSWERING);
    assert.equal(answeringState.round.revealedAnswer, null);
    assert.equal(answeringState.players.find((p) => p.id === 'p1')?.hasSubmitted, true);
    assert.equal(answeringState.players.find((p) => p.id === 'p2')?.hasSubmitted, true);
    assert.equal(answeringState.players.find((p) => p.id === 'p3')?.hasSubmitted, false);
    assert.equal(
      answeringState.players.every((p) => p.lastAnswer === null),
      true,
    );

    engine.submitPlayerAnswer('p3', 'Outra coisa');
    const revealState = engine.getPublicState();
    assert.equal(revealState.phase, GamePhase.REVEAL_ANSWER);
    assert.equal(revealState.round.revealedAnswer, 'Segredo do Mestre');
    assert.equal(revealState.players.find((p) => p.id === 'p2')?.lastAnswer, 'Segredo do Mestre');
    assert.equal(revealState.players.find((p) => p.id === 'p3')?.lastAnswer, 'Outra coisa');
    assert.equal(revealState.players.find((p) => p.id === 'p1')?.lastAnswer, null);
  });

  it('transitions to GAME_OVER when targetScore is reached and restarts cleanly', () => {
    const { engine, clock } = createHarness(0);
    joinDefaultPlayers(engine);
    engine.updateConfig({ targetScore: 1, revealDurationSec: 1, scoreDurationSec: 1 });
    engine.startGame();

    engine.submitMasterAnswer('p1', AnswerMode.MULTIPLE_CHOICE, 'A');
    engine.submitPlayerAnswer('p2', 'A');
    engine.submitPlayerAnswer('p3', 'B');
    clock.advance(2000);

    const overState = engine.getPublicState();
    assert.equal(overState.phase, GamePhase.GAME_OVER);
    assert.deepEqual(overState.winnerIds, ['p2']);

    assert.equal(engine.restartGame().ok, true);
    const restarted = engine.getPublicState();
    assert.equal(restarted.phase, GamePhase.MASTER_CHOOSING);
    assert.equal(restarted.round.roundNumber, 1);
    assert.equal(restarted.players.length, 3);
    assert.equal(
      restarted.players.every((p) => p.score === 0),
      true,
    );
  });
});

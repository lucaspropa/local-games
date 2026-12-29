import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GameModeId, ImpostorPhase, type ImpostorModeState } from '@local-games/shared';
import { IMPOSTOR_WORDS } from '../data/impostorWords.js';
import { RoomManager } from '../roomManager.js';
import { FakeClock } from '../testUtils/fakeClock.js';
import { normalizeText } from '../utils/text.js';
import { ImpostorModeEngine } from './impostor.js';

function createHarness() {
  const clock = new FakeClock();
  const room = new RoomManager({
    engines: [new ImpostorModeEngine(clock.runtimeDeps(0))],
    defaultMode: GameModeId.IMPOSTOR,
  });
  room.joinPlayer('p1', 'Alice', 's1');
  room.joinPlayer('p2', 'Bruno', 's2');
  room.joinPlayer('p3', 'Carla', 's3');

  const getHost = (): ImpostorModeState => {
    const ms = room.getRoomStateForHost().modeState;
    assert.equal(ms?.mode, GameModeId.IMPOSTOR);
    return ms as ImpostorModeState;
  };
  const getPlayer = (id: string): ImpostorModeState => {
    const ms = room.getRoomStateForPlayer(id).modeState;
    assert.equal(ms?.mode, GameModeId.IMPOSTOR);
    return ms as ImpostorModeState;
  };

  return { room, clock, getHost, getPlayer };
}

describe('ImpostorModeEngine', () => {
  it('has at least 80 offline Portuguese words across 5 categories', () => {
    assert.ok(IMPOSTOR_WORDS.length >= 80);
    const categories = new Set(IMPOSTOR_WORDS.map((w) => w.category));
    assert.equal(categories.size, 5);
  });

  it('never leaks secretWord to Impostor or Host, supports majority voting and final guess steal', () => {
    const h = createHarness();
    h.room.updateConfig({ showCategoryToImpostor: true, totalRounds: 2 });
    assert.equal(h.room.startGame().ok, true);

    const impId = ['p1', 'p2', 'p3'].find((id) => h.getPlayer(id).myRole === 'IMPOSTOR') as string;
    const innocents = ['p1', 'p2', 'p3'].filter((id) => id !== impId);
    assert.ok(impId);

    // Strict secret isolation
    assert.equal(h.getPlayer(impId).secretWord, null);
    assert.ok(h.getPlayer(impId).categoryHint);
    assert.equal(h.getHost().secretWord, null);
    assert.deepEqual(h.getHost().impostorIds, []);
    const secretWord = h.getPlayer(innocents[0] as string).secretWord as string;
    assert.ok(secretWord);

    // Confirm roles -> CLUES_AND_DISCUSSION
    for (const id of ['p1', 'p2', 'p3']) {
      h.room.handleModeAction(id, { type: 'CONFIRM_ROLE' });
    }
    assert.equal(h.getHost().phase, ImpostorPhase.CLUES_AND_DISCUSSION);

    // Majority (2/3) opens voting
    h.room.handleModeAction('p1', { type: 'REQUEST_VOTING' });
    assert.equal(h.getHost().phase, ImpostorPhase.CLUES_AND_DISCUSSION);
    h.room.handleModeAction('p2', { type: 'REQUEST_VOTING' });
    assert.equal(h.getHost().phase, ImpostorPhase.VOTING);

    // Catch impostor
    for (const id of ['p1', 'p2', 'p3']) {
      h.room.handleModeAction(id, {
        type: 'CAST_VOTE',
        payload: { targetPlayerId: impId },
      });
    }
    assert.equal(h.getHost().phase, ImpostorPhase.IMPOSTOR_GUESS);
    assert.equal(h.getHost().caughtImpostorId, impId);

    // Impostor steals round with normalized guess
    assert.equal(
      h.room.handleModeAction(impId, {
        type: 'SUBMIT_IMPOSTOR_GUESS',
        payload: { guess: `  ${normalizeText(secretWord).toUpperCase()}  ` },
      }).ok,
      true,
    );
    assert.equal(h.getHost().phase, ImpostorPhase.ROUND_RESULT);
    assert.equal(h.getHost().outcome, 'IMPOSTOR_GUESSED');
    assert.equal(h.getHost().secretWord, secretWord);
    assert.equal(h.room.getRoomStateForHost().players.find((p) => p.id === impId)?.score, 3);
  });

  it('awards points to impostor on skip/tie and handles kick cleanly', () => {
    const h = createHarness();
    h.room.updateConfig({ totalRounds: 2 });
    h.room.startGame();
    const impId = ['p1', 'p2', 'p3'].find((id) => h.getPlayer(id).myRole === 'IMPOSTOR') as string;
    h.room.handleHostModeAction({ type: 'HOST_OPEN_VOTING' });

    for (const id of ['p1', 'p2', 'p3']) {
      h.room.handleModeAction(id, { type: 'CAST_VOTE', payload: { targetPlayerId: null } });
    }
    assert.equal(h.getHost().outcome, 'IMPOSTOR_ESCAPED');
    assert.equal(h.room.getRoomStateForHost().players.find((p) => p.id === impId)?.score, 2);

    h.room.handleHostModeAction({ type: 'HOST_NEXT_ROUND' });
    h.room.kickPlayer('p3');
    assert.equal(h.room.getRoomStateForHost().isPlaying, false);
  });
});

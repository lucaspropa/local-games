import type { GameModeId } from './index.js';

export const TETRIZ_COLS = 10;
export const TETRIZ_ROWS = 20;
export const TETRIZ_EMPTY_BOARD = '.'.repeat(TETRIZ_COLS * TETRIZ_ROWS);

export const TETRIZ_PIECES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'] as const;
export type TetrizPieceType = (typeof TETRIZ_PIECES)[number];

export const TetrizPhase = {
  COUNTDOWN: 'COUNTDOWN',
  PLAYING: 'PLAYING',
} as const;

export type TetrizPhase = (typeof TetrizPhase)[keyof typeof TetrizPhase];

export const TetrizTargetMode = {
  RANDOM: 'RANDOM',
  LEADER: 'LEADER',
  DANGER: 'DANGER',
  REVENGE: 'REVENGE',
} as const;

export type TetrizTargetMode = (typeof TetrizTargetMode)[keyof typeof TetrizTargetMode];

export interface TetrizConfig {
  startLevel: number;
  garbageOnDouble: boolean;
  comboBonus: boolean;
  cancelGarbage: boolean;
  soloGoalLines: number;
}

export const DEFAULT_TETRIZ_CONFIG: TetrizConfig = {
  startLevel: 1,
  garbageOnDouble: false,
  comboBonus: true,
  cancelGarbage: true,
  soloGoalLines: 0,
};

export interface TetrizGarbagePacket {
  id: number;
  lines: number;
  holeCol: number;
  fromPlayerId: string;
  fromPlayerName: string;
  readyAt: number;
}

export interface TetrizAttackEvent {
  id: number;
  fromPlayerId: string;
  fromPlayerName: string;
  toPlayerId: string;
  toPlayerName: string;
  lines: number;
  combo: number;
  createdAt: number;
}

export interface TetrizPlayerBoard {
  playerId: string;
  playerName: string;
  board: string;
  alive: boolean;
  eliminatedOrder: number | null;
  score: number;
  lines: number;
  level: number;
  combo: number;
  kos: number;
  pendingGarbageCount: number;
  targetMode: TetrizTargetMode;
  stackHeight: number;
}

export interface TetrizModeState {
  mode: typeof GameModeId.TETRIZ;
  phase: TetrizPhase;
  seed: number;
  phaseEndsAt: number | null;
  isSolo: boolean;
  boards: TetrizPlayerBoard[];
  myPendingGarbage: TetrizGarbagePacket[];
  recentAttacks: TetrizAttackEvent[];
  myPieceIndex: number;
}

/**
 * Deterministic Mulberry32 PRNG seeded with a 32-bit unsigned integer.
 */
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getTetrizBag(seed: number, bagIndex: number): TetrizPieceType[] {
  const bagSeed = (Math.imul(seed >>> 0, 0x9e3779b1) ^ Math.imul(bagIndex + 1, 0x85ebca6b)) >>> 0;
  const rng = createSeededRandom(bagSeed);
  const bag: TetrizPieceType[] = [...TETRIZ_PIECES];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const current = bag[i];
    const swap = bag[j];
    if (current !== undefined && swap !== undefined) {
      bag[i] = swap;
      bag[j] = current;
    }
  }
  return bag;
}

export function getTetrizPieceAt(seed: number, pieceIndex: number): TetrizPieceType {
  const safeIndex = Math.max(0, Math.floor(pieceIndex));
  const bagIndex = Math.floor(safeIndex / TETRIZ_PIECES.length);
  const offset = safeIndex % TETRIZ_PIECES.length;
  const bag = getTetrizBag(seed, bagIndex);
  return bag[offset] ?? 'I';
}

export function computeTetrizStackHeight(board: string): number {
  for (let row = 0; row < TETRIZ_ROWS; row++) {
    const start = row * TETRIZ_COLS;
    for (let col = 0; col < TETRIZ_COLS; col++) {
      const cell = board[start + col];
      if (cell && cell !== '.') {
        return TETRIZ_ROWS - row;
      }
    }
  }
  return 0;
}

export function calculateTetrizGarbage(params: {
  linesCleared: number;
  comboCount: number;
  backToBack: boolean;
  config: TetrizConfig;
}): number {
  const { linesCleared, comboCount, backToBack, config } = params;
  if (linesCleared <= 0) {
    return 0;
  }

  let garbage = 0;
  if (linesCleared === 2 && config.garbageOnDouble) {
    garbage = 1;
  } else if (linesCleared === 3) {
    garbage = 2;
  } else if (linesCleared >= 4) {
    garbage = 4;
  }

  if (config.comboBonus && comboCount >= 1) {
    if (comboCount === 1 || comboCount === 2) {
      garbage += 1;
    } else if (comboCount === 3) {
      garbage += 2;
    } else {
      garbage += 3;
    }
  }

  if (backToBack && linesCleared >= 3) {
    garbage += 1;
  }

  return garbage;
}

export function calculateTetrizClearPoints(
  linesCleared: number,
  level: number,
  comboCount: number,
): number {
  if (linesCleared <= 0) {
    return 0;
  }
  const safeLevel = Math.max(1, level);
  let base = 0;
  if (linesCleared === 1) base = 100;
  else if (linesCleared === 2) base = 300;
  else if (linesCleared === 3) base = 500;
  else base = 800;

  const comboPoints = comboCount > 0 ? 50 * comboCount * safeLevel : 0;
  return base * safeLevel + comboPoints;
}

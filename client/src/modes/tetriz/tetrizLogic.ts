import {
  TETRIZ_COLS,
  TETRIZ_EMPTY_BOARD,
  TETRIZ_ROWS,
  TetrizTargetMode,
  getTetrizPieceAt,
  type TetrizPieceType,
} from '@local-games/shared';

export type PieceRotation = 0 | 1 | 2 | 3;

export interface ActivePiece {
  type: TetrizPieceType;
  rotation: PieceRotation;
  row: number;
  col: number;
}

export interface CellCoord {
  readonly row: number;
  readonly col: number;
}

export interface GarbageSlice {
  lines: number;
  holeCol: number;
}

export const TETRIZ_LOCK_DELAY_MS = 450;
export const TETRIZ_BOARD_SYNC_INTERVAL_MS = 250;

const PIECE_SHAPES: Record<TetrizPieceType, readonly (readonly CellCoord[])[]> = {
  I: [
    [
      { row: 1, col: 0 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
      { row: 1, col: 3 },
    ],
    [
      { row: 0, col: 2 },
      { row: 1, col: 2 },
      { row: 2, col: 2 },
      { row: 3, col: 2 },
    ],
    [
      { row: 2, col: 0 },
      { row: 2, col: 1 },
      { row: 2, col: 2 },
      { row: 2, col: 3 },
    ],
    [
      { row: 0, col: 1 },
      { row: 1, col: 1 },
      { row: 2, col: 1 },
      { row: 3, col: 1 },
    ],
  ],
  O: [
    [
      { row: 0, col: 1 },
      { row: 0, col: 2 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
    ],
    [
      { row: 0, col: 1 },
      { row: 0, col: 2 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
    ],
    [
      { row: 0, col: 1 },
      { row: 0, col: 2 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
    ],
    [
      { row: 0, col: 1 },
      { row: 0, col: 2 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
    ],
  ],
  T: [
    [
      { row: 0, col: 1 },
      { row: 1, col: 0 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
    ],
    [
      { row: 0, col: 1 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
      { row: 2, col: 1 },
    ],
    [
      { row: 1, col: 0 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
      { row: 2, col: 1 },
    ],
    [
      { row: 0, col: 1 },
      { row: 1, col: 0 },
      { row: 1, col: 1 },
      { row: 2, col: 1 },
    ],
  ],
  S: [
    [
      { row: 0, col: 1 },
      { row: 0, col: 2 },
      { row: 1, col: 0 },
      { row: 1, col: 1 },
    ],
    [
      { row: 0, col: 1 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
      { row: 2, col: 2 },
    ],
    [
      { row: 1, col: 1 },
      { row: 1, col: 2 },
      { row: 2, col: 0 },
      { row: 2, col: 1 },
    ],
    [
      { row: 0, col: 0 },
      { row: 1, col: 0 },
      { row: 1, col: 1 },
      { row: 2, col: 1 },
    ],
  ],
  Z: [
    [
      { row: 0, col: 0 },
      { row: 0, col: 1 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
    ],
    [
      { row: 0, col: 2 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
      { row: 2, col: 1 },
    ],
    [
      { row: 1, col: 0 },
      { row: 1, col: 1 },
      { row: 2, col: 1 },
      { row: 2, col: 2 },
    ],
    [
      { row: 0, col: 1 },
      { row: 1, col: 0 },
      { row: 1, col: 1 },
      { row: 2, col: 0 },
    ],
  ],
  J: [
    [
      { row: 0, col: 0 },
      { row: 1, col: 0 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
    ],
    [
      { row: 0, col: 1 },
      { row: 0, col: 2 },
      { row: 1, col: 1 },
      { row: 2, col: 1 },
    ],
    [
      { row: 1, col: 0 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
      { row: 2, col: 2 },
    ],
    [
      { row: 0, col: 1 },
      { row: 1, col: 1 },
      { row: 2, col: 0 },
      { row: 2, col: 1 },
    ],
  ],
  L: [
    [
      { row: 0, col: 2 },
      { row: 1, col: 0 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
    ],
    [
      { row: 0, col: 1 },
      { row: 1, col: 1 },
      { row: 2, col: 1 },
      { row: 2, col: 2 },
    ],
    [
      { row: 1, col: 0 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
      { row: 2, col: 0 },
    ],
    [
      { row: 0, col: 0 },
      { row: 0, col: 1 },
      { row: 1, col: 1 },
      { row: 2, col: 1 },
    ],
  ],
};

export const TETRIZ_CELL_CLASSES: Record<string, string> = {
  '.': 'bg-slate-950/90 border-slate-800/45',
  I: 'bg-cyan-400 border-cyan-200/80 shadow-[inset_0_2px_0_rgba(255,255,255,0.45)]',
  O: 'bg-amber-400 border-amber-200/80 shadow-[inset_0_2px_0_rgba(255,255,255,0.45)]',
  T: 'bg-fuchsia-500 border-fuchsia-300/80 shadow-[inset_0_2px_0_rgba(255,255,255,0.4)]',
  S: 'bg-emerald-400 border-emerald-200/80 shadow-[inset_0_2px_0_rgba(255,255,255,0.45)]',
  Z: 'bg-rose-500 border-rose-300/80 shadow-[inset_0_2px_0_rgba(255,255,255,0.4)]',
  J: 'bg-blue-500 border-blue-300/80 shadow-[inset_0_2px_0_rgba(255,255,255,0.4)]',
  L: 'bg-orange-400 border-orange-200/80 shadow-[inset_0_2px_0_rgba(255,255,255,0.45)]',
  G: 'bg-slate-500 border-slate-400/70 shadow-[inset_0_2px_0_rgba(255,255,255,0.2)]',
};

export const TETRIZ_GHOST_CLASS = 'bg-slate-700/35 border-slate-300/50 border-dashed';

export const TETRIZ_MINI_GRIDS: Record<TetrizPieceType, readonly (readonly number[])[]> = {
  I: [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
  ],
  O: [
    [1, 1],
    [1, 1],
  ],
  T: [
    [0, 1, 0],
    [1, 1, 1],
  ],
  S: [
    [0, 1, 1],
    [1, 1, 0],
  ],
  Z: [
    [1, 1, 0],
    [0, 1, 1],
  ],
  J: [
    [1, 0, 0],
    [1, 1, 1],
  ],
  L: [
    [0, 0, 1],
    [1, 1, 1],
  ],
};

export const TETRIZ_TARGET_OPTIONS: readonly { id: TetrizTargetMode; label: string }[] = [
  { id: TetrizTargetMode.RANDOM, label: 'Aleatório' },
  { id: TetrizTargetMode.LEADER, label: 'Líder' },
  { id: TetrizTargetMode.DANGER, label: 'Perigo' },
  { id: TetrizTargetMode.REVENGE, label: 'Vingança' },
];

const HORIZONTAL_WALL_KICKS = [0, -1, 1, -2, 2] as const;

export function createEmptyGrid(): string[] {
  return Array.from({ length: TETRIZ_COLS * TETRIZ_ROWS }, () => '.');
}

export function parseBoardString(board: string | undefined): string[] {
  const source = board && board.length === TETRIZ_COLS * TETRIZ_ROWS ? board : TETRIZ_EMPTY_BOARD;
  return source.split('');
}

export function serializeGrid(grid: readonly string[]): string {
  return grid.join('');
}

export function getPieceCells(piece: ActivePiece): CellCoord[] {
  const shape = PIECE_SHAPES[piece.type][piece.rotation];
  return shape.map((cell) => ({
    row: piece.row + cell.row,
    col: piece.col + cell.col,
  }));
}

export function createSpawnPiece(type: TetrizPieceType): ActivePiece {
  return {
    type,
    rotation: 0,
    row: type === 'I' ? -1 : 0,
    col: 3,
  };
}

export function spawnPieceFromSeed(seed: number, pieceIndex: number): ActivePiece {
  return createSpawnPiece(getTetrizPieceAt(seed, pieceIndex));
}

export function canPlacePiece(grid: readonly string[], piece: ActivePiece): boolean {
  const cells = getPieceCells(piece);
  for (const cell of cells) {
    if (cell.col < 0 || cell.col >= TETRIZ_COLS || cell.row >= TETRIZ_ROWS) {
      return false;
    }
    if (cell.row >= 0) {
      const existing = grid[cell.row * TETRIZ_COLS + cell.col];
      if (existing && existing !== '.') {
        return false;
      }
    }
  }
  return true;
}

export function tryMovePiece(
  grid: readonly string[],
  piece: ActivePiece,
  dRow: number,
  dCol: number,
): ActivePiece | null {
  const moved: ActivePiece = {
    ...piece,
    row: piece.row + dRow,
    col: piece.col + dCol,
  };
  return canPlacePiece(grid, moved) ? moved : null;
}

export function tryRotatePiece(
  grid: readonly string[],
  piece: ActivePiece,
  direction: 1 | -1,
): ActivePiece | null {
  const nextRotation = (((piece.rotation + direction) % 4) + 4) % 4 as PieceRotation;

  for (const dx of HORIZONTAL_WALL_KICKS) {
    const candidate: ActivePiece = {
      type: piece.type,
      rotation: nextRotation,
      row: piece.row,
      col: piece.col + dx,
    };
    if (canPlacePiece(grid, candidate)) {
      return candidate;
    }
  }

  // Fallback floor kick for pieces rotated flush against the bottom stack
  const raisedCandidate: ActivePiece = {
    type: piece.type,
    rotation: nextRotation,
    row: piece.row - 1,
    col: piece.col,
  };
  if (canPlacePiece(grid, raisedCandidate)) {
    return raisedCandidate;
  }

  return null;
}

export function getGhostPiece(grid: readonly string[], piece: ActivePiece): ActivePiece {
  let row = piece.row;
  while (
    canPlacePiece(grid, {
      ...piece,
      row: row + 1,
    })
  ) {
    row += 1;
  }
  return { ...piece, row };
}

export function getGhostCellIndices(grid: readonly string[], piece: ActivePiece | null): number[] {
  if (!piece) return [];
  const ghost = getGhostPiece(grid, piece);
  const indices: number[] = [];
  for (const cell of getPieceCells(ghost)) {
    if (cell.row >= 0 && cell.row < TETRIZ_ROWS && cell.col >= 0 && cell.col < TETRIZ_COLS) {
      indices.push(cell.row * TETRIZ_COLS + cell.col);
    }
  }
  return indices;
}

export function lockPieceToGrid(
  grid: readonly string[],
  piece: ActivePiece,
): { grid: string[]; toppedOut: boolean } {
  const next = [...grid];
  let toppedOut = false;

  for (const cell of getPieceCells(piece)) {
    if (cell.row < 0) {
      toppedOut = true;
      continue;
    }
    if (cell.row >= TETRIZ_ROWS || cell.col < 0 || cell.col >= TETRIZ_COLS) {
      continue;
    }
    next[cell.row * TETRIZ_COLS + cell.col] = piece.type;
  }

  return { grid: next, toppedOut };
}

export function clearCompletedLines(grid: readonly string[]): {
  grid: string[];
  linesCleared: number;
} {
  const keptRows: string[][] = [];
  let linesCleared = 0;

  for (let row = 0; row < TETRIZ_ROWS; row++) {
    const start = row * TETRIZ_COLS;
    const slice = grid.slice(start, start + TETRIZ_COLS);
    const full = slice.length === TETRIZ_COLS && slice.every((cell) => cell !== '.');
    if (full) {
      linesCleared += 1;
    } else {
      keptRows.push(slice);
    }
  }

  if (linesCleared === 0) {
    return { grid: [...grid], linesCleared: 0 };
  }

  const next: string[] = [];
  for (let i = 0; i < linesCleared; i++) {
    for (let c = 0; c < TETRIZ_COLS; c++) {
      next.push('.');
    }
  }
  for (const rowCells of keptRows) {
    for (const cell of rowCells) {
      next.push(cell);
    }
  }

  return { grid: next, linesCleared };
}

export function applyGarbageSlices(
  grid: readonly string[],
  slices: readonly GarbageSlice[],
): { grid: string[]; toppedOut: boolean; appliedLines: number } {
  const garbageRows: string[][] = [];

  for (const slice of slices) {
    const safeLines = Math.max(0, Math.floor(slice.lines));
    const holeCol = Math.min(TETRIZ_COLS - 1, Math.max(0, Math.floor(slice.holeCol)));
    for (let i = 0; i < safeLines; i++) {
      const row = Array.from({ length: TETRIZ_COLS }, (_, col) => (col === holeCol ? '.' : 'G'));
      garbageRows.push(row);
    }
  }

  if (garbageRows.length === 0) {
    return { grid: [...grid], toppedOut: false, appliedLines: 0 };
  }

  const totalLines = garbageRows.length;
  let toppedOut = false;

  const overflowRows = Math.min(TETRIZ_ROWS, totalLines);
  for (let row = 0; row < overflowRows; row++) {
    const start = row * TETRIZ_COLS;
    for (let col = 0; col < TETRIZ_COLS; col++) {
      if (grid[start + col] !== '.') {
        toppedOut = true;
        break;
      }
    }
    if (toppedOut) break;
  }

  if (totalLines >= TETRIZ_ROWS) {
    const trimmed = garbageRows.slice(totalLines - TETRIZ_ROWS);
    return {
      grid: trimmed.flat(),
      toppedOut: true,
      appliedLines: totalLines,
    };
  }

  const shifted = grid.slice(totalLines * TETRIZ_COLS);
  const next = [...shifted, ...garbageRows.flat()];
  return {
    grid: next,
    toppedOut,
    appliedLines: totalLines,
  };
}

export function serializeBoardWithActive(
  grid: readonly string[],
  activePiece: ActivePiece | null,
): string {
  const next = [...grid];
  if (activePiece) {
    for (const cell of getPieceCells(activePiece)) {
      if (cell.row >= 0 && cell.row < TETRIZ_ROWS && cell.col >= 0 && cell.col < TETRIZ_COLS) {
        next[cell.row * TETRIZ_COLS + cell.col] = activePiece.type;
      }
    }
  }
  return serializeGrid(next);
}

export function getGravityIntervalMs(level: number): number {
  const clampedLevel = Math.max(1, Math.min(20, level));
  return Math.max(70, Math.round(800 * Math.pow(0.84, clampedLevel - 1)));
}

export function getNextPieceTypes(
  seed: number,
  pieceIndex: number,
  count: number,
): TetrizPieceType[] {
  const list: TetrizPieceType[] = [];
  for (let i = 1; i <= count; i++) {
    list.push(getTetrizPieceAt(seed, pieceIndex + i));
  }
  return list;
}

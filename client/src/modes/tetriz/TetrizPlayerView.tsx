import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ChevronsDown,
  Crosshair,
  Eye,
  Flame,
  RefreshCw,
  RotateCw,
  Skull,
  WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  TETRIZ_EMPTY_BOARD,
  TetrizPhase,
  type ActionResult,
  type RoomPlayer,
  type TetrizConfig,
  type TetrizModeState,
  type TetrizPieceType,
  type TetrizTargetMode,
} from '@local-games/shared';
import { useCountdown } from '../../hooks/useCountdown.ts';
import { TetrizBoard } from './TetrizBoard.tsx';
import {
  TETRIZ_BOARD_SYNC_INTERVAL_MS,
  TETRIZ_CELL_CLASSES,
  TETRIZ_LOCK_DELAY_MS,
  TETRIZ_MINI_GRIDS,
  TETRIZ_TARGET_OPTIONS,
  applyGarbageSlices,
  canPlacePiece,
  clearCompletedLines,
  createEmptyGrid,
  createSpawnPiece,
  getGhostCellIndices,
  getGravityIntervalMs,
  getNextPieceTypes,
  lockPieceToGrid,
  parseBoardString,
  serializeBoardWithActive,
  serializeGrid,
  spawnPieceFromSeed,
  tryMovePiece,
  tryRotatePiece,
  type ActivePiece,
} from './tetrizLogic.ts';

interface TetrizPlayerViewProps {
  playerId: string;
  players: RoomPlayer[];
  config: TetrizConfig;
  modeState: TetrizModeState;
  connected: boolean;
  onAction: (type: string, payload: unknown, ack?: (res: ActionResult) => void) => void;
}

interface LocalEngineState {
  seed: number;
  grid: string[];
  active: ActivePiece | null;
  pieceIndex: number;
  holdType: TetrizPieceType | null;
  holdUsed: boolean;
  toppedOut: boolean;
  lockDeadlineMs: number | null;
  lockResets: number;
  lastDropMs: number;
  dirtySync: boolean;
}

interface ViewSnapshot {
  board: string;
  ghostIndices: number[];
  holdType: TetrizPieceType | null;
  holdUsed: boolean;
  nextPieces: TetrizPieceType[];
  toppedOut: boolean;
  consumedGarbageIds: number[];
  nowMs: number;
}

const MAX_LOCK_RESETS = 8;
const GAME_TICK_MS = 50;

function MiniPiecePreview({
  type,
  dimmed = false,
}: {
  type: TetrizPieceType | null;
  dimmed?: boolean;
}) {
  if (!type) {
    return <div className="h-8 w-10 rounded-lg border border-dashed border-slate-800/80" />;
  }
  const matrix = TETRIZ_MINI_GRIDS[type];
  const colorClass = TETRIZ_CELL_CLASSES[type] ?? TETRIZ_CELL_CLASSES['.'];

  return (
    <div
      className={`flex flex-col items-center justify-center gap-[1px] ${dimmed ? 'opacity-40' : ''}`}
      aria-label={`Peça ${type}`}
    >
      {matrix.map((row, rIdx) => (
        <div key={rIdx} className="flex gap-[1px]">
          {row.map((filled, cIdx) => (
            <div
              key={cIdx}
              className={`h-2.5 w-2.5 rounded-[2px] ${
                filled ? `border-[0.5px] ${colorClass}` : 'bg-transparent'
              }`}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function makeSnapshot(
  engine: LocalEngineState,
  consumedIds: ReadonlySet<number>,
  nowMs: number,
): ViewSnapshot {
  return {
    board: serializeBoardWithActive(engine.grid, engine.active),
    ghostIndices: engine.toppedOut ? [] : getGhostCellIndices(engine.grid, engine.active),
    holdType: engine.holdType,
    holdUsed: engine.holdUsed,
    nextPieces: getNextPieceTypes(engine.seed, engine.pieceIndex, 3),
    toppedOut: engine.toppedOut,
    consumedGarbageIds: Array.from(consumedIds),
    nowMs,
  };
}

export function TetrizPlayerView({
  playerId,
  players,
  config,
  modeState,
  connected,
  onAction,
}: TetrizPlayerViewProps) {
  const countdown = useCountdown(modeState.phaseEndsAt, 3);
  const myBoard = modeState.boards.find((b) => b.playerId === playerId) ?? null;
  const isPlaying = modeState.phase === TetrizPhase.PLAYING;
  const isCountdown = modeState.phase === TetrizPhase.COUNTDOWN;

  const onActionRef = useRef(onAction);
  const modeStateRef = useRef(modeState);
  const connectedRef = useRef(connected);
  const lastSeedRef = useRef<number | null>(null);
  const consumedGarbageIdsRef = useRef<Set<number>>(new Set());

  const engineRef = useRef<LocalEngineState>({
    seed: modeState.seed,
    grid: createEmptyGrid(),
    active: null,
    pieceIndex: 0,
    holdType: null,
    holdUsed: false,
    toppedOut: false,
    lockDeadlineMs: null,
    lockResets: 0,
    lastDropMs: 0,
    dirtySync: false,
  });

  const [snapshot, setSnapshot] = useState<ViewSnapshot>(() => ({
    board: TETRIZ_EMPTY_BOARD,
    ghostIndices: [],
    holdType: null,
    holdUsed: false,
    nextPieces: getNextPieceTypes(modeState.seed, 0, 3),
    toppedOut: false,
    consumedGarbageIds: [],
    nowMs: 0,
  }));

  useEffect(() => {
    onActionRef.current = onAction;
  }, [onAction]);

  useEffect(() => {
    modeStateRef.current = modeState;
  }, [modeState]);

  useEffect(() => {
    connectedRef.current = connected;
  }, [connected]);

  const syncView = useCallback(() => {
    setSnapshot(makeSnapshot(engineRef.current, consumedGarbageIdsRef.current, Date.now()));
  }, []);

  // Re-initialize only on mount / new match seed so server broadcasts never wipe local movement
  useEffect(() => {
    if (lastSeedRef.current === modeState.seed) {
      return;
    }
    lastSeedRef.current = modeState.seed;
    consumedGarbageIdsRef.current.clear();

    const currentBoard = modeState.boards.find((b) => b.playerId === playerId) ?? null;
    const isAlive = currentBoard ? currentBoard.alive : false;

    if (!isAlive) {
      engineRef.current = {
        seed: modeState.seed,
        grid: parseBoardString(currentBoard?.board),
        active: null,
        pieceIndex: modeState.myPieceIndex,
        holdType: null,
        holdUsed: false,
        toppedOut: true,
        lockDeadlineMs: null,
        lockResets: 0,
        lastDropMs: Date.now(),
        dirtySync: false,
      };
      syncView();
      return;
    }

    const hydratedGrid =
      modeState.myPieceIndex > 0 ? parseBoardString(currentBoard?.board) : createEmptyGrid();
    const initialPiece = spawnPieceFromSeed(modeState.seed, modeState.myPieceIndex);
    const blocked = !canPlacePiece(hydratedGrid, initialPiece);

    engineRef.current = {
      seed: modeState.seed,
      grid: hydratedGrid,
      active: blocked ? null : initialPiece,
      pieceIndex: modeState.myPieceIndex,
      holdType: null,
      holdUsed: false,
      toppedOut: blocked,
      lockDeadlineMs: null,
      lockResets: 0,
      lastDropMs: Date.now(),
      dirtySync: false,
    };
    syncView();
  }, [modeState.seed, modeState.boards, modeState.myPieceIndex, playerId, syncView]);

  // Prune acknowledged garbage IDs and reflect server-side elimination
  useEffect(() => {
    const serverIds = new Set(modeState.myPendingGarbage.map((pkt) => pkt.id));
    let pruned = false;
    for (const id of consumedGarbageIdsRef.current) {
      if (!serverIds.has(id)) {
        consumedGarbageIdsRef.current.delete(id);
        pruned = true;
      }
    }

    let eliminatedNow = false;
    if (myBoard && !myBoard.alive && !engineRef.current.toppedOut) {
      engineRef.current.toppedOut = true;
      engineRef.current.active = null;
      engineRef.current.lockDeadlineMs = null;
      eliminatedNow = true;
    }

    if (pruned || eliminatedNow) {
      syncView();
    }
  }, [modeState.myPendingGarbage, myBoard, syncView]);

  // Reset gravity drop clock right when countdown ends
  useEffect(() => {
    if (isPlaying) {
      engineRef.current.lastDropMs = Date.now();
    }
  }, [isPlaying]);

  const updateLockDelay = useCallback((engine: LocalEngineState, now: number, isMoveReset: boolean) => {
    if (!engine.active) {
      engine.lockDeadlineMs = null;
      return;
    }
    const grounded = !tryMovePiece(engine.grid, engine.active, 1, 0);
    if (grounded) {
      if (engine.lockDeadlineMs === null) {
        engine.lockDeadlineMs = now + TETRIZ_LOCK_DELAY_MS;
      } else if (isMoveReset && engine.lockResets < MAX_LOCK_RESETS) {
        engine.lockDeadlineMs = now + TETRIZ_LOCK_DELAY_MS;
        engine.lockResets += 1;
      }
    } else {
      engine.lockDeadlineMs = null;
    }
  }, []);

  const commitLock = useCallback(
    (forcedPiece?: ActivePiece) => {
      const engine = engineRef.current;
      const piece = forcedPiece ?? engine.active;
      if (!piece || engine.toppedOut) return;

      const now = Date.now();
      const locked = lockPieceToGrid(engine.grid, piece);
      const cleared = clearCompletedLines(locked.grid);
      let nextGrid = cleared.grid;
      let toppedOut = locked.toppedOut;
      let consumedGarbageIds: number[] = [];

      if (cleared.linesCleared === 0 && !toppedOut) {
        const duePackets = modeStateRef.current.myPendingGarbage.filter(
          (pkt) => pkt.readyAt <= now && !consumedGarbageIdsRef.current.has(pkt.id),
        );
        if (duePackets.length > 0) {
          const applied = applyGarbageSlices(nextGrid, duePackets);
          nextGrid = applied.grid;
          if (applied.toppedOut) {
            toppedOut = true;
          }
          consumedGarbageIds = duePackets.map((pkt) => pkt.id);
          for (const id of consumedGarbageIds) {
            consumedGarbageIdsRef.current.add(id);
          }
        }
      }

      engine.grid = nextGrid;
      engine.pieceIndex += 1;
      engine.holdUsed = false;
      engine.lockDeadlineMs = null;
      engine.lockResets = 0;
      engine.lastDropMs = now;
      engine.dirtySync = false;

      onActionRef.current('PIECE_LOCKED', {
        board: serializeGrid(nextGrid),
        linesCleared: cleared.linesCleared,
        ...(consumedGarbageIds.length > 0 ? { consumedGarbageIds } : {}),
      });

      const nextPiece = spawnPieceFromSeed(engine.seed, engine.pieceIndex);
      if (toppedOut || !canPlacePiece(engine.grid, nextPiece)) {
        engine.toppedOut = true;
        engine.active = null;
        onActionRef.current('TOP_OUT', {});
      } else {
        engine.active = nextPiece;
        updateLockDelay(engine, now, false);
      }

      syncView();
    },
    [syncView, updateLockDelay],
  );

  const canControl = useCallback(() => {
    return modeStateRef.current.phase === TetrizPhase.PLAYING && !engineRef.current.toppedOut && engineRef.current.active !== null;
  }, []);

  const moveHorizontal = useCallback(
    (dCol: -1 | 1) => {
      if (!canControl()) return;
      const engine = engineRef.current;
      if (!engine.active) return;
      const moved = tryMovePiece(engine.grid, engine.active, 0, dCol);
      if (!moved) return;
      engine.active = moved;
      engine.dirtySync = true;
      updateLockDelay(engine, Date.now(), true);
      syncView();
    },
    [canControl, syncView, updateLockDelay],
  );

  const softDrop = useCallback(() => {
    if (!canControl()) return;
    const engine = engineRef.current;
    if (!engine.active) return;
    const moved = tryMovePiece(engine.grid, engine.active, 1, 0);
    const now = Date.now();
    if (moved) {
      engine.active = moved;
      engine.lastDropMs = now;
      engine.dirtySync = true;
      updateLockDelay(engine, now, false);
      syncView();
    } else if (engine.lockDeadlineMs !== null && now >= engine.lockDeadlineMs) {
      commitLock();
    } else {
      updateLockDelay(engine, now, false);
      syncView();
    }
  }, [canControl, commitLock, syncView, updateLockDelay]);

  const rotate = useCallback(
    (direction: 1 | -1) => {
      if (!canControl()) return;
      const engine = engineRef.current;
      if (!engine.active) return;
      const rotated = tryRotatePiece(engine.grid, engine.active, direction);
      if (!rotated) return;
      engine.active = rotated;
      engine.dirtySync = true;
      updateLockDelay(engine, Date.now(), true);
      syncView();
    },
    [canControl, syncView, updateLockDelay],
  );

  const hardDrop = useCallback(() => {
    if (!canControl()) return;
    const engine = engineRef.current;
    if (!engine.active) return;
    let dropped = engine.active;
    while (true) {
      const next = tryMovePiece(engine.grid, dropped, 1, 0);
      if (!next) break;
      dropped = next;
    }
    commitLock(dropped);
  }, [canControl, commitLock]);

  const holdPiece = useCallback(() => {
    if (!canControl()) return;
    const engine = engineRef.current;
    if (!engine.active || engine.holdUsed) return;

    const currentType = engine.active.type;
    let nextActive: ActivePiece;
    if (engine.holdType === null) {
      engine.holdType = currentType;
      engine.pieceIndex += 1;
      nextActive = spawnPieceFromSeed(engine.seed, engine.pieceIndex);
    } else {
      nextActive = createSpawnPiece(engine.holdType);
      engine.holdType = currentType;
    }

    engine.holdUsed = true;
    engine.lockDeadlineMs = null;
    engine.lockResets = 0;
    engine.lastDropMs = Date.now();
    engine.dirtySync = true;

    if (!canPlacePiece(engine.grid, nextActive)) {
      engine.toppedOut = true;
      engine.active = null;
      onActionRef.current('TOP_OUT', {});
    } else {
      engine.active = nextActive;
      updateLockDelay(engine, Date.now(), false);
    }

    syncView();
  }, [canControl, syncView, updateLockDelay]);

  const handleSetTarget = (targetMode: TetrizTargetMode) => {
    onAction('SET_TARGET', { targetMode });
  };

  // Gravity + Lock delay loop
  const currentLevel = myBoard?.level ?? config.startLevel;
  useEffect(() => {
    if (!isPlaying) return;

    const id = window.setInterval(() => {
      const engine = engineRef.current;
      const now = Date.now();

      if (engine.toppedOut || !engine.active) {
        return;
      }

      const gravityMs = getGravityIntervalMs(currentLevel);
      if (now - engine.lastDropMs >= gravityMs) {
        const moved = tryMovePiece(engine.grid, engine.active, 1, 0);
        engine.lastDropMs = now;
        if (moved) {
          engine.active = moved;
          engine.dirtySync = true;
          updateLockDelay(engine, now, false);
          syncView();
          return;
        }
        updateLockDelay(engine, now, false);
      }

      if (engine.lockDeadlineMs !== null && now >= engine.lockDeadlineMs) {
        commitLock();
        return;
      }

      // Refresh timestamp periodically so incoming garbage gauge flips amber -> red cleanly
      setSnapshot((prev) =>
        now - prev.nowMs >= 200 ? { ...prev, nowMs: now } : prev,
      );
    }, GAME_TICK_MS);

    return () => window.clearInterval(id);
  }, [isPlaying, currentLevel, commitLock, syncView, updateLockDelay]);

  // Throttled BOARD_SYNC sender (~250ms)
  useEffect(() => {
    if (!isPlaying) return;

    const id = window.setInterval(() => {
      const engine = engineRef.current;
      if (!connectedRef.current || engine.toppedOut || !engine.dirtySync) {
        return;
      }
      engine.dirtySync = false;
      onActionRef.current('BOARD_SYNC', {
        board: serializeBoardWithActive(engine.grid, engine.active),
      });
    }, TETRIZ_BOARD_SYNC_INTERVAL_MS);

    return () => window.clearInterval(id);
  }, [isPlaying]);

  // Keyboard controls
  useEffect(() => {
    if (!isPlaying) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key;
      const code = e.code;

      if (
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'ArrowDown' ||
        code === 'ArrowUp' ||
        code === 'Space' ||
        key === 'z' ||
        key === 'Z' ||
        key === 'x' ||
        key === 'X' ||
        key === 'c' ||
        key === 'C' ||
        code === 'ShiftLeft' ||
        code === 'ShiftRight'
      ) {
        e.preventDefault();
      } else {
        return;
      }

      if (engineRef.current.toppedOut) return;

      switch (code) {
        case 'ArrowLeft':
          moveHorizontal(-1);
          return;
        case 'ArrowRight':
          moveHorizontal(1);
          return;
        case 'ArrowDown':
          softDrop();
          return;
        case 'ArrowUp':
          if (!e.repeat) rotate(1);
          return;
        case 'Space':
          if (!e.repeat) hardDrop();
          return;
        case 'ShiftLeft':
        case 'ShiftRight':
          if (!e.repeat) holdPiece();
          return;
        default:
          break;
      }

      if (e.repeat) return;
      if (key === 'z' || key === 'Z') rotate(-1);
      else if (key === 'x' || key === 'X') rotate(1);
      else if (key === 'c' || key === 'C') holdPiece();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPlaying, moveHorizontal, softDrop, rotate, hardDrop, holdPiece]);

  // Visible incoming garbage lines (excluding locally consumed IDs)
  const consumedSet = new Set(snapshot.consumedGarbageIds);
  const visiblePendingPackets = modeState.myPendingGarbage.filter(
    (pkt) => !consumedSet.has(pkt.id),
  );
  let pendingGarbageLines = 0;
  let urgentGarbageLines = 0;
  for (const pkt of visiblePendingPackets) {
    pendingGarbageLines += pkt.lines;
    if (pkt.readyAt <= snapshot.nowMs) {
      urgentGarbageLines += pkt.lines;
    }
  }

  const isEliminated = snapshot.toppedOut || (myBoard ? !myBoard.alive : false);
  const showTargetSelector = !modeState.isSolo && players.length > 2 && !isEliminated;

  // Spectator view when eliminated or late joiner while others remain alive
  if (isEliminated && isPlaying) {
    const aliveBoards = modeState.boards.filter((b) => b.alive);
    return (
      <div className="flex flex-col gap-4 pb-6">
        <div className="rounded-3xl border border-rose-500/40 bg-rose-950/25 p-5 text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-300">
            {myBoard?.eliminatedOrder !== null ? (
              <Skull className="h-6 w-6" />
            ) : (
              <Eye className="h-6 w-6" />
            )}
          </div>
          <h2 className="text-xl font-black text-white">
            {myBoard?.eliminatedOrder !== null ? 'Você foi eliminado!' : 'Modo Espectador'}
          </h2>
          <p className="mt-1 text-sm text-slate-300">
            {aliveBoards.length > 0
              ? `Acompanhe a partida — ${aliveBoards.length} jogadores ainda ativos.`
              : 'Aguardando resultado final...'}
          </p>

          {myBoard && (
            <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl border border-slate-800 bg-slate-950/70 p-3">
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-400">Pontos</p>
                <p className="font-mono text-base font-black text-cyan-300">
                  {myBoard.score.toLocaleString('pt-BR')}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-400">Linhas</p>
                <p className="font-mono text-base font-black text-white">{myBoard.lines}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-400">KOs</p>
                <p className="font-mono text-base font-black text-amber-300">{myBoard.kos}</p>
              </div>
            </div>
          )}
        </div>

        {aliveBoards.length > 0 && (
          <div className="grid grid-cols-2 gap-3">
            {aliveBoards.map((entry) => (
              <div
                key={entry.playerId}
                className="flex flex-col gap-2 rounded-2xl border border-slate-800 bg-slate-900/90 p-2.5"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-xs font-bold text-white">{entry.playerName}</span>
                  <span className="font-mono text-xs font-bold text-cyan-300">{entry.score}</span>
                </div>
                <div className="mx-auto w-full max-w-[120px]">
                  <TetrizBoard
                    board={entry.board}
                    pendingGarbageLines={entry.pendingGarbageCount}
                    urgentGarbageLines={entry.pendingGarbageCount}
                    compact
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2.5 pb-3 select-none">
      {!connected && (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200">
          <WifiOff className="h-3.5 w-3.5" />
          Reconectando ao servidor...
        </div>
      )}

      {/* Compact HUD */}
      <div className="grid grid-cols-4 gap-1.5 rounded-2xl border border-slate-800 bg-slate-900/90 px-2.5 py-2 text-center">
        <div>
          <p className="text-[10px] font-bold uppercase text-slate-400">Pts</p>
          <p className="font-mono text-sm font-black text-cyan-300">
            {(myBoard?.score ?? 0).toLocaleString('pt-BR')}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-bold uppercase text-slate-400">Linhas</p>
          <p className="font-mono text-sm font-black text-white">
            {myBoard?.lines ?? 0}
            {modeState.isSolo && config.soloGoalLines > 0 ? `/${config.soloGoalLines}` : ''}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-bold uppercase text-slate-400">Nível</p>
          <p className="font-mono text-sm font-black text-emerald-300">{currentLevel}</p>
        </div>
        <div>
          <p className="text-[10px] font-bold uppercase text-slate-400">
            {!modeState.isSolo ? 'KOs' : 'Combo'}
          </p>
          {myBoard && myBoard.combo >= 1 ? (
            <p className="inline-flex items-center justify-center gap-0.5 font-mono text-sm font-black text-orange-300">
              <Flame className="h-3.5 w-3.5" />
              {myBoard.combo + 1}x
            </p>
          ) : (
            <p className="font-mono text-sm font-black text-slate-300">
              {!modeState.isSolo ? (myBoard?.kos ?? 0) : '-'}
            </p>
          )}
        </div>
      </div>

      {/* Target Mode Pills (multiplayer with 3+ players) */}
      {showTargetSelector && (
        <div className="flex items-center gap-1 rounded-2xl border border-slate-800 bg-slate-900/75 p-1">
          <Crosshair className="ml-1.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
          <div className="grid flex-1 grid-cols-4 gap-1">
            {TETRIZ_TARGET_OPTIONS.map((opt) => {
              const active = myBoard?.targetMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSetTarget(opt.id)}
                  className={`rounded-xl px-1.5 py-1 text-[11px] font-bold transition ${
                    active
                      ? 'bg-cyan-500 text-slate-950 shadow'
                      : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Board Row: Hold | Playfield | Next 3 */}
      <div className="relative flex items-start justify-center gap-2">
        {/* Hold Box */}
        <div className="flex w-14 shrink-0 flex-col items-center gap-1.5 rounded-2xl border border-slate-800 bg-slate-900/90 px-1.5 py-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Hold
          </span>
          <div className="flex h-10 items-center justify-center">
            <MiniPiecePreview type={snapshot.holdType} dimmed={snapshot.holdUsed} />
          </div>
          {pendingGarbageLines > 0 && (
            <div className="mt-1 flex flex-col items-center rounded-xl border border-rose-500/40 bg-rose-950/50 px-1 py-1 text-rose-200">
              <AlertTriangle className="h-3.5 w-3.5 animate-pulse" />
              <span className="font-mono text-[11px] font-black">+{pendingGarbageLines}</span>
            </div>
          )}
        </div>

        {/* Center Board */}
        <div className="relative w-full max-w-[245px] sm:max-w-[270px]">
          <TetrizBoard
            board={snapshot.board}
            ghostIndices={snapshot.ghostIndices}
            pendingGarbageLines={pendingGarbageLines}
            urgentGarbageLines={urgentGarbageLines}
            eliminated={false}
          />

          {isCountdown && (
            <div className="absolute inset-0 flex flex-col items-center justify-center rounded-xl bg-slate-950/75 backdrop-blur-[2px]">
              <span className="text-xs font-bold uppercase tracking-widest text-cyan-300">
                Prepare-se
              </span>
              <span className="mt-1 font-mono text-7xl font-black text-white">
                {Math.max(1, countdown.secondsLeft)}
              </span>
            </div>
          )}
        </div>

        {/* Next 3 Preview */}
        <div className="flex w-14 shrink-0 flex-col items-center gap-2 rounded-2xl border border-slate-800 bg-slate-900/90 px-1.5 py-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Próx.
          </span>
          {snapshot.nextPieces.map((pieceType, idx) => (
            <div key={idx} className="flex h-9 items-center justify-center">
              <MiniPiecePreview type={pieceType} />
            </div>
          ))}
        </div>
      </div>

      {/* Responsive Touch Controls */}
      <div className="mt-1 grid grid-cols-2 gap-2.5 select-none touch-manipulation">
        {/* Left Pad: Movement */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            disabled={!isPlaying}
            onPointerDown={(e) => {
              e.preventDefault();
              moveHorizontal(-1);
            }}
            aria-label="Mover para esquerda"
            className="flex min-h-[54px] items-center justify-center rounded-2xl border border-slate-700 bg-slate-800/95 text-white shadow active:scale-95 active:bg-slate-700 disabled:opacity-40 select-none touch-manipulation"
          >
            <ArrowLeft className="h-6 w-6" />
          </button>
          <button
            type="button"
            disabled={!isPlaying}
            onPointerDown={(e) => {
              e.preventDefault();
              softDrop();
            }}
            aria-label="Descer rápido"
            className="flex min-h-[54px] items-center justify-center rounded-2xl border border-slate-700 bg-slate-800/95 text-white shadow active:scale-95 active:bg-slate-700 disabled:opacity-40 select-none touch-manipulation"
          >
            <ArrowDown className="h-6 w-6" />
          </button>
          <button
            type="button"
            disabled={!isPlaying}
            onPointerDown={(e) => {
              e.preventDefault();
              moveHorizontal(1);
            }}
            aria-label="Mover para direita"
            className="flex min-h-[54px] items-center justify-center rounded-2xl border border-slate-700 bg-slate-800/95 text-white shadow active:scale-95 active:bg-slate-700 disabled:opacity-40 select-none touch-manipulation"
          >
            <ArrowRight className="h-6 w-6" />
          </button>
        </div>

        {/* Right Pad: Hold / Rotate / Hard Drop */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            disabled={!isPlaying || snapshot.holdUsed}
            onPointerDown={(e) => {
              e.preventDefault();
              holdPiece();
            }}
            aria-label="Guardar peça"
            className="flex min-h-[54px] flex-col items-center justify-center rounded-2xl border border-amber-500/40 bg-amber-500/20 text-[11px] font-black text-amber-200 shadow active:scale-95 active:bg-amber-500/30 disabled:opacity-35 select-none touch-manipulation"
          >
            <RefreshCw className="h-4 w-4" />
            <span>Hold</span>
          </button>
          <button
            type="button"
            disabled={!isPlaying}
            onPointerDown={(e) => {
              e.preventDefault();
              rotate(1);
            }}
            aria-label="Girar peça"
            className="flex min-h-[54px] items-center justify-center rounded-2xl border border-indigo-400/50 bg-indigo-500/25 text-indigo-100 shadow active:scale-95 active:bg-indigo-500/40 disabled:opacity-40 select-none touch-manipulation"
          >
            <RotateCw className="h-6 w-6" />
          </button>
          <button
            type="button"
            disabled={!isPlaying}
            onPointerDown={(e) => {
              e.preventDefault();
              hardDrop();
            }}
            aria-label="Queda instantânea"
            className="flex min-h-[54px] items-center justify-center rounded-2xl border border-cyan-400/50 bg-cyan-500/25 text-cyan-100 shadow active:scale-95 active:bg-cyan-500/40 disabled:opacity-40 select-none touch-manipulation"
          >
            <ChevronsDown className="h-6 w-6" />
          </button>
        </div>
      </div>
    </div>
  );
}

import { TETRIZ_COLS, TETRIZ_ROWS } from '@local-games/shared';
import { TETRIZ_CELL_CLASSES, TETRIZ_GHOST_CLASS, parseBoardString } from './tetrizLogic.ts';

interface TetrizBoardProps {
  board: string;
  ghostIndices?: readonly number[];
  pendingGarbageLines?: number;
  urgentGarbageLines?: number;
  compact?: boolean;
  eliminated?: boolean;
  className?: string;
}

export function TetrizBoard({
  board,
  ghostIndices = [],
  pendingGarbageLines = 0,
  urgentGarbageLines = 0,
  compact = false,
  eliminated = false,
  className = '',
}: TetrizBoardProps) {
  const cells = parseBoardString(board);
  const ghostSet = new Set(ghostIndices);

  const clampedTotal = Math.min(TETRIZ_ROWS, Math.max(0, pendingGarbageLines));
  const clampedUrgent = Math.min(clampedTotal, Math.max(0, urgentGarbageLines));
  const travelingLines = Math.max(0, clampedTotal - clampedUrgent);

  const urgentPct = (clampedUrgent / TETRIZ_ROWS) * 100;
  const travelingPct = (travelingLines / TETRIZ_ROWS) * 100;

  return (
    <div className={`relative flex items-stretch gap-1 ${className}`}>
      {/* Left vertical incoming garbage warning gauge */}
      <div
        className={`relative flex flex-col justify-end overflow-hidden rounded-full border border-slate-700/80 bg-slate-950/90 ${
          compact ? 'w-1.5' : 'w-2.5'
        }`}
        aria-label={`Lixo pendente: ${pendingGarbageLines} linhas`}
      >
        {travelingPct > 0 && (
          <div
            className="w-full bg-amber-400 transition-all duration-150"
            style={{ height: `${travelingPct}%` }}
          />
        )}
        {urgentPct > 0 && (
          <div
            className="w-full animate-pulse bg-rose-500 transition-all duration-150"
            style={{ height: `${urgentPct}%` }}
          />
        )}
      </div>

      {/* 10x20 Playfield */}
      <div
        className={`relative grid aspect-[1/2] w-full grid-cols-10 grid-rows-20 overflow-hidden rounded-xl border-2 bg-slate-950 shadow-inner ${
          clampedUrgent > 0
            ? 'border-rose-500/80 shadow-rose-500/20'
            : clampedTotal > 0
              ? 'border-amber-400/70'
              : 'border-slate-700/90'
        } ${eliminated ? 'opacity-45 grayscale' : ''}`}
        style={{
          gridTemplateColumns: `repeat(${TETRIZ_COLS}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${TETRIZ_ROWS}, minmax(0, 1fr))`,
        }}
      >
        {cells.map((cell, index) => {
          const isEmpty = cell === '.';
          const isGhost = isEmpty && ghostSet.has(index);
          const colorClass = isGhost
            ? TETRIZ_GHOST_CLASS
            : (TETRIZ_CELL_CLASSES[cell] ?? TETRIZ_CELL_CLASSES['.']);
          return (
            <div
              key={index}
              className={`border-[0.5px] ${compact ? 'rounded-[1px]' : 'rounded-[2px]'} ${colorClass}`}
            />
          );
        })}

        {eliminated && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60">
            <span
              className={`rounded-lg border border-rose-500/60 bg-rose-950/90 font-black tracking-wider text-rose-200 ${
                compact ? 'px-2 py-0.5 text-xs' : 'px-4 py-1.5 text-lg'
              }`}
            >
              KO
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

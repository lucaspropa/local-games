import { Trophy, X } from 'lucide-react';
import { GAME_MODES, GameModeId, type RoomPlayer, type RoomState } from '@local-games/shared';
import { PlayerQueueList } from './PlayerQueueList.tsx';

interface ScoreboardModalProps {
  open: boolean;
  roomState: RoomState;
  title?: string;
  highlightPlayerId?: string | null;
  onSelectPlayer?: (player: RoomPlayer) => void;
  onClose: () => void;
}

export function ScoreboardModal({
  open,
  roomState,
  title = 'Placar e Status',
  highlightPlayerId = null,
  onSelectPlayer,
  onClose,
}: ScoreboardModalProps) {
  if (!open) return null;

  const modeInfo = GAME_MODES.find((m) => m.id === roomState.selectedMode);
  const masterId =
    roomState.modeState?.mode === GameModeId.MASTER ||
    (roomState.modeState !== null && 'masterId' in roomState.modeState)
      ? (roomState.modeState.masterId ?? null)
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className="flex max-h-[85svh] w-full max-w-lg flex-col rounded-3xl border border-slate-700 bg-slate-900 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-amber-400" />
              <h2 className="text-xl font-extrabold text-white">{title}</h2>
            </div>
            {modeInfo && (
              <p className="mt-1 text-xs font-medium text-indigo-300">
                Modo: {modeInfo.name}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-800 p-2 text-slate-300 transition hover:bg-slate-700 hover:text-white"
            aria-label="Fechar placar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto pr-1">
          <PlayerQueueList
            players={roomState.players}
            isPlaying={roomState.isPlaying}
            masterId={masterId}
            highlightPlayerId={highlightPlayerId}
            {...(onSelectPlayer ? { onSelectPlayer } : {})}
            compact
          />
        </div>
      </div>
    </div>
  );
}

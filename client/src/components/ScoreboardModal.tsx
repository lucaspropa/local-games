import { Trophy, X } from 'lucide-react';
import type { GameState, PlayerPublicState } from '@local-games/shared';
import { PlayerQueueList } from './PlayerQueueList.tsx';

interface ScoreboardModalProps {
  open: boolean;
  gameState: GameState;
  title?: string;
  subtitle?: string;
  highlightPlayerId?: string | null;
  onSelectPlayer?: (player: PlayerPublicState) => void;
  onClose: () => void;
}

export function ScoreboardModal({
  open,
  gameState,
  title = 'Placar e Status',
  subtitle,
  highlightPlayerId = null,
  onSelectPlayer,
  onClose,
}: ScoreboardModalProps) {
  if (!open) return null;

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
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
              {gameState.round.roundNumber > 0 && (
                <span>Rodada {gameState.round.roundNumber}</span>
              )}
              <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 font-semibold text-indigo-300">
                Meta: {gameState.config.targetScore} pts
              </span>
              {subtitle && <span>{subtitle}</span>}
            </div>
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
            players={gameState.players}
            phase={gameState.phase}
            masterId={gameState.round.masterId}
            highlightPlayerId={highlightPlayerId}
            {...(onSelectPlayer ? { onSelectPlayer } : {})}
            compact
          />
        </div>
      </div>
    </div>
  );
}

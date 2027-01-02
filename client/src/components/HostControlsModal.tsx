import { Home, Play, RotateCcw, Settings2, X } from 'lucide-react';
import { GAME_MODES, type GameModeId, type RoomState } from '@local-games/shared';
import { ModeConfigPanel } from './ModeConfigPanel.tsx';
import { ModeSelector } from './ModeSelector.tsx';

interface HostControlsModalProps {
  open: boolean;
  roomState: RoomState;
  errorMsg: string | null;
  onSelectMode: (mode: GameModeId) => void;
  onUpdateConfig: (patch: Record<string, unknown>) => void;
  onStartGame: () => void;
  onRestartGame: () => void;
  onReturnToLobby: () => void;
  onClose: () => void;
}

export function HostControlsModal({
  open,
  roomState,
  errorMsg,
  onSelectMode,
  onUpdateConfig,
  onStartGame,
  onRestartGame,
  onReturnToLobby,
  onClose,
}: HostControlsModalProps) {
  if (!open) return null;

  const isLobby = !roomState.isPlaying && !roomState.isGameOver;
  const isGameOver = roomState.isGameOver;
  const modeInfo = GAME_MODES.find((m) => m.id === roomState.selectedMode);
  const minPlayers = modeInfo?.minPlayers ?? 2;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Controles da Sala"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88svh] w-full max-w-lg flex-col rounded-3xl border border-slate-700 bg-slate-900 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Settings2 className="h-5 w-5 text-indigo-400" />
            <h2 className="text-xl font-extrabold text-white">Controles da Sala</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-800 p-2 text-slate-300 transition hover:bg-slate-700 hover:text-white"
            aria-label="Fechar controles da sala"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col gap-4 overflow-y-auto pr-1">
          {errorMsg && (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-950/60 px-3.5 py-2.5 text-sm text-rose-200">
              {errorMsg}
            </div>
          )}

          {isLobby && (
            <>
              <ModeSelector
                selectedMode={roomState.selectedMode}
                availableModes={roomState.availableModes}
                onSelectMode={onSelectMode}
              />

              <ModeConfigPanel
                selectedMode={roomState.selectedMode}
                modeConfig={roomState.modeConfig}
                onUpdateConfig={onUpdateConfig}
              />

              <button
                type="button"
                onClick={onStartGame}
                disabled={roomState.players.length < minPlayers}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-500 px-6 py-3.5 text-base font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 disabled:shadow-none"
              >
                <Play className="h-5 w-5 fill-current" />
                Iniciar Partida
              </button>
              {roomState.players.length < minPlayers && (
                <p className="text-center text-xs text-slate-400">
                  É necessário pelo menos {minPlayers} {minPlayers === 1 ? 'jogador' : 'jogadores'} para este modo.
                </p>
              )}
            </>
          )}

          {isGameOver && (
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={onRestartGame}
                disabled={roomState.players.length < minPlayers}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-500 px-6 py-3.5 text-base font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400 disabled:opacity-50"
              >
                <RotateCcw className="h-5 w-5" />
                Iniciar Nova Partida
              </button>
              <button
                type="button"
                onClick={onReturnToLobby}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-700 bg-slate-800 px-6 py-3.5 text-base font-semibold text-slate-200 transition hover:bg-slate-700"
              >
                <Home className="h-5 w-5" />
                Voltar ao Lobby
              </button>
            </div>
          )}

          {!isLobby && !isGameOver && (
            <>
              <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4 text-center">
                <p className="text-xs uppercase tracking-wider text-slate-400">Modo atual</p>
                <p className="mt-1 text-lg font-bold text-white">
                  {modeInfo?.name ?? roomState.selectedMode}
                </p>
              </div>

              <button
                type="button"
                onClick={onReturnToLobby}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-700 bg-slate-800 px-6 py-3.5 text-base font-semibold text-slate-200 transition hover:bg-slate-700"
              >
                <Home className="h-5 w-5" />
                Voltar ao Lobby
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

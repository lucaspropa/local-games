import { Home, Play, RotateCcw, Settings2, X } from 'lucide-react';
import { GamePhase, type GameState, type MasterConfig } from '@local-games/shared';
import { NumberSetting } from './NumberSetting.tsx';

interface HostControlsModalProps {
  open: boolean;
  gameState: GameState;
  errorMsg: string | null;
  onUpdateConfig: (patch: Partial<MasterConfig>) => void;
  onStartGame: () => void;
  onRestartGame: () => void;
  onReturnToLobby: () => void;
  onClose: () => void;
}

export function HostControlsModal({
  open,
  gameState,
  errorMsg,
  onUpdateConfig,
  onStartGame,
  onRestartGame,
  onReturnToLobby,
  onClose,
}: HostControlsModalProps) {
  if (!open) return null;

  const isLobby = gameState.phase === GamePhase.LOBBY;
  const isGameOver = gameState.phase === GamePhase.GAME_OVER;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Controles da Sala"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88svh] w-full max-w-md flex-col rounded-3xl border border-slate-700 bg-slate-900 p-5 shadow-2xl"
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
              <div className="flex flex-col gap-2.5">
                <NumberSetting
                  id="modal-cfg-target"
                  label="Pontos para vitória"
                  value={gameState.config.targetScore}
                  min={1}
                  max={100}
                  onChange={(targetScore) => onUpdateConfig({ targetScore })}
                />
                <NumberSetting
                  id="modal-cfg-reveal"
                  label="Tempo de revelação"
                  suffix="s"
                  value={gameState.config.revealDurationSec}
                  min={1}
                  max={60}
                  onChange={(revealDurationSec) => onUpdateConfig({ revealDurationSec })}
                />
                <NumberSetting
                  id="modal-cfg-score"
                  label="Tempo de pontuação"
                  suffix="s"
                  value={gameState.config.scoreDurationSec}
                  min={1}
                  max={60}
                  onChange={(scoreDurationSec) => onUpdateConfig({ scoreDurationSec })}
                />
                <NumberSetting
                  id="modal-cfg-early-end"
                  label="Encerrar antecipado"
                  suffix="s"
                  value={gameState.config.earlyEndDelaySec}
                  min={0}
                  max={60}
                  onChange={(earlyEndDelaySec) => onUpdateConfig({ earlyEndDelaySec })}
                />
              </div>

              <button
                type="button"
                onClick={onStartGame}
                disabled={gameState.players.length < 2}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-500 px-6 py-3.5 text-base font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 disabled:shadow-none"
              >
                <Play className="h-5 w-5 fill-current" />
                Iniciar Partida
              </button>
              {gameState.players.length < 2 && (
                <p className="text-center text-xs text-slate-400">
                  É necessário pelo menos 2 jogadores para iniciar.
                </p>
              )}
            </>
          )}

          {isGameOver && (
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={onRestartGame}
                disabled={gameState.players.length < 2}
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
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3">
                  <p className="text-slate-400">Meta</p>
                  <p className="mt-0.5 font-mono text-lg font-bold text-white">
                    {gameState.config.targetScore} pts
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3">
                  <p className="text-slate-400">Revelação</p>
                  <p className="mt-0.5 font-mono text-lg font-bold text-white">
                    {gameState.config.revealDurationSec}s
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3">
                  <p className="text-slate-400">Pontuação</p>
                  <p className="mt-0.5 font-mono text-lg font-bold text-white">
                    {gameState.config.scoreDurationSec}s
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3">
                  <p className="text-slate-400">Encerrar antecipado</p>
                  <p className="mt-0.5 font-mono text-lg font-bold text-white">
                    {gameState.config.earlyEndDelaySec}s
                  </p>
                </div>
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

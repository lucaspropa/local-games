import { AlertTriangle, ArrowLeft, UserX, X } from 'lucide-react';
import { useState } from 'react';
import type { PlayerPublicState } from '@local-games/shared';

interface KickDialogProps {
  player: PlayerPublicState | null;
  onClose: () => void;
  onConfirmKick: (playerId: string) => void;
}

export function KickDialog({ player, onClose, onConfirmKick }: KickDialogProps) {
  const [confirming, setConfirming] = useState(false);

  if (!player) return null;

  const handleClose = () => {
    setConfirming(false);
    onClose();
  };

  const handleConfirm = () => {
    const id = player.id;
    setConfirming(false);
    onConfirmKick(id);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Ações para ${player.name}`}
      onClick={handleClose}
    >
      <div
        className="w-full max-w-sm rounded-3xl border border-slate-700 bg-slate-900 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
              {confirming ? 'Confirmação Final' : 'Ações do Jogador'}
            </p>
            <h3 className="mt-1 text-xl font-bold text-white">{player.name}</h3>
            <p className="text-sm text-slate-400">
              Fila #{player.orderIndex + 1} · {player.score}{' '}
              {player.score === 1 ? 'ponto' : 'pontos'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-xl border border-slate-700 bg-slate-800 p-2 text-slate-300 transition hover:bg-slate-700 hover:text-white"
            aria-label="Fechar diálogo"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!confirming ? (
          <div className="mt-6 flex flex-col gap-3">
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-base font-semibold text-rose-300 transition hover:bg-rose-500/25"
            >
              <UserX className="h-5 w-5" />
              Expulsar (Kick)
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="w-full rounded-2xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm font-medium text-slate-200 transition hover:bg-slate-700"
            >
              Cancelar
            </button>
          </div>
        ) : (
          <div className="mt-5">
            <div className="flex gap-3 rounded-2xl border border-rose-500/40 bg-rose-950/50 p-3.5 text-sm text-rose-200">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
              <p>
                Tem certeza que deseja expulsar <strong>{player.name}</strong>? O jogador será
                desconectado imediatamente e a rodada será reavaliada.
              </p>
            </div>

            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleConfirm}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 px-4 py-3 text-base font-semibold text-white transition hover:bg-rose-500"
              >
                <UserX className="h-5 w-5" />
                Confirmar Expulsão
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm font-medium text-slate-200 transition hover:bg-slate-700"
              >
                <ArrowLeft className="h-4 w-4" />
                Voltar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

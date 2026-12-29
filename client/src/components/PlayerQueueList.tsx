import { CheckCircle2, Clock, Crown, WifiOff } from 'lucide-react';
import { GamePhase, type PlayerPublicState } from '@local-games/shared';

interface PlayerQueueListProps {
  players: PlayerPublicState[];
  phase: GamePhase;
  masterId: string | null;
  onSelectPlayer: (player: PlayerPublicState) => void;
  compact?: boolean;
}

export function PlayerQueueList({
  players,
  phase,
  masterId,
  onSelectPlayer,
  compact = false,
}: PlayerQueueListProps) {
  if (players.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/50 p-6 text-center text-sm text-slate-400">
        Aguardando jogadores entrarem pela rede local...
      </div>
    );
  }

  return (
    <ul className={compact ? 'grid gap-2.5 sm:grid-cols-2' : 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3'}>
      {players.map((player) => {
        const isMaster = phase !== GamePhase.LOBBY && player.id === masterId;
        const isMasterChoosing = phase === GamePhase.MASTER_CHOOSING && isMaster;
        const showConfirmed =
          (phase === GamePhase.PLAYERS_ANSWERING && (isMaster || player.hasSubmitted)) ||
          (phase === GamePhase.REVEAL_ANSWER && (isMaster || player.hasSubmitted));
        const showWaiting =
          phase === GamePhase.PLAYERS_ANSWERING && !isMaster && !player.hasSubmitted;
        const showScoreDelta = phase === GamePhase.SCORE_DISTRIBUTION && player.lastRoundPoints > 0;

        let cardClass =
          'border-slate-700/80 bg-slate-900/85 hover:border-slate-500 hover:bg-slate-800/90';

        if (isMasterChoosing) {
          cardClass = 'animate-master-highlight border-amber-400';
        } else if (showConfirmed && phase === GamePhase.PLAYERS_ANSWERING) {
          cardClass = 'border-emerald-500/60 bg-emerald-950/35 hover:border-emerald-400';
        } else if (showScoreDelta) {
          cardClass = 'border-emerald-400/70 bg-emerald-950/40 hover:border-emerald-300';
        }

        return (
          <li key={player.id}>
            <button
              type="button"
              onClick={() => onSelectPlayer(player)}
              className={`flex w-full items-center justify-between gap-3 rounded-2xl border-2 p-3.5 text-left transition ${cardClass}`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-800 font-mono text-sm font-bold text-slate-300">
                  {player.orderIndex + 1}
                </span>

                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-base font-semibold text-white">
                      {player.name}
                    </span>
                    {isMaster && (
                      <Crown className="h-4 w-4 shrink-0 text-amber-400" aria-label="Mestre" />
                    )}
                    {!player.connected && (
                      <WifiOff
                        className="h-3.5 w-3.5 shrink-0 text-rose-400"
                        aria-label="Desconectado"
                      />
                    )}
                  </div>

                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
                    {isMasterChoosing && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 font-medium text-amber-300">
                        <Crown className="h-3 w-3" />
                        Escolhendo...
                      </span>
                    )}

                    {showConfirmed && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 font-medium text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        Confirmado
                      </span>
                    )}

                    {showWaiting && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 font-medium text-slate-400">
                        <Clock className="h-3 w-3" />
                        Respondendo...
                      </span>
                    )}

                    {phase === GamePhase.LOBBY && (
                      <span
                        className={
                          player.connected ? 'text-emerald-400' : 'text-rose-400'
                        }
                      >
                        {player.connected ? 'Conectado' : 'Offline'}
                      </span>
                    )}

                    {phase === GamePhase.SCORE_DISTRIBUTION && !isMaster && (
                      <span className="truncate text-slate-300">
                        {player.lastAnswer ? `Resp: ${player.lastAnswer}` : 'Sem resposta'}
                      </span>
                    )}

                    {phase === GamePhase.SCORE_DISTRIBUTION && isMaster && (
                      <span className="text-amber-300">Mestre da rodada</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 flex-col items-end">
                <span className="font-mono text-2xl font-bold leading-none text-white">
                  {player.score}
                </span>
                {showScoreDelta ? (
                  <span className="mt-1 rounded-full bg-emerald-500 px-2 py-0.5 text-[11px] font-bold text-slate-950">
                    +{player.lastRoundPoints}
                  </span>
                ) : (
                  <span className="mt-0.5 text-[11px] text-slate-400">pts</span>
                )}
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

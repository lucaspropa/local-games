import { CheckCircle2, Clock, Crown, WifiOff } from 'lucide-react';
import { GamePhase, type PlayerPublicState } from '@local-games/shared';

interface PlayerQueueListProps {
  players: PlayerPublicState[];
  phase: GamePhase;
  masterId: string | null;
  onSelectPlayer?: (player: PlayerPublicState) => void;
  highlightPlayerId?: string | null;
  compact?: boolean;
  prominent?: boolean;
}

export function PlayerQueueList({
  players,
  phase,
  masterId,
  onSelectPlayer,
  highlightPlayerId = null,
  compact = false,
  prominent = false,
}: PlayerQueueListProps) {
  if (players.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/50 p-6 text-center text-sm text-slate-400">
        Aguardando jogadores entrarem pela rede local...
      </div>
    );
  }

  const interactive = typeof onSelectPlayer === 'function';

  const listClass = prominent
    ? 'grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3'
    : compact
      ? 'grid gap-2.5 sm:grid-cols-2'
      : 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3';

  return (
    <ul className={listClass}>
      {players.map((player) => {
        const isMaster = phase !== GamePhase.LOBBY && player.id === masterId;
        const isMasterChoosing = phase === GamePhase.MASTER_CHOOSING && isMaster;
        const isSelf = highlightPlayerId !== null && player.id === highlightPlayerId;
        const showConfirmed =
          (phase === GamePhase.PLAYERS_ANSWERING && (isMaster || player.hasSubmitted)) ||
          (phase === GamePhase.REVEAL_ANSWER && (isMaster || player.hasSubmitted));
        const showWaiting =
          phase === GamePhase.PLAYERS_ANSWERING && !isMaster && !player.hasSubmitted;
        const showScoreDelta = phase === GamePhase.SCORE_DISTRIBUTION && player.lastRoundPoints > 0;

        let cardClass = interactive
          ? 'border-slate-700/80 bg-slate-900/85 hover:border-slate-500 hover:bg-slate-800/90'
          : 'border-slate-700/80 bg-slate-900/85';

        if (isMasterChoosing) {
          cardClass = 'animate-master-highlight border-amber-400';
        } else if (showConfirmed && phase === GamePhase.PLAYERS_ANSWERING) {
          cardClass = interactive
            ? 'border-emerald-500/70 bg-emerald-950/35 hover:border-emerald-400'
            : 'border-emerald-500/70 bg-emerald-950/35';
        } else if (showScoreDelta) {
          cardClass = interactive
            ? 'border-emerald-400/70 bg-emerald-950/40 hover:border-emerald-300'
            : 'border-emerald-400/70 bg-emerald-950/40';
        } else if (isSelf) {
          cardClass = interactive
            ? 'border-indigo-500/60 bg-indigo-950/25 hover:border-indigo-400'
            : 'border-indigo-500/60 bg-indigo-950/25';
        }

        const rowSizeClass = prominent
          ? 'rounded-3xl p-5 sm:p-6 gap-4'
          : 'rounded-2xl p-3.5 gap-3';

        const badgeSizeClass = prominent
          ? 'h-12 w-12 rounded-2xl text-lg'
          : 'h-9 w-9 rounded-xl text-sm';

        const nameSizeClass = prominent
          ? 'text-xl font-bold sm:text-2xl'
          : 'text-base font-semibold';

        const pillSizeClass = prominent
          ? 'px-3 py-1 text-sm'
          : 'px-2 py-0.5 text-xs';

        const scoreSizeClass = prominent
          ? 'text-4xl font-black sm:text-5xl'
          : 'text-2xl font-bold';

        const rowContent = (
          <>
            <div className="flex min-w-0 items-center gap-3 sm:gap-4">
              <span
                className={`flex shrink-0 items-center justify-center bg-slate-800 font-mono font-bold text-slate-200 ${badgeSizeClass}`}
              >
                {player.orderIndex + 1}
              </span>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className={`truncate text-white ${nameSizeClass}`}>
                    {player.name}
                  </span>
                  {isSelf && (
                    <span className="shrink-0 rounded-full bg-indigo-500/25 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                      Você
                    </span>
                  )}
                  {isMaster && (
                    <Crown
                      className={
                        prominent
                          ? 'h-5 w-5 shrink-0 text-amber-400'
                          : 'h-4 w-4 shrink-0 text-amber-400'
                      }
                      aria-label="Mestre"
                    />
                  )}
                  {!player.connected && (
                    <WifiOff
                      className={
                        prominent
                          ? 'h-4 w-4 shrink-0 text-rose-400'
                          : 'h-3.5 w-3.5 shrink-0 text-rose-400'
                      }
                      aria-label="Desconectado"
                    />
                  )}
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {isMasterChoosing && (
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 font-semibold text-amber-300 ${pillSizeClass}`}
                    >
                      <Crown className={prominent ? 'h-4 w-4' : 'h-3 w-3'} />
                      Escolhendo...
                    </span>
                  )}

                  {showConfirmed && (
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 font-semibold text-emerald-300 ${pillSizeClass}`}
                    >
                      <CheckCircle2 className={prominent ? 'h-4 w-4' : 'h-3 w-3'} />
                      Confirmado
                    </span>
                  )}

                  {showWaiting && (
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full bg-slate-800 font-medium text-slate-300 ${pillSizeClass}`}
                    >
                      <Clock className={prominent ? 'h-4 w-4' : 'h-3 w-3'} />
                      Respondendo...
                    </span>
                  )}

                  {phase === GamePhase.LOBBY && (
                    <span
                      className={`text-xs font-medium ${
                        player.connected ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {player.connected ? 'Conectado' : 'Offline'}
                    </span>
                  )}

                  {phase === GamePhase.SCORE_DISTRIBUTION && !isMaster && (
                    <span
                      className={`truncate text-slate-200 ${prominent ? 'text-sm' : 'text-xs'}`}
                    >
                      {player.lastAnswer ? `Resp: ${player.lastAnswer}` : 'Sem resposta'}
                    </span>
                  )}

                  {phase === GamePhase.SCORE_DISTRIBUTION && isMaster && (
                    <span
                      className={`font-medium text-amber-300 ${prominent ? 'text-sm' : 'text-xs'}`}
                    >
                      Mestre da rodada
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-col items-end">
              <span className={`font-mono leading-none text-white ${scoreSizeClass}`}>
                {player.score}
              </span>
              {showScoreDelta ? (
                <span
                  className={`mt-1.5 rounded-full bg-emerald-500 font-bold text-slate-950 ${
                    prominent ? 'px-2.5 py-0.5 text-sm' : 'px-2 py-0.5 text-[11px]'
                  }`}
                >
                  +{player.lastRoundPoints}
                </span>
              ) : (
                <span className={`mt-1 text-slate-400 ${prominent ? 'text-xs' : 'text-[11px]'}`}>
                  pts
                </span>
              )}
            </div>
          </>
        );

        return (
          <li key={player.id}>
            {interactive ? (
              <button
                type="button"
                onClick={() => onSelectPlayer(player)}
                className={`flex w-full items-center justify-between border-2 text-left transition ${rowSizeClass} ${cardClass}`}
              >
                {rowContent}
              </button>
            ) : (
              <div
                className={`flex w-full items-center justify-between border-2 text-left ${rowSizeClass} ${cardClass}`}
              >
                {rowContent}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

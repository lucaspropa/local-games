import { Award, FastForward, Users } from 'lucide-react';
import {
  MostLikelyPhase,
  type MostLikelyConfig,
  type MostLikelyModeState,
  type RoomPlayer,
} from '@local-games/shared';
import { PlayerQueueList } from '../../components/PlayerQueueList.tsx';
import { useCountdown } from '../../hooks/useCountdown.ts';

interface MostLikelyHostViewProps {
  players: RoomPlayer[];
  config: MostLikelyConfig;
  modeState: MostLikelyModeState;
  onSelectPlayer: (player: RoomPlayer) => void;
  onHostAction: (type: string, payload?: unknown) => void;
}

export function MostLikelyHostView({
  players,
  config,
  modeState,
  onSelectPlayer,
  onHostAction,
}: MostLikelyHostViewProps) {
  const countdown = useCountdown(modeState.phaseEndsAt, config.revealDurationSec);
  const author = players.find((p) => p.id === modeState.authorId) ?? null;

  return (
    <>
      {modeState.phase === MostLikelyPhase.WRITING_PROMPT && (
        <section className="rounded-3xl border border-amber-400/50 bg-amber-500/10 p-6 text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-amber-300">
            Rodada {modeState.roundNumber}/{modeState.totalRounds}
          </p>
          <h2 className="mt-1 text-2xl font-black text-white">
            {author?.name ?? 'Autor'} está escrevendo a carta...
          </h2>
        </section>
      )}

      {modeState.phase === MostLikelyPhase.VOTING && (
        <section className="rounded-3xl border-2 border-indigo-400/60 bg-indigo-950/35 p-7 text-center shadow-2xl">
          <p className="text-xs font-bold uppercase tracking-widest text-indigo-300">
            Rodada {modeState.roundNumber}/{modeState.totalRounds}
            {modeState.promptCategory ? ` · ${modeState.promptCategory}` : ''}
          </p>
          <h2 className="mt-3 text-3xl font-black text-white sm:text-4xl">
            Quem é mais provável de {modeState.promptText}?
          </h2>
        </section>
      )}

      {modeState.phase === MostLikelyPhase.REVEAL && (
        <section className="rounded-3xl border-2 border-emerald-400/60 bg-emerald-950/25 p-6 shadow-2xl">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">
                Resultado · Rodada {modeState.roundNumber}/{modeState.totalRounds}
              </p>
              <h2 className="text-xl font-black text-white sm:text-2xl">
                Quem é mais provável de {modeState.promptText}?
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onHostAction('HOST_NEXT_ROUND')}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              <FastForward className="h-4 w-4" />
              {countdown.secondsLeft}s
            </button>
          </div>

          <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {modeState.voteTally.map((entry) => (
              <li
                key={entry.playerId}
                className={`flex items-center justify-between rounded-2xl border-2 px-4 py-3 ${
                  entry.isTop
                    ? 'border-amber-400 bg-amber-500/20'
                    : 'border-slate-700 bg-slate-950/70'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  {entry.isTop && <Award className="h-5 w-5 shrink-0 text-amber-300" />}
                  <span className="truncate text-lg font-extrabold text-white">
                    {entry.playerName}
                  </span>
                </div>
                <span className="font-mono text-2xl font-black text-amber-300">
                  {entry.votes}
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-400 transition-all duration-100"
              style={{ width: `${countdown.progressPct}%` }}
            />
          </div>
        </section>
      )}

      <section className="flex flex-1 flex-col justify-center">
        <div className="mb-4 flex items-center gap-2.5">
          <Users className="h-5 w-5 text-slate-400" />
          <h2 className="text-lg font-bold tracking-tight text-slate-200 sm:text-xl">
            Jogadores e Pontuação
          </h2>
        </div>

        <PlayerQueueList
          players={players}
          isPlaying
          masterId={modeState.authorId}
          onSelectPlayer={onSelectPlayer}
          prominent
        />
      </section>
    </>
  );
}

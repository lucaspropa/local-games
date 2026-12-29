import { FastForward, Users } from 'lucide-react';
import {
  NeverHaveIEverPhase,
  type NeverHaveIEverConfig,
  type NeverHaveIEverModeState,
  type RoomPlayer,
} from '@local-games/shared';
import { PlayerQueueList } from '../../components/PlayerQueueList.tsx';
import { useCountdown } from '../../hooks/useCountdown.ts';

interface NeverHaveIEverHostViewProps {
  players: RoomPlayer[];
  config: NeverHaveIEverConfig;
  modeState: NeverHaveIEverModeState;
  onSelectPlayer: (player: RoomPlayer) => void;
  onHostAction: (type: string, payload?: unknown) => void;
}

export function NeverHaveIEverHostView({
  players,
  config,
  modeState,
  onSelectPlayer,
  onHostAction,
}: NeverHaveIEverHostViewProps) {
  const countdown = useCountdown(modeState.phaseEndsAt, config.revealDurationSec);

  return (
    <>
      {modeState.phase === NeverHaveIEverPhase.WRITING && (
        <section className="rounded-3xl border border-amber-400/50 bg-amber-500/10 p-6 text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-amber-300">
            Ciclo {modeState.cycleNumber}/{modeState.totalCycles}
          </p>
          <h2 className="mt-1 text-2xl font-black text-white">
            Todos estão escrevendo frases anônimas...
          </h2>
        </section>
      )}

      {modeState.phase === NeverHaveIEverPhase.ANSWERING && (
        <section className="rounded-3xl border-2 border-indigo-400/60 bg-indigo-950/35 p-7 text-center shadow-2xl">
          <p className="text-xs font-bold uppercase tracking-widest text-indigo-300">
            Ciclo {modeState.cycleNumber}/{modeState.totalCycles} · Frase{' '}
            {modeState.statementIndex + 1}/{modeState.totalStatementsInCycle}
          </p>
          <h2 className="mt-3 text-3xl font-black text-white sm:text-4xl">
            Eu nunca {modeState.currentStatement}
          </h2>
        </section>
      )}

      {modeState.phase === NeverHaveIEverPhase.REVEAL && (
        <section className="rounded-3xl border-2 border-emerald-400/60 bg-emerald-950/25 p-6 text-center shadow-2xl">
          <div className="mb-3 flex justify-end">
            <button
              type="button"
              onClick={() => onHostAction('HOST_NEXT_STATEMENT')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              <FastForward className="h-3.5 w-3.5" />
              {countdown.secondsLeft}s
            </button>
          </div>

          <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">
            Eu nunca {modeState.currentStatement}
          </p>
          <p className="mt-3 font-mono text-5xl font-black text-white">
            {modeState.haveDoneCount}
          </p>
          <p className="text-sm font-semibold text-emerald-200">
            {modeState.haveDoneCount === 1 ? 'pessoa já fez' : 'pessoas já fizeram'}
          </p>

          {modeState.showResponders && modeState.haveDonePlayerNames.length > 0 && (
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {modeState.haveDonePlayerNames.map((name) => (
                <span
                  key={name}
                  className="rounded-full border border-emerald-400/50 bg-emerald-500/20 px-3 py-1 text-sm font-bold text-emerald-200"
                >
                  {name}
                </span>
              ))}
            </div>
          )}

          <div className="mx-auto mt-5 h-2 w-full max-w-md overflow-hidden rounded-full bg-slate-800">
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
          onSelectPlayer={onSelectPlayer}
          prominent
        />
      </section>
    </>
  );
}

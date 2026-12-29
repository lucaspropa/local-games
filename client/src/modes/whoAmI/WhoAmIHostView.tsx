import { CheckCircle2, Flag, Users } from 'lucide-react';
import {
  WhoAmIPhase,
  type RoomPlayer,
  type WhoAmIModeState,
} from '@local-games/shared';
import { PlayerQueueList } from '../../components/PlayerQueueList.tsx';

interface WhoAmIHostViewProps {
  players: RoomPlayer[];
  modeState: WhoAmIModeState;
  onSelectPlayer: (player: RoomPlayer) => void;
  onHostAction: (type: string, payload?: unknown) => void;
}

export function WhoAmIHostView({
  players,
  modeState,
  onSelectPlayer,
  onHostAction,
}: WhoAmIHostViewProps) {
  return (
    <>
      {modeState.phase === WhoAmIPhase.ASSIGNING && (
        <section className="rounded-3xl border border-amber-400/50 bg-amber-500/10 p-6 text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-amber-300">
            Fase 1 · Definindo identidades
          </p>
          <p className="mt-2 font-mono text-4xl font-black text-white">
            {modeState.assignedCount} / {modeState.totalCount}
          </p>
          <p className="mt-1 text-sm text-slate-300">identidades preenchidas</p>
        </section>
      )}

      {modeState.phase === WhoAmIPhase.APPROVING && (
        <section className="rounded-3xl border border-indigo-400/50 bg-indigo-950/30 p-6 text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-indigo-300">
            Fase 2 · Aprovação por pares
          </p>
          <p className="mt-2 font-mono text-4xl font-black text-white">
            {modeState.approvedCount} / {modeState.totalCount}
          </p>
          <p className="mt-1 text-sm text-slate-300">
            propostas aprovadas
            {modeState.revisionCount > 0 ? ` · ${modeState.revisionCount} em revisão` : ''}
          </p>
        </section>
      )}

      {modeState.phase === WhoAmIPhase.PLAYING && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-emerald-400/50 bg-emerald-950/25 p-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">
              Partida em andamento
            </p>
            <p className="mt-1 flex items-center gap-2 font-mono text-3xl font-black text-white">
              <CheckCircle2 className="h-7 w-7 text-emerald-400" />
              {modeState.discoveredCount} / {modeState.totalCount} descobriram
            </p>
          </div>

          <button
            type="button"
            onClick={() => onHostAction('HOST_END_GAME')}
            className="inline-flex items-center gap-2 rounded-2xl bg-amber-400 px-5 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-amber-300"
          >
            <Flag className="h-4 w-4" />
            Encerrar e revelar todos
          </button>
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

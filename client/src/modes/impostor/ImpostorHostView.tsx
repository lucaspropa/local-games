import { FastForward, Users, Vote } from 'lucide-react';
import {
  ImpostorPhase,
  type ImpostorModeState,
  type RoomPlayer,
} from '@local-games/shared';
import { PlayerQueueList } from '../../components/PlayerQueueList.tsx';
import { useCountdown } from '../../hooks/useCountdown.ts';

interface ImpostorHostViewProps {
  players: RoomPlayer[];
  modeState: ImpostorModeState;
  onSelectPlayer: (player: RoomPlayer) => void;
  onHostAction: (type: string, payload?: unknown) => void;
}

export function ImpostorHostView({
  players,
  modeState,
  onSelectPlayer,
  onHostAction,
}: ImpostorHostViewProps) {
  const countdown = useCountdown(modeState.phaseEndsAt, 7);
  const caughtPlayer = players.find((p) => p.id === modeState.caughtImpostorId) ?? null;

  return (
    <>
      {modeState.phase === ImpostorPhase.REVEAL_ROLE && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-indigo-400/50 bg-indigo-950/30 p-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-indigo-300">
              Rodada {modeState.roundNumber}/{modeState.totalRounds}
            </p>
            <h2 className="mt-1 text-2xl font-black text-white">
              Jogadores vendo seus papéis...
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onHostAction('HOST_START_DISCUSSION')}
            className="inline-flex items-center gap-2 rounded-2xl bg-indigo-500 px-5 py-3 text-sm font-bold text-white transition hover:bg-indigo-400"
          >
            <FastForward className="h-4 w-4" />
            Iniciar discussão
          </button>
        </section>
      )}

      {modeState.phase === ImpostorPhase.CLUES_AND_DISCUSSION && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-amber-400/50 bg-amber-500/10 p-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-amber-300">
              Discussão em voz alta · Rodada {modeState.roundNumber}/{modeState.totalRounds}
            </p>
            <h2 className="mt-1 text-2xl font-black text-white">
              Pedidos para votação: {modeState.votingRequestsCount}/
              {modeState.votingRequestsNeeded}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onHostAction('HOST_OPEN_VOTING')}
            className="inline-flex items-center gap-2 rounded-2xl bg-amber-400 px-5 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-amber-300"
          >
            <Vote className="h-4 w-4" />
            Abrir votação
          </button>
        </section>
      )}

      {modeState.phase === ImpostorPhase.VOTING && (
        <section className="rounded-3xl border border-rose-400/50 bg-rose-950/30 p-6 text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-rose-300">
            Votação secreta
          </p>
          <h2 className="mt-1 text-2xl font-black text-white">Quem é o Impostor?</h2>
        </section>
      )}

      {modeState.phase === ImpostorPhase.IMPOSTOR_GUESS && (
        <section className="rounded-3xl border-2 border-amber-400/70 bg-amber-500/15 p-6 text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-amber-300">
            Impostor descoberto!
          </p>
          <h2 className="mt-1 text-3xl font-black text-white">
            {caughtPlayer?.name ?? 'Impostor'} tem 1 chance para adivinhar a palavra!
          </h2>
        </section>
      )}

      {modeState.phase === ImpostorPhase.ROUND_RESULT && (
        <section className="rounded-3xl border-2 border-emerald-400/60 bg-emerald-950/30 p-6 shadow-2xl">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">
                Fim da Rodada {modeState.roundNumber}/{modeState.totalRounds}
              </p>
              <h2 className="text-3xl font-black text-white">
                {modeState.outcome === 'IMPOSTOR_GUESSED'
                  ? 'O Impostor acertou a palavra!'
                  : modeState.outcome === 'IMPOSTOR_ESCAPED'
                    ? 'O Impostor escapou!'
                    : 'Os inocentes venceram!'}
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

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-700 bg-slate-950/80 p-4">
              <p className="text-xs uppercase text-slate-400">Palavra secreta</p>
              <p className="mt-1 text-2xl font-black text-amber-300">
                {modeState.secretWord ?? '—'}
              </p>
              <p className="text-xs text-slate-400">{modeState.categoryHint}</p>
            </div>
            <div className="rounded-2xl border border-slate-700 bg-slate-950/80 p-4">
              <p className="text-xs uppercase text-slate-400">Impostor(es)</p>
              <p className="mt-1 text-2xl font-black text-rose-300">
                {modeState.impostorIds
                  .map((id) => players.find((p) => p.id === id)?.name)
                  .filter(Boolean)
                  .join(', ')}
              </p>
              {modeState.impostorGuess && (
                <p className="mt-1 text-xs text-slate-300">
                  Palpite: <strong>{modeState.impostorGuess}</strong>
                </p>
              )}
            </div>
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
          masterId={modeState.caughtImpostorId}
          onSelectPlayer={onSelectPlayer}
          prominent
        />
      </section>
    </>
  );
}

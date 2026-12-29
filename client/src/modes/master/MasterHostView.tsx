import { Users } from 'lucide-react';
import {
  MasterPhase,
  type MasterConfig,
  type MasterModeState,
  type RoomPlayer,
} from '@local-games/shared';
import { PlayerQueueList } from '../../components/PlayerQueueList.tsx';
import { useCountdown } from '../../hooks/useCountdown.ts';

interface MasterHostViewProps {
  players: RoomPlayer[];
  config: MasterConfig;
  modeState: MasterModeState;
  onSelectPlayer: (player: RoomPlayer) => void;
}

export function MasterHostView({
  players,
  config,
  modeState,
  onSelectPlayer,
}: MasterHostViewProps) {
  const currentMaster = players.find((p) => p.id === modeState.masterId) ?? null;
  const phaseDurationSec =
    modeState.phase === MasterPhase.REVEAL_ANSWER
      ? config.revealDurationSec
      : config.scoreDurationSec;
  const countdown = useCountdown(modeState.phaseEndsAt, phaseDurationSec);

  return (
    <>
      {modeState.phase === MasterPhase.REVEAL_ANSWER && (
        <section className="rounded-3xl border-2 border-indigo-400/60 bg-indigo-950/35 p-8 text-center shadow-2xl">
          <p className="text-xs font-bold uppercase tracking-widest text-indigo-300">
            Resposta Oficial do Mestre ({currentMaster?.name})
          </p>
          <div className="mt-4 inline-block min-w-44 rounded-3xl bg-white px-8 py-5 text-4xl font-black text-slate-950 shadow-xl sm:text-5xl">
            {modeState.revealedAnswer ?? '—'}
          </div>
          <div className="mx-auto mt-6 max-w-md">
            <div className="mb-1 flex justify-between text-xs text-slate-300">
              <span>Calculando pontuação em breve...</span>
              <span className="font-mono">{countdown.secondsLeft}s</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-indigo-400 transition-all duration-100"
                style={{ width: `${countdown.progressPct}%` }}
              />
            </div>
          </div>
        </section>
      )}

      {modeState.phase === MasterPhase.SCORE_DISTRIBUTION && (
        <section className="rounded-3xl border-2 border-emerald-400/60 bg-emerald-950/35 p-6 text-center shadow-2xl">
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">
            Pontuação da Rodada
          </p>
          <h2 className="mt-1 text-2xl font-extrabold text-white">
            {modeState.winnersOfRound.length === 0
              ? 'Ninguém acertou desta vez!'
              : `${modeState.winnersOfRound.length} ${
                  modeState.winnersOfRound.length === 1
                    ? 'jogador acertou'
                    : 'jogadores acertaram'
                }!`}
          </h2>
          <p className="mt-1.5 text-sm text-emerald-100/80">
            Resposta do Mestre:{' '}
            <strong className="rounded-lg bg-white/15 px-2 py-0.5 text-white">
              {modeState.revealedAnswer ?? '—'}
            </strong>
          </p>
          <div className="mx-auto mt-5 max-w-md">
            <div className="mb-1 flex justify-between text-xs text-slate-300">
              <span>Próxima rodada em</span>
              <span className="font-mono">{countdown.secondsLeft}s</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all duration-100"
                style={{ width: `${countdown.progressPct}%` }}
              />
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
          masterId={modeState.masterId}
          showLastAnswer={modeState.phase === MasterPhase.SCORE_DISTRIBUTION}
          onSelectPlayer={onSelectPlayer}
          prominent
        />
      </section>
    </>
  );
}

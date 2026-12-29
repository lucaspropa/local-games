import { FastForward, Sparkles, Users } from 'lucide-react';
import {
  WavelengthPhase,
  type RoomPlayer,
  type WavelengthConfig,
  type WavelengthModeState,
} from '@local-games/shared';
import { PlayerQueueList } from '../../components/PlayerQueueList.tsx';
import { useCountdown } from '../../hooks/useCountdown.ts';
import { SpectrumBar } from './SpectrumBar.tsx';

interface WavelengthHostViewProps {
  players: RoomPlayer[];
  config: WavelengthConfig;
  modeState: WavelengthModeState;
  onSelectPlayer: (player: RoomPlayer) => void;
  onHostAction: (type: string, payload?: unknown) => void;
}

export function WavelengthHostView({
  players,
  config,
  modeState,
  onSelectPlayer,
  onHostAction,
}: WavelengthHostViewProps) {
  const countdown = useCountdown(modeState.phaseEndsAt, config.revealDurationSec);
  const currentMaster = players.find((p) => p.id === modeState.masterId) ?? null;

  return (
    <>
      <section className="rounded-3xl border-2 border-indigo-400/50 bg-slate-900/90 p-6 shadow-2xl">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-indigo-300">
              Rodada {modeState.roundNumber} · Mestre: {currentMaster?.name ?? '—'}
            </p>
            {modeState.clue ? (
              <h2 className="mt-1 text-2xl font-black text-white">
                Dica: &ldquo;{modeState.clue}&rdquo;
              </h2>
            ) : (
              <h2 className="mt-1 text-xl font-bold text-slate-300">
                {modeState.phase === WavelengthPhase.MASTER_CLUE
                  ? 'Aguardando dica do Mestre...'
                  : 'Dica falada em voz alta'}
              </h2>
            )}
          </div>

          {modeState.phase === WavelengthPhase.REVEAL && (
            <button
              type="button"
              onClick={() => onHostAction('HOST_NEXT_ROUND')}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              <FastForward className="h-4 w-4" />
              Próxima ({countdown.secondsLeft}s)
            </button>
          )}
        </div>

        <SpectrumBar
          leftLabel={modeState.leftLabel}
          rightLabel={modeState.rightLabel}
          target={modeState.target}
          results={modeState.results}
        />

        {modeState.phase === WavelengthPhase.REVEAL && (
          <div className="mt-4 space-y-3">
            {modeState.masterBonusAwarded && (
              <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-3 py-1 text-xs font-bold text-amber-300">
                <Sparkles className="h-3.5 w-3.5" />
                Bônus de Sintonia: {currentMaster?.name} ganhou +2 pts!
              </div>
            )}

            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {modeState.results.map((r) => (
                <li
                  key={r.playerId}
                  className="flex items-center justify-between rounded-2xl border border-slate-700 bg-slate-950/80 px-4 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-white">{r.playerName}</p>
                    <p className="text-xs text-slate-400">
                      Palpite {r.guess} (dist. {r.diff})
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-mono text-sm font-black ${
                      r.points >= 4
                        ? 'bg-emerald-400 text-slate-950'
                        : r.points >= 3
                          ? 'bg-amber-400 text-slate-950'
                          : r.points >= 1
                            ? 'bg-sky-400 text-slate-950'
                            : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    +{r.points}
                  </span>
                </li>
              ))}
            </ul>

            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all duration-100"
                style={{ width: `${countdown.progressPct}%` }}
              />
            </div>
          </div>
        )}
      </section>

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
          onSelectPlayer={onSelectPlayer}
          prominent
        />
      </section>
    </>
  );
}

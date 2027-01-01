import { AlertTriangle, CheckCircle2, Clock, FastForward, Hand, Users } from 'lucide-react';
import {
  StopPhase,
  type RoomPlayer,
  type StopConfig,
  type StopModeState,
} from '@local-games/shared';
import { PlayerQueueList } from '../../components/PlayerQueueList.tsx';
import { useCountdown } from '../../hooks/useCountdown.ts';

interface StopHostViewProps {
  players: RoomPlayer[];
  config: StopConfig;
  modeState: StopModeState;
  onSelectPlayer: (player: RoomPlayer) => void;
  onHostAction: (type: string, payload?: unknown) => void;
}

export function StopHostView({
  players,
  config,
  modeState,
  onSelectPlayer,
  onHostAction,
}: StopHostViewProps) {
  const durationSec =
    modeState.phase === StopPhase.WRITING
      ? config.roundDurationSec
      : modeState.phase === StopPhase.COLLECTING
        ? 2
        : modeState.phase === StopPhase.AUDITING
          ? config.auditCategoryDurationSec
          : 8;
  const countdown = useCountdown(modeState.phaseEndsAt, durationSec);
  const currentCategory = modeState.categories[modeState.auditCategoryIndex] ?? '';
  const stoppedByPlayer = modeState.stoppedByPlayerId
    ? (players.find((p) => p.id === modeState.stoppedByPlayerId) ?? null)
    : null;

  return (
    <>
      {modeState.phase === StopPhase.WRITING && (
        <section className="flex flex-col items-center gap-4 rounded-3xl border-2 border-indigo-400/50 bg-indigo-950/30 p-6 text-center shadow-2xl">
          <div className="flex flex-wrap items-center justify-center gap-6">
            <div className="flex h-24 w-24 items-center justify-center rounded-3xl bg-amber-400 font-mono text-6xl font-black text-slate-950 shadow-xl">
              {modeState.letter}
            </div>
            <div className="text-left">
              <p className="text-xs font-bold uppercase tracking-widest text-indigo-300">
                Rodada {modeState.roundNumber} / {modeState.totalRounds}
              </p>
              <p className="font-mono text-4xl font-black text-white">
                {countdown.secondsLeft}s
              </p>
              <button
                type="button"
                onClick={() => onHostAction('HOST_END_WRITING')}
                className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/20 px-3 py-1.5 text-xs font-bold text-rose-200 transition hover:bg-rose-500/30"
              >
                <FastForward className="h-3.5 w-3.5" />
                Encerrar escrita
              </button>
            </div>
          </div>

          <div className="h-2.5 w-full max-w-xl overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-amber-400 transition-all duration-100"
              style={{ width: `${countdown.progressPct}%` }}
            />
          </div>

          <div className="flex flex-wrap justify-center gap-2">
            {modeState.categories.map((cat) => (
              <span
                key={cat}
                className="rounded-full border border-slate-700 bg-slate-900/90 px-3 py-1 text-xs font-semibold text-slate-200"
              >
                {cat}
              </span>
            ))}
          </div>
        </section>
      )}

      {modeState.phase === StopPhase.COLLECTING && (
        <section className="flex flex-col items-center gap-3 rounded-3xl border-2 border-rose-400/60 bg-rose-950/30 p-8 text-center shadow-2xl">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-500 text-white shadow-lg shadow-rose-500/30">
            <Hand className="h-8 w-8" />
          </div>
          <p className="text-xs font-bold uppercase tracking-widest text-rose-300">
            Rodada {modeState.roundNumber} / {modeState.totalRounds} · Letra {modeState.letter}
          </p>
          <h2 className="text-3xl font-black text-white">
            {stoppedByPlayer ? `STOP! ${stoppedByPlayer.name} pediu STOP!` : 'Tempo esgotado!'}
          </h2>
          <p className="text-sm text-slate-300">
            Registrando as respostas de todos os jogadores...
          </p>
        </section>
      )}

      {modeState.phase === StopPhase.AUDITING && (
        <section className="rounded-3xl border-2 border-amber-400/50 bg-slate-900/90 p-6 shadow-2xl">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-amber-300">
                Auditoria anônima {modeState.auditCategoryIndex + 1}/{modeState.categories.length} ·
                Letra {modeState.letter}
              </p>
              <h2 className="text-3xl font-black text-white">{currentCategory}</h2>
            </div>

            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-700 bg-slate-950 px-3.5 py-2 font-mono text-lg font-black text-white">
                <Clock className="h-4 w-4 text-amber-300" />
                {countdown.secondsLeft}s
              </span>
              <button
                type="button"
                onClick={() => onHostAction('HOST_ADVANCE_AUDIT')}
                className="inline-flex items-center gap-2 rounded-2xl bg-indigo-500 px-5 py-3 text-sm font-bold text-white transition hover:bg-indigo-400"
              >
                <FastForward className="h-4 w-4" />
                Avançar categoria
              </button>
            </div>
          </div>

          <div className="mb-4 h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-amber-400 transition-all duration-100"
              style={{ width: `${countdown.progressPct}%` }}
            />
          </div>

          {modeState.auditEntries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/60 p-6 text-center text-sm text-slate-400">
              Nenhuma resposta enviada nesta categoria.
            </div>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {modeState.auditEntries.map((entry) => (
                <li
                  key={entry.answerKey}
                  className={`rounded-2xl border-2 p-4 ${
                    entry.invalidated
                      ? 'border-rose-500/70 bg-rose-950/40'
                      : 'border-slate-700 bg-slate-950/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {entry.count > 1 && (
                        <span className="rounded-full bg-slate-800 px-2.5 py-0.5 font-mono text-xs font-bold text-slate-300">
                          x{entry.count}
                        </span>
                      )}
                    </div>
                    {entry.invalidated ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-xs font-bold text-rose-300">
                        <AlertTriangle className="h-3 w-3" />
                        Inválida
                      </span>
                    ) : entry.contestCount > 0 ? (
                      <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-bold text-amber-300">
                        {entry.contestCount}/{entry.contestThreshold}
                      </span>
                    ) : null}
                  </div>
                  <p
                    className={`mt-1 text-2xl font-extrabold ${
                      entry.invalidated ? 'text-rose-300 line-through' : 'text-white'
                    }`}
                  >
                    {entry.answer}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {modeState.phase === StopPhase.ROUND_SUMMARY && (
        <section className="rounded-3xl border-2 border-emerald-400/50 bg-emerald-950/25 p-6 shadow-2xl">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">
                Resumo da Rodada {modeState.roundNumber} · Letra {modeState.letter}
              </p>
              <h2 className="text-2xl font-black text-white">Pontos da rodada</h2>
            </div>
            <button
              type="button"
              onClick={() => onHostAction('HOST_NEXT_ROUND')}
              className="inline-flex items-center gap-2 rounded-2xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              <CheckCircle2 className="h-4 w-4" />
              {modeState.roundNumber >= modeState.totalRounds
                ? 'Ver Pódio'
                : `Próxima (${countdown.secondsLeft}s)`}
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {modeState.roundSummary.map((entry) => (
              <div
                key={entry.playerId}
                className="rounded-2xl border border-slate-700 bg-slate-950/80 p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white">{entry.playerName}</span>
                  <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-mono text-sm font-bold text-emerald-300">
                    +{entry.totalPoints}
                  </span>
                </div>
                <ul className="mt-2.5 space-y-1 text-xs">
                  {entry.items.map((item) => (
                    <li key={item.category} className="flex items-center justify-between gap-2">
                      <span className="truncate text-slate-400">
                        {item.category}:{' '}
                        <strong
                          className={
                            item.status === 'contested'
                              ? 'text-rose-300 line-through'
                              : item.status === 'empty'
                                ? 'text-slate-600'
                                : 'text-slate-100'
                          }
                        >
                          {item.answer || '—'}
                        </strong>
                      </span>
                      <span className="shrink-0 font-mono font-bold text-slate-200">
                        +{item.points}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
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

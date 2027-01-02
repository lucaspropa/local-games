import {
  AlertTriangle,
  Crosshair,
  Flame,
  Shield,
  Skull,
  Square,
  Swords,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import {
  TetrizPhase,
  type RoomPlayer,
  type TetrizConfig,
  type TetrizModeState,
} from '@local-games/shared';
import { useCountdown } from '../../hooks/useCountdown.ts';
import { TetrizBoard } from './TetrizBoard.tsx';
import { TETRIZ_TARGET_OPTIONS } from './tetrizLogic.ts';

interface TetrizHostViewProps {
  players: RoomPlayer[];
  config: TetrizConfig;
  modeState: TetrizModeState;
  onSelectPlayer: (player: RoomPlayer) => void;
  onHostAction: (type: string, payload?: unknown) => void;
}

export function TetrizHostView({
  players,
  config,
  modeState,
  onSelectPlayer,
  onHostAction,
}: TetrizHostViewProps) {
  const countdown = useCountdown(modeState.phaseEndsAt, 3);
  const aliveCount = modeState.boards.filter((b) => b.alive).length;
  const totalCount = modeState.boards.length;

  const getTargetLabel = (mode: string) =>
    TETRIZ_TARGET_OPTIONS.find((opt) => opt.id === mode)?.label ?? mode;

  const boardGridClass =
    totalCount === 1
      ? 'mx-auto grid w-full max-w-md grid-cols-1 gap-4'
      : totalCount === 2
        ? 'mx-auto grid w-full max-w-3xl grid-cols-2 gap-5'
        : totalCount <= 4
          ? 'grid grid-cols-2 gap-4 lg:grid-cols-4'
          : 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5';

  if (modeState.phase === TetrizPhase.COUNTDOWN) {
    return (
      <section className="flex flex-col items-center gap-6 rounded-3xl border-2 border-cyan-400/50 bg-slate-900/90 p-8 text-center shadow-2xl">
        <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-4 py-1 text-xs font-bold uppercase tracking-widest text-cyan-200">
          {modeState.isSolo ? <Trophy className="h-4 w-4" /> : <Swords className="h-4 w-4" />}
          {modeState.isSolo ? 'Tetriz Solo' : 'Tetriz Arena'}
        </div>

        <div className="flex h-32 w-32 items-center justify-center rounded-3xl border-2 border-cyan-300/70 bg-cyan-500/20 font-mono text-7xl font-black text-white shadow-xl shadow-cyan-500/20">
          {Math.max(1, countdown.secondsLeft)}
        </div>

        <div>
          <h2 className="text-2xl font-black text-white">Prepare-se!</h2>
          <p className="mt-1 text-sm text-slate-300">
            Nível inicial <span className="font-mono font-bold text-cyan-300">{config.startLevel}</span>
            {modeState.isSolo && config.soloGoalLines > 0
              ? ` • Meta: ${config.soloGoalLines} linhas`
              : modeState.isSolo
                ? ' • Modo infinito'
                : ` • ${totalCount} jogadores na arena`}
          </p>
        </div>

        <div className="grid w-full max-w-2xl gap-2.5 text-left sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-700/80 bg-slate-950/70 p-3">
            <p className="flex items-center gap-1.5 text-xs font-bold text-rose-300">
              <Zap className="h-3.5 w-3.5" /> Ataques
            </p>
            <p className="mt-1 text-xs text-slate-300">
              {config.garbageOnDouble ? '2L → +1 • ' : ''}3L → +2 • 4L → +4 • B2B → +1
            </p>
          </div>
          <div className="rounded-2xl border border-slate-700/80 bg-slate-950/70 p-3">
            <p className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
              <Flame className="h-3.5 w-3.5" /> Combos
            </p>
            <p className="mt-1 text-xs text-slate-300">
              {config.comboBonus
                ? 'Limpezas seguidas enviam +1, +1, +2, +3 lixo.'
                : 'Bônus de lixo por combo desativado.'}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-700/80 bg-slate-950/70 p-3">
            <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
              <Shield className="h-3.5 w-3.5" /> Defesa
            </p>
            <p className="mt-1 text-xs text-slate-300">
              {config.cancelGarbage
                ? 'Limpe linhas para cancelar lixo pendente.'
                : 'Cancelamento de lixo desativado.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap justify-center gap-2">
          {players.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectPlayer(p)}
              className="rounded-full border border-slate-700 bg-slate-800/80 px-3.5 py-1.5 text-xs font-semibold text-slate-100 transition hover:border-cyan-400"
            >
              {p.name}
            </button>
          ))}
        </div>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Top Arena Bar */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-800 bg-slate-900/85 px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-3 py-1 text-xs font-bold uppercase tracking-wider text-cyan-200">
            {modeState.isSolo ? <Trophy className="h-3.5 w-3.5" /> : <Swords className="h-3.5 w-3.5" />}
            {modeState.isSolo ? 'Solo' : 'Arena'}
          </span>
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-200">
            <Users className="h-4 w-4 text-slate-400" />
            {aliveCount}/{totalCount} ativos
          </span>
          {modeState.isSolo && config.soloGoalLines > 0 && (
            <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-bold text-amber-200">
              Meta: {config.soloGoalLines} linhas
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => onHostAction('HOST_END_MATCH')}
          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/20 px-3.5 py-2 text-xs font-bold text-rose-200 transition hover:bg-rose-500/30"
        >
          <Square className="h-3.5 w-3.5" />
          Encerrar partida
        </button>
      </section>

      {/* Attack Ticker */}
      {!modeState.isSolo && modeState.recentAttacks.length > 0 && (
        <section className="flex flex-wrap items-center gap-2 rounded-2xl border border-rose-500/25 bg-rose-950/20 px-4 py-2">
          <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-rose-300">
            <Zap className="h-3.5 w-3.5" /> Ataques:
          </span>
          {[...modeState.recentAttacks].reverse().map((evt) => (
            <span
              key={evt.id}
              className="rounded-full border border-rose-400/30 bg-slate-900/90 px-2.5 py-0.5 text-xs font-semibold text-slate-200"
            >
              <span className="text-cyan-300">{evt.fromPlayerName}</span> →{' '}
              <span className="text-rose-300">{evt.toPlayerName}</span>{' '}
              <span className="font-mono font-bold text-amber-300">+{evt.lines}</span>
              {evt.combo >= 1 && (
                <span className="ml-1 text-[10px] font-bold text-orange-300">
                  ({evt.combo + 1}x)
                </span>
              )}
            </span>
          ))}
        </section>
      )}

      {/* Arena Grid */}
      <section className={boardGridClass}>
        {modeState.boards.map((entry) => {
          const roomPlayer = players.find((p) => p.id === entry.playerId);
          const isCompact = totalCount > 2;
          const isDisconnected = roomPlayer ? !roomPlayer.connected : false;
          const isDanger = entry.alive && entry.stackHeight >= 15;

          return (
            <button
              key={entry.playerId}
              type="button"
              onClick={() => {
                if (roomPlayer) onSelectPlayer(roomPlayer);
              }}
              className={`flex flex-col gap-2.5 rounded-3xl border bg-slate-900/90 p-3 text-left transition hover:border-cyan-400/60 ${
                !entry.alive
                  ? 'border-slate-800/80 opacity-80'
                  : isDanger
                    ? 'border-rose-500/70 shadow-lg shadow-rose-500/15'
                    : entry.pendingGarbageCount > 0
                      ? 'border-amber-400/60'
                      : 'border-slate-800'
              }`}
            >
              {/* Player Header */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        isDisconnected
                          ? 'bg-slate-500'
                          : entry.alive
                            ? 'bg-emerald-400'
                            : 'bg-rose-500'
                      }`}
                    />
                    <span className="truncate text-sm font-bold text-white">
                      {entry.playerName}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-slate-400">
                    <span>Nv {entry.level}</span>
                    <span>•</span>
                    <span>{entry.lines}L</span>
                    {!modeState.isSolo && totalCount > 2 && entry.alive && (
                      <>
                        <span>•</span>
                        <span className="inline-flex items-center gap-0.5 font-sans text-slate-300">
                          <Crosshair className="h-3 w-3 text-cyan-400" />
                          {getTargetLabel(entry.targetMode)}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="text-right">
                  <p className="font-mono text-sm font-black text-cyan-300">
                    {entry.score.toLocaleString('pt-BR')}
                  </p>
                  {!modeState.isSolo && entry.kos > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-amber-300">
                      <Skull className="h-3 w-3" /> {entry.kos} KO
                    </span>
                  )}
                </div>
              </div>

              {/* Status Badges */}
              <div className="flex min-h-[20px] flex-wrap items-center gap-1.5">
                {entry.alive && entry.combo >= 1 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/20 px-2 py-0.5 text-[10px] font-black text-orange-300">
                    <Flame className="h-3 w-3" />
                    COMBO {entry.combo + 1}x
                  </span>
                )}
                {entry.alive && entry.pendingGarbageCount > 0 && (
                  <span className="inline-flex animate-pulse items-center gap-1 rounded-full bg-rose-500/25 px-2 py-0.5 text-[10px] font-black text-rose-200">
                    <AlertTriangle className="h-3 w-3" />+{entry.pendingGarbageCount} lixo
                  </span>
                )}
                {!entry.alive && entry.eliminatedOrder === null && (
                  <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-400">
                    Espectador
                  </span>
                )}
              </div>

              {/* Playfield */}
              <div className={`mx-auto w-full ${isCompact ? 'max-w-[165px]' : 'max-w-[260px]'}`}>
                <TetrizBoard
                  board={entry.board}
                  pendingGarbageLines={entry.pendingGarbageCount}
                  urgentGarbageLines={entry.pendingGarbageCount}
                  compact={isCompact}
                  eliminated={!entry.alive && entry.eliminatedOrder !== null}
                />
              </div>
            </button>
          );
        })}
      </section>
    </div>
  );
}

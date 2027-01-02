import {
  CheckCircle2,
  Clock,
  Coins,
  Crown,
  Flame,
  Heart,
  Play,
  Shield,
  Sparkles,
  Swords,
  Users,
  Wrench,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  RoguelitePhase,
  RogueliteVariant,
  type RogueliteConfig,
  type RogueliteModeState,
  type RoomPlayer,
} from '@local-games/shared';
import { BattleArena } from './BattleArena.tsx';

interface RogueliteHostViewProps {
  players: RoomPlayer[];
  config: RogueliteConfig;
  modeState: RogueliteModeState;
  onSelectPlayer: (player: RoomPlayer) => void;
  onHostAction: (type: string, payload?: unknown) => void;
}

export function RogueliteHostView({
  players,
  config,
  modeState,
  onSelectPlayer,
  onHostAction,
}: RogueliteHostViewProps) {
  const [selectedReplayIdx, setSelectedReplayIdx] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!modeState.phaseEndsAt) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [modeState.phaseEndsAt]);

  const secondsLeft = modeState.phaseEndsAt
    ? Math.max(0, Math.ceil((modeState.phaseEndsAt - nowMs) / 1000))
    : null;

  const isBossWave =
    modeState.waveNumber > 0 &&
    (modeState.waveNumber === modeState.totalWaves ||
      (modeState.totalWaves >= 4 &&
        modeState.waveNumber === Math.ceil(modeState.totalWaves / 2)));

  const activeReplay =
    modeState.battleReplays[selectedReplayIdx] ?? modeState.battleReplays[0] ?? null;

  const findRoomPlayer = (playerId: string): RoomPlayer | undefined =>
    players.find((p) => p.id === playerId);

  const variantLabel = modeState.isSolo
    ? 'Solo'
    : modeState.variant === RogueliteVariant.COOP
      ? 'Co-op'
      : 'Arena Versus';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-800 bg-slate-900/90 p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-300">
            {modeState.phase === RoguelitePhase.WORKSHOP ? (
              <Wrench className="h-6 w-6" />
            ) : modeState.phase === RoguelitePhase.BATTLE ? (
              <Swords className="h-6 w-6" />
            ) : modeState.phase === RoguelitePhase.RELIC_DRAFT ? (
              <Sparkles className="h-6 w-6" />
            ) : (
              <Shield className="h-6 w-6" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-extrabold text-white">Legião Infinita</h2>
              <span className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-xs font-bold text-amber-200">
                {variantLabel}
              </span>
              <span
                className={`rounded-lg border px-2 py-0.5 text-xs font-semibold ${
                  modeState.metaUpgradesActive
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                    : 'border-slate-700 bg-slate-800 text-slate-300'
                }`}
              >
                {modeState.metaUpgradesActive ? 'Meta ativo' : 'Meta desativado'}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              {modeState.phase === RoguelitePhase.WORKSHOP
                ? `Oficina aberta (${config.totalWaves} ondas configuradas)`
                : `Onda ${modeState.waveNumber} de ${modeState.totalWaves}`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {modeState.variant === RogueliteVariant.COOP &&
            modeState.phase !== RoguelitePhase.WORKSHOP && (
              <div className="flex items-center gap-1.5 rounded-2xl border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-sm font-bold text-rose-200">
                <Heart className="h-4 w-4 fill-rose-400 text-rose-400" />
                {modeState.teamHearts}/{modeState.teamMaxHearts}
              </div>
            )}
          {secondsLeft !== null && (
            <div className="flex items-center gap-1.5 rounded-2xl border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-sm font-bold text-amber-300">
              <Clock className="h-4 w-4" />
              {secondsLeft}s
            </div>
          )}
        </div>
      </div>

      {modeState.phase === RoguelitePhase.WORKSHOP && (
        <div className="space-y-4">
          <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-amber-400" />
                <h3 className="text-base font-bold text-white">
                  Preparação na Oficina
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onHostAction('HOST_START_RUN')}
                className="inline-flex items-center gap-2 rounded-2xl bg-amber-500 px-4 py-2 text-sm font-bold text-slate-950 transition hover:bg-amber-400"
              >
                <Play className="h-4 w-4" />
                Iniciar Run Agora
              </button>
            </div>
            <p className="mb-4 text-sm text-slate-400">
              Os jogadores podem importar seus códigos de save e investir Essência em melhorias permanentes antes da Onda 1.
            </p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {modeState.playersSummary.map((summary) => {
                const roomPlayer = findRoomPlayer(summary.playerId);
                return (
                  <button
                    key={summary.playerId}
                    type="button"
                    onClick={() => roomPlayer && onSelectPlayer(roomPlayer)}
                    className={`flex items-center justify-between rounded-2xl border p-3.5 text-left transition ${
                      summary.ready
                        ? 'border-emerald-500/60 bg-emerald-500/10'
                        : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                    }`}
                  >
                    <div>
                      <p className="font-bold text-white">{summary.playerName}</p>
                      <p className="text-xs text-slate-400">
                        Meta: {summary.metaUpgradeCount} níveis
                      </p>
                    </div>
                    {summary.ready ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                    ) : (
                      <span className="rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-300">
                        Preparando
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {modeState.phase === RoguelitePhase.SHOP && (
        <div className="space-y-4">
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-3xl border p-4 ${
              isBossWave
                ? 'border-amber-400/60 bg-amber-500/10'
                : 'border-slate-800 bg-slate-900/80'
            }`}
          >
            <div className="flex items-center gap-3">
              {isBossWave ? (
                <Crown className="h-7 w-7 text-amber-400" />
              ) : (
                <Flame className="h-6 w-6 text-indigo-400" />
              )}
              <div>
                <h3 className="text-lg font-extrabold text-white">
                  {isBossWave
                    ? `Onda ${modeState.waveNumber} — CHEFE!`
                    : `Fase de Loja — Onda ${modeState.waveNumber}`}
                </h3>
                <p className="text-xs text-slate-300">
                  {modeState.lastWaveOutcome ??
                    'Jogadores estão comprando e posicionando suas legiões.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onHostAction('HOST_ADVANCE_PHASE')}
              className="inline-flex items-center gap-2 rounded-2xl bg-indigo-500 px-4 py-2 text-sm font-bold text-white transition hover:bg-indigo-400"
            >
              <Swords className="h-4 w-4" />
              Avançar para Batalha
            </button>
          </div>

          {modeState.variant === RogueliteVariant.COOP &&
            modeState.activeSynergies.length > 0 && (
              <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
                <span className="self-center text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Sinergias da Legião:
                </span>
                {modeState.activeSynergies.map((syn) => (
                  <span
                    key={syn.trait}
                    className={`rounded-xl border px-2.5 py-1 text-xs font-bold ${
                      syn.tier === 2
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : syn.tier === 1
                          ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                          : 'border-slate-700 bg-slate-950 text-slate-400'
                    }`}
                    title={syn.bonusText}
                  >
                    {syn.name} ({syn.count})
                  </span>
                ))}
              </div>
            )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {modeState.playersSummary.map((summary) => {
              const roomPlayer = findRoomPlayer(summary.playerId);
              return (
                <button
                  key={summary.playerId}
                  type="button"
                  onClick={() => roomPlayer && onSelectPlayer(roomPlayer)}
                  className={`rounded-2xl border p-4 text-left transition ${
                    !summary.alive
                      ? 'border-slate-800 bg-slate-950/40 opacity-50'
                      : summary.ready
                        ? 'border-emerald-500/60 bg-emerald-500/10'
                        : 'border-slate-800 bg-slate-900/80 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-bold text-white">
                      {summary.playerName}
                    </span>
                    {!summary.alive ? (
                      <span className="rounded-lg bg-rose-500/20 px-2 py-0.5 text-[11px] font-bold text-rose-300">
                        Eliminado
                      </span>
                    ) : summary.ready ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                    ) : (
                      <span className="rounded-lg bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-300">
                        Comprando
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-300">
                    <span className="inline-flex items-center gap-1 text-rose-300">
                      <Heart className="h-3.5 w-3.5" />
                      {summary.hearts}/{summary.maxHearts}
                    </span>
                    <span className="inline-flex items-center gap-1 text-amber-300">
                      <Coins className="h-3.5 w-3.5" />
                      {summary.gold}
                    </span>
                    <span>
                      Campo: {summary.boardCount}/{summary.maxBoardSlots}
                    </span>
                    <span>Relíquias: {summary.relicIds.length}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {modeState.phase === RoguelitePhase.BATTLE && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {modeState.lastWaveOutcome ? (
              <p className="rounded-2xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-bold text-amber-200">
                {modeState.lastWaveOutcome}
              </p>
            ) : (
              <div />
            )}
            <button
              type="button"
              onClick={() => onHostAction('HOST_ADVANCE_PHASE')}
              className="rounded-2xl bg-indigo-500 px-4 py-2 text-sm font-bold text-white transition hover:bg-indigo-400"
            >
              Avançar
            </button>
          </div>

          {modeState.battleReplays.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {modeState.battleReplays.map((replay, idx) => (
                <button
                  key={replay.id}
                  type="button"
                  onClick={() => setSelectedReplayIdx(idx)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                    (activeReplay?.id ?? '') === replay.id
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {replay.title}
                </button>
              ))}
            </div>
          )}

          {activeReplay && <BattleArena replay={activeReplay} />}
        </div>
      )}

      {modeState.phase === RoguelitePhase.RELIC_DRAFT && (
        <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-amber-400" />
              <h3 className="text-base font-bold text-white">
                Escolha de Relíquias
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onHostAction('HOST_ADVANCE_PHASE')}
              className="rounded-2xl bg-indigo-500 px-4 py-2 text-sm font-bold text-white transition hover:bg-indigo-400"
            >
              Avançar
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {modeState.playersSummary.map((summary) => {
              const roomPlayer = findRoomPlayer(summary.playerId);
              return (
                <button
                  key={summary.playerId}
                  type="button"
                  onClick={() => roomPlayer && onSelectPlayer(roomPlayer)}
                  className={`flex items-center justify-between rounded-2xl border p-3.5 text-left transition ${
                    !summary.alive
                      ? 'border-slate-800 bg-slate-950/40 opacity-50'
                      : summary.ready
                        ? 'border-emerald-500/60 bg-emerald-500/10'
                        : 'border-slate-800 bg-slate-950/70'
                  }`}
                >
                  <div>
                    <p className="font-bold text-white">{summary.playerName}</p>
                    <p className="text-xs text-slate-400">
                      Relíquias: {summary.relicIds.length}
                    </p>
                  </div>
                  {summary.alive && summary.ready ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                  ) : (
                    <span className="rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-300">
                      {summary.alive ? 'Escolhendo' : 'Eliminado'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

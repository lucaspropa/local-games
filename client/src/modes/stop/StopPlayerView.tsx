import { AlertTriangle, CheckCircle2, Clock, Hand, Users } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  StopPhase,
  type ActionResult,
  type RoomPlayer,
  type StopConfig,
  type StopModeState,
} from '@local-games/shared';
import { PlayerQueueList } from '../../components/PlayerQueueList.tsx';
import { useCountdown } from '../../hooks/useCountdown.ts';

const SYNC_INTERVAL_MS = 200;

interface StopPlayerViewProps {
  playerId: string;
  players: RoomPlayer[];
  config: StopConfig;
  modeState: StopModeState;
  connected: boolean;
  onAction: (
    type: string,
    payload: unknown,
    ack?: (res: ActionResult) => void,
  ) => void;
}

export function StopPlayerView(props: StopPlayerViewProps) {
  return <StopRoundView key={props.modeState.roundNumber} {...props} />;
}

function StopRoundView({
  playerId,
  players,
  config,
  modeState,
  connected,
  onAction,
}: StopPlayerViewProps) {
  const [draft, setDraft] = useState<Record<string, string>>(() => ({ ...modeState.myDraft }));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const draftRef = useRef<Record<string, string>>({ ...modeState.myDraft });
  const hasLocalEditsRef = useRef(false);
  const finalizedAckedRef = useRef(false);
  const lastSyncSentAtRef = useRef(0);
  const syncTimerRef = useRef<number | null>(null);

  const durationSec =
    modeState.phase === StopPhase.WRITING
      ? config.roundDurationSec
      : modeState.phase === StopPhase.COLLECTING
        ? 2
        : modeState.phase === StopPhase.AUDITING
          ? config.auditCategoryDurationSec
          : 8;
  const countdown = useCountdown(modeState.phaseEndsAt, durationSec);

  const clearSyncTimer = () => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearSyncTimer();
    };
  }, []);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (
        document.visibilityState === 'hidden' &&
        connected &&
        modeState.phase === StopPhase.WRITING &&
        hasLocalEditsRef.current
      ) {
        clearSyncTimer();
        lastSyncSentAtRef.current = Date.now();
        onAction('SYNC_DRAFT', { answers: { ...draftRef.current } });
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [connected, modeState.phase, onAction]);

  useEffect(() => {
    if (connected && modeState.phase === StopPhase.WRITING && hasLocalEditsRef.current) {
      clearSyncTimer();
      lastSyncSentAtRef.current = Date.now();
      onAction('SYNC_DRAFT', { answers: { ...draftRef.current } });
    }
  }, [connected, modeState.phase, onAction]);

  useEffect(() => {
    if (modeState.phase !== StopPhase.COLLECTING) {
      return;
    }
    clearSyncTimer();
    if (!connected || finalizedAckedRef.current) {
      return;
    }
    if (modeState.stoppedByPlayerId === playerId) {
      finalizedAckedRef.current = true;
      return;
    }

    const payload = hasLocalEditsRef.current ? { answers: { ...draftRef.current } } : {};
    onAction('FINALIZE_DRAFT', payload, (res) => {
      if (res.ok) {
        finalizedAckedRef.current = true;
      }
    });
  }, [connected, modeState.phase, modeState.stoppedByPlayerId, playerId, onAction]);

  const flushDraft = () => {
    clearSyncTimer();
    if (!connected || modeState.phase !== StopPhase.WRITING || !hasLocalEditsRef.current) {
      return;
    }
    lastSyncSentAtRef.current = Date.now();
    onAction('SYNC_DRAFT', { answers: { ...draftRef.current } });
  };

  const scheduleDraftSync = () => {
    if (!connected || modeState.phase !== StopPhase.WRITING) {
      return;
    }
    const elapsed = Date.now() - lastSyncSentAtRef.current;
    if (elapsed >= SYNC_INTERVAL_MS) {
      clearSyncTimer();
      lastSyncSentAtRef.current = Date.now();
      onAction('SYNC_DRAFT', { answers: { ...draftRef.current } });
      return;
    }
    if (syncTimerRef.current === null) {
      syncTimerRef.current = window.setTimeout(() => {
        syncTimerRef.current = null;
        lastSyncSentAtRef.current = Date.now();
        onAction('SYNC_DRAFT', { answers: { ...draftRef.current } });
      }, SYNC_INTERVAL_MS - elapsed);
    }
  };

  const handleDraftChange = (category: string, value: string) => {
    const next = { ...draftRef.current, [category]: value };
    draftRef.current = next;
    hasLocalEditsRef.current = true;
    setDraft(next);
    scheduleDraftSync();
  };

  const handleCallStop = () => {
    clearSyncTimer();
    setErrorMsg(null);
    setSubmitting(true);
    onAction('CALL_STOP', { answers: { ...draftRef.current } }, (res) => {
      setSubmitting(false);
      if (!res.ok && res.error) setErrorMsg(res.error);
    });
  };

  const handleToggleContest = (answerKey: string) => {
    setErrorMsg(null);
    onAction('TOGGLE_CONTEST', { answerKey }, (res) => {
      if (!res.ok && res.error) setErrorMsg(res.error);
    });
  };

  const handleConfirmAudit = () => {
    setErrorMsg(null);
    setSubmitting(true);
    onAction('CONFIRM_AUDIT', undefined, (res) => {
      setSubmitting(false);
      if (!res.ok && res.error) setErrorMsg(res.error);
    });
  };

  const me = players.find((p) => p.id === playerId) ?? null;
  const auditConfirmed = me?.status === 'confirmed';
  const currentCategory = modeState.categories[modeState.auditCategoryIndex] ?? '';
  const allFilled = modeState.categories.every((cat) => (draft[cat] ?? '').trim().length > 0);
  const canCallStop =
    allFilled ||
    (modeState.stopAvailableAt !== null &&
      countdown.remainingMs <= (config.roundDurationSec - config.minStopDelaySec) * 1000);
  const stoppedByPlayer = modeState.stoppedByPlayerId
    ? (players.find((p) => p.id === modeState.stoppedByPlayerId) ?? null)
    : null;
  const mySummary = modeState.roundSummary.find((s) => s.playerId === playerId) ?? null;

  return (
    <>
      {errorMsg && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-sm text-rose-200">
          {errorMsg}
        </div>
      )}

      {modeState.phase === StopPhase.WRITING && (
        <section className="flex flex-1 flex-col gap-4">
          <div className="flex items-center justify-between rounded-3xl border border-indigo-400/40 bg-indigo-950/30 px-4 py-3">
            <div className="flex items-center gap-3">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400 font-mono text-4xl font-black text-slate-950">
                {modeState.letter}
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-indigo-300">
                  Rodada {modeState.roundNumber}/{modeState.totalRounds}
                </p>
                <p className="text-sm font-semibold text-white">Letra sorteada</p>
              </div>
            </div>
            <span className="font-mono text-2xl font-black text-white">
              {countdown.secondsLeft}s
            </span>
          </div>

          <div className="flex flex-col gap-3 rounded-3xl border border-slate-800 bg-slate-900/90 p-4">
            {modeState.categories.map((category) => (
              <div key={category}>
                <label
                  htmlFor={`stop-cat-${category}`}
                  className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-400"
                >
                  {category}
                </label>
                <input
                  id={`stop-cat-${category}`}
                  type="text"
                  maxLength={60}
                  placeholder={`Com a letra ${modeState.letter}...`}
                  value={draft[category] ?? ''}
                  onChange={(e) => handleDraftChange(category, e.target.value)}
                  onBlur={flushDraft}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-base font-medium text-white placeholder-slate-600 outline-none focus:border-amber-400"
                />
              </div>
            ))}
          </div>

          <button
            type="button"
            disabled={submitting || !connected || !canCallStop}
            onClick={handleCallStop}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-rose-500 px-6 py-4 text-xl font-black tracking-wide text-white shadow-lg shadow-rose-500/25 transition hover:bg-rose-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
          >
            <Hand className="h-6 w-6" />
            STOP!
          </button>
        </section>
      )}

      {modeState.phase === StopPhase.COLLECTING && (
        <section className="flex flex-1 flex-col items-center justify-center gap-4">
          <div className="w-full rounded-3xl border-2 border-rose-400/60 bg-rose-950/30 p-6 text-center shadow-2xl">
            <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-500 text-white shadow-lg shadow-rose-500/30">
              <Hand className="h-8 w-8" />
            </div>
            <p className="text-xs font-bold uppercase tracking-widest text-rose-300">
              Rodada {modeState.roundNumber}/{modeState.totalRounds} · Letra {modeState.letter}
            </p>
            <h1 className="mt-1 text-2xl font-black text-white">
              {stoppedByPlayer ? `STOP! ${stoppedByPlayer.name} pediu STOP!` : 'Tempo esgotado!'}
            </h1>
            <p className="mt-2 text-sm text-slate-300">
              Registrando as respostas de todos os jogadores...
            </p>
          </div>
        </section>
      )}

      {modeState.phase === StopPhase.AUDITING && (
        <section className="flex flex-1 flex-col gap-4">
          <div className="rounded-3xl border border-amber-400/50 bg-amber-500/10 p-4 text-center">
            <div className="flex items-center justify-between gap-2 text-xs font-bold uppercase tracking-widest text-amber-300">
              <span>
                Auditoria {modeState.auditCategoryIndex + 1}/{modeState.categories.length} · Letra{' '}
                {modeState.letter}
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-white">
                <Clock className="h-3.5 w-3.5 text-amber-300" />
                {countdown.secondsLeft}s
              </span>
            </div>
            <h1 className="mt-1 text-2xl font-black text-white">{currentCategory}</h1>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-amber-400 transition-all duration-100"
                style={{ width: `${countdown.progressPct}%` }}
              />
            </div>
          </div>

          {modeState.auditEntries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/60 p-6 text-center text-sm text-slate-400">
              Nenhuma resposta enviada nesta categoria.
            </div>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {modeState.auditEntries.map((entry) => (
                <li
                  key={entry.answerKey}
                  className={`flex items-center justify-between gap-3 rounded-2xl border-2 p-3.5 ${
                    entry.invalidated
                      ? 'border-rose-500/70 bg-rose-950/35'
                      : 'border-slate-700 bg-slate-900'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p
                        className={`truncate text-lg font-extrabold ${
                          entry.invalidated ? 'text-rose-300 line-through' : 'text-white'
                        }`}
                      >
                        {entry.answer}
                      </p>
                      {entry.count > 1 && (
                        <span className="shrink-0 rounded-full bg-slate-800 px-2 py-0.5 font-mono text-xs font-bold text-slate-300">
                          x{entry.count}
                        </span>
                      )}
                    </div>
                    {entry.contestCount > 0 && (
                      <p className="mt-0.5 text-[11px] font-medium text-amber-300">
                        Contestações: {entry.contestCount}/{entry.contestThreshold}
                        {entry.invalidated ? ' · Inválida' : ''}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggleContest(entry.answerKey)}
                    className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                      entry.contestedByMe
                        ? 'border-rose-400 bg-rose-500 text-white'
                        : 'border-slate-600 bg-slate-800 text-slate-200 hover:border-rose-400 hover:text-rose-200'
                    }`}
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {entry.contestedByMe ? 'Contestado' : 'Contestar'}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {auditConfirmed ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-emerald-500/50 bg-emerald-950/35 p-4 text-sm font-bold text-emerald-300">
                <CheckCircle2 className="h-5 w-5" />
                <span>Auditoria confirmada! Aguardando os demais...</span>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase text-slate-400">
                  <Users className="h-3.5 w-3.5" />
                  <span>Status</span>
                </div>
                <PlayerQueueList
                  players={players}
                  isPlaying
                  highlightPlayerId={playerId}
                  compact
                />
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={submitting || !connected}
              onClick={handleConfirmAudit}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-6 py-4 text-lg font-extrabold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              <CheckCircle2 className="h-5 w-5" />
              Confirmar auditoria
            </button>
          )}
        </section>
      )}

      {modeState.phase === StopPhase.ROUND_SUMMARY && mySummary && (
        <section className="flex flex-1 flex-col justify-center gap-4">
          <div className="rounded-3xl border-2 border-emerald-400/50 bg-emerald-950/25 p-5 text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">
              Rodada {modeState.roundNumber} · Letra {modeState.letter}
            </p>
            <h1 className="mt-1 text-4xl font-black text-white">+{mySummary.totalPoints} pts</h1>
            <p className="mt-1 text-xs text-slate-400">Próxima etapa em {countdown.secondsLeft}s</p>
          </div>

          <ul className="space-y-2 rounded-3xl border border-slate-800 bg-slate-900/90 p-4">
            {mySummary.items.map((item) => (
              <li
                key={item.category}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-sm"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase text-slate-400">
                    {item.category}
                  </p>
                  <p
                    className={`truncate font-bold ${
                      item.status === 'contested'
                        ? 'text-rose-300 line-through'
                        : item.status === 'empty'
                          ? 'text-slate-600'
                          : 'text-white'
                    }`}
                  >
                    {item.answer || '—'}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-base font-black text-emerald-300">
                  +{item.points}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

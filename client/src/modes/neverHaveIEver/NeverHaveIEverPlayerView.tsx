import { CheckCircle2, Send, Sparkles, Users } from 'lucide-react';
import { useState } from 'react';
import {
  NeverHaveIEverPhase,
  type ActionResult,
  type NeverHaveIEverModeState,
  type RoomPlayer,
} from '@local-games/shared';
import { PlayerQueueList } from '../../components/PlayerQueueList.tsx';

interface NeverHaveIEverPlayerViewProps {
  playerId: string;
  players: RoomPlayer[];
  modeState: NeverHaveIEverModeState;
  connected: boolean;
  onAction: (
    type: string,
    payload: unknown,
    ack?: (res: ActionResult) => void,
  ) => void;
}

export function NeverHaveIEverPlayerView({
  playerId,
  players,
  modeState,
  connected,
  onAction,
}: NeverHaveIEverPlayerViewProps) {
  const [statement, setStatement] = useState('');
  const [trackedSuggestion, setTrackedSuggestion] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (modeState.suggestion && modeState.suggestion !== trackedSuggestion) {
    setTrackedSuggestion(modeState.suggestion);
    setStatement(modeState.suggestion);
  }

  const handleIdea = () => {
    setErrorMsg(null);
    onAction('REQUEST_SUGGESTION', undefined, (res) => {
      if (!res.ok && res.error) setErrorMsg(res.error);
    });
  };

  const handleSubmitStatement = () => {
    const trimmed = statement.trim();
    if (!trimmed) {
      setErrorMsg('Escreva uma frase.');
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    onAction('SUBMIT_STATEMENT', { text: trimmed }, (res) => {
      setSubmitting(false);
      if (res.ok) {
        setStatement('');
        setTrackedSuggestion(null);
      } else {
        setErrorMsg(res.error ?? 'Erro ao enviar frase.');
      }
    });
  };

  const handleAnswer = (haveDone: boolean) => {
    setErrorMsg(null);
    setSubmitting(true);
    onAction('SUBMIT_ANSWER', { haveDone }, (res) => {
      setSubmitting(false);
      if (!res.ok && res.error) setErrorMsg(res.error);
    });
  };

  return (
    <>
      {errorMsg && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-sm text-rose-200">
          {errorMsg}
        </div>
      )}

      {modeState.phase === NeverHaveIEverPhase.WRITING && (
        <section className="flex flex-1 flex-col justify-center gap-4">
          {modeState.mySubmittedStatement ? (
            <>
              <div className="rounded-3xl border border-emerald-500/50 bg-emerald-950/30 p-6 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
                <h1 className="mt-2 text-xl font-extrabold text-white">Frase enviada!</h1>
                <p className="mt-1 text-xs text-slate-300">
                  Aguardando os demais jogadores escreverem...
                </p>
              </div>
              <div className="rounded-3xl border border-slate-800 bg-slate-900/70 p-4">
                <PlayerQueueList
                  players={players}
                  isPlaying
                  highlightPlayerId={playerId}
                  compact
                />
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-4 rounded-3xl border border-slate-800 bg-slate-900/90 p-5">
              <div className="text-center">
                <p className="text-xs font-bold uppercase tracking-widest text-amber-300">
                  Ciclo {modeState.cycleNumber}/{modeState.totalCycles}
                </p>
                <h1 className="mt-1 text-2xl font-black text-white">Eu nunca...</h1>
              </div>

              <textarea
                rows={3}
                maxLength={160}
                placeholder="Ex.: fingi mexer no celular para evitar conversa..."
                value={statement}
                onChange={(e) => setStatement(e.target.value)}
                className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-base text-white placeholder-slate-500 outline-none focus:border-amber-400"
              />

              <button
                type="button"
                onClick={handleIdea}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-4 py-2.5 text-sm font-semibold text-indigo-200 transition hover:bg-indigo-500/25"
              >
                <Sparkles className="h-4 w-4" />
                Me dê uma ideia
              </button>

              <button
                type="button"
                disabled={submitting || !connected || !statement.trim()}
                onClick={handleSubmitStatement}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 px-6 py-4 text-lg font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-40"
              >
                <Send className="h-5 w-5" />
                Enviar anônimo
              </button>
            </div>
          )}
        </section>
      )}

      {modeState.phase === NeverHaveIEverPhase.ANSWERING && (
        <section className="flex flex-1 flex-col justify-center gap-4">
          <div className="rounded-3xl border-2 border-indigo-400/50 bg-indigo-950/30 p-6 text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-indigo-300">
              Frase {modeState.statementIndex + 1}/{modeState.totalStatementsInCycle}
            </p>
            <h1 className="mt-2 text-2xl font-black text-white">
              Eu nunca {modeState.currentStatement}
            </h1>
          </div>

          {modeState.myAnswer !== null ? (
            <>
              <div className="rounded-3xl border border-emerald-500/50 bg-emerald-950/30 p-6 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
                <h2 className="mt-2 text-xl font-extrabold text-white">
                  {modeState.myAnswer ? 'Você marcou: Eu já!' : 'Você marcou: Eu nunca'}
                </h2>
                <p className="mt-1 text-xs text-slate-300">Aguardando os demais...</p>
              </div>
              <div className="rounded-3xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase text-slate-400">
                  <Users className="h-3.5 w-3.5" />
                  <span>Status da Rodada</span>
                </div>
                <PlayerQueueList
                  players={players}
                  isPlaying
                  highlightPlayerId={playerId}
                  compact
                />
              </div>
            </>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={submitting || !connected}
                onClick={() => handleAnswer(true)}
                className="flex h-28 items-center justify-center rounded-3xl border-2 border-emerald-400/60 bg-emerald-500/20 text-2xl font-black text-emerald-200 transition hover:bg-emerald-500 hover:text-slate-950 disabled:opacity-50"
              >
                Eu já
              </button>
              <button
                type="button"
                disabled={submitting || !connected}
                onClick={() => handleAnswer(false)}
                className="flex h-28 items-center justify-center rounded-3xl border-2 border-slate-600 bg-slate-800 text-2xl font-black text-slate-100 transition hover:bg-slate-700 disabled:opacity-50"
              >
                Eu nunca
              </button>
            </div>
          )}
        </section>
      )}

      {modeState.phase === NeverHaveIEverPhase.REVEAL && (
        <section className="flex flex-1 flex-col items-center justify-center rounded-3xl border-2 border-emerald-400/50 bg-emerald-950/25 p-7 text-center">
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
                  className="rounded-full bg-emerald-500/20 px-3 py-1 text-sm font-bold text-emerald-200"
                >
                  {name}
                </span>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}

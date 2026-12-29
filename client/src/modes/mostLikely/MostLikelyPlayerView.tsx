import { Award, CheckCircle2, Send, Sparkles, Users } from 'lucide-react';
import { useState } from 'react';
import {
  MostLikelyPhase,
  type ActionResult,
  type MostLikelyModeState,
  type RoomPlayer,
} from '@local-games/shared';
import { PlayerQueueList } from '../../components/PlayerQueueList.tsx';

interface MostLikelyPlayerViewProps {
  playerId: string;
  players: RoomPlayer[];
  modeState: MostLikelyModeState;
  connected: boolean;
  onAction: (
    type: string,
    payload: unknown,
    ack?: (res: ActionResult) => void,
  ) => void;
}

export function MostLikelyPlayerView({
  playerId,
  players,
  modeState,
  connected,
  onAction,
}: MostLikelyPlayerViewProps) {
  const [promptInput, setPromptInput] = useState('');
  const [trackedSuggestion, setTrackedSuggestion] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (modeState.suggestion && modeState.suggestion !== trackedSuggestion) {
    setTrackedSuggestion(modeState.suggestion);
    setPromptInput(modeState.suggestion);
  }

  const isAuthor = modeState.authorId === playerId;
  const author = players.find((p) => p.id === modeState.authorId) ?? null;
  const me = players.find((p) => p.id === playerId) ?? null;

  const handleGetSuggestion = () => {
    setErrorMsg(null);
    onAction('GET_SUGGESTION', undefined, (res) => {
      if (!res.ok && res.error) setErrorMsg(res.error);
    });
  };

  const handleSubmitPrompt = () => {
    const trimmed = promptInput.trim();
    if (!trimmed) {
      setErrorMsg('Escreva uma situação.');
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    onAction('SUBMIT_PROMPT', { text: trimmed }, (res) => {
      setSubmitting(false);
      if (res.ok) {
        setPromptInput('');
        setTrackedSuggestion(null);
      } else {
        setErrorMsg(res.error ?? 'Erro ao enviar carta.');
      }
    });
  };

  const handleVote = (targetPlayerId: string) => {
    setErrorMsg(null);
    setSubmitting(true);
    onAction('CAST_VOTE', { targetPlayerId }, (res) => {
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

      {modeState.phase === MostLikelyPhase.WRITING_PROMPT && (
        <section className="flex flex-1 flex-col justify-center gap-4">
          {isAuthor ? (
            <div className="flex flex-col gap-4 rounded-3xl border-2 border-amber-400/60 bg-amber-500/10 p-5">
              <div className="text-center">
                <p className="text-xs font-bold uppercase tracking-widest text-amber-300">
                  Sua vez de escrever
                </p>
                <h1 className="mt-1 text-xl font-black text-white">
                  Quem é mais provável de...
                </h1>
              </div>

              <textarea
                rows={3}
                maxLength={160}
                placeholder="Ex.: esquecer onde estacionou o carro..."
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-base text-white placeholder-slate-500 outline-none focus:border-amber-400"
              />

              <button
                type="button"
                onClick={handleGetSuggestion}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-4 py-2.5 text-sm font-semibold text-indigo-200 transition hover:bg-indigo-500/25"
              >
                <Sparkles className="h-4 w-4" />
                Sugestão aleatória
              </button>

              <button
                type="button"
                disabled={submitting || !connected || !promptInput.trim()}
                onClick={handleSubmitPrompt}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 px-6 py-4 text-lg font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-40"
              >
                <Send className="h-5 w-5" />
                Confirmar carta
              </button>
            </div>
          ) : (
            <>
              <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-6 text-center">
                <p className="text-xs font-bold uppercase tracking-widest text-amber-300">
                  Aguarde
                </p>
                <h1 className="mt-1 text-2xl font-extrabold text-white">
                  {author?.name ?? 'Autor'} está escrevendo a situação...
                </h1>
              </div>
              <div className="rounded-3xl border border-slate-800 bg-slate-900/70 p-4">
                <PlayerQueueList
                  players={players}
                  isPlaying
                  masterId={modeState.authorId}
                  highlightPlayerId={playerId}
                  compact
                />
              </div>
            </>
          )}
        </section>
      )}

      {modeState.phase === MostLikelyPhase.VOTING && (
        <section className="flex flex-1 flex-col justify-center gap-4">
          <div className="rounded-3xl border-2 border-indigo-400/50 bg-indigo-950/30 p-5 text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-indigo-300">
              Rodada {modeState.roundNumber}/{modeState.totalRounds}
            </p>
            <h1 className="mt-2 text-2xl font-black text-white">
              Quem é mais provável de {modeState.promptText}?
            </h1>
          </div>

          {modeState.myVote ? (
            <>
              <div className="rounded-3xl border border-emerald-500/50 bg-emerald-950/30 p-6 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
                <h2 className="mt-2 text-xl font-extrabold text-white">Voto confirmado!</h2>
                <p className="mt-1 text-xs text-slate-300">Aguardando os demais votarem...</p>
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
            <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {players.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    disabled={submitting || !connected}
                    onClick={() => handleVote(p.id)}
                    className="flex w-full items-center justify-between rounded-2xl border-2 border-slate-700 bg-slate-900 px-4 py-4 text-left text-lg font-bold text-white transition hover:border-indigo-400 hover:bg-indigo-500/15 disabled:opacity-50"
                  >
                    <span className="truncate">{p.name}</span>
                    {p.id === playerId && (
                      <span className="text-[10px] font-bold uppercase text-indigo-300">Você</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {modeState.phase === MostLikelyPhase.REVEAL && (
        <section className="flex flex-1 flex-col justify-center gap-4">
          <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-5 text-center">
            {(me?.lastRoundPoints ?? 0) > 0 ? (
              <p className="text-2xl font-black text-emerald-300">+1 Ponto! (Consenso)</p>
            ) : (
              <p className="text-xl font-extrabold text-slate-200">Resultado da rodada</p>
            )}
            <p className="mt-1 text-sm text-slate-400">{modeState.promptText}</p>
          </div>

          <ul className="space-y-2">
            {modeState.voteTally.map((entry) => (
              <li
                key={entry.playerId}
                className={`flex items-center justify-between rounded-2xl border-2 px-4 py-3 ${
                  entry.isTop
                    ? 'border-amber-400 bg-amber-500/20'
                    : 'border-slate-700 bg-slate-950/70'
                }`}
              >
                <div className="flex items-center gap-2">
                  {entry.isTop && <Award className="h-5 w-5 text-amber-300" />}
                  <span className="font-bold text-white">{entry.playerName}</span>
                </div>
                <span className="font-mono text-xl font-black text-amber-300">
                  {entry.votes}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

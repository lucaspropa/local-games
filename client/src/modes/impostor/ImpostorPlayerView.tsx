import {
  CheckCircle2,
  Eye,
  EyeOff,
  Send,
  ShieldAlert,
  Users,
  Vote,
} from 'lucide-react';
import { useState } from 'react';
import {
  ImpostorPhase,
  type ActionResult,
  type ImpostorModeState,
  type RoomPlayer,
} from '@local-games/shared';
import { PlayerQueueList } from '../../components/PlayerQueueList.tsx';

interface ImpostorPlayerViewProps {
  playerId: string;
  players: RoomPlayer[];
  modeState: ImpostorModeState;
  connected: boolean;
  onAction: (
    type: string,
    payload: unknown,
    ack?: (res: ActionResult) => void,
  ) => void;
}

export function ImpostorPlayerView({
  playerId,
  players,
  modeState,
  connected,
  onAction,
}: ImpostorPlayerViewProps) {
  const [roleVisible, setRoleVisible] = useState(false);
  const [guessInput, setGuessInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isCaughtImpostor = modeState.caughtImpostorId === playerId;
  const caughtPlayer = players.find((p) => p.id === modeState.caughtImpostorId) ?? null;

  const renderSecretCard = () => (
    <button
      type="button"
      onClick={() => setRoleVisible((prev) => !prev)}
      className={`flex w-full flex-col items-center justify-center rounded-3xl border-2 p-6 text-center transition ${
        roleVisible
          ? modeState.myRole === 'IMPOSTOR'
            ? 'border-rose-400 bg-rose-950/50'
            : 'border-emerald-400 bg-emerald-950/40'
          : 'border-slate-700 bg-slate-900 hover:border-indigo-400'
      }`}
    >
      {roleVisible ? (
        <>
          <EyeOff className="h-6 w-6 text-slate-300" />
          {modeState.myRole === 'IMPOSTOR' ? (
            <>
              <p className="mt-2 text-2xl font-black text-rose-300">
                VOCÊ É O IMPOSTOR
              </p>
              {modeState.categoryHint && (
                <p className="mt-1 text-sm font-semibold text-amber-300">
                  Categoria: {modeState.categoryHint}
                </p>
              )}
            </>
          ) : (
            <>
              <p className="mt-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
                Palavra secreta
              </p>
              <p className="mt-1 text-3xl font-black text-white">
                {modeState.secretWord ?? '—'}
              </p>
              {modeState.categoryHint && (
                <p className="mt-1 text-xs text-slate-300">{modeState.categoryHint}</p>
              )}
            </>
          )}
          <span className="mt-3 text-[11px] text-slate-400">Toque para ocultar</span>
        </>
      ) : (
        <>
          <Eye className="h-8 w-8 text-indigo-400" />
          <p className="mt-2 text-lg font-extrabold text-white">Toque para ver seu papel</p>
          <span className="mt-1 text-xs text-slate-400">Mantenha oculto dos outros</span>
        </>
      )}
    </button>
  );

  const handleConfirmRole = () => {
    setErrorMsg(null);
    setRoleVisible(false);
    setSubmitting(true);
    onAction('CONFIRM_ROLE', undefined, (res) => {
      setSubmitting(false);
      if (!res.ok && res.error) setErrorMsg(res.error);
    });
  };

  const handleRequestVoting = () => {
    setErrorMsg(null);
    onAction('REQUEST_VOTING', undefined, (res) => {
      if (!res.ok && res.error) setErrorMsg(res.error);
    });
  };

  const handleVote = (targetPlayerId: string | null) => {
    setErrorMsg(null);
    setSubmitting(true);
    onAction('CAST_VOTE', { targetPlayerId }, (res) => {
      setSubmitting(false);
      if (!res.ok && res.error) setErrorMsg(res.error);
    });
  };

  const handleSubmitGuess = () => {
    const trimmed = guessInput.trim();
    if (!trimmed) {
      setErrorMsg('Digite seu palpite.');
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    onAction('SUBMIT_IMPOSTOR_GUESS', { guess: trimmed }, (res) => {
      setSubmitting(false);
      if (res.ok) {
        setGuessInput('');
      } else {
        setErrorMsg(res.error ?? 'Erro ao enviar palpite.');
      }
    });
  };

  return (
    <>
      {errorMsg && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-sm text-rose-200">
          {errorMsg}
        </div>
      )}

      {modeState.phase === ImpostorPhase.REVEAL_ROLE && (
        <section className="flex flex-1 flex-col justify-center gap-4">
          {renderSecretCard()}
          {modeState.myConfirmedRole ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-emerald-500/50 bg-emerald-950/30 p-3.5 text-sm font-bold text-emerald-300">
                <CheckCircle2 className="h-5 w-5" />
                <span>Pronto! Aguardando os demais...</span>
              </div>
              <PlayerQueueList
                players={players}
                isPlaying
                highlightPlayerId={playerId}
                compact
              />
            </div>
          ) : (
            <button
              type="button"
              disabled={submitting || !connected}
              onClick={handleConfirmRole}
              className="w-full rounded-2xl bg-indigo-500 px-6 py-4 text-lg font-bold text-white transition hover:bg-indigo-400 disabled:opacity-50"
            >
              Estou pronto
            </button>
          )}
        </section>
      )}

      {modeState.phase === ImpostorPhase.CLUES_AND_DISCUSSION && (
        <section className="flex flex-1 flex-col justify-center gap-4">
          {renderSecretCard()}

          <div className="rounded-3xl border border-amber-400/40 bg-amber-500/10 p-4 text-center">
            <p className="text-sm font-bold text-white">
              Dê sua dica de 1 palavra em voz alta!
            </p>
            <p className="mt-1 text-xs text-amber-200/80">
              Votos para abrir votação: {modeState.votingRequestsCount}/
              {modeState.votingRequestsNeeded}
            </p>
          </div>

          <button
            type="button"
            onClick={handleRequestVoting}
            className={`flex w-full items-center justify-center gap-2 rounded-2xl px-6 py-4 text-base font-extrabold transition ${
              modeState.myRequestedVoting
                ? 'border-2 border-amber-400 bg-amber-500/20 text-amber-200'
                : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
            }`}
          >
            <Vote className="h-5 w-5" />
            {modeState.myRequestedVoting ? 'Aguardando votação...' : 'Ir para votação'}
          </button>
        </section>
      )}

      {modeState.phase === ImpostorPhase.VOTING && (
        <section className="flex flex-1 flex-col justify-center gap-4">
          <div className="rounded-3xl border border-rose-400/50 bg-rose-950/30 p-4 text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-rose-300">
              Votação secreta
            </p>
            <h1 className="mt-1 text-2xl font-black text-white">Quem é o Impostor?</h1>
          </div>

          {modeState.myVote !== undefined ? (
            <>
              <div className="rounded-3xl border border-emerald-500/50 bg-emerald-950/30 p-6 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
                <h2 className="mt-2 text-xl font-extrabold text-white">Voto registrado!</h2>
              </div>
              <PlayerQueueList
                players={players}
                isPlaying
                highlightPlayerId={playerId}
                compact
              />
            </>
          ) : (
            <div className="flex flex-col gap-2.5">
              <ul className="grid gap-2.5">
                {players
                  .filter((p) => p.id !== playerId)
                  .map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        disabled={submitting || !connected}
                        onClick={() => handleVote(p.id)}
                        className="w-full rounded-2xl border-2 border-slate-700 bg-slate-900 px-4 py-3.5 text-left text-lg font-bold text-white transition hover:border-rose-400 hover:bg-rose-500/15"
                      >
                        {p.name}
                      </button>
                    </li>
                  ))}
              </ul>
              <button
                type="button"
                disabled={submitting || !connected}
                onClick={() => handleVote(null)}
                className="w-full rounded-2xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm font-semibold text-slate-300 hover:bg-slate-700"
              >
                Pular / Abster
              </button>
            </div>
          )}
        </section>
      )}

      {modeState.phase === ImpostorPhase.IMPOSTOR_GUESS && (
        <section className="flex flex-1 flex-col justify-center gap-4">
          {isCaughtImpostor ? (
            <div className="flex flex-col gap-4 rounded-3xl border-2 border-rose-400/70 bg-rose-950/35 p-5">
              <div className="text-center">
                <ShieldAlert className="mx-auto h-10 w-10 text-rose-400" />
                <h1 className="mt-2 text-2xl font-black text-white">Você foi descoberto!</h1>
                <p className="mt-1 text-sm text-rose-100/80">
                  Arrisque a palavra secreta para roubar a rodada (+3 pts).
                </p>
              </div>
              <input
                type="text"
                maxLength={60}
                placeholder="Digite a palavra secreta..."
                value={guessInput}
                onChange={(e) => setGuessInput(e.target.value)}
                className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3.5 text-lg font-medium text-white outline-none focus:border-amber-400"
              />
              <button
                type="button"
                disabled={submitting || !connected || !guessInput.trim()}
                onClick={handleSubmitGuess}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 px-6 py-4 text-lg font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-40"
              >
                <Send className="h-5 w-5" />
                Arriscar palavra
              </button>
            </div>
          ) : (
            <div className="rounded-3xl border border-amber-400/50 bg-amber-500/10 p-6 text-center">
              <ShieldAlert className="mx-auto h-10 w-10 text-amber-300" />
              <h1 className="mt-2 text-2xl font-black text-white">
                {caughtPlayer?.name ?? 'O Impostor'} foi descoberto!
              </h1>
              <p className="mt-1 text-sm text-slate-300">
                Aguardando o palpite final...
              </p>
            </div>
          )}
        </section>
      )}

      {modeState.phase === ImpostorPhase.ROUND_RESULT && (
        <section className="flex flex-1 flex-col justify-center gap-4">
          <div className="rounded-3xl border-2 border-emerald-400/60 bg-emerald-950/25 p-6 text-center">
            <h1 className="text-2xl font-black text-white">
              {modeState.outcome === 'IMPOSTOR_GUESSED'
                ? 'O Impostor roubou a rodada!'
                : modeState.outcome === 'IMPOSTOR_ESCAPED'
                  ? 'O Impostor escapou!'
                  : 'Inocentes venceram!'}
            </h1>
            <p className="mt-3 text-xs uppercase text-slate-400">Palavra secreta</p>
            <p className="text-3xl font-black text-amber-300">{modeState.secretWord ?? '—'}</p>
            <p className="mt-2 text-xs text-slate-300">
              Impostor(es):{' '}
              <strong className="text-rose-300">
                {modeState.impostorIds
                  .map((id) => players.find((p) => p.id === id)?.name)
                  .filter(Boolean)
                  .join(', ')}
              </strong>
            </p>
          </div>
          <div className="rounded-3xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase text-slate-400">
              <Users className="h-3.5 w-3.5" />
              <span>Placar</span>
            </div>
            <PlayerQueueList
              players={players}
              isPlaying
              highlightPlayerId={playerId}
              compact
            />
          </div>
        </section>
      )}
    </>
  );
}

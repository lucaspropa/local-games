import {
  CheckCircle2,
  Eye,
  EyeOff,
  HelpCircle,
  Lock,
  Send,
  ThumbsDown,
  ThumbsUp,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import {
  WhoAmIPhase,
  type ActionResult,
  type RoomPlayer,
  type WhoAmIModeState,
} from '@local-games/shared';
import { PlayerQueueList } from '../../components/PlayerQueueList.tsx';

interface WhoAmIPlayerViewProps {
  playerId: string;
  players: RoomPlayer[];
  modeState: WhoAmIModeState;
  connected: boolean;
  onAction: (
    type: string,
    payload: unknown,
    ack?: (res: ActionResult) => void,
  ) => void;
}

export function WhoAmIPlayerView({
  playerId,
  players,
  modeState,
  connected,
  onAction,
}: WhoAmIPlayerViewProps) {
  const [identityInput, setIdentityInput] = useState('');
  const [revealedIds, setRevealedIds] = useState<string[]>([]);
  const [confirmDiscover, setConfirmDiscover] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmitIdentity = () => {
    const trimmed = identityInput.trim();
    if (!trimmed) {
      setErrorMsg('Digite quem ou o que o jogador será.');
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    onAction('SUBMIT_IDENTITY', { identity: trimmed }, (res) => {
      setSubmitting(false);
      if (res.ok) {
        setIdentityInput('');
      } else {
        setErrorMsg(res.error ?? 'Erro ao enviar.');
      }
    });
  };

  const handleVote = (targetId: string, approve: boolean) => {
    setErrorMsg(null);
    onAction('VOTE_PROPOSAL', { targetId, approve }, (res) => {
      if (!res.ok && res.error) setErrorMsg(res.error);
    });
  };

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleConfirmDiscover = () => {
    setErrorMsg(null);
    setSubmitting(true);
    onAction('MARK_DISCOVERED', undefined, (res) => {
      setSubmitting(false);
      setConfirmDiscover(false);
      if (!res.ok && res.error) setErrorMsg(res.error);
    });
  };

  const myCard = modeState.cards.find((c) => c.isSelf) ?? null;

  return (
    <>
      {errorMsg && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-sm text-rose-200">
          {errorMsg}
        </div>
      )}

      {modeState.phase === WhoAmIPhase.ASSIGNING && (
        <section className="flex flex-1 flex-col justify-center gap-5">
          {modeState.mySubmittedIdentity ? (
            <>
              <div className="rounded-3xl border border-emerald-500/50 bg-emerald-950/30 p-6 text-center">
                <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
                <h1 className="mt-2 text-2xl font-extrabold text-white">Identidade enviada!</h1>
                <p className="mt-1 text-sm text-slate-300">
                  Aguardando os demais jogadores ({modeState.assignedCount}/{modeState.totalCount})...
                </p>
              </div>
              <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-4">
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
                  Você vai escolher para
                </p>
                <h1 className="mt-1 text-3xl font-black text-white">
                  {modeState.myTargetName ?? '—'}
                </h1>
              </div>

              <input
                type="text"
                maxLength={60}
                placeholder="Ex.: Batman, Geladeira, Einstein..."
                value={identityInput}
                onChange={(e) => setIdentityInput(e.target.value)}
                className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3.5 text-lg font-medium text-white placeholder-slate-500 outline-none focus:border-amber-400"
              />

              <button
                type="button"
                disabled={submitting || !connected || !identityInput.trim()}
                onClick={handleSubmitIdentity}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 px-6 py-4 text-lg font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-40"
              >
                <Send className="h-5 w-5" />
                Confirmar
              </button>
            </div>
          )}
        </section>
      )}

      {modeState.phase === WhoAmIPhase.APPROVING && (
        <section className="flex flex-1 flex-col gap-4">
          {modeState.needsMyRevision && (
            <div className="flex flex-col gap-3 rounded-3xl border-2 border-amber-400/70 bg-amber-500/10 p-5">
              <p className="text-xs font-bold uppercase tracking-wider text-amber-300">
                Pediram troca para {modeState.myTargetName}
              </p>
              <input
                type="text"
                maxLength={60}
                placeholder="Escreva uma nova identidade..."
                value={identityInput}
                onChange={(e) => setIdentityInput(e.target.value)}
                className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-base font-medium text-white placeholder-slate-500 outline-none focus:border-amber-400"
              />
              <button
                type="button"
                disabled={submitting || !connected || !identityInput.trim()}
                onClick={handleSubmitIdentity}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 px-5 py-3 text-base font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
                Reenviar identidade
              </button>
            </div>
          )}

          <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h1 className="text-base font-extrabold text-white">Valide as propostas</h1>
              <span className="font-mono text-xs font-bold text-indigo-300">
                {modeState.approvedCount}/{modeState.totalCount} ok
              </span>
            </div>

            {modeState.proposalsToVote.length === 0 ? (
              <p className="py-4 text-center text-sm text-slate-400">
                Aguardando as demais aprovações...
              </p>
            ) : (
              <ul className="flex flex-col gap-3">
                {modeState.proposalsToVote.map((prop) => (
                  <li
                    key={prop.targetId}
                    className={`rounded-2xl border-2 p-4 ${
                      prop.status === 'APPROVED'
                        ? 'border-emerald-500/50 bg-emerald-950/25'
                        : prop.status === 'NEEDS_REVISION'
                          ? 'border-amber-500/50 bg-amber-950/25'
                          : 'border-slate-700 bg-slate-950/70'
                    }`}
                  >
                    <p className="text-xs font-semibold text-slate-400">
                      Para: <strong className="text-white">{prop.targetName}</strong>
                    </p>
                    <p className="mt-1 text-xl font-black text-amber-300">{prop.identity}</p>

                    {prop.status === 'PENDING' ? (
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => handleVote(prop.targetId, true)}
                          className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-sm font-bold transition ${
                            prop.myVote === 'approve'
                              ? 'border-emerald-400 bg-emerald-500 text-slate-950'
                              : 'border-slate-700 bg-slate-800 text-emerald-300 hover:border-emerald-400'
                          }`}
                        >
                          <ThumbsUp className="h-4 w-4" />
                          Aprovar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleVote(prop.targetId, false)}
                          className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-sm font-bold transition ${
                            prop.myVote === 'reject'
                              ? 'border-rose-400 bg-rose-500 text-white'
                              : 'border-slate-700 bg-slate-800 text-rose-300 hover:border-rose-400'
                          }`}
                        >
                          <ThumbsDown className="h-4 w-4" />
                          Pedir troca
                        </button>
                      </div>
                    ) : (
                      <p className="mt-2 text-xs font-semibold text-slate-300">
                        {prop.status === 'APPROVED' ? 'Aprovada' : 'Em revisão pelo autor'}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {modeState.phase === WhoAmIPhase.PLAYING && (
        <section className="flex flex-1 flex-col gap-4">
          {myCard && (
            <div className="rounded-3xl border-2 border-indigo-500/50 bg-indigo-950/30 p-4 text-center">
              <p className="text-xs font-bold uppercase tracking-wider text-indigo-300">
                Sua identidade
              </p>
              {myCard.discoveredOrder !== null ? (
                <p className="mt-1 text-2xl font-black text-emerald-300">
                  {myCard.identity} (#{myCard.discoveredOrder})
                </p>
              ) : (
                <p className="mt-1 inline-flex items-center gap-2 text-2xl font-black text-slate-200">
                  <Lock className="h-5 w-5 text-indigo-400" />
                  ???
                </p>
              )}

              {myCard.discoveredOrder === null && !confirmDiscover && (
                <button
                  type="button"
                  onClick={() => setConfirmDiscover(true)}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-5 py-3 text-base font-extrabold text-slate-950 transition hover:bg-emerald-400"
                >
                  <HelpCircle className="h-5 w-5" />
                  Descobri!
                </button>
              )}

              {myCard.discoveredOrder === null && confirmDiscover && (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleConfirmDiscover}
                    className="rounded-xl bg-emerald-500 py-2.5 text-sm font-extrabold text-slate-950"
                  >
                    Confirmar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDiscover(false)}
                    className="rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-sm font-semibold text-slate-200"
                  >
                    Cancelar
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-4">
            <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
              <Users className="h-4 w-4" />
              <span>Demais jogadores</span>
            </div>

            <ul className="flex flex-col gap-2.5">
              {modeState.cards
                .filter((c) => !c.isSelf)
                .map((card) => {
                  const isRevealed = revealedIds.includes(card.playerId);
                  return (
                    <li
                      key={card.playerId}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-slate-700 bg-slate-950/80 px-4 py-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">
                          {card.playerName}
                          {card.discoveredOrder !== null && (
                            <span className="ml-2 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                              #{card.discoveredOrder}
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 truncate text-base font-extrabold text-amber-300">
                          {isRevealed ? (card.identity ?? '—') : '••••••'}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleReveal(card.playerId)}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-200 transition hover:bg-slate-700"
                        aria-label={isRevealed ? 'Ocultar identidade' : 'Mostrar identidade'}
                      >
                        {isRevealed ? (
                          <EyeOff className="h-5 w-5 text-amber-300" />
                        ) : (
                          <Eye className="h-5 w-5" />
                        )}
                      </button>
                    </li>
                  );
                })}
            </ul>
          </div>
        </section>
      )}
    </>
  );
}

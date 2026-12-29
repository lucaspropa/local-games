import { CheckCircle2, Crown, Send, Sparkles, Users } from 'lucide-react';
import { useState } from 'react';
import {
  WavelengthPhase,
  type ActionResult,
  type RoomPlayer,
  type WavelengthModeState,
} from '@local-games/shared';
import { PlayerQueueList } from '../../components/PlayerQueueList.tsx';
import { SpectrumBar } from './SpectrumBar.tsx';

interface WavelengthPlayerViewProps {
  playerId: string;
  players: RoomPlayer[];
  modeState: WavelengthModeState;
  connected: boolean;
  onAction: (
    type: string,
    payload: unknown,
    ack?: (res: ActionResult) => void,
  ) => void;
}

export function WavelengthPlayerView({
  playerId,
  players,
  modeState,
  connected,
  onAction,
}: WavelengthPlayerViewProps) {
  const [trackedRound, setTrackedRound] = useState(modeState.roundNumber);
  const [clueInput, setClueInput] = useState('');
  const [guessValue, setGuessValue] = useState(50);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (trackedRound !== modeState.roundNumber) {
    setTrackedRound(modeState.roundNumber);
    setClueInput('');
    setGuessValue(50);
    setErrorMsg(null);
    setSubmitting(false);
  }

  const isMaster = modeState.masterId === playerId;
  const currentMaster = players.find((p) => p.id === modeState.masterId) ?? null;
  const me = players.find((p) => p.id === playerId) ?? null;

  const handleSubmitClue = () => {
    setErrorMsg(null);
    setSubmitting(true);
    onAction('SUBMIT_CLUE', { clue: clueInput.trim() }, (res) => {
      setSubmitting(false);
      if (!res.ok && res.error) setErrorMsg(res.error);
    });
  };

  const handleSubmitGuess = () => {
    setErrorMsg(null);
    setSubmitting(true);
    onAction('SUBMIT_GUESS', { value: guessValue }, (res) => {
      setSubmitting(false);
      if (!res.ok && res.error) setErrorMsg(res.error);
    });
  };

  const renderStatus = () => (
    <div className="rounded-3xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase text-slate-400">
        <Users className="h-3.5 w-3.5" />
        <span>Status da Rodada</span>
      </div>
      <PlayerQueueList
        players={players}
        isPlaying
        masterId={modeState.masterId}
        highlightPlayerId={playerId}
        compact
      />
    </div>
  );

  return (
    <>
      {errorMsg && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-sm text-rose-200">
          {errorMsg}
        </div>
      )}

      {modeState.phase === WavelengthPhase.MASTER_CLUE && isMaster && (
        <section className="flex flex-1 flex-col justify-center gap-4">
          <div className="rounded-3xl border-2 border-amber-400/60 bg-amber-500/10 p-5 text-center">
            <Crown className="mx-auto h-7 w-7 text-amber-300" />
            <h1 className="mt-1 text-2xl font-black text-white">Sua vez de dar a dica!</h1>
            <p className="mt-1 text-xs text-amber-100/80">
              Alvo secreto: <strong className="font-mono text-base">{modeState.target}</strong>
            </p>
          </div>

          <div className="flex flex-col gap-4 rounded-3xl border border-slate-800 bg-slate-900/90 p-5">
            <SpectrumBar
              leftLabel={modeState.leftLabel}
              rightLabel={modeState.rightLabel}
              target={modeState.target}
            />

            <div>
              <label
                htmlFor="wl-clue-input"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400"
              >
                Dica (opcional, ou fale em voz alta)
              </label>
              <input
                id="wl-clue-input"
                type="text"
                maxLength={80}
                placeholder="Ex.: Café da manhã..."
                value={clueInput}
                onChange={(e) => setClueInput(e.target.value)}
                className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-base text-white placeholder-slate-500 outline-none focus:border-amber-400"
              />
            </div>

            <button
              type="button"
              disabled={submitting || !connected}
              onClick={handleSubmitClue}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 px-6 py-4 text-lg font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-40"
            >
              <Send className="h-5 w-5" />
              Confirmar dica
            </button>
          </div>
        </section>
      )}

      {modeState.phase === WavelengthPhase.MASTER_CLUE && !isMaster && (
        <section className="flex flex-1 flex-col justify-center gap-4">
          <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-6 text-center">
            <Crown className="mx-auto h-9 w-9 animate-pulse text-amber-300" />
            <h1 className="mt-2 text-2xl font-extrabold text-white">
              {currentMaster?.name ?? 'O Mestre'} está pensando na dica...
            </h1>
            <p className="mt-2 text-xs text-slate-400">
              {modeState.leftLabel} ↔ {modeState.rightLabel}
            </p>
          </div>
          {renderStatus()}
        </section>
      )}

      {modeState.phase === WavelengthPhase.PLAYERS_GUESSING && isMaster && (
        <section className="flex flex-1 flex-col justify-center gap-4">
          <div className="rounded-3xl border border-emerald-500/50 bg-emerald-950/30 p-5 text-center">
            <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-400" />
            <h1 className="mt-2 text-xl font-extrabold text-white">
              Dica enviada! Aguardando palpites...
            </h1>
            {modeState.clue && (
              <p className="mt-1 text-sm text-emerald-200">&ldquo;{modeState.clue}&rdquo;</p>
            )}
          </div>
          <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-4">
            <SpectrumBar
              leftLabel={modeState.leftLabel}
              rightLabel={modeState.rightLabel}
              target={modeState.target}
            />
          </div>
          {renderStatus()}
        </section>
      )}

      {modeState.phase === WavelengthPhase.PLAYERS_GUESSING && !isMaster && (
        <section className="flex flex-1 flex-col justify-center gap-4">
          {modeState.myGuess !== null ? (
            <>
              <div className="rounded-3xl border border-emerald-500/50 bg-emerald-950/30 p-6 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
                <h1 className="mt-2 text-2xl font-extrabold text-white">
                  Palpite confirmado: <span className="font-mono">{modeState.myGuess}</span>
                </h1>
                <p className="mt-1 text-xs text-slate-300">Aguardando os demais...</p>
              </div>
              {renderStatus()}
            </>
          ) : (
            <div className="flex flex-col gap-5 rounded-3xl border border-slate-800 bg-slate-900/90 p-5">
              <div className="text-center">
                <p className="text-xs font-bold uppercase tracking-widest text-indigo-300">
                  Mestre: {currentMaster?.name ?? '—'}
                </p>
                {modeState.clue ? (
                  <h1 className="mt-1 text-2xl font-black text-white">
                    &ldquo;{modeState.clue}&rdquo;
                  </h1>
                ) : (
                  <h1 className="mt-1 text-xl font-bold text-slate-200">
                    Ajuste na escala!
                  </h1>
                )}
              </div>

              <SpectrumBar
                leftLabel={modeState.leftLabel}
                rightLabel={modeState.rightLabel}
                target={null}
                previewValue={guessValue}
              />

              <div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={guessValue}
                  onChange={(e) => setGuessValue(Number(e.target.value))}
                  aria-label="Palpite de 0 a 100"
                  className="h-3 w-full cursor-pointer accent-indigo-500"
                />
                <p className="mt-2 text-center font-mono text-3xl font-black text-white">
                  {guessValue}
                </p>
              </div>

              <button
                type="button"
                disabled={submitting || !connected}
                onClick={handleSubmitGuess}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-500 px-6 py-4 text-lg font-bold text-white transition hover:bg-indigo-400 disabled:opacity-50"
              >
                <Send className="h-5 w-5" />
                Confirmar palpite
              </button>
            </div>
          )}
        </section>
      )}

      {modeState.phase === WavelengthPhase.REVEAL && (
        <section className="flex flex-1 flex-col justify-center gap-4">
          <div className="rounded-3xl border-2 border-emerald-400/60 bg-emerald-950/25 p-5 text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">
              Alvo real: <span className="font-mono text-base">{modeState.target}</span>
            </p>
            <h1 className="mt-1 text-3xl font-black text-white">
              +{me?.lastRoundPoints ?? 0} {(me?.lastRoundPoints ?? 0) === 1 ? 'ponto' : 'pontos'}
            </h1>
            {isMaster && modeState.masterBonusAwarded && (
              <p className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-amber-300">
                <Sparkles className="h-3.5 w-3.5" />
                Bônus de Sintonia!
              </p>
            )}
          </div>

          <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-4">
            <SpectrumBar
              leftLabel={modeState.leftLabel}
              rightLabel={modeState.rightLabel}
              target={modeState.target}
              results={modeState.results}
            />
          </div>
        </section>
      )}
    </>
  );
}

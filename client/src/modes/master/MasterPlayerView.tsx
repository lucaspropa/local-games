import {
  CheckCircle2,
  Clock,
  Crown,
  EyeOff,
  FastForward,
  Send,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import {
  AnswerMode,
  MULTIPLE_CHOICE_OPTIONS,
  MasterPhase,
  type ActionResult,
  type MasterConfig,
  type MasterModeState,
  type MultipleChoiceOption,
  type RoomPlayer,
} from '@local-games/shared';
import { PlayerQueueList } from '../../components/PlayerQueueList.tsx';

interface MasterPlayerViewProps {
  playerId: string;
  players: RoomPlayer[];
  config: MasterConfig;
  modeState: MasterModeState;
  connected: boolean;
  onAction: (
    type: string,
    payload: unknown,
    ack?: (res: ActionResult) => void,
  ) => void;
}

export function MasterPlayerView({
  playerId,
  players,
  config,
  modeState,
  connected,
  onAction,
}: MasterPlayerViewProps) {
  const [masterOption, setMasterOption] = useState<MultipleChoiceOption | null>(null);
  const [masterFreeText, setMasterFreeText] = useState('');
  const [answerOption, setAnswerOption] = useState<MultipleChoiceOption | null>(null);
  const [answerFreeText, setAnswerFreeText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const me = players.find((p) => p.id === playerId) ?? null;
  const isMaster = modeState.masterId === playerId;
  const currentMaster = players.find((p) => p.id === modeState.masterId) ?? null;
  const nonMasters = players.filter((p) => p.id !== modeState.masterId);
  const answeredCount = nonMasters.filter((p) => p.status === 'confirmed').length;
  const hasSubmitted = me?.status === 'confirmed';

  const handleMasterFreeTextChange = (value: string) => {
    setMasterFreeText(value);
    if (value.length > 0 && masterOption !== null) {
      setMasterOption(null);
    }
  };

  const handleMasterSubmit = () => {
    const usingFreeText = masterFreeText.trim().length > 0;
    const mode = usingFreeText ? AnswerMode.FREE_TEXT : AnswerMode.MULTIPLE_CHOICE;
    const answer = usingFreeText ? masterFreeText.trim() : (masterOption ?? '');

    if (!answer) {
      setErrorMsg('Escolha A, B, C ou D ou digite uma resposta em texto livre.');
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    onAction('MASTER_SUBMIT_ANSWER', { mode, answer }, (res) => {
      setSubmitting(false);
      if (res.ok) {
        setMasterOption(null);
        setMasterFreeText('');
      } else {
        setErrorMsg(res.error ?? 'Erro ao confirmar resposta.');
      }
    });
  };

  const handleEndRoundEarly = () => {
    setErrorMsg(null);
    setSubmitting(true);
    onAction('MASTER_END_ROUND_EARLY', undefined, (res) => {
      setSubmitting(false);
      if (!res.ok && res.error) setErrorMsg(res.error);
    });
  };

  const handlePlayerSubmit = () => {
    const isFreeText = modeState.answerMode === AnswerMode.FREE_TEXT;
    const answer = isFreeText ? answerFreeText.trim() : (answerOption ?? '');

    if (!answer) {
      setErrorMsg(isFreeText ? 'Digite sua resposta.' : 'Selecione A, B, C ou D.');
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    onAction('PLAYER_SUBMIT_ANSWER', { answer }, (res) => {
      setSubmitting(false);
      if (res.ok) {
        setAnswerOption(null);
        setAnswerFreeText('');
      } else {
        setErrorMsg(res.error ?? 'Erro ao enviar resposta.');
      }
    });
  };

  const renderWaitingStatusList = () => (
    <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
          <Users className="h-4 w-4 text-slate-400" />
          <span>Status da Rodada</span>
        </div>
        {modeState.phase === MasterPhase.PLAYERS_ANSWERING && (
          <span className="font-mono text-xs font-bold text-emerald-300">
            {answeredCount}/{nonMasters.length}
          </span>
        )}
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

  const masterHasFreeText = masterFreeText.length > 0;
  const masterCanSubmit =
    !submitting &&
    connected &&
    (masterHasFreeText ? masterFreeText.trim().length > 0 : masterOption !== null);

  return (
    <>
      {errorMsg && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-sm text-rose-200">
          {errorMsg}
        </div>
      )}

      {modeState.phase === MasterPhase.MASTER_CHOOSING && isMaster && (
        <section className="flex flex-1 flex-col justify-center gap-5">
          <div className="rounded-3xl border-2 border-amber-400/60 bg-amber-500/10 p-5 text-center">
            <Crown className="mx-auto h-8 w-8 text-amber-300" />
            <h1 className="mt-2 text-2xl font-extrabold text-white">Sua vez de ser Mestre!</h1>
            <p className="mt-1 text-sm text-amber-100/80">
              Faça a pergunta em voz alta e registre a resposta correta abaixo.
            </p>
          </div>

          <div className="flex flex-col gap-4 rounded-3xl border border-slate-800 bg-slate-900/90 p-5">
            {!masterHasFreeText && (
              <div>
                <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Escolha uma opção
                </p>
                <div className="grid grid-cols-2 gap-3">
                  {MULTIPLE_CHOICE_OPTIONS.map((option) => {
                    const selected = masterOption === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() => setMasterOption(option)}
                        className={`flex h-20 items-center justify-center rounded-2xl border-2 text-3xl font-black transition ${
                          selected
                            ? 'border-indigo-400 bg-indigo-500 text-white shadow-lg shadow-indigo-500/30'
                            : 'border-slate-700 bg-slate-800 text-slate-100 hover:border-slate-500'
                        }`}
                      >
                        {option}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="master-free-text"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400"
              >
                {masterHasFreeText ? 'Texto livre (opções A-D ocultas)' : 'Ou digite em texto livre'}
              </label>
              <input
                id="master-free-text"
                type="text"
                maxLength={120}
                placeholder="Digite a resposta correta..."
                value={masterFreeText}
                onChange={(e) => handleMasterFreeTextChange(e.target.value)}
                className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3.5 text-base font-medium text-white placeholder-slate-500 outline-none focus:border-amber-400"
              />
              {masterHasFreeText && (
                <button
                  type="button"
                  onClick={() => setMasterFreeText('')}
                  className="mt-2 text-xs font-medium text-indigo-300 underline"
                >
                  Limpar texto e voltar para A, B, C, D
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={!masterCanSubmit}
              onClick={handleMasterSubmit}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 px-6 py-4 text-lg font-extrabold text-slate-950 shadow-lg shadow-amber-400/20 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 disabled:shadow-none"
            >
              <Send className="h-5 w-5" />
              Confirmar
            </button>
          </div>
        </section>
      )}

      {modeState.phase === MasterPhase.MASTER_CHOOSING && !isMaster && (
        <section className="flex flex-1 flex-col justify-center gap-5">
          <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-6 text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-300">
              <Crown className="h-8 w-8 animate-pulse" />
            </div>
            <p className="text-xs font-bold uppercase tracking-widest text-amber-300">Aguarde</p>
            <h1 className="mt-1.5 text-2xl font-extrabold text-white">
              {currentMaster?.name ?? 'O Mestre'} está escolhendo a resposta
            </h1>
            <p className="mt-1.5 text-sm text-slate-400">
              Preste atenção na pergunta! As opções aparecerão assim que o Mestre confirmar.
            </p>
          </div>

          {renderWaitingStatusList()}
        </section>
      )}

      {modeState.phase === MasterPhase.PLAYERS_ANSWERING && isMaster && (
        <section className="flex flex-1 flex-col justify-center gap-4">
          <div className="rounded-3xl border border-emerald-500/40 bg-emerald-950/25 p-5 text-center">
            <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-800 text-emerald-300">
              <EyeOff className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-extrabold text-white">Resposta confirmada e oculta</h1>
            <p className="mt-1 text-sm text-slate-300">
              <span className="font-mono font-bold text-emerald-300">
                {answeredCount} / {nonMasters.length}
              </span>{' '}
              já responderam
            </p>
          </div>

          {modeState.earlyEndAvailable ? (
            <button
              type="button"
              disabled={submitting || !connected}
              onClick={handleEndRoundEarly}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-rose-500 px-6 py-4 text-base font-bold text-white shadow-lg shadow-rose-500/25 transition hover:bg-rose-400 disabled:opacity-50"
            >
              <FastForward className="h-5 w-5" />
              Encerrar rodada antecipadamente
            </button>
          ) : (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-800 bg-slate-900/60 px-4 py-3 text-xs text-slate-400">
              <Clock className="h-4 w-4" />
              <span>
                Encerramento antecipado disponível após {config.earlyEndDelaySec}s
              </span>
            </div>
          )}

          {renderWaitingStatusList()}
        </section>
      )}

      {modeState.phase === MasterPhase.PLAYERS_ANSWERING && !isMaster && (
        <section className="flex flex-1 flex-col justify-center gap-5">
          {hasSubmitted ? (
            <>
              <div className="rounded-3xl border border-emerald-500/50 bg-emerald-950/30 p-6 text-center">
                <div className="mx-auto mb-2.5 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-400">
                  <CheckCircle2 className="h-8 w-8" />
                </div>
                <h1 className="text-2xl font-extrabold text-white">Resposta enviada!</h1>
                <p className="mt-1.5 text-sm text-emerald-100/80">
                  Aguardando os demais jogadores ({answeredCount} / {nonMasters.length})...
                </p>
              </div>

              {renderWaitingStatusList()}
            </>
          ) : (
            <div className="flex flex-col gap-5 rounded-3xl border border-slate-800 bg-slate-900/90 p-5">
              <div className="text-center">
                <p className="text-xs font-bold uppercase tracking-widest text-indigo-300">
                  Responda agora
                </p>
                <h1 className="mt-1 text-2xl font-extrabold text-white">
                  {modeState.answerMode === AnswerMode.FREE_TEXT
                    ? 'Digite sua resposta'
                    : 'Escolha A, B, C ou D'}
                </h1>
              </div>

              {modeState.answerMode === AnswerMode.MULTIPLE_CHOICE && (
                <div className="grid grid-cols-2 gap-3">
                  {MULTIPLE_CHOICE_OPTIONS.map((option) => {
                    const selected = answerOption === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() => setAnswerOption(option)}
                        className={`flex h-24 items-center justify-center rounded-2xl border-2 text-4xl font-black transition ${
                          selected
                            ? 'border-indigo-400 bg-indigo-500 text-white shadow-lg shadow-indigo-500/30'
                            : 'border-slate-700 bg-slate-800 text-slate-100 hover:border-slate-500'
                        }`}
                      >
                        {option}
                      </button>
                    );
                  })}
                </div>
              )}

              {modeState.answerMode === AnswerMode.FREE_TEXT && (
                <div>
                  <label
                    htmlFor="player-free-text"
                    className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400"
                  >
                    Sua resposta
                  </label>
                  <input
                    id="player-free-text"
                    type="text"
                    maxLength={120}
                    placeholder="Escreva sua resposta..."
                    value={answerFreeText}
                    onChange={(e) => setAnswerFreeText(e.target.value)}
                    className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-4 text-lg font-medium text-white placeholder-slate-500 outline-none focus:border-indigo-400"
                  />
                </div>
              )}

              <button
                type="button"
                disabled={
                  submitting ||
                  !connected ||
                  (modeState.answerMode === AnswerMode.FREE_TEXT
                    ? answerFreeText.trim().length === 0
                    : answerOption === null)
                }
                onClick={handlePlayerSubmit}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-500 px-6 py-4 text-lg font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 disabled:shadow-none"
              >
                <Send className="h-5 w-5" />
                Confirmar Resposta
              </button>
            </div>
          )}
        </section>
      )}

      {modeState.phase === MasterPhase.REVEAL_ANSWER && (
        <section className="flex flex-1 flex-col items-center justify-center rounded-3xl border-2 border-indigo-400/60 bg-indigo-950/30 p-7 text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-indigo-300">
            Resposta do Mestre
          </p>
          <div className="mt-4 min-w-36 rounded-3xl bg-white px-7 py-5 text-4xl font-black text-slate-950 shadow-xl">
            {modeState.revealedAnswer ?? '—'}
          </div>
          {!isMaster && (
            <p className="mt-5 text-sm text-slate-300">
              Sua resposta:{' '}
              <strong className="text-white">{me?.lastAnswer ?? 'Sem resposta'}</strong>
            </p>
          )}
        </section>
      )}

      {modeState.phase === MasterPhase.SCORE_DISTRIBUTION && (
        <section className="flex flex-1 flex-col items-center justify-center rounded-3xl border border-slate-800 bg-slate-900/90 p-7 text-center">
          {isMaster ? (
            <>
              <Crown className="h-12 w-12 text-amber-300" />
              <h1 className="mt-3 text-2xl font-extrabold text-white">Fim da sua rodada!</h1>
              <p className="mt-2 text-sm text-slate-400">
                {modeState.winnersOfRound.length}{' '}
                {modeState.winnersOfRound.length === 1
                  ? 'jogador acertou'
                  : 'jogadores acertaram'}
                .
              </p>
            </>
          ) : (me?.lastRoundPoints ?? 0) > 0 ? (
            <>
              <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-emerald-500/20 text-emerald-400">
                <CheckCircle2 className="h-10 w-10" />
              </div>
              <h1 className="mt-3 text-3xl font-black text-emerald-300">+1 Ponto!</h1>
              <p className="mt-1 text-sm text-slate-300">Você acertou a resposta do Mestre.</p>
            </>
          ) : (
            <>
              <h1 className="text-2xl font-extrabold text-slate-200">Não foi desta vez</h1>
              <p className="mt-2 text-sm text-slate-400">
                Resposta oficial:{' '}
                <strong className="text-white">{modeState.revealedAnswer ?? '—'}</strong>
              </p>
            </>
          )}

          <div className="mt-6 rounded-2xl bg-slate-950 px-6 py-3">
            <p className="text-xs uppercase tracking-wider text-slate-400">Sua pontuação</p>
            <p className="font-mono text-3xl font-black text-white">{me?.score ?? 0}</p>
          </div>
        </section>
      )}
    </>
  );
}

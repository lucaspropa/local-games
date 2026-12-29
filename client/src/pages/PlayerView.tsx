import {
  CheckCircle2,
  Clock,
  Crown,
  EyeOff,
  FastForward,
  Medal,
  Send,
  Trophy,
  UserX,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AnswerMode,
  DEFAULT_MASTER_CONFIG,
  GamePhase,
  MULTIPLE_CHOICE_OPTIONS,
  type GameState,
  type MultipleChoiceOption,
} from '@local-games/shared';
import {
  getOrCreatePlayerId,
  getSavedPlayerName,
  savePlayerName,
} from '../lib/playerId.ts';
import { createGameSocket, type GameSocket } from '../lib/socket.ts';

const INITIAL_GAME_STATE: GameState = {
  phase: GamePhase.LOBBY,
  config: DEFAULT_MASTER_CONFIG,
  players: [],
  round: {
    roundNumber: 0,
    masterId: null,
    answerMode: null,
    earlyEndAvailable: false,
    revealedAnswer: null,
    winnersOfRound: [],
    phaseEndsAt: null,
  },
  winnerIds: [],
};

export function PlayerView() {
  const [playerId] = useState(() => getOrCreatePlayerId());
  const socketRef = useRef<GameSocket | null>(null);
  const lastPhaseRef = useRef<GamePhase>(GamePhase.LOBBY);
  const lastRoundRef = useRef<number>(0);

  const [connected, setConnected] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [joined, setJoined] = useState(false);
  const [playerName, setPlayerName] = useState(() => getSavedPlayerName());
  const [nameInput, setNameInput] = useState(() => getSavedPlayerName());
  const [kickedMessage, setKickedMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [gameState, setGameState] = useState<GameState>(INITIAL_GAME_STATE);

  // Master input state (cleared immediately on confirm so answer is hidden)
  const [masterOption, setMasterOption] = useState<MultipleChoiceOption | null>(null);
  const [masterFreeText, setMasterFreeText] = useState('');

  // Player answer state
  const [answerOption, setAnswerOption] = useState<MultipleChoiceOption | null>(null);
  const [answerFreeText, setAnswerFreeText] = useState('');

  useEffect(() => {
    const socket = createGameSocket();
    socketRef.current = socket;

    const handleConnect = () => {
      setConnected(true);
      socket.emit('player:reconnect', { playerId }, (res) => {
        if (res.ok && res.name) {
          setJoined(true);
          setPlayerName(res.name);
          setNameInput(res.name);
          setKickedMessage(null);
        } else {
          setJoined(false);
        }
        setCheckingSession(false);
      });
    };

    const handleDisconnect = () => {
      setConnected(false);
    };

    const handleSession = (payload: { playerId: string; name: string }) => {
      if (payload.playerId === playerId) {
        setJoined(true);
        setPlayerName(payload.name);
        savePlayerName(payload.name);
        setKickedMessage(null);
      }
    };

    const handleState = (state: GameState) => {
      const prevPhase = lastPhaseRef.current;
      const prevRound = lastRoundRef.current;
      lastPhaseRef.current = state.phase;
      lastRoundRef.current = state.round.roundNumber;

      if (prevPhase !== state.phase || prevRound !== state.round.roundNumber) {
        setMasterOption(null);
        setMasterFreeText('');
        setAnswerOption(null);
        setAnswerFreeText('');
        setErrorMsg(null);
        setSubmitting(false);
      }

      setGameState(state);
    };

    const handleKicked = (payload: { playerId: string; reason: string }) => {
      if (payload.playerId !== playerId) return;
      setJoined(false);
      setKickedMessage(payload.reason);
      setErrorMsg(null);
      setMasterOption(null);
      setMasterFreeText('');
      setAnswerOption(null);
      setAnswerFreeText('');
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('player:session', handleSession);
    socket.on('game:state', handleState);
    socket.on('player:kicked', handleKicked);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('player:session', handleSession);
      socket.off('game:state', handleState);
      socket.off('player:kicked', handleKicked);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [playerId]);

  const me = useMemo(
    () => gameState.players.find((p) => p.id === playerId) ?? null,
    [gameState.players, playerId],
  );

  const isMaster = gameState.phase !== GamePhase.LOBBY && gameState.round.masterId === playerId;
  const currentMaster = useMemo(
    () => gameState.players.find((p) => p.id === gameState.round.masterId) ?? null,
    [gameState.players, gameState.round.masterId],
  );

  const nonMasters = useMemo(
    () => gameState.players.filter((p) => p.id !== gameState.round.masterId),
    [gameState.players, gameState.round.masterId],
  );

  const answeredCount = nonMasters.filter((p) => p.hasSubmitted).length;

  const rankingPosition = useMemo(() => {
    const sorted = [...gameState.players].sort(
      (a, b) => b.score - a.score || a.orderIndex - b.orderIndex,
    );
    const idx = sorted.findIndex((p) => p.id === playerId);
    return idx === -1 ? null : idx + 1;
  }, [gameState.players, playerId]);

  const handleJoin = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setErrorMsg('Informe um apelido para entrar.');
      return;
    }

    setErrorMsg(null);
    setKickedMessage(null);
    setSubmitting(true);

    const socket = socketRef.current;
    if (!socket) {
      setSubmitting(false);
      setErrorMsg('Sem conexão com o servidor.');
      return;
    }

    if (!socket.connected) {
      socket.connect();
    }

    socket.emit('player:join', { playerId, name: trimmed }, (res) => {
      setSubmitting(false);
      if (res.ok && res.name) {
        setJoined(true);
        setPlayerName(res.name);
        savePlayerName(res.name);
      } else {
        setErrorMsg(res.error ?? 'Não foi possível entrar na sala.');
      }
    });
  };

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
    socketRef.current?.emit('master:submit_answer', { playerId, mode, answer }, (res) => {
      setSubmitting(false);
      if (res.ok) {
        // Immediately hide the Master's selected answer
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
    socketRef.current?.emit('master:end_round_early', { playerId }, (res) => {
      setSubmitting(false);
      if (!res.ok && res.error) {
        setErrorMsg(res.error);
      }
    });
  };

  const handlePlayerSubmit = () => {
    const isFreeText = gameState.round.answerMode === AnswerMode.FREE_TEXT;
    const answer = isFreeText ? answerFreeText.trim() : (answerOption ?? '');

    if (!answer) {
      setErrorMsg(isFreeText ? 'Digite sua resposta.' : 'Selecione A, B, C ou D.');
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    socketRef.current?.emit('player:submit_answer', { playerId, answer }, (res) => {
      setSubmitting(false);
      if (!res.ok && res.error) {
        setErrorMsg(res.error);
      }
    });
  };

  const renderConnectionBanner = () => {
    if (connected) return null;
    return (
      <div className="sticky top-0 z-40 flex items-center justify-center gap-2 bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow">
        <WifiOff className="h-3.5 w-3.5 animate-pulse" />
        <span>Conexão perdida. Reconectando automaticamente...</span>
      </div>
    );
  };

  if (checkingSession) {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center bg-slate-950 p-6 text-slate-300">
        <Wifi className="h-8 w-8 animate-pulse text-indigo-400" />
        <p className="mt-3 text-sm font-medium">Conectando à sala...</p>
      </div>
    );
  }

  if (!joined) {
    return (
      <div className="flex min-h-svh flex-col bg-slate-950 text-slate-100">
        {renderConnectionBanner()}

        <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center p-6">
          <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-6 shadow-2xl">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-indigo-500/15 px-3 py-1 text-xs font-semibold text-indigo-300">
              {connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              <span>{connected ? 'Conectado ao Host' : 'Aguardando rede...'}</span>
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight text-white">Local Games</h1>
            <p className="mt-1 text-sm text-slate-400">
              Digite seu apelido para entrar na partida
            </p>

            {kickedMessage && (
              <div className="mt-4 flex gap-2.5 rounded-2xl border border-rose-500/40 bg-rose-950/60 p-3.5 text-sm text-rose-200">
                <UserX className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <span>{kickedMessage}</span>
              </div>
            )}

            <form onSubmit={handleJoin} className="mt-6 flex flex-col gap-4">
              <div>
                <label
                  htmlFor="player-nickname"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400"
                >
                  Apelido
                </label>
                <input
                  id="player-nickname"
                  type="text"
                  maxLength={24}
                  autoComplete="nickname"
                  placeholder="Ex.: Lucas"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3.5 text-lg font-semibold text-white placeholder-slate-500 outline-none focus:border-indigo-400"
                />
              </div>

              {errorMsg && (
                <p className="rounded-xl border border-rose-500/30 bg-rose-950/50 px-3 py-2 text-sm text-rose-200">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting || !connected}
                className="w-full rounded-2xl bg-indigo-500 px-6 py-4 text-lg font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
              >
                {submitting ? 'Entrando...' : 'Entrar'}
              </button>
            </form>
          </div>
        </main>
      </div>
    );
  }

  const displayName = me?.name ?? playerName;
  const masterHasFreeText = masterFreeText.length > 0;
  const masterCanSubmit =
    !submitting &&
    connected &&
    (masterHasFreeText ? masterFreeText.trim().length > 0 : masterOption !== null);

  return (
    <div className="flex min-h-svh flex-col bg-slate-950 text-slate-100">
      {renderConnectionBanner()}

      <header className="flex items-center justify-between border-b border-slate-800 bg-slate-900/90 px-4 py-3 backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-800 font-mono text-xs font-bold text-indigo-300">
            #{me ? me.orderIndex + 1 : '-'}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-white">{displayName}</p>
            <p className="text-[11px] text-slate-400">
              {gameState.phase === GamePhase.LOBBY
                ? 'No lobby'
                : `Rodada ${gameState.round.roundNumber}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isMaster && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-1 text-xs font-bold text-amber-300">
              <Crown className="h-3.5 w-3.5" />
              Mestre
            </span>
          )}
          <span className="rounded-full bg-slate-800 px-3 py-1 font-mono text-sm font-bold text-white">
            {me?.score ?? 0} pts
          </span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 p-5">
        {errorMsg && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-sm text-rose-200">
            {errorMsg}
          </div>
        )}

        {gameState.phase === GamePhase.LOBBY && (
          <section className="flex flex-1 flex-col justify-center gap-5">
            <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-6 text-center">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <h1 className="text-2xl font-extrabold text-white">Você está na sala!</h1>
              <p className="mt-1.5 text-sm text-slate-400">
                Aguardando o Host iniciar a partida no modo <strong>MASTER</strong>.
              </p>
              <p className="mt-3 text-xs text-slate-500">
                Meta de vitória: {gameState.config.targetScore} pontos
              </p>
            </div>

            <div className="rounded-3xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="mb-3 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
                <span className="flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5" />
                  Jogadores
                </span>
                <span>{gameState.players.length}</span>
              </div>
              <ul className="flex flex-wrap gap-2">
                {gameState.players.map((p) => (
                  <li
                    key={p.id}
                    className={`rounded-xl border px-3 py-1.5 text-sm font-medium ${
                      p.id === playerId
                        ? 'border-indigo-500/50 bg-indigo-500/15 text-indigo-200'
                        : 'border-slate-700 bg-slate-800 text-slate-200'
                    }`}
                  >
                    {p.name}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {gameState.phase === GamePhase.MASTER_CHOOSING && isMaster && (
          <section className="flex flex-1 flex-col justify-center gap-5">
            <div className="rounded-3xl border-2 border-amber-400/60 bg-amber-500/10 p-5 text-center">
              <Crown className="mx-auto h-8 w-8 text-amber-300" />
              <h1 className="mt-2 text-2xl font-extrabold text-white">Sua vez de ser Mestre!</h1>
              <p className="mt-1 text-sm text-amber-100/80">
                Faça a pergunta oralmente e registre a resposta correta abaixo.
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

        {gameState.phase === GamePhase.MASTER_CHOOSING && !isMaster && (
          <section className="flex flex-1 flex-col items-center justify-center rounded-3xl border border-slate-800 bg-slate-900/80 p-8 text-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-amber-500/15 text-amber-300">
              <Crown className="h-9 w-9 animate-pulse" />
            </div>
            <p className="text-xs font-bold uppercase tracking-widest text-amber-300">
              Aguarde
            </p>
            <h1 className="mt-2 text-2xl font-extrabold text-white">
              {currentMaster?.name ?? 'O Mestre'} está escolhendo a resposta
            </h1>
            <p className="mt-2 text-sm text-slate-400">
              Preste atenção na pergunta oral! As opções aparecerão assim que o Mestre confirmar.
            </p>
          </section>
        )}

        {gameState.phase === GamePhase.PLAYERS_ANSWERING && isMaster && (
          <section className="flex flex-1 flex-col justify-center gap-5">
            <div className="rounded-3xl border border-emerald-500/40 bg-emerald-950/25 p-6 text-center">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-800 text-emerald-300">
                <EyeOff className="h-8 w-8" />
              </div>
              <h1 className="text-2xl font-extrabold text-white">Resposta confirmada e oculta</h1>
              <p className="mt-1.5 text-sm text-slate-300">
                Aguardando os jogadores responderem...
              </p>

              <div className="mt-5 rounded-2xl bg-slate-950/70 p-4">
                <p className="font-mono text-3xl font-black text-emerald-300">
                  {answeredCount} / {nonMasters.length}
                </p>
                <p className="mt-0.5 text-xs uppercase tracking-wider text-slate-400">
                  já responderam
                </p>
              </div>
            </div>

            {gameState.round.earlyEndAvailable ? (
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
                  Botão de encerramento antecipado disponível após{' '}
                  {gameState.config.earlyEndDelaySec}s
                </span>
              </div>
            )}
          </section>
        )}

        {gameState.phase === GamePhase.PLAYERS_ANSWERING && !isMaster && (
          <section className="flex flex-1 flex-col justify-center gap-5">
            {me?.hasSubmitted ? (
              <div className="rounded-3xl border border-emerald-500/50 bg-emerald-950/30 p-8 text-center">
                <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-3xl bg-emerald-500/20 text-emerald-400">
                  <CheckCircle2 className="h-10 w-10" />
                </div>
                <h1 className="text-2xl font-extrabold text-white">Resposta enviada!</h1>
                <p className="mt-2 text-sm text-emerald-100/80">
                  Aguardando os demais jogadores ({answeredCount} / {nonMasters.length})...
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-5 rounded-3xl border border-slate-800 bg-slate-900/90 p-5">
                <div className="text-center">
                  <p className="text-xs font-bold uppercase tracking-widest text-indigo-300">
                    Responda agora
                  </p>
                  <h1 className="mt-1 text-2xl font-extrabold text-white">
                    {gameState.round.answerMode === AnswerMode.FREE_TEXT
                      ? 'Digite sua resposta'
                      : 'Escolha A, B, C ou D'}
                  </h1>
                </div>

                {gameState.round.answerMode === AnswerMode.MULTIPLE_CHOICE && (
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

                {gameState.round.answerMode === AnswerMode.FREE_TEXT && (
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
                    (gameState.round.answerMode === AnswerMode.FREE_TEXT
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

        {gameState.phase === GamePhase.REVEAL_ANSWER && (
          <section className="flex flex-1 flex-col items-center justify-center rounded-3xl border-2 border-indigo-400/60 bg-indigo-950/30 p-7 text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-indigo-300">
              Resposta do Mestre
            </p>
            <div className="mt-4 min-w-36 rounded-3xl bg-white px-7 py-5 text-4xl font-black text-slate-950 shadow-xl">
              {gameState.round.revealedAnswer ?? '—'}
            </div>
            {!isMaster && (
              <p className="mt-5 text-sm text-slate-300">
                Sua resposta:{' '}
                <strong className="text-white">{me?.lastAnswer ?? 'Sem resposta'}</strong>
              </p>
            )}
          </section>
        )}

        {gameState.phase === GamePhase.SCORE_DISTRIBUTION && (
          <section className="flex flex-1 flex-col items-center justify-center rounded-3xl border border-slate-800 bg-slate-900/90 p-7 text-center">
            {isMaster ? (
              <>
                <Crown className="h-12 w-12 text-amber-300" />
                <h1 className="mt-3 text-2xl font-extrabold text-white">Fim da sua rodada!</h1>
                <p className="mt-2 text-sm text-slate-400">
                  {gameState.round.winnersOfRound.length}{' '}
                  {gameState.round.winnersOfRound.length === 1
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
                  <strong className="text-white">{gameState.round.revealedAnswer ?? '—'}</strong>
                </p>
              </>
            )}

            <div className="mt-6 rounded-2xl bg-slate-950 px-6 py-3">
              <p className="text-xs uppercase tracking-wider text-slate-400">Sua pontuação</p>
              <p className="font-mono text-3xl font-black text-white">{me?.score ?? 0}</p>
            </div>
          </section>
        )}

        {gameState.phase === GamePhase.GAME_OVER && (
          <section className="flex flex-1 flex-col items-center justify-center rounded-3xl border-2 border-amber-400/60 bg-gradient-to-b from-amber-500/20 to-slate-900 p-7 text-center">
            {gameState.winnerIds.includes(playerId) ? (
              <Trophy className="h-16 w-16 text-amber-300" />
            ) : (
              <Medal className="h-16 w-16 text-slate-300" />
            )}

            <h1 className="mt-3 text-3xl font-black text-white">
              {gameState.winnerIds.includes(playerId) ? 'Você venceu!' : 'Fim de Partida'}
            </h1>
            {rankingPosition !== null && (
              <p className="mt-1 text-base font-semibold text-amber-300">
                {rankingPosition}º lugar
              </p>
            )}
            <p className="mt-4 font-mono text-4xl font-black text-white">{me?.score ?? 0} pts</p>
            <p className="mt-4 text-xs text-slate-400">
              Aguarde o Host iniciar uma nova partida ou voltar ao lobby.
            </p>
          </section>
        )}
      </main>
    </div>
  );
}

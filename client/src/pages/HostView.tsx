import {
  CheckCircle2,
  Home,
  Medal,
  Menu,
  Play,
  QrCode,
  RotateCcw,
  Settings2,
  Trophy,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AnswerMode,
  DEFAULT_MASTER_CONFIG,
  GamePhase,
  type ActionResult,
  type GameState,
  type MasterConfig,
  type NetworkInfo,
  type PlayerPublicState,
} from '@local-games/shared';
import { HOST_PIN_STORAGE_KEY, HostPinGate } from '../components/HostPinGate.tsx';
import { KickDialog } from '../components/KickDialog.tsx';
import { PlayerQueueList } from '../components/PlayerQueueList.tsx';
import { QrModal } from '../components/QrModal.tsx';
import { createGameSocket, type GameSocket } from '../lib/socket.ts';

function readStoredPin(): string | null {
  try {
    const value = window.sessionStorage.getItem(HOST_PIN_STORAGE_KEY);
    return value && value.trim().length > 0 ? value.trim() : null;
  } catch {
    return null;
  }
}

function clearStoredPin(): void {
  try {
    window.sessionStorage.removeItem(HOST_PIN_STORAGE_KEY);
  } catch {
    // Ignore sessionStorage restrictions
  }
}

function useCountdown(phaseEndsAt: number | null, totalDurationSec: number) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!phaseEndsAt) {
      return;
    }

    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 100);
    return () => window.clearInterval(id);
  }, [phaseEndsAt]);

  const remainingMs = phaseEndsAt ? Math.max(0, phaseEndsAt - nowMs) : 0;
  const totalMs = Math.max(1000, totalDurationSec * 1000);
  const progressPct = phaseEndsAt ? Math.min(100, Math.max(0, (remainingMs / totalMs) * 100)) : 0;
  const secondsLeft = Math.min(totalDurationSec, Math.ceil(remainingMs / 1000));

  return { secondsLeft, progressPct };
}

interface NumberSettingProps {
  id: string;
  label: string;
  suffix?: string;
  value: number;
  min: number;
  max: number;
  onChange: (next: number) => void;
}

function NumberSetting({ id, label, suffix, value, min, max, onChange }: NumberSettingProps) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-700/80 bg-slate-950/60 px-3.5 py-2.5">
      <label htmlFor={id} className="text-sm font-medium text-slate-200">
        {label}
      </label>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-base font-bold text-slate-100 transition hover:bg-slate-700 disabled:opacity-40"
        >
          -
        </button>
        <input
          id={id}
          type="number"
          min={min}
          max={max}
          value={value}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (Number.isInteger(parsed) && parsed >= min && parsed <= max) {
              onChange(parsed);
            }
          }}
          className="h-8 w-12 rounded-lg border border-slate-700 bg-slate-900 text-center font-mono text-sm font-bold text-white outline-none focus:border-indigo-400"
        />
        <button
          type="button"
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-base font-bold text-slate-100 transition hover:bg-slate-700 disabled:opacity-40"
        >
          +
        </button>
        {suffix && <span className="w-4 text-xs text-slate-400">{suffix}</span>}
      </div>
    </div>
  );
}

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

type AuthStatus = 'checking' | 'locked' | 'authenticated';

export function HostView() {
  const [hostPin, setHostPin] = useState<string | null>(() => readStoredPin());
  const [authStatus, setAuthStatus] = useState<AuthStatus>(() =>
    readStoredPin() ? 'checking' : 'locked',
  );
  const [authError, setAuthError] = useState<string | null>(null);

  const socketRef = useRef<GameSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [gameState, setGameState] = useState<GameState>(INITIAL_GAME_STATE);
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState<PlayerPublicState | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Re-validate a PIN restored from sessionStorage before opening the host socket
  useEffect(() => {
    if (authStatus !== 'checking' || !hostPin) {
      return;
    }

    let cancelled = false;

    const verifyStoredPin = async () => {
      try {
        const res = await fetch('/api/host/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin: hostPin }),
        });
        const data = (await res.json().catch(() => null)) as ActionResult | null;
        if (cancelled) return;

        if (res.ok && data?.ok) {
          setAuthStatus('authenticated');
        } else {
          clearStoredPin();
          setHostPin(null);
          setAuthError('Sessão expirada. Digite o PIN novamente.');
          setAuthStatus('locked');
        }
      } catch {
        if (cancelled) return;
        setAuthError('Não foi possível validar o PIN no servidor.');
        setAuthStatus('locked');
      }
    };

    void verifyStoredPin();
    return () => {
      cancelled = true;
    };
  }, [authStatus, hostPin]);

  useEffect(() => {
    if (authStatus !== 'authenticated' || !hostPin) {
      return;
    }

    let active = true;

    const loadNetworkInfo = async () => {
      try {
        const res = await fetch('/api/network-info');
        if (!res.ok) return;
        const data = (await res.json()) as NetworkInfo;
        if (active) setNetworkInfo(data);
      } catch {
        // Fallback uses window.location.origin
      }
    };

    void loadNetworkInfo();

    const socket = createGameSocket();
    socketRef.current = socket;

    const handleConnect = () => {
      setConnected(true);
      socket.emit('host:join', { pin: hostPin }, (res) => {
        if (!active) return;
        if (!res.ok) {
          clearStoredPin();
          setHostPin(null);
          setAuthError(res.error ?? 'PIN incorreto.');
          setAuthStatus('locked');
        }
      });
      void loadNetworkInfo();
    };

    const handleDisconnect = () => {
      setConnected(false);
    };

    const handleState = (state: GameState) => {
      setGameState(state);
      setSelectedPlayer((prev) =>
        prev ? (state.players.find((p) => p.id === prev.id) ?? null) : null,
      );
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('game:state', handleState);

    return () => {
      active = false;
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('game:state', handleState);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [authStatus, hostPin]);

  const handleAuthenticated = (verifiedPin: string) => {
    setAuthError(null);
    setHostPin(verifiedPin);
    setAuthStatus('authenticated');
  };

  const updateConfig = (patch: Partial<MasterConfig>) => {
    setErrorMsg(null);
    socketRef.current?.emit('host:update_config', patch, (res) => {
      if (!res.ok && res.error) setErrorMsg(res.error);
    });
  };

  const handleStartGame = () => {
    setErrorMsg(null);
    socketRef.current?.emit('host:start_game', (res) => {
      if (!res.ok && res.error) setErrorMsg(res.error);
    });
  };

  const handleRestartGame = () => {
    setErrorMsg(null);
    socketRef.current?.emit('host:restart_game', (res) => {
      if (!res.ok && res.error) setErrorMsg(res.error);
    });
  };

  const handleReturnToLobby = () => {
    setMenuOpen(false);
    setErrorMsg(null);
    socketRef.current?.emit('host:return_to_lobby', (res) => {
      if (!res.ok && res.error) setErrorMsg(res.error);
    });
  };

  const handleConfirmKick = (playerId: string) => {
    setSelectedPlayer(null);
    setErrorMsg(null);
    socketRef.current?.emit('host:kick_player', { playerId }, (res) => {
      if (!res.ok && res.error) setErrorMsg(res.error);
    });
  };

  const currentMaster = useMemo(
    () => gameState.players.find((p) => p.id === gameState.round.masterId) ?? null,
    [gameState.players, gameState.round.masterId],
  );

  const nonMasters = useMemo(
    () => gameState.players.filter((p) => p.id !== gameState.round.masterId),
    [gameState.players, gameState.round.masterId],
  );

  const answeredCount = nonMasters.filter((p) => p.hasSubmitted).length;

  const sortedRanking = useMemo(
    () =>
      [...gameState.players].sort(
        (a, b) => b.score - a.score || a.orderIndex - b.orderIndex,
      ),
    [gameState.players],
  );

  const phaseDurationSec =
    gameState.phase === GamePhase.REVEAL_ANSWER
      ? gameState.config.revealDurationSec
      : gameState.config.scoreDurationSec;

  const countdown = useCountdown(gameState.round.phaseEndsAt, phaseDurationSec);
  const displayUrl = networkInfo?.url ?? window.location.origin;

  if (authStatus === 'checking') {
    return (
      <main className="flex min-h-svh flex-col items-center justify-center bg-slate-950 p-6 text-slate-300">
        <Wifi className="h-8 w-8 animate-pulse text-indigo-400" />
        <p className="mt-3 text-sm font-medium">Validando acesso do Host...</p>
      </main>
    );
  }

  if (authStatus === 'locked') {
    return <HostPinGate onAuthenticated={handleAuthenticated} initialError={authError} />;
  }

  const renderLobby = () => (
    <div className="flex min-h-svh flex-col bg-slate-950 text-slate-100">
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-5 pb-28 lg:grid lg:grid-cols-12 lg:items-start lg:p-8 lg:pb-28">
        <section className="flex flex-col items-center justify-center rounded-3xl border border-slate-800 bg-slate-900/90 p-6 text-center shadow-2xl lg:col-span-5">
          <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-indigo-500/15 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-indigo-300">
            {connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            <span>{connected ? 'Modo MASTER · Host' : 'Reconectando...'}</span>
          </div>

          <h1 className="text-3xl font-extrabold tracking-tight text-white">Local Games</h1>
          <p className="mt-1 text-sm text-slate-400">
            Escaneie o QR Code para entrar na partida
          </p>

          <div className="mt-5 rounded-3xl bg-white p-4 shadow-xl">
            <QRCodeSVG value={displayUrl} size={240} level="M" includeMargin={false} />
          </div>

          <div className="mt-5 w-full rounded-2xl border border-slate-700/80 bg-slate-950/80 px-4 py-3">
            <p className="font-mono text-lg font-bold break-all text-amber-300">
              {displayUrl}
            </p>
            {networkInfo && (
              <p className="mt-0.5 font-mono text-xs text-slate-400">
                {networkInfo.ip}:{networkInfo.port}
                {networkInfo.interfaceName ? ` · ${networkInfo.interfaceName}` : ''}
              </p>
            )}
          </div>
        </section>

        <section className="flex flex-col gap-6 lg:col-span-7">
          <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-5">
            <div className="mb-4 flex items-center gap-2">
              <Settings2 className="h-5 w-5 text-indigo-400" />
              <h2 className="text-lg font-bold text-white">Configurações da Sala</h2>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <NumberSetting
                id="cfg-target"
                label="Pontos para vitória"
                value={gameState.config.targetScore}
                min={1}
                max={100}
                onChange={(targetScore) => updateConfig({ targetScore })}
              />
              <NumberSetting
                id="cfg-reveal"
                label="Tempo de revelação"
                suffix="s"
                value={gameState.config.revealDurationSec}
                min={1}
                max={60}
                onChange={(revealDurationSec) => updateConfig({ revealDurationSec })}
              />
              <NumberSetting
                id="cfg-score"
                label="Tempo de pontuação"
                suffix="s"
                value={gameState.config.scoreDurationSec}
                min={1}
                max={60}
                onChange={(scoreDurationSec) => updateConfig({ scoreDurationSec })}
              />
              <NumberSetting
                id="cfg-early-end"
                label="Encerrar antecipado"
                suffix="s"
                value={gameState.config.earlyEndDelaySec}
                min={0}
                max={60}
                onChange={(earlyEndDelaySec) => updateConfig({ earlyEndDelaySec })}
              />
            </div>
          </div>

          <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-5">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-emerald-400" />
                <h2 className="text-lg font-bold text-white">Jogadores Conectados</h2>
              </div>
              <span className="rounded-full bg-slate-800 px-3 py-1 font-mono text-sm font-bold text-slate-200">
                {gameState.players.length}
              </span>
            </div>

            <PlayerQueueList
              players={gameState.players}
              phase={gameState.phase}
              masterId={gameState.round.masterId}
              onSelectPlayer={setSelectedPlayer}
              compact
            />
          </div>

          {errorMsg && (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-sm text-rose-200">
              {errorMsg}
            </div>
          )}
        </section>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-800 bg-slate-950/90 p-4 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div className="hidden text-sm text-slate-400 sm:block">
            {gameState.players.length < 2
              ? 'Aguardando pelo menos 2 jogadores para iniciar.'
              : `${gameState.players.length} jogadores prontos · Meta: ${gameState.config.targetScore} pts`}
          </div>
          <button
            type="button"
            onClick={handleStartGame}
            disabled={gameState.players.length < 2 || !connected}
            className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-indigo-500 px-8 py-4 text-lg font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 disabled:shadow-none sm:w-auto sm:min-w-60"
          >
            <Play className="h-5 w-5 fill-current" />
            Iniciar
          </button>
        </div>
      </div>
    </div>
  );

  const renderHeader = () => {
    const modeLabel =
      gameState.round.answerMode === AnswerMode.FREE_TEXT
        ? 'Texto Livre'
        : gameState.round.answerMode === AnswerMode.MULTIPLE_CHOICE
          ? 'A / B / C / D'
          : null;

    return (
      <header className="relative z-30 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/90 px-4 py-3 backdrop-blur-md sm:px-6">
        <div className="relative flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-100 transition hover:bg-slate-700"
            aria-label="Abrir menu"
            aria-expanded={menuOpen}
          >
            <Menu className="h-5 w-5" />
          </button>

          {menuOpen && (
            <div className="absolute top-12 left-0 w-56 rounded-2xl border border-slate-700 bg-slate-900 p-2 shadow-2xl">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setQrModalOpen(true);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-100 transition hover:bg-slate-800"
              >
                <QrCode className="h-4 w-4 text-amber-400" />
                QRCode
              </button>
              <button
                type="button"
                onClick={handleReturnToLobby}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
              >
                <Home className="h-4 w-4 text-slate-400" />
                Voltar ao Lobby
              </button>
            </div>
          )}

          {gameState.phase === GamePhase.PLAYERS_ANSWERING && (
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-950/50 px-3 py-1 text-xs font-semibold text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span className="font-mono">
                {answeredCount}/{nonMasters.length}
              </span>
              {modeLabel && <span className="hidden text-emerald-200/80 sm:inline">· {modeLabel}</span>}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          {gameState.round.roundNumber > 0 && (
            <span className="rounded-full border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-200">
              Rodada {gameState.round.roundNumber}
            </span>
          )}
          <span className="rounded-full bg-indigo-500/15 px-3 py-1 text-xs font-semibold text-indigo-300">
            Meta: {gameState.config.targetScore} pts
          </span>
          {!connected && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-1 text-xs font-semibold text-rose-300">
              <WifiOff className="h-3.5 w-3.5" />
              Offline
            </span>
          )}
        </div>
      </header>
    );
  };

  const renderActiveMatch = () => (
    <div className="flex min-h-svh flex-col bg-slate-950 text-slate-100">
      {renderHeader()}

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 p-5 sm:p-8">
        {errorMsg && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-sm text-rose-200">
            {errorMsg}
          </div>
        )}

        {gameState.phase === GamePhase.REVEAL_ANSWER && (
          <section className="rounded-3xl border-2 border-indigo-400/60 bg-indigo-950/35 p-8 text-center shadow-2xl">
            <p className="text-xs font-bold uppercase tracking-widest text-indigo-300">
              Resposta Oficial do Mestre ({currentMaster?.name})
            </p>
            <div className="mt-4 inline-block min-w-44 rounded-3xl bg-white px-8 py-5 text-4xl font-black text-slate-950 shadow-xl sm:text-5xl">
              {gameState.round.revealedAnswer ?? '—'}
            </div>
            <div className="mx-auto mt-6 max-w-md">
              <div className="mb-1 flex justify-between text-xs text-slate-300">
                <span>Calculando pontuação em breve...</span>
                <span className="font-mono">{countdown.secondsLeft}s</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-indigo-400 transition-all duration-100"
                  style={{ width: `${countdown.progressPct}%` }}
                />
              </div>
            </div>
          </section>
        )}

        {gameState.phase === GamePhase.SCORE_DISTRIBUTION && (
          <section className="rounded-3xl border-2 border-emerald-400/60 bg-emerald-950/35 p-6 text-center shadow-2xl">
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">
              Pontuação da Rodada
            </p>
            <h2 className="mt-1 text-2xl font-extrabold text-white">
              {gameState.round.winnersOfRound.length === 0
                ? 'Ninguém acertou desta vez!'
                : `${gameState.round.winnersOfRound.length} ${
                    gameState.round.winnersOfRound.length === 1
                      ? 'jogador acertou'
                      : 'jogadores acertaram'
                  }!`}
            </h2>
            <p className="mt-1.5 text-sm text-emerald-100/80">
              Resposta do Mestre:{' '}
              <strong className="rounded-lg bg-white/15 px-2 py-0.5 text-white">
                {gameState.round.revealedAnswer ?? '—'}
              </strong>
            </p>
            <div className="mx-auto mt-5 max-w-md">
              <div className="mb-1 flex justify-between text-xs text-slate-300">
                <span>Próxima rodada em</span>
                <span className="font-mono">{countdown.secondsLeft}s</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-emerald-400 transition-all duration-100"
                  style={{ width: `${countdown.progressPct}%` }}
                />
              </div>
            </div>
          </section>
        )}

        {gameState.phase === GamePhase.GAME_OVER && (
          <section className="rounded-3xl border-2 border-amber-400/70 bg-gradient-to-b from-amber-500/20 to-slate-900 p-8 text-center shadow-2xl">
            <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-3xl bg-amber-400 text-slate-950 shadow-lg shadow-amber-400/30">
              <Trophy className="h-9 w-9" />
            </div>
            <p className="text-xs font-bold uppercase tracking-widest text-amber-300">
              Fim de Partida
            </p>
            <h2 className="mt-1 text-4xl font-black text-white">Pódio Final</h2>

            <div className="mx-auto mt-6 grid max-w-3xl gap-3 sm:grid-cols-3">
              {sortedRanking.slice(0, 3).map((player, index) => {
                const isChampion = gameState.winnerIds.includes(player.id);
                return (
                  <div
                    key={player.id}
                    className={`flex flex-col items-center rounded-2xl border p-5 ${
                      isChampion
                        ? 'border-amber-400 bg-amber-500/20'
                        : 'border-slate-700 bg-slate-900/90'
                    }`}
                  >
                    <Medal
                      className={`h-7 w-7 ${
                        index === 0
                          ? 'text-amber-300'
                          : index === 1
                            ? 'text-slate-300'
                            : 'text-orange-400'
                      }`}
                    />
                    <span className="mt-2 text-xs font-bold uppercase text-slate-400">
                      {index + 1}º Lugar
                    </span>
                    <span className="mt-1 truncate text-xl font-extrabold text-white">
                      {player.name}
                    </span>
                    <span className="mt-2 font-mono text-3xl font-black text-amber-300">
                      {player.score}
                    </span>
                    <span className="text-xs text-slate-400">pontos</span>
                  </div>
                );
              })}
            </div>

            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={handleRestartGame}
                disabled={gameState.players.length < 2}
                className="inline-flex items-center gap-2 rounded-2xl bg-indigo-500 px-6 py-3.5 text-base font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400 disabled:opacity-50"
              >
                <RotateCcw className="h-5 w-5" />
                Iniciar Nova Partida
              </button>
              <button
                type="button"
                onClick={handleReturnToLobby}
                className="inline-flex items-center gap-2 rounded-2xl border border-slate-700 bg-slate-800 px-6 py-3.5 text-base font-semibold text-slate-200 transition hover:bg-slate-700"
              >
                <Home className="h-5 w-5" />
                Voltar ao Lobby
              </button>
            </div>
          </section>
        )}

        <section className="flex flex-1 flex-col justify-center">
          <div className="mb-4 flex items-center gap-2.5">
            <Users className="h-5 w-5 text-slate-400" />
            <h2 className="text-lg font-bold tracking-tight text-slate-200 sm:text-xl">
              Jogadores e Pontuação
            </h2>
          </div>

          <PlayerQueueList
            players={gameState.players}
            phase={gameState.phase}
            masterId={gameState.round.masterId}
            onSelectPlayer={setSelectedPlayer}
            prominent
          />
        </section>
      </main>
    </div>
  );

  return (
    <>
      {gameState.phase === GamePhase.LOBBY ? renderLobby() : renderActiveMatch()}

      <QrModal
        open={qrModalOpen}
        networkInfo={networkInfo}
        onClose={() => setQrModalOpen(false)}
      />

      <KickDialog
        player={selectedPlayer}
        onClose={() => setSelectedPlayer(null)}
        onConfirmKick={handleConfirmKick}
      />
    </>
  );
}

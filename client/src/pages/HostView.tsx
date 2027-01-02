import {
  CheckCircle2,
  Gamepad2,
  Home,
  Medal,
  Menu,
  Play,
  QrCode,
  RotateCcw,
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
  GAME_MODES,
  GameModeId,
  MasterPhase,
  type ActionResult,
  type MasterConfig,
  type MostLikelyConfig,
  type NetworkInfo,
  type NeverHaveIEverConfig,
  type RogueliteConfig,
  type RoomPlayer,
  type RoomState,
  type StopConfig,
  type TetrizConfig,
  type WavelengthConfig,
} from '@local-games/shared';
import { HostPinGate } from '../components/HostPinGate.tsx';
import { KickDialog } from '../components/KickDialog.tsx';
import { ModeConfigPanel } from '../components/ModeConfigPanel.tsx';
import { ModeSelector } from '../components/ModeSelector.tsx';
import { PlayerQueueList } from '../components/PlayerQueueList.tsx';
import { QrModal } from '../components/QrModal.tsx';
import { clearStoredHostPin, readStoredHostPin } from '../lib/hostAuth.ts';
import { createGameSocket, type GameSocket } from '../lib/socket.ts';
import { ImpostorHostView } from '../modes/impostor/ImpostorHostView.tsx';
import { MasterHostView } from '../modes/master/MasterHostView.tsx';
import { MostLikelyHostView } from '../modes/mostLikely/MostLikelyHostView.tsx';
import { NeverHaveIEverHostView } from '../modes/neverHaveIEver/NeverHaveIEverHostView.tsx';
import { RogueliteHostView } from '../modes/roguelite/RogueliteHostView.tsx';
import { StopHostView } from '../modes/stop/StopHostView.tsx';
import { TetrizHostView } from '../modes/tetriz/TetrizHostView.tsx';
import { WavelengthHostView } from '../modes/wavelength/WavelengthHostView.tsx';
import { WhoAmIHostView } from '../modes/whoAmI/WhoAmIHostView.tsx';

interface HostViewProps {
  onSwitchToPlayer: () => void;
}

const INITIAL_ROOM_STATE: RoomState = {
  selectedMode: GameModeId.MASTER,
  availableModes: [GameModeId.MASTER],
  isPlaying: false,
  isGameOver: false,
  players: [],
  winnerIds: [],
  modeConfig: DEFAULT_MASTER_CONFIG,
  modeState: null,
};

type AuthStatus = 'checking' | 'locked' | 'authenticated';

export function HostView({ onSwitchToPlayer }: HostViewProps) {
  const [hostPin, setHostPin] = useState<string | null>(() => readStoredHostPin());
  const [authStatus, setAuthStatus] = useState<AuthStatus>(() =>
    readStoredHostPin() ? 'checking' : 'locked',
  );
  const [authError, setAuthError] = useState<string | null>(null);

  const socketRef = useRef<GameSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [roomState, setRoomState] = useState<RoomState>(INITIAL_ROOM_STATE);
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState<RoomPlayer | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
          clearStoredHostPin();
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
          clearStoredHostPin();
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

    const handleState = (state: RoomState) => {
      setRoomState(state);
      setSelectedPlayer((prev) =>
        prev ? (state.players.find((p) => p.id === prev.id) ?? null) : null,
      );
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('room:state', handleState);

    return () => {
      active = false;
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('room:state', handleState);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [authStatus, hostPin]);

  const handleAuthenticated = (verifiedPin: string) => {
    setAuthError(null);
    setHostPin(verifiedPin);
    setAuthStatus('authenticated');
  };

  const handleSelectMode = (mode: GameModeId) => {
    setErrorMsg(null);
    socketRef.current?.emit('host:select_mode', { mode }, (res) => {
      if (!res.ok && res.error) setErrorMsg(res.error);
    });
  };

  const handleUpdateConfig = (patch: Record<string, unknown>) => {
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

  const handleHostModeAction = (type: string, payload?: unknown) => {
    setErrorMsg(null);
    socketRef.current?.emit('host:mode_action', { type, payload }, (res) => {
      if (!res.ok && res.error) setErrorMsg(res.error);
    });
  };

  const sortedRanking = useMemo(
    () =>
      [...roomState.players].sort(
        (a, b) => b.score - a.score || a.orderIndex - b.orderIndex,
      ),
    [roomState.players],
  );

  const selectedModeInfo = GAME_MODES.find((m) => m.id === roomState.selectedMode);
  const minPlayers = selectedModeInfo?.minPlayers ?? 2;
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
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-5 pb-36 lg:grid lg:grid-cols-12 lg:items-start lg:p-8 lg:pb-28">
        <section className="flex flex-col items-center justify-center rounded-3xl border border-slate-800 bg-slate-900/90 p-6 text-center shadow-2xl lg:col-span-5">
          <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-indigo-500/15 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-indigo-300">
            {connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            <span>{connected ? `${selectedModeInfo?.name ?? 'Host'} · LAN` : 'Reconectando...'}</span>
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
          <ModeSelector
            selectedMode={roomState.selectedMode}
            availableModes={roomState.availableModes}
            onSelectMode={handleSelectMode}
          />

          <ModeConfigPanel
            selectedMode={roomState.selectedMode}
            modeConfig={roomState.modeConfig}
            onUpdateConfig={handleUpdateConfig}
          />

          <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-5">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-emerald-400" />
                <h2 className="text-lg font-bold text-white">Jogadores Conectados</h2>
              </div>
              <span className="rounded-full bg-slate-800 px-3 py-1 font-mono text-sm font-bold text-slate-200">
                {roomState.players.length}
              </span>
            </div>

            <PlayerQueueList
              players={roomState.players}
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
        <div className="mx-auto flex max-w-6xl flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <div className="hidden text-sm text-slate-400 md:block">
            {roomState.players.length < minPlayers
              ? `Aguardando pelo menos ${minPlayers} ${minPlayers === 1 ? 'jogador' : 'jogadores'} para ${selectedModeInfo?.name ?? 'iniciar'}.`
              : `${roomState.players.length} ${roomState.players.length === 1 ? 'jogador pronto' : 'jogadores prontos'} · ${selectedModeInfo?.name ?? ''}`}
          </div>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={onSwitchToPlayer}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-700 bg-slate-800 px-5 py-3.5 text-sm font-bold text-slate-100 transition hover:bg-slate-700 sm:w-auto sm:py-4 sm:text-base"
            >
              <Gamepad2 className="h-5 w-5 text-emerald-400" />
              Entrar como Jogador
            </button>
            <button
              type="button"
              onClick={handleStartGame}
              disabled={roomState.players.length < minPlayers || !connected}
              className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-indigo-500 px-8 py-4 text-lg font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 disabled:shadow-none sm:w-auto sm:min-w-52"
            >
              <Play className="h-5 w-5 fill-current" />
              Iniciar
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  const renderHeader = () => {
    let statusBadge = null;
    let roundLabel: string | null = null;

    if (roomState.modeState?.mode === GameModeId.MASTER) {
      const ms = roomState.modeState;
      roundLabel = ms.roundNumber > 0 ? `Rodada ${ms.roundNumber}` : null;
      if (ms.phase === MasterPhase.PLAYERS_ANSWERING) {
        const nonMasters = roomState.players.filter((p) => p.id !== ms.masterId);
        const answered = nonMasters.filter((p) => p.status === 'confirmed').length;
        const modeLabel =
          ms.answerMode === AnswerMode.FREE_TEXT
            ? 'Texto Livre'
            : ms.answerMode === AnswerMode.MULTIPLE_CHOICE
              ? 'A / B / C / D'
              : null;
        statusBadge = (
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-950/50 px-3 py-1 text-xs font-semibold text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span className="font-mono">
              {answered}/{nonMasters.length}
            </span>
            {modeLabel && (
              <span className="hidden text-emerald-200/80 sm:inline">· {modeLabel}</span>
            )}
          </div>
        );
      }
    }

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
            <div className="absolute top-12 left-0 w-60 rounded-2xl border border-slate-700 bg-slate-900 p-2 shadow-2xl">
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
                onClick={() => {
                  setMenuOpen(false);
                  onSwitchToPlayer();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-emerald-300 transition hover:bg-slate-800"
              >
                <Gamepad2 className="h-4 w-4 text-emerald-400" />
                Entrar como Jogador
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

          {statusBadge}
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          {selectedModeInfo && (
            <span className="rounded-full bg-indigo-500/15 px-3 py-1 text-xs font-semibold text-indigo-300">
              {selectedModeInfo.name}
            </span>
          )}
          {roundLabel && (
            <span className="rounded-full border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-200">
              {roundLabel}
            </span>
          )}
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

  const renderGameOver = () => (
    <>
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
            const isChampion = roomState.winnerIds.includes(player.id);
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
            disabled={roomState.players.length < minPlayers}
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

      <section className="flex flex-1 flex-col justify-center">
        <PlayerQueueList
          players={roomState.players}
          onSelectPlayer={setSelectedPlayer}
          prominent
        />
      </section>
    </>
  );

  const renderActiveMatch = () => {
    const modeState = roomState.modeState;

    return (
      <div className="flex min-h-svh flex-col bg-slate-950 text-slate-100">
        {renderHeader()}

        <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 p-5 sm:p-8">
          {errorMsg && (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-sm text-rose-200">
              {errorMsg}
            </div>
          )}

          {roomState.isGameOver && renderGameOver()}

          {!roomState.isGameOver && modeState?.mode === GameModeId.MASTER && (
            <MasterHostView
              players={roomState.players}
              config={roomState.modeConfig as MasterConfig}
              modeState={modeState}
              onSelectPlayer={setSelectedPlayer}
            />
          )}

          {!roomState.isGameOver && modeState?.mode === GameModeId.STOP && (
            <StopHostView
              players={roomState.players}
              config={roomState.modeConfig as StopConfig}
              modeState={modeState}
              onSelectPlayer={setSelectedPlayer}
              onHostAction={handleHostModeAction}
            />
          )}

          {!roomState.isGameOver && modeState?.mode === GameModeId.WHO_AM_I && (
            <WhoAmIHostView
              players={roomState.players}
              modeState={modeState}
              onSelectPlayer={setSelectedPlayer}
              onHostAction={handleHostModeAction}
            />
          )}

          {!roomState.isGameOver && modeState?.mode === GameModeId.MOST_LIKELY && (
            <MostLikelyHostView
              players={roomState.players}
              config={roomState.modeConfig as MostLikelyConfig}
              modeState={modeState}
              onSelectPlayer={setSelectedPlayer}
              onHostAction={handleHostModeAction}
            />
          )}

          {!roomState.isGameOver && modeState?.mode === GameModeId.NEVER_HAVE_I_EVER && (
            <NeverHaveIEverHostView
              players={roomState.players}
              config={roomState.modeConfig as NeverHaveIEverConfig}
              modeState={modeState}
              onSelectPlayer={setSelectedPlayer}
              onHostAction={handleHostModeAction}
            />
          )}

          {!roomState.isGameOver && modeState?.mode === GameModeId.IMPOSTOR && (
            <ImpostorHostView
              players={roomState.players}
              modeState={modeState}
              onSelectPlayer={setSelectedPlayer}
              onHostAction={handleHostModeAction}
            />
          )}

          {!roomState.isGameOver && modeState?.mode === GameModeId.WAVELENGTH && (
            <WavelengthHostView
              players={roomState.players}
              config={roomState.modeConfig as WavelengthConfig}
              modeState={modeState}
              onSelectPlayer={setSelectedPlayer}
              onHostAction={handleHostModeAction}
            />
          )}

          {!roomState.isGameOver && modeState?.mode === GameModeId.TETRIZ && (
            <TetrizHostView
              players={roomState.players}
              config={roomState.modeConfig as TetrizConfig}
              modeState={modeState}
              onSelectPlayer={setSelectedPlayer}
              onHostAction={handleHostModeAction}
            />
          )}

          {!roomState.isGameOver && modeState?.mode === GameModeId.ROGUELITE && (
            <RogueliteHostView
              players={roomState.players}
              config={roomState.modeConfig as RogueliteConfig}
              modeState={modeState}
              onSelectPlayer={setSelectedPlayer}
              onHostAction={handleHostModeAction}
            />
          )}
        </main>
      </div>
    );
  };

  const isLobby = !roomState.isPlaying && !roomState.isGameOver;

  return (
    <>
      {isLobby ? renderLobby() : renderActiveMatch()}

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

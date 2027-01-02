import {
  CheckCircle2,
  Crown,
  Medal,
  Menu,
  Monitor,
  Play,
  QrCode,
  Save,
  Settings2,
  Trophy,
  UserCog,
  UserX,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_MASTER_CONFIG,
  GAME_MODES,
  GameModeId,
  type ActionResult,
  type MasterConfig,
  type NetworkInfo,
  type RogueliteConfig,
  type RoomPlayer,
  type RoomState,
  type StopConfig,
  type TetrizConfig,
} from '@local-games/shared';
import { HostControlsModal } from '../components/HostControlsModal.tsx';
import { KickDialog } from '../components/KickDialog.tsx';
import { QrModal } from '../components/QrModal.tsx';
import { ScoreboardModal } from '../components/ScoreboardModal.tsx';
import { clearStoredHostPin, readStoredHostPin } from '../lib/hostAuth.ts';
import {
  getOrCreatePlayerId,
  getSavedPlayerName,
  savePlayerName,
} from '../lib/playerId.ts';
import { createGameSocket, type GameSocket } from '../lib/socket.ts';
import { ImpostorPlayerView } from '../modes/impostor/ImpostorPlayerView.tsx';
import { MasterPlayerView } from '../modes/master/MasterPlayerView.tsx';
import { MostLikelyPlayerView } from '../modes/mostLikely/MostLikelyPlayerView.tsx';
import { NeverHaveIEverPlayerView } from '../modes/neverHaveIEver/NeverHaveIEverPlayerView.tsx';
import { RoguelitePlayerView } from '../modes/roguelite/RoguelitePlayerView.tsx';
import { RogueliteSaveModal } from '../modes/roguelite/RogueliteSaveModal.tsx';
import { StopPlayerView } from '../modes/stop/StopPlayerView.tsx';
import { TetrizPlayerView } from '../modes/tetriz/TetrizPlayerView.tsx';
import { WavelengthPlayerView } from '../modes/wavelength/WavelengthPlayerView.tsx';
import { WhoAmIPlayerView } from '../modes/whoAmI/WhoAmIPlayerView.tsx';

interface PlayerViewProps {
  onSwitchToHost: () => void;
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

export function PlayerView({ onSwitchToHost }: PlayerViewProps) {
  const [playerId] = useState(() => getOrCreatePlayerId());
  const socketRef = useRef<GameSocket | null>(null);

  const [connected, setConnected] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [joined, setJoined] = useState(false);
  const [playerName, setPlayerName] = useState(() => getSavedPlayerName());
  const [nameInput, setNameInput] = useState(() => getSavedPlayerName());
  const [kickedMessage, setKickedMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [roomState, setRoomState] = useState<RoomState>(INITIAL_ROOM_STATE);

  // Scoreboard modal (for all players)
  const [scoreboardOpen, setScoreboardOpen] = useState(false);
  const [rogueliteSaveOpen, setRogueliteSaveOpen] = useState(false);

  const rogueliteExportCode =
    roomState.modeState?.mode === GameModeId.ROGUELITE
      ? roomState.modeState.myExportCode
      : null;

  useEffect(() => {
    if (roomState.isGameOver && rogueliteExportCode) {
      try {
        window.localStorage.setItem('local-games:roguelite-save-v1', rogueliteExportCode);
      } catch {
        // Ignore storage errors (private browsing / quota)
      }
    }
  }, [roomState.isGameOver, rogueliteExportCode]);

  // Integrated Host controls (only when authenticated via PIN in sessionStorage)
  const [isHostAuthorized, setIsHostAuthorized] = useState(false);
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [hostMenuOpen, setHostMenuOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [managePlayersOpen, setManagePlayersOpen] = useState(false);
  const [hostControlsOpen, setHostControlsOpen] = useState(false);
  const [hostErrorMsg, setHostErrorMsg] = useState<string | null>(null);
  const [selectedPlayerForKick, setSelectedPlayerForKick] = useState<RoomPlayer | null>(null);

  useEffect(() => {
    let active = true;
    const socket = createGameSocket();
    socketRef.current = socket;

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

    const handleConnect = () => {
      setConnected(true);

      const storedPin = readStoredHostPin();
      if (storedPin) {
        socket.emit('host:join', { pin: storedPin }, (res) => {
          if (!active) return;
          if (res.ok) {
            setIsHostAuthorized(true);
            void loadNetworkInfo();
          } else {
            clearStoredHostPin();
            setIsHostAuthorized(false);
          }
        });
      }

      socket.emit('player:reconnect', { playerId }, (res) => {
        if (!active) return;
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

    const handleState = (state: RoomState) => {
      setRoomState(state);
      setSelectedPlayerForKick((prev) =>
        prev ? (state.players.find((p) => p.id === prev.id) ?? null) : null,
      );
    };

    const handleKicked = (payload: { playerId: string; reason: string }) => {
      if (payload.playerId !== playerId) return;
      setJoined(false);
      setKickedMessage(payload.reason);
      setErrorMsg(null);
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('player:session', handleSession);
    socket.on('room:state', handleState);
    socket.on('player:kicked', handleKicked);

    return () => {
      active = false;
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('player:session', handleSession);
      socket.off('room:state', handleState);
      socket.off('player:kicked', handleKicked);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [playerId]);

  const sendModeAction = useCallback(
    (type: string, payload?: unknown, ack?: (res: ActionResult) => void) => {
      if (ack) {
        socketRef.current?.emit('mode:action', { playerId, type, payload }, ack);
      } else {
        socketRef.current?.emit('mode:action', { playerId, type, payload });
      }
    },
    [playerId],
  );

  const me = useMemo(
    () => roomState.players.find((p) => p.id === playerId) ?? null,
    [roomState.players, playerId],
  );

  const isMaster =
    roomState.isPlaying &&
    roomState.modeState !== null &&
    'masterId' in roomState.modeState &&
    roomState.modeState.masterId === playerId;

  const rankingPosition = useMemo(() => {
    const sorted = [...roomState.players].sort(
      (a, b) => b.score - a.score || a.orderIndex - b.orderIndex,
    );
    const idx = sorted.findIndex((p) => p.id === playerId);
    return idx === -1 ? null : idx + 1;
  }, [roomState.players, playerId]);

  const selectedModeInfo = GAME_MODES.find((m) => m.id === roomState.selectedMode);
  const minPlayers = selectedModeInfo?.minPlayers ?? 2;
  const isLobby = !roomState.isPlaying && !roomState.isGameOver;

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

  const handleHostSelectMode = (mode: GameModeId) => {
    setHostErrorMsg(null);
    socketRef.current?.emit('host:select_mode', { mode }, (res) => {
      if (!res.ok && res.error) setHostErrorMsg(res.error);
    });
  };

  const handleHostUpdateConfig = (patch: Record<string, unknown>) => {
    setHostErrorMsg(null);
    socketRef.current?.emit('host:update_config', patch, (res) => {
      if (!res.ok && res.error) setHostErrorMsg(res.error);
    });
  };

  const handleHostStartGame = () => {
    setHostErrorMsg(null);
    socketRef.current?.emit('host:start_game', (res) => {
      if (res.ok) {
        setHostControlsOpen(false);
      } else if (res.error) {
        setHostErrorMsg(res.error);
      }
    });
  };

  const handleHostRestartGame = () => {
    setHostErrorMsg(null);
    socketRef.current?.emit('host:restart_game', (res) => {
      if (res.ok) {
        setHostControlsOpen(false);
      } else if (res.error) {
        setHostErrorMsg(res.error);
      }
    });
  };

  const handleHostReturnToLobby = () => {
    setHostErrorMsg(null);
    socketRef.current?.emit('host:return_to_lobby', (res) => {
      if (res.ok) {
        setHostControlsOpen(false);
      } else if (res.error) {
        setHostErrorMsg(res.error);
      }
    });
  };

  const handleHostConfirmKick = (targetPlayerId: string) => {
    setSelectedPlayerForKick(null);
    setHostErrorMsg(null);
    socketRef.current?.emit('host:kick_player', { playerId: targetPlayerId }, (res) => {
      if (!res.ok && res.error) setHostErrorMsg(res.error);
    });
  };

  const renderHostBurgerMenu = () => {
    if (!isHostAuthorized) return null;

    return (
      <div className="relative">
        <button
          type="button"
          onClick={() => setHostMenuOpen((prev) => !prev)}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-indigo-500/40 bg-indigo-500/15 text-indigo-200 transition hover:bg-indigo-500/25"
          aria-label="Abrir menu do Host"
          aria-expanded={hostMenuOpen}
        >
          <Menu className="h-5 w-5" />
        </button>

        {hostMenuOpen && (
          <div className="absolute top-11 left-0 z-50 w-64 rounded-2xl border border-slate-700 bg-slate-900 p-2 shadow-2xl">
            <p className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-indigo-300">
              Menu do Host
            </p>
            {isLobby && (
              <button
                type="button"
                disabled={roomState.players.length < minPlayers || !connected}
                onClick={() => {
                  setHostMenuOpen(false);
                  handleHostStartGame();
                }}
                className="mb-1 flex w-full items-center gap-2.5 rounded-xl bg-indigo-500 px-3 py-2.5 text-left text-sm font-bold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
              >
                <Play className="h-4 w-4 fill-current" />
                Iniciar Partida
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setHostMenuOpen(false);
                setQrModalOpen(true);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-100 transition hover:bg-slate-800"
            >
              <QrCode className="h-4 w-4 text-amber-400" />
              QR Code
            </button>
            <button
              type="button"
              onClick={() => {
                setHostMenuOpen(false);
                setManagePlayersOpen(true);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-100 transition hover:bg-slate-800"
            >
              <UserCog className="h-4 w-4 text-rose-400" />
              Gerenciar Jogadores
            </button>
            <button
              type="button"
              onClick={() => {
                setHostMenuOpen(false);
                setHostErrorMsg(null);
                setHostControlsOpen(true);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-100 transition hover:bg-slate-800"
            >
              <Settings2 className="h-4 w-4 text-indigo-400" />
              Controles da Sala
            </button>
            <div className="my-1.5 border-t border-slate-800" />
            <button
              type="button"
              onClick={() => {
                setHostMenuOpen(false);
                onSwitchToHost();
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-emerald-300 transition hover:bg-slate-800"
            >
              <Monitor className="h-4 w-4 text-emerald-400" />
              Tela Dedicada de Host
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderHostModals = () => {
    if (!isHostAuthorized) return null;

    return (
      <>
        <QrModal
          open={qrModalOpen}
          networkInfo={networkInfo}
          onClose={() => setQrModalOpen(false)}
        />

        <ScoreboardModal
          open={managePlayersOpen}
          roomState={roomState}
          title="Gerenciar Jogadores"
          highlightPlayerId={joined ? playerId : null}
          onSelectPlayer={(player) => {
            setManagePlayersOpen(false);
            setSelectedPlayerForKick(player);
          }}
          onClose={() => setManagePlayersOpen(false)}
        />

        <HostControlsModal
          open={hostControlsOpen}
          roomState={roomState}
          errorMsg={hostErrorMsg}
          onSelectMode={handleHostSelectMode}
          onUpdateConfig={handleHostUpdateConfig}
          onStartGame={handleHostStartGame}
          onRestartGame={handleHostRestartGame}
          onReturnToLobby={handleHostReturnToLobby}
          onClose={() => setHostControlsOpen(false)}
        />

        <KickDialog
          player={selectedPlayerForKick}
          onClose={() => setSelectedPlayerForKick(null)}
          onConfirmKick={handleHostConfirmKick}
        />
      </>
    );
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

        {isHostAuthorized && (
          <header className="relative z-30 flex items-center justify-between border-b border-slate-800 bg-slate-900/90 px-4 py-3 backdrop-blur-md">
            <div className="flex items-center gap-2.5">
              {renderHostBurgerMenu()}
              <span className="text-xs font-semibold text-indigo-300">Host autenticado</span>
            </div>
            <button
              type="button"
              onClick={onSwitchToHost}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700"
            >
              <Monitor className="h-3.5 w-3.5 text-emerald-400" />
              Tela de Host
            </button>
          </header>
        )}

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

        {renderHostModals()}
      </div>
    );
  }

  const displayName = me?.name ?? playerName;
  const modeState = roomState.modeState;

  return (
    <div className="flex min-h-svh flex-col bg-slate-950 text-slate-100">
      {renderConnectionBanner()}

      <header className="relative z-30 flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/90 px-4 py-3 backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-2.5">
          {renderHostBurgerMenu()}
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-800 font-mono text-xs font-bold text-indigo-300">
            #{me ? me.orderIndex + 1 : '-'}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-white">{displayName}</p>
            <p className="text-[11px] text-slate-400">
              {selectedModeInfo?.name ?? roomState.selectedMode}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {isMaster && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-1 text-xs font-bold text-amber-300">
              <Crown className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Mestre</span>
            </span>
          )}
          <span className="rounded-full bg-slate-800 px-3 py-1 font-mono text-sm font-bold text-white">
            {me?.score ?? 0} pts
          </span>
          <button
            type="button"
            onClick={() => setScoreboardOpen(true)}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-amber-300 transition hover:border-amber-400/60 hover:bg-slate-700"
            aria-label="Abrir placar e status"
            title="Placar e status"
          >
            <Trophy className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-5 p-5">
        {errorMsg && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-sm text-rose-200">
            {errorMsg}
          </div>
        )}

        {isLobby && (
          <section className="flex flex-1 flex-col justify-center gap-5">
            <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-6 text-center">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <h1 className="text-2xl font-extrabold text-white">Você está na sala!</h1>
              <p className="mt-1.5 text-sm text-slate-400">
                Aguardando o Host iniciar <strong>{selectedModeInfo?.name ?? 'a partida'}</strong>.
              </p>

              {isHostAuthorized && (
                <div className="mt-5 flex flex-col gap-2">
                  {hostErrorMsg && (
                    <p className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
                      {hostErrorMsg}
                    </p>
                  )}
                  <button
                    type="button"
                    disabled={roomState.players.length < minPlayers || !connected}
                    onClick={handleHostStartGame}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-500 px-6 py-4 text-lg font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 disabled:shadow-none"
                  >
                    <Play className="h-5 w-5 fill-current" />
                    Iniciar Partida
                  </button>
                  {roomState.players.length < minPlayers && (
                    <p className="text-xs text-slate-400">
                      Aguardando pelo menos {minPlayers} {minPlayers === 1 ? 'jogador' : 'jogadores'} para iniciar.
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-3xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="mb-3 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
                <span className="flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5" />
                  Jogadores
                </span>
                <span>{roomState.players.length}</span>
              </div>
              <ul className="flex flex-wrap gap-2">
                {roomState.players.map((p) => (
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

        {!isLobby && roomState.isGameOver && (
          <section className="flex flex-1 flex-col items-center justify-center rounded-3xl border-2 border-amber-400/60 bg-gradient-to-b from-amber-500/20 to-slate-900 p-7 text-center">
            {roomState.winnerIds.includes(playerId) ? (
              <Trophy className="h-16 w-16 text-amber-300" />
            ) : (
              <Medal className="h-16 w-16 text-slate-300" />
            )}

            <h1 className="mt-3 text-3xl font-black text-white">
              {roomState.winnerIds.includes(playerId) ? 'Você venceu!' : 'Fim de Partida'}
            </h1>
            {rankingPosition !== null && (
              <p className="mt-1 text-base font-semibold text-amber-300">
                {rankingPosition}º lugar
              </p>
            )}
            <p className="mt-4 font-mono text-4xl font-black text-white">{me?.score ?? 0} pts</p>
            {rogueliteExportCode && (
              <button
                type="button"
                onClick={() => setRogueliteSaveOpen(true)}
                className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-indigo-500 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400"
              >
                <Save className="h-4 w-4" />
                Salvar / Copiar Código de Progresso
              </button>
            )}
            <p className="mt-4 text-xs text-slate-400">
              Aguarde o Host iniciar uma nova partida ou voltar ao lobby.
            </p>
          </section>
        )}

        {!isLobby && !roomState.isGameOver && modeState?.mode === GameModeId.MASTER && (
          <MasterPlayerView
            playerId={playerId}
            players={roomState.players}
            config={roomState.modeConfig as MasterConfig}
            modeState={modeState}
            connected={connected}
            onAction={sendModeAction}
          />
        )}

        {!isLobby && !roomState.isGameOver && modeState?.mode === GameModeId.STOP && (
          <StopPlayerView
            playerId={playerId}
            players={roomState.players}
            config={roomState.modeConfig as StopConfig}
            modeState={modeState}
            connected={connected}
            onAction={sendModeAction}
          />
        )}

        {!isLobby && !roomState.isGameOver && modeState?.mode === GameModeId.WHO_AM_I && (
          <WhoAmIPlayerView
            playerId={playerId}
            players={roomState.players}
            modeState={modeState}
            connected={connected}
            onAction={sendModeAction}
          />
        )}

        {!isLobby && !roomState.isGameOver && modeState?.mode === GameModeId.MOST_LIKELY && (
          <MostLikelyPlayerView
            playerId={playerId}
            players={roomState.players}
            modeState={modeState}
            connected={connected}
            onAction={sendModeAction}
          />
        )}

        {!isLobby &&
          !roomState.isGameOver &&
          modeState?.mode === GameModeId.NEVER_HAVE_I_EVER && (
            <NeverHaveIEverPlayerView
              playerId={playerId}
              players={roomState.players}
              modeState={modeState}
              connected={connected}
              onAction={sendModeAction}
            />
          )}

        {!isLobby && !roomState.isGameOver && modeState?.mode === GameModeId.IMPOSTOR && (
          <ImpostorPlayerView
            playerId={playerId}
            players={roomState.players}
            modeState={modeState}
            connected={connected}
            onAction={sendModeAction}
          />
        )}

        {!isLobby && !roomState.isGameOver && modeState?.mode === GameModeId.WAVELENGTH && (
          <WavelengthPlayerView
            playerId={playerId}
            players={roomState.players}
            modeState={modeState}
            connected={connected}
            onAction={sendModeAction}
          />
        )}

        {!isLobby && !roomState.isGameOver && modeState?.mode === GameModeId.TETRIZ && (
          <TetrizPlayerView
            playerId={playerId}
            players={roomState.players}
            config={roomState.modeConfig as TetrizConfig}
            modeState={modeState}
            connected={connected}
            onAction={sendModeAction}
          />
        )}

        {!isLobby && !roomState.isGameOver && modeState?.mode === GameModeId.ROGUELITE && (
          <RoguelitePlayerView
            playerId={playerId}
            players={roomState.players}
            config={roomState.modeConfig as RogueliteConfig}
            modeState={modeState}
            connected={connected}
            onAction={sendModeAction}
          />
        )}
      </main>

      <ScoreboardModal
        open={scoreboardOpen}
        roomState={roomState}
        highlightPlayerId={playerId}
        onClose={() => setScoreboardOpen(false)}
      />

      <RogueliteSaveModal
        open={rogueliteSaveOpen && rogueliteExportCode !== null}
        exportCode={rogueliteExportCode}
        canImport={false}
        onClose={() => setRogueliteSaveOpen(false)}
      />

      {renderHostModals()}
    </div>
  );
}

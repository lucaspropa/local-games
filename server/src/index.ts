import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import type {
  ActionResult,
  ClientToServerEvents,
  ServerToClientEvents,
} from '@local-games/shared';
import { ImpostorModeEngine } from './modes/impostor.js';
import { MasterModeEngine } from './modes/master.js';
import { MostLikelyModeEngine } from './modes/mostLikely.js';
import { NeverHaveIEverModeEngine } from './modes/neverHaveIEver.js';
import { StopModeEngine } from './modes/stop.js';
import { WavelengthModeEngine } from './modes/wavelength.js';
import { WhoAmIModeEngine } from './modes/whoAmI.js';
import type { ModeRuntimeDeps } from './modes/types.js';
import { detectLocalNetwork } from './network.js';
import { RoomManager } from './roomManager.js';

const PORT = Number(process.env.PORT ?? 3000);
const HOST_PIN = (process.env.HOST_PIN ?? '1701').trim();
const EMBEDDED_PUBLIC_DIR = path.join(__dirname, 'public');
const CLIENT_DIST_DIR =
  process.env.CLIENT_DIST_DIR ??
  (fs.existsSync(path.join(EMBEDDED_PUBLIC_DIR, 'index.html'))
    ? EMBEDDED_PUBLIC_DIR
    : path.resolve(__dirname, '../../client/dist'));

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/network-info', (_req, res) => {
  res.json(detectLocalNetwork(PORT));
});

app.post('/api/host/auth', (req, res) => {
  const body = req.body as { pin?: unknown } | undefined;
  const rawPin = typeof body?.pin === 'string' ? body.pin.trim() : '';
  if (rawPin.length > 0 && rawPin === HOST_PIN) {
    res.status(200).json({ ok: true });
    return;
  }
  res.status(401).json({ ok: false, error: 'PIN incorreto. Tente novamente.' });
});

app.use(express.static(CLIENT_DIST_DIR));

app.use((req, res, next) => {
  if (
    req.method === 'GET' &&
    !req.path.startsWith('/api') &&
    !req.path.startsWith('/socket.io')
  ) {
    res.sendFile(path.join(CLIENT_DIST_DIR, 'index.html'));
    return;
  }
  next();
});

const httpServer = http.createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  cors: {
    origin: true,
    methods: ['GET', 'POST'],
  },
});

const playerSockets = new Map<string, Set<string>>();
const socketToPlayerId = new Map<string, string>();
const authorizedHostSockets = new Set<string>();

function trackPlayerSocket(playerId: string, socketId: string): void {
  let sockets = playerSockets.get(playerId);
  if (!sockets) {
    sockets = new Set<string>();
    playerSockets.set(playerId, sockets);
  }
  sockets.add(socketId);
  socketToPlayerId.set(socketId, playerId);
}

function untrackSocket(socketId: string): void {
  socketToPlayerId.delete(socketId);
  for (const [playerId, sockets] of playerSockets.entries()) {
    if (sockets.delete(socketId) && sockets.size === 0) {
      playerSockets.delete(playerId);
    }
  }
}

function requireAuthorizedHost(
  socketId: string,
  ack?: (res: ActionResult) => void,
): boolean {
  if (authorizedHostSockets.has(socketId)) {
    return true;
  }
  ack?.({ ok: false, error: 'Sessão do Host não autorizada.' });
  return false;
}

const runtimeDeps: ModeRuntimeDeps = {
  random: Math.random,
  now: Date.now,
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (handle) => clearTimeout(handle),
};

function emitRoomStateToSocket(socketId: string): void {
  const socket = io.sockets.sockets.get(socketId);
  if (!socket) return;

  const playerId = socketToPlayerId.get(socketId);
  if (playerId) {
    socket.emit('room:state', roomManager.getRoomStateForPlayer(playerId));
  } else if (authorizedHostSockets.has(socketId)) {
    socket.emit('room:state', roomManager.getRoomStateForHost());
  }
}

const roomManager = new RoomManager({
  engines: [
    new MasterModeEngine(runtimeDeps),
    new StopModeEngine(runtimeDeps),
    new WhoAmIModeEngine(runtimeDeps),
    new MostLikelyModeEngine(runtimeDeps),
    new NeverHaveIEverModeEngine(runtimeDeps),
    new ImpostorModeEngine(runtimeDeps),
    new WavelengthModeEngine(runtimeDeps),
  ],
  onStateChange: () => {
    for (const socketId of io.sockets.sockets.keys()) {
      emitRoomStateToSocket(socketId);
    }
  },
  onPlayerKicked: (playerId, reason) => {
    const sockets = playerSockets.get(playerId);
    if (!sockets) return;
    for (const socketId of sockets) {
      socketToPlayerId.delete(socketId);
      const target = io.sockets.sockets.get(socketId);
      if (target) {
        target.emit('player:kicked', { playerId, reason });
        if (!authorizedHostSockets.has(socketId)) {
          setTimeout(() => {
            target.disconnect(true);
          }, 50);
        }
      }
    }
    playerSockets.delete(playerId);
  },
});

io.on('connection', (socket) => {
  socket.on('host:join', (payload, ack) => {
    const rawPin = typeof payload?.pin === 'string' ? payload.pin.trim() : '';
    if (rawPin.length === 0 || rawPin !== HOST_PIN) {
      authorizedHostSockets.delete(socket.id);
      ack?.({ ok: false, error: 'PIN incorreto.' });
      return;
    }
    authorizedHostSockets.add(socket.id);
    void socket.join('hosts');
    emitRoomStateToSocket(socket.id);
    ack?.({ ok: true });
  });

  socket.on('host:select_mode', (payload, ack) => {
    if (!requireAuthorizedHost(socket.id, ack)) return;
    ack?.(roomManager.selectMode(payload.mode));
  });

  socket.on('host:update_config', (config, ack) => {
    if (!requireAuthorizedHost(socket.id, ack)) return;
    ack?.(roomManager.updateConfig(config));
  });

  socket.on('host:start_game', (ack) => {
    if (!requireAuthorizedHost(socket.id, ack)) return;
    ack?.(roomManager.startGame());
  });

  socket.on('host:kick_player', (payload, ack) => {
    if (!requireAuthorizedHost(socket.id, ack)) return;
    ack?.(roomManager.kickPlayer(payload.playerId));
  });

  socket.on('host:restart_game', (ack) => {
    if (!requireAuthorizedHost(socket.id, ack)) return;
    ack?.(roomManager.restartGame());
  });

  socket.on('host:return_to_lobby', (ack) => {
    if (!requireAuthorizedHost(socket.id, ack)) return;
    ack?.(roomManager.returnToLobby());
  });

  socket.on('host:mode_action', (payload, ack) => {
    if (!requireAuthorizedHost(socket.id, ack)) return;
    ack?.(roomManager.handleHostModeAction({ type: payload.type, payload: payload.payload }));
  });

  socket.on('player:join', (payload, ack) => {
    const res = roomManager.joinPlayer(payload.playerId, payload.name, socket.id);
    if (res.ok && res.playerId && res.name) {
      trackPlayerSocket(res.playerId, socket.id);
      socket.emit('player:session', { playerId: res.playerId, name: res.name });
      socket.emit('room:state', roomManager.getRoomStateForPlayer(res.playerId));
    }
    ack?.(res);
  });

  socket.on('player:reconnect', (payload, ack) => {
    const res = roomManager.reconnectPlayer(payload.playerId, socket.id);
    if (res.ok && res.playerId && res.name) {
      trackPlayerSocket(res.playerId, socket.id);
      socket.emit('player:session', { playerId: res.playerId, name: res.name });
      socket.emit('room:state', roomManager.getRoomStateForPlayer(res.playerId));
    }
    ack?.(res);
  });

  socket.on('mode:action', (payload, ack) => {
    const boundPlayerId = socketToPlayerId.get(socket.id) ?? payload.playerId;
    ack?.(
      roomManager.handleModeAction(boundPlayerId, {
        type: payload.type,
        payload: payload.payload,
      }),
    );
  });

  socket.on('disconnect', () => {
    authorizedHostSockets.delete(socket.id);
    untrackSocket(socket.id);
    roomManager.disconnectSocket(socket.id);
  });
});

process.on('SIGINT', () => {
  roomManager.dispose();
  httpServer.close(() => process.exit(0));
});

process.on('SIGTERM', () => {
  roomManager.dispose();
  httpServer.close(() => process.exit(0));
});

httpServer.listen(PORT, '0.0.0.0', () => {
  const network = detectLocalNetwork(PORT);
  console.log(
    `local-games server listening on ${network.url} (interface: ${network.interfaceName ?? 'loopback'})`,
  );
  console.log(`Host panel: ${network.url}/host`);
});

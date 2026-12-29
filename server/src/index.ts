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
import { GameEngine } from './gameEngine.js';
import { detectLocalNetwork } from './network.js';

const PORT = Number(process.env.PORT ?? 3000);
const HOST_PIN = (process.env.HOST_PIN ?? '1701').trim();
const CLIENT_DIST_DIR = path.resolve(__dirname, '../../client/dist');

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
const authorizedHostSockets = new Set<string>();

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

function trackPlayerSocket(playerId: string, socketId: string): void {
  let sockets = playerSockets.get(playerId);
  if (!sockets) {
    sockets = new Set<string>();
    playerSockets.set(playerId, sockets);
  }
  sockets.add(socketId);
}

function untrackSocket(socketId: string): void {
  for (const [playerId, sockets] of playerSockets.entries()) {
    if (sockets.delete(socketId) && sockets.size === 0) {
      playerSockets.delete(playerId);
    }
  }
}

const engine = new GameEngine({
  onStateChange: (state) => {
    io.emit('game:state', state);
  },
  onPlayerKicked: (playerId, reason) => {
    const sockets = playerSockets.get(playerId);
    if (!sockets) return;
    for (const socketId of sockets) {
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
    socket.emit('game:state', engine.getPublicState());
    ack?.({ ok: true });
  });

  socket.on('host:update_config', (config, ack) => {
    if (!requireAuthorizedHost(socket.id, ack)) return;
    const res = engine.updateConfig(config);
    ack?.(res);
  });

  socket.on('host:start_game', (ack) => {
    if (!requireAuthorizedHost(socket.id, ack)) return;
    const res = engine.startGame();
    ack?.(res);
  });

  socket.on('host:kick_player', (payload, ack) => {
    if (!requireAuthorizedHost(socket.id, ack)) return;
    const res = engine.kickPlayer(payload.playerId);
    ack?.(res);
  });

  socket.on('host:restart_game', (ack) => {
    if (!requireAuthorizedHost(socket.id, ack)) return;
    const res = engine.restartGame();
    ack?.(res);
  });

  socket.on('host:return_to_lobby', (ack) => {
    if (!requireAuthorizedHost(socket.id, ack)) return;
    const res = engine.returnToLobby();
    ack?.(res);
  });

  socket.on('player:join', (payload, ack) => {
    const res = engine.joinPlayer(payload.playerId, payload.name, socket.id);
    if (res.ok && res.playerId && res.name) {
      trackPlayerSocket(res.playerId, socket.id);
      socket.emit('player:session', { playerId: res.playerId, name: res.name });
      socket.emit('game:state', engine.getPublicState());
    }
    ack?.(res);
  });

  socket.on('player:reconnect', (payload, ack) => {
    const res = engine.reconnectPlayer(payload.playerId, socket.id);
    if (res.ok && res.playerId && res.name) {
      trackPlayerSocket(res.playerId, socket.id);
      socket.emit('player:session', { playerId: res.playerId, name: res.name });
      socket.emit('game:state', engine.getPublicState());
    }
    ack?.(res);
  });

  socket.on('master:submit_answer', (payload, ack) => {
    const res = engine.submitMasterAnswer(payload.playerId, payload.mode, payload.answer);
    ack?.(res);
  });

  socket.on('master:end_round_early', (payload, ack) => {
    const res = engine.endRoundEarly(payload.playerId);
    ack?.(res);
  });

  socket.on('player:submit_answer', (payload, ack) => {
    const res = engine.submitPlayerAnswer(payload.playerId, payload.answer);
    ack?.(res);
  });

  socket.on('disconnect', () => {
    authorizedHostSockets.delete(socket.id);
    untrackSocket(socket.id);
    engine.disconnectSocket(socket.id);
  });
});

process.on('SIGINT', () => {
  engine.dispose();
  httpServer.close(() => process.exit(0));
});

process.on('SIGTERM', () => {
  engine.dispose();
  httpServer.close(() => process.exit(0));
});

httpServer.listen(PORT, '0.0.0.0', () => {
  const network = detectLocalNetwork(PORT);
  console.log(
    `local-games server listening on ${network.url} (interface: ${network.interfaceName ?? 'loopback'})`,
  );
  console.log(`Host panel: ${network.url}/host`);
});

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from '@local-games/shared';
import { ImpostorModeEngine } from './modes/impostor.js';
import { MasterModeEngine } from './modes/master.js';
import { MostLikelyModeEngine } from './modes/mostLikely.js';
import { NeverHaveIEverModeEngine } from './modes/neverHaveIEver.js';
import { RogueliteModeEngine } from './modes/roguelite.js';
import { StopModeEngine } from './modes/stop.js';
import { TetrizModeEngine } from './modes/tetriz.js';
import { WavelengthModeEngine } from './modes/wavelength.js';
import { WhoAmIModeEngine } from './modes/whoAmI.js';
import type { ModeRuntimeDeps } from './modes/types.js';
import { detectLocalNetwork } from './network.js';
import { RoomManager } from './roomManager.js';
import { createSocketBridge } from './socketHandlers.js';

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

const runtimeDeps: ModeRuntimeDeps = {
  random: Math.random,
  now: Date.now,
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (handle) => clearTimeout(handle),
};

const socketBridge = createSocketBridge(io, HOST_PIN);

const roomManager = new RoomManager({
  engines: [
    new MasterModeEngine(runtimeDeps),
    new StopModeEngine(runtimeDeps),
    new WhoAmIModeEngine(runtimeDeps),
    new MostLikelyModeEngine(runtimeDeps),
    new NeverHaveIEverModeEngine(runtimeDeps),
    new ImpostorModeEngine(runtimeDeps),
    new WavelengthModeEngine(runtimeDeps),
    new TetrizModeEngine(runtimeDeps),
    new RogueliteModeEngine(runtimeDeps),
  ],
  onStateChange: () => {
    socketBridge.broadcastState();
  },
  onPlayerKicked: (playerId, reason) => {
    socketBridge.notifyPlayerKicked(playerId, reason);
  },
});

socketBridge.attachRoomManager(roomManager);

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

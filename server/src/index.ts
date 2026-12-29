import http from 'node:http';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@local-games/shared';
import { detectLocalNetwork } from './network.js';

const PORT = Number(process.env.PORT ?? 3000);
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

io.on('connection', (socket) => {
  socket.on('host:join', () => {
    void socket.join('hosts');
  });
});

httpServer.listen(PORT, '0.0.0.0', () => {
  const network = detectLocalNetwork(PORT);
  console.log(`local-games server listening on ${network.url} (interface: ${network.interfaceName ?? 'loopback'})`);
  console.log(`Host panel: ${network.url}/host`);
});

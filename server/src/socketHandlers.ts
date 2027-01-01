import type { Server } from 'socket.io';
import type {
  ActionResult,
  ClientToServerEvents,
  ServerToClientEvents,
} from '@local-games/shared';
import type { RoomManager } from './roomManager.js';

export function sendAck<T>(ack: ((res: T) => void) | undefined | null, res: T): void {
  if (typeof ack === 'function') {
    ack(res);
  }
}

export interface SocketBridge {
  attachRoomManager(roomManager: RoomManager): void;
  broadcastState(): void;
  notifyPlayerKicked(playerId: string, reason: string): void;
}

export function createSocketBridge(
  io: Server<ClientToServerEvents, ServerToClientEvents>,
  hostPin: string,
): SocketBridge {
  const playerSockets = new Map<string, Set<string>>();
  const socketToPlayerId = new Map<string, string>();
  const authorizedHostSockets = new Set<string>();
  let roomManager: RoomManager | null = null;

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
    sendAck(ack, { ok: false, error: 'Sessão do Host não autorizada.' });
    return false;
  }

  function getRoomManager(ack?: (res: ActionResult) => void): RoomManager | null {
    if (roomManager) {
      return roomManager;
    }
    sendAck(ack, { ok: false, error: 'Servidor ainda inicializando.' });
    return null;
  }

  function emitRoomStateToSocket(socketId: string): void {
    if (!roomManager) return;
    const socket = io.sockets.sockets.get(socketId);
    if (!socket) return;

    const playerId = socketToPlayerId.get(socketId);
    if (playerId) {
      socket.emit('room:state', roomManager.getRoomStateForPlayer(playerId));
    } else if (authorizedHostSockets.has(socketId)) {
      socket.emit('room:state', roomManager.getRoomStateForHost());
    }
  }

  function broadcastState(): void {
    for (const socketId of io.sockets.sockets.keys()) {
      emitRoomStateToSocket(socketId);
    }
  }

  function notifyPlayerKicked(playerId: string, reason: string): void {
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
  }

  io.on('connection', (socket) => {
    socket.on('host:join', (payload, ack) => {
      const rawPin = typeof payload?.pin === 'string' ? payload.pin.trim() : '';
      if (rawPin.length === 0 || rawPin !== hostPin) {
        authorizedHostSockets.delete(socket.id);
        sendAck(ack, { ok: false, error: 'PIN incorreto.' });
        return;
      }
      authorizedHostSockets.add(socket.id);
      void socket.join('hosts');
      emitRoomStateToSocket(socket.id);
      sendAck(ack, { ok: true });
    });

    socket.on('host:select_mode', (payload, ack) => {
      if (!requireAuthorizedHost(socket.id, ack)) return;
      const manager = getRoomManager(ack);
      if (!manager) return;
      const res = manager.selectMode(payload.mode);
      sendAck(ack, res);
    });

    socket.on('host:update_config', (config, ack) => {
      if (!requireAuthorizedHost(socket.id, ack)) return;
      const manager = getRoomManager(ack);
      if (!manager) return;
      const res = manager.updateConfig(config);
      sendAck(ack, res);
    });

    socket.on('host:start_game', (ack) => {
      if (!requireAuthorizedHost(socket.id, ack)) return;
      const manager = getRoomManager(ack);
      if (!manager) return;
      const res = manager.startGame();
      sendAck(ack, res);
    });

    socket.on('host:kick_player', (payload, ack) => {
      if (!requireAuthorizedHost(socket.id, ack)) return;
      const manager = getRoomManager(ack);
      if (!manager) return;
      const res = manager.kickPlayer(payload.playerId);
      sendAck(ack, res);
    });

    socket.on('host:restart_game', (ack) => {
      if (!requireAuthorizedHost(socket.id, ack)) return;
      const manager = getRoomManager(ack);
      if (!manager) return;
      const res = manager.restartGame();
      sendAck(ack, res);
    });

    socket.on('host:return_to_lobby', (ack) => {
      if (!requireAuthorizedHost(socket.id, ack)) return;
      const manager = getRoomManager(ack);
      if (!manager) return;
      const res = manager.returnToLobby();
      sendAck(ack, res);
    });

    socket.on('host:mode_action', (payload, ack) => {
      if (!requireAuthorizedHost(socket.id, ack)) return;
      const manager = getRoomManager(ack);
      if (!manager) return;
      const res = manager.handleHostModeAction({
        type: payload.type,
        payload: payload.payload,
      });
      sendAck(ack, res);
    });

    socket.on('player:join', (payload, ack) => {
      const manager = getRoomManager(ack);
      if (!manager) return;
      const res = manager.joinPlayer(payload.playerId, payload.name, socket.id);
      if (res.ok && res.playerId && res.name) {
        trackPlayerSocket(res.playerId, socket.id);
        socket.emit('player:session', { playerId: res.playerId, name: res.name });
        socket.emit('room:state', manager.getRoomStateForPlayer(res.playerId));
      }
      sendAck(ack, res);
    });

    socket.on('player:reconnect', (payload, ack) => {
      const manager = getRoomManager(ack);
      if (!manager) return;
      const res = manager.reconnectPlayer(payload.playerId, socket.id);
      if (res.ok && res.playerId && res.name) {
        trackPlayerSocket(res.playerId, socket.id);
        socket.emit('player:session', { playerId: res.playerId, name: res.name });
        socket.emit('room:state', manager.getRoomStateForPlayer(res.playerId));
      }
      sendAck(ack, res);
    });

    socket.on('mode:action', (payload, ack) => {
      const manager = getRoomManager(ack);
      if (!manager) return;
      const boundPlayerId = socketToPlayerId.get(socket.id) ?? payload.playerId;
      const res = manager.handleModeAction(boundPlayerId, {
        type: payload.type,
        payload: payload.payload,
      });
      sendAck(ack, res);
    });

    socket.on('disconnect', () => {
      authorizedHostSockets.delete(socket.id);
      untrackSocket(socket.id);
      roomManager?.disconnectSocket(socket.id);
    });
  });

  return {
    attachRoomManager(manager: RoomManager): void {
      roomManager = manager;
    },
    broadcastState,
    notifyPlayerKicked,
  };
}

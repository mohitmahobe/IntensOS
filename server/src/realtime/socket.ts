import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

let io: SocketIOServer | null = null;

export function initSocketServer(httpServer: HttpServer): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.CLIENT_URL.split(',').map((s) => s.trim()),
      credentials: true,
    },
  });

  io.use((socket, next) => {
    try {
      const token =
        (socket.handshake.auth?.token as string | undefined) ||
        socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, '');
      if (!token) {
        return next(new Error('Unauthorized socket connection'));
      }
      const decoded = jwt.verify(token, env.JWT_SECRET) as {
        sub: string;
        workspaceId: string;
        role: string;
      };
      socket.data.userId = decoded.sub;
      socket.data.workspaceId = decoded.workspaceId;
      socket.data.role = decoded.role;
      next();
    } catch {
      next(new Error('Invalid socket auth token'));
    }
  });

  io.on('connection', (socket) => {
    const workspaceId = socket.data.workspaceId as string;
    if (workspaceId) {
      socket.join(`workspace:${workspaceId}`);
      logger.debug('Socket client joined workspace', {
        socketId: socket.id,
        workspaceId,
      });
    }
  });

  return io;
}

export function emitWorkspaceEvent(
  workspaceId: string,
  event: string,
  payload: unknown
): void {
  if (!io) return;
  io.to(`workspace:${workspaceId}`).emit(event, payload);
}

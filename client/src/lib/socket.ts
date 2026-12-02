import { io, type Socket } from 'socket.io-client';
import { getStoredToken } from './api';

let socket: Socket | null = null;

export function connectSocket(
  onStatus: (status: 'connected' | 'connecting' | 'disconnected') => void
): Socket | null {
  const token = getStoredToken();
  if (!token) return null;

  if (socket && socket.connected) {
    return socket;
  }

  onStatus('connecting');
  socket = io('/', {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnectionAttempts: 5,
  });

  socket.on('connect', () => onStatus('connected'));
  socket.on('disconnect', () => onStatus('disconnected'));
  socket.on('connect_error', () => onStatus('disconnected'));

  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

export function getSocket(): Socket | null {
  return socket;
}

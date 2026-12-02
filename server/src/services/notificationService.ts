import crypto from 'node:crypto';
import { Notification } from '../models/index.js';
import { emitWorkspaceEvent } from '../realtime/socket.js';

export async function createNotification(input: {
  workspaceId: string;
  userId?: string;
  title: string;
  message: string;
  severity?: 'info' | 'success' | 'warning' | 'error';
  category?: 'workflow' | 'permission' | 'verification' | 'system';
  link?: string;
}) {
  const notificationId = `NOTIF-${Date.now().toString(36).toUpperCase()}-${crypto
    .randomBytes(2)
    .toString('hex')
    .toUpperCase()}`;

  const doc = await Notification.create({
    notificationId,
    workspaceId: input.workspaceId,
    userId: input.userId,
    title: input.title,
    message: input.message,
    severity: input.severity ?? 'info',
    category: input.category ?? 'system',
    read: false,
    link: input.link,
  });

  emitWorkspaceEvent(input.workspaceId, 'notification:created', doc.toObject());
  return doc;
}

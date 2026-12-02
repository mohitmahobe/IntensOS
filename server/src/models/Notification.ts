import mongoose, { Schema, type Document } from 'mongoose';

export interface INotification extends Document {
  notificationId: string;
  userId?: string;
  workspaceId: string;
  title: string;
  message: string;
  severity: 'info' | 'success' | 'warning' | 'error';
  category: 'workflow' | 'permission' | 'verification' | 'system';
  read: boolean;
  link?: string;
  createdAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    notificationId: { type: String, required: true, unique: true, index: true },
    userId: { type: String, index: true },
    workspaceId: { type: String, required: true, index: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    severity: {
      type: String,
      enum: ['info', 'success', 'warning', 'error'],
      default: 'info',
    },
    category: {
      type: String,
      enum: ['workflow', 'permission', 'verification', 'system'],
      default: 'system',
    },
    read: { type: Boolean, default: false, index: true },
    link: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

notificationSchema.index({ workspaceId: 1, createdAt: -1 });

export const Notification = mongoose.model<INotification>('Notification', notificationSchema);

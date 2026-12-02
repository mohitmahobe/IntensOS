import mongoose, { Schema, type Document } from 'mongoose';
import type { UserRole } from '../utils/rbac.js';

export interface IUser extends Document {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  workspaceId: string;
  title: string;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    role: {
      type: String,
      enum: ['ADMIN', 'MANAGER', 'ANALYST', 'VIEWER'],
      default: 'VIEWER',
      index: true,
    },
    workspaceId: { type: String, required: true, index: true },
    title: { type: String, default: 'Operations Member' },
    lastLoginAt: { type: Date },
  },
  { timestamps: true }
);

userSchema.index({ workspaceId: 1, role: 1 });

export const User = mongoose.model<IUser>('User', userSchema);
